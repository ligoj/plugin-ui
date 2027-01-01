/*
 * Clock and availability functions of the Metrics page.
 */
import { describe, it, expect, vi } from 'vitest'
import { accountParts, availabilityRows, clockPosition, clockState, formatUptime, measureClock, outagesByPeriod, periodDates, searchRows, stateOf, tableLink } from '../systemMetrics.js'

describe('measureClock', () => {
  /** Round trips of the given durations, for an API clock with a constant difference. */
  function network(durations, difference, work = 40) {
    let now = 1000000
    const get = vi.fn(async () => {
      const [go, back] = durations.shift()
      now += go
      const received = now + difference
      now += work
      const sent = now + difference
      now += back
      return { received, sent, database: { offset: 3, precision: 1 } }
    })
    return { get, now: () => now }
  }

  it('keeps the fastest round trip, without the time spent by the API', async () => {
    const { get, now } = network([[400, 20], [10, 10], [300, 5]], 5000)
    const clock = await measureClock(get, 3, now)
    expect(get).toHaveBeenCalledTimes(3)
    expect(clock).toEqual({ browser: { offset: -5000, precision: 10 }, database: { offset: 3, precision: 1 } })
  })

  it('has no clock without an answer', async () => {
    expect(await measureClock(async () => null, 3)).toBeNull()
  })

  it('keeps the browser clock when the one of the database is unknown', async () => {
    expect(await measureClock(async () => ({ received: 5, sent: 5, database: null }), 1, () => 5)).toEqual({ browser: { offset: 0, precision: 1 }, database: null })
  })
})

describe('clockState', () => {
  it('warns from 5 seconds, and fails from the tolerance of the MFA codes', () => {
    expect(clockState({ offset: 900, precision: 2 })).toEqual({ level: 'ok', key: 'inSync' })
    expect(clockState({ offset: -1500, precision: 2 })).toEqual({ level: 'ok', key: 'behind' })
    expect(clockState({ offset: 5000, precision: 2 })).toEqual({ level: 'warn', key: 'ahead' })
    expect(clockState({ offset: -30000, precision: 2 })).toEqual({ level: 'error', key: 'behind' })
    expect(clockState(null)).toEqual({ level: 'idle', key: 'unknown' })
  })
})

describe('availability', () => {
  const vo = {
    start: new Date(2026, 9, 1).getTime(), end: new Date(2026, 11, 28, 15).getTime(), days: 90, step: 5,
    nodes: [
      { id: 'service:build:jenkins:main', name: 'Jenkins main', tool: 'Jenkins', availability: { up: true, since: 1, from: 2, uptime: 0.9985, incidents: 2, downtime: 60, longest: 45, history: [null, 1, 0.75] } },
      { id: 'service:bt:jira:prod', name: 'Suivi équipe', tool: 'Jira', availability: { up: false, since: 1, from: 2, uptime: null, incidents: 1, downtime: 0, longest: 0, history: [0, 0, 0] } },
    ],
  }

  it('makes one flat row per node, with an exportable history', () => {
    const [row] = availabilityRows(vo)
    expect(row).toMatchObject({ id: 'service:build:jenkins:main', name: 'Jenkins main', tool: 'Jenkins', up: true, uptime: 0.9985, incidents: 2, longest: 45, history: [null, 1, 0.75] })
    expect(row.export).toBe('- 100 75')
    expect(availabilityRows(null)).toEqual([])
  })

  it('finds the nodes holding all the words, without accents or case', () => {
    const rows = availabilityRows(vo)
    expect(searchRows(rows, 'jen MAIN').map((r) => r.name)).toEqual(['Jenkins main'])
    expect(searchRows(rows, 'equipe').map((r) => r.name)).toEqual(['Suivi équipe'])
    expect(searchRows(rows, 'service:bt').map((r) => r.name)).toEqual(['Suivi équipe'])
    expect(searchRows(rows, 'jenkins prod')).toEqual([])
    expect(searchRows(rows, '  ')).toHaveLength(2)
    expect(searchRows(rows, null)).toHaveLength(2)
  })

  it('gives the first and last day of a period, across a clock change', () => {
    expect(periodDates(vo, 0)).toEqual([new Date(2026, 9, 1), new Date(2026, 9, 5)])
    expect(periodDates(vo, 5)).toEqual([new Date(2026, 9, 26), new Date(2026, 9, 30)])
    // The last period ends today
    expect(periodDates(vo, 17)).toEqual([new Date(2026, 11, 25), new Date(2026, 11, 28)])
    expect(periodDates({ ...vo, step: 1 }, 3)).toEqual([new Date(2026, 9, 4), new Date(2026, 9, 4)])
  })

  it('names the state of a period', () => {
    expect([null, 1, 0.9999, 0.5, 0].map(stateOf)).toEqual(['none', 'up', 'partial', 'partial', 'down'])
  })

  it('aligns the decimals, except for the exact values', () => {
    expect([1, 0.9999, 0.965, 0].map((r) => formatUptime(r, 'en'))).toEqual(['100%', '99.99%', '96.50%', '0%'])
  })
})

describe('accountParts', () => {
  const part = (count) => ({ count, logins: [] })
  it('splits all the accounts by their last use', () => {
    expect(accountParts({ total: 200, active: 100, dormant: part(20), never: part(10) })).toEqual([
      { id: 'active', count: 100, share: 0.5 }, { id: 'occasional', count: 70, share: 0.35 }, { id: 'dormant', count: 20, share: 0.1 }, { id: 'never', count: 10, share: 0.05 },
    ])
  })
  it('has no part without account, nor a negative one', () => {
    expect(accountParts(null)).toEqual([])
    expect(accountParts({ total: 0, active: 0, dormant: part(0), never: part(0) })).toEqual([])
    // An account connected between two queries
    expect(accountParts({ total: 1, active: 2, dormant: part(0), never: part(0) })[1].count).toBe(0)
  })
})

describe('clockPosition', () => {
  it('centres a clock in sync, and keeps both sides alike', () => {
    expect(clockPosition(0)).toBe(50)
    expect(clockPosition(3)).toBeGreaterThan(50)
    expect(clockPosition(3)).toBeLessThan(51)
    expect(clockPosition(-5000)).toBeCloseTo(100 - clockPosition(5000), 6)
  })
  it('reaches the end at the tolerance of the MFA codes', () => {
    expect(clockPosition(30000)).toBeCloseTo(100, 6)
    expect(clockPosition(-3600000)).toBe(0)
  })
})

describe('outagesByPeriod', () => {
  it('tells the nodes down in each period, the worst first', () => {
    const rows = [{ id: 'a', history: [null, 1, 0.9] }, { id: 'b', history: [1, 1, 0.2] }, { id: 'c', history: [1, 0, 1] }]
    expect(outagesByPeriod(rows).map((nodes) => nodes.map((n) => n.id))).toEqual([[], ['c'], ['b', 'a']])
    expect(outagesByPeriod([])).toEqual([])
  })
})

describe('tableLink', () => {
  it('opens the page managing the rows of a table, whatever its case', () => {
    const paths = { S_AUTHORIZATION: '/system/role', s_user: '/system/user', S_API_TOKEN: '/api/token', s_configuration: '/system/configuration', s_hook: '/system/hook', s_plugin: '/system/plugin',
      s_bench: '/system/bench', ligoj_event: '/system/node', LIGOJ_PARAMETER_VALUE: '/system/node', ligoj_cache_user: '/system/cache', ligoj_subscription: '/project', ligoj_prov_instance_price: '/prov/catalog',
      // The quotes belong to the projects
      ligoj_prov_quote_instance: '/project', LIGOJ_PROV_USAGE: '/project' }
    for (const [table, path] of Object.entries(paths)) expect(tableLink(table)?.to.path, table).toBe(path)
  })
  it('has no page for the other ones', () => {
    for (const table of ['ligoj_message', 's_dialect', 'databasechangelog', 'my_s_user']) expect(tableLink(table), table).toBeNull()
  })
})

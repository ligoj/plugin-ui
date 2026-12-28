/*
 * Clock and availability functions of the Metrics page.
 */
import { describe, it, expect, vi } from 'vitest'
import { availabilityRows, clockState, formatUptime, measureClock, periodDates, searchRows, stateOf } from '../systemMetrics.js'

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

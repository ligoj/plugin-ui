/*
 * Alerts of the Metrics page: what needs attention among the security score, the runtime, the nodes, the accounts, the
 * identity data, the clocks and the bench, the most urgent first, each with the page or the card to open.
 */
import { describe, it, expect } from 'vitest'
import { buildAlerts, countByLevel, filterAlerts } from '../metricsAlerts.js'
import en from '../i18n/en.js'
import fr from '../i18n/fr.js'

const NOW = new Date(2026, 11, 28, 15).getTime()
const HOUR = 3600000
const t = (key, params = {}) => (en[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => params[name])
const alerts = (sources) => buildAlerts(sources, { t, locale: 'en', now: NOW })
const only = (sources) => { const all = alerts(sources); expect(all).toHaveLength(1); return all[0] }
const users = (part) => ({ metrics: { users: { total: 10, active: 5, dormant: { count: 0, logins: [] }, never: { count: 0, logins: [] }, admins: 2, absentAdmins: { count: 0, logins: [] }, ...part }, database: {}, identity: { lastFullRead: NOW } } })
const down = (name, hours) => ({ id: `service:x:${name.toLowerCase()}`, name, up: false, since: NOW - hours * HOUR })

describe('buildAlerts', () => {
  it('has nothing to say without data, nor when all is well', () => {
    expect(alerts({})).toEqual([])
    expect(alerts({
      security: { uncapped: 90, checks: [{ id: 'mfa', status: 'pass', weight: 1 }, { id: 'admins', status: 'partial', weight: 1 }] },
      runtime: [{ name: 'disk.free', level: 'ok' }], health: 'UP', requests: { count: 1000, errors: 0 }, ...users({}),
      clock: { browser: { offset: 20, precision: 2 }, database: null }, nodes: [{ ...down('Jira', 1), up: true }], bench: [{ key: 'latency', verdict: 'good' }],
    })).toEqual([])
  })

  it('tells each failing check of the security score, the capping ones first', () => {
    const all = alerts({ security: { uncapped: 70, checks: [
      { id: 'admins', status: 'fail', weight: 1, total: 52, details: { admins: 52 } },
      { id: 'database-superuser', status: 'fail', weight: 2, details: {} },
      { id: 'master-weak', status: 'fail', weight: 3, cap: 30, details: {} },
    ] } })
    expect(all.map((a) => [a.id, a.level, a.area])).toEqual([
      ['security:master-weak', 'critical', 'security'], ['security:database-superuser', 'warning', 'security'], ['security:admins', 'warning', 'security'],
    ])
    expect(all[0]).toMatchObject({ title: en['system.security.check.master-weak'], tip: en['system.security.objective.master-weak'] })
    expect(all[0].link.to).toEqual({ path: '/system/information', query: { check: 'master-weak' } })
    expect(all[2].text).toBe(t('system.security.summary.admins', { admins: 52 }))
  })

  it('tells that the API is not healthy', () => {
    expect(only({ health: 'DOWN' })).toMatchObject({ id: 'health', level: 'critical', area: 'operation', text: t('system.metrics.alert.healthText', { status: 'DOWN' }) })
    expect(only({ health: 'OUT_OF_SERVICE' }).link.to).toEqual({ path: '/system/information/actuator/health' })
  })

  it('tells the runtime metrics over their limits', () => {
    const all = alerts({ runtime: [
      { name: 'system.cpu.usage', label: 'System CPU', level: 'warning', display: '93.0%', sub: 'of 12 CPUs', tip: 'Load', icon: 'mdi-cpu-64-bit' },
      { name: 'disk.free', label: 'Disk usage', level: 'critical', display: '97 GB', sub: '/ 100 GB', tip: 'Disk', icon: 'mdi-harddisk' },
      { name: 'jvm.memory.used', label: 'JVM memory', level: 'warning', display: '3 GB', sub: '/ 4 GB', tip: 'Memory', icon: 'mdi-memory', watched: '88% kept' },
    ] })
    expect(all.map((a) => [a.id, a.level, a.text])).toEqual([
      ['runtime:disk.free', 'critical', '97 GB / 100 GB'], ['runtime:system.cpu.usage', 'warning', '93.0% of 12 CPUs'], ['runtime:jvm.memory.used', 'warning', '88% kept'],
    ])
    expect(all[0].link.to).toEqual({ path: '/system/information/actuator/metrics', query: { q: 'disk.free' } })
  })

  it('tells the server errors from one request in a hundred', () => {
    expect(alerts({ requests: { count: 10000, errors: 99 } })).toEqual([])
    // Too few to conclude
    expect(alerts({ requests: { count: 20, errors: 2 } })).toEqual([])
    const errors = only({ requests: { count: 10000, errors: 150 } })
    expect(errors).toMatchObject({ id: 'requests', level: 'warning', text: t('system.metrics.alert.requestsText', { count: '150', share: '1.5%' }) })
    expect(errors.link.to).toEqual({ path: '/system/information/actuator/logfile' })
  })

  it('tells the nodes down, with a link to each one, a new outage being critical', () => {
    const one = only({ nodes: [down('Jira', 2), { ...down('Jenkins', 5), up: true }] })
    expect(one).toMatchObject({ id: 'nodes', level: 'critical', area: 'operation', target: 'nodes', title: t('system.metrics.alert.nodes', { count: 1 }), text: t('system.metrics.downSince', { span: '2h' }) })
    expect(one.items).toEqual([{ text: 'Jira', tip: t('system.metrics.downSince', { span: '2h' }), link: expect.objectContaining({ to: { path: '/system/node', query: { id: 'service:x:jira' } } }) }])
    const old = only({ nodes: [down('Jira', 30), down('Squash', 27 * 24)] })
    expect(old).toMatchObject({ level: 'warning', text: t('system.metrics.alert.nodesText', { span: '27d' }) })
    // The last one to fail first
    expect(old.items.map((i) => i.text)).toEqual(['Jira', 'Squash'])
  })

  it('tells the accounts to review', () => {
    const all = alerts(users({ dormant: { count: 73, logins: ['alice'] }, absentAdmins: { count: 2, logins: ['farid'] } }))
    expect(all.map((a) => [a.id, a.level, a.area, a.target])).toEqual([['absentAdmins', 'warning', 'security', 'users'], ['dormant', 'info', 'security', 'users']])
    expect(all[0].title).toBe(t('system.metrics.alert.absentAdmins', { count: 2 }))
  })

  it('tells an old identity read, not an unknown one', () => {
    const identity = (lastFullRead) => ({ metrics: { ...users({}).metrics, identity: { lastFullRead } } })
    expect(alerts(identity(null))).toEqual([])
    expect(alerts(identity(NOW - 47 * HOUR))).toEqual([])
    expect(only(identity(NOW - 72 * HOUR))).toMatchObject({ id: 'identity', level: 'warning', target: 'identity', text: t('system.metrics.alert.identityText', { age: '3 days ago' }) })
  })

  it('tells the parts which could not be read', () => {
    const unread = only({ metrics: { users: null, database: null, identity: { lastFullRead: NOW } } })
    expect(unread).toMatchObject({ id: 'unread', level: 'warning', text: `${en['system.metrics.users']}, ${en['system.metrics.database']}` })
  })

  it('tells the clocks which are late or ahead', () => {
    const all = alerts({ clock: { browser: { offset: 12000, precision: 2 }, database: { offset: -45000, precision: 2 } } })
    expect(all.map((a) => [a.id, a.level, a.area, a.text])).toEqual([
      ['clock:database', 'critical', 'operation', t('system.metrics.clock.behind', { span: '45s' })],
      ['clock:browser', 'warning', 'operation', t('system.metrics.clock.ahead', { span: '12s' })],
    ])
  })

  it('tells the slow parts of the path to the database', () => {
    const slow = only({ bench: [{ key: 'latency', verdict: 'slow', value: 240.4, unit: 'ms' }, { key: 'hop', verdict: 'check', value: 9, unit: 'ms' }, { key: 'database', verdict: 'slow', value: 18, unit: 'ms' }, { key: 'bandwidth', verdict: null }] })
    expect(slow).toMatchObject({ id: 'bench', level: 'warning', target: 'bench', text: `${en['system.bench.card.latency']} 240 ms, ${en['system.bench.card.database']} 18 ms` })
  })
})

describe('filters of the alerts', () => {
  const list = [{ level: 'critical', area: 'security' }, { level: 'warning', area: 'operation' }, { level: 'warning', area: 'security' }]
  it('keeps an area', () => {
    expect(filterAlerts(list, 'all')).toHaveLength(3)
    expect(filterAlerts(list, 'security')).toHaveLength(2)
    expect(filterAlerts(list, 'operation')).toEqual([list[1]])
  })
  it('counts each level', () => {
    expect(countByLevel(list)).toEqual({ critical: 1, warning: 2, info: 0 })
  })
})

it('has every text of the alerts in both languages', () => {
  const keys = Object.keys(en).filter((key) => key.startsWith('system.metrics.'))
  expect(keys.filter((key) => !fr[key])).toEqual([])
  expect(Object.keys(fr).filter((key) => key.startsWith('system.metrics.') && !en[key])).toEqual([])
})

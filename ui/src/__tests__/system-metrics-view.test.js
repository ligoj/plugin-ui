/*
 * Metrics page: rings and alerts, key metrics of the actuator followed live, path to the database, accounts, identity,
 * clocks, database, and availability of the nodes with its period, its search, its outages and its history.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { useAuthStore, useI18nStore } from '@ligoj/host'
import SystemMetricsView from '../views/SystemMetricsView.vue'
import enMessages from '../i18n/en.js'

const NOW = new Date(2026, 11, 28, 15).getTime()
const HOUR = 3600000
const DAY = 24 * HOUR
const METRICS = {
  users: { total: 12, active: 5, dormant: { count: 2, logins: ['carol', 'dave'] }, never: { count: 0, logins: [] }, admins: 32, absentAdmins: { count: 30, logins: ['admin01', 'admin02'] } },
  database: { product: 'PostgreSQL', version: '17.2', size: 10 * 1024 ** 3, tables: [
    { name: 'ligoj_prov_instance_price', size: 8 * 1024 ** 3, rows: 24000000 }, { name: 'ligoj_event', size: 1024 ** 3, rows: null }] },
  identity: { lastFullRead: NOW - 3 * HOUR, users: 10002, groups: 108 },
}
const history = (length, values) => Array.from({ length }, (_, i) => values[i] === undefined ? 1 : values[i])
const availability = (days) => ({
  start: new Date(2026, 11, 28 - days + 1).getTime(), end: NOW, days, step: days === 90 ? 1 : 5,
  nodes: [
    { id: 'service:build:jenkins:main', name: 'Jenkins main', tool: 'Jenkins', availability: { up: true, since: NOW - 3 * DAY, from: 0, uptime: 0.9985, incidents: 2, downtime: 9000, longest: 5400, history: history(days === 90 ? 90 : 73, [null, 0.75]) } },
    { id: 'service:bt:jira:prod', name: 'Jira', tool: 'Jira', availability: { up: false, since: NOW - 2 * HOUR, from: 0, uptime: 0.5, incidents: 1, downtime: 100, longest: 100, history: history(days === 90 ? 90 : 73, [0]) } },
  ],
})

const SCORE = { score: 45, uncapped: 70, grade: 'bad', uiFacts: true, checks: [
  { id: 'master-weak', category: 'secrets', status: 'fail', weight: 3, cap: 45, ratio: 0, details: {}, items: [], total: 0 },
  { id: 'database-superuser', category: 'transport', status: 'fail', weight: 2, ratio: 0, details: {}, items: [], total: 0 },
  { id: 'browser-https', category: 'transport', status: 'partial', weight: 3, ratio: 0.5, details: {}, items: [], total: 0 },
  { id: 'mfa', category: 'authentication', status: 'pass', weight: 3, ratio: 1, details: {}, items: [], total: 0 },
] }
const BENCH = { duration: 5, entries: 100, server: 6, database: 300, connection: 0.5, statements: 100, connections: 1, fromRequest: true }

let t
let answers
let mounted = []
const response = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, clone() { return response(body, status) }, json: async () => body, text: async () => JSON.stringify(body) })
const calls = (part) => globalThis.fetch.mock.calls.map(([url]) => String(url)).filter((url) => url.includes(part))

async function mountView(location = '/system/metrics') {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: { template: '<div />' } }] })
  await router.push(location)
  const w = mount(SystemMetricsView, { global: { plugins: [router], stubs: {
    LjPageHeader: true, NodeIcon: true, 'v-icon': true, 'v-chip': true, 'v-progress-circular': true, 'v-menu': { template: '<div class="menu"><slot name="activator" :props="{}" /><slot /></div>' },
    'v-tooltip': { props: ['modelValue', 'target'], emits: ['update:modelValue'], template: '<div class="tip" :data-open="modelValue" @close="$emit(\'update:modelValue\', false)"><slot /></div>' },
  } } })
  mounted.push(w)
  for (let i = 0; i < 12; i++) await flushPromises()
  return { w, router }
}
const card = (w, id) => w.find(`.card[data-id="${id}"]`)
const rows = (w) => w.findAll('.vtable tbody tr')
const alert = (w, id) => w.find(`.al[data-id="${id}"]`)
const href = (w) => w.attributes('href')
/** Without the text of their tooltip. */
const names = (w) => w.findAll('.nname').map((n) => [...n.element.childNodes].filter((c) => c.nodeType === Node.TEXT_NODE).map((c) => c.textContent).join(''))

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] })
  Element.prototype.scrollIntoView = vi.fn()
  // Less motion: the figures have their value at once
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  setActivePinia(createPinia())
  useI18nStore().merge(enMessages, 'en')
  t = useI18nStore().t
  useAuthStore().session = { userName: 'jdoe', roles: ['ADMIN'], apiAuthorizations: [{ pattern: '.*' }] }
  answers = {
    metrics: response(METRICS), clock: response({ received: NOW - 12000, sent: NOW - 12000, database: { offset: 40, precision: 2 } }),
    'process.uptime': response({ measurements: [{ statistic: 'VALUE', value: 90000 }] }),
    score: response(SCORE), health: response({ status: 'UP' }), bench: response(BENCH),
  }
  globalThis.fetch = vi.fn(async (input) => {
    const url = String(input)
    if (url.includes('security/score')) return answers.score
    if (url.includes('manage/health')) return answers.health
    if (url.includes('system/bench')) return answers.bench
    if (url.includes('manage/metrics/')) return answers[url.split('manage/metrics/')[1]] ?? response({}, 404)
    if (url.includes('metrics/clock')) return answers.clock
    if (url.includes('metrics/availability')) return answers.availability ?? response(availability(Number(new URL(url, 'http://x').searchParams.get('days'))))
    return answers.metrics
  })
})

afterEach(() => {
  mounted.forEach((w) => w.unmount())
  mounted = []
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('SystemMetricsView', () => {
  it('shows the key metrics of the actuator, and links to all of them', async () => {
    const { w, router } = await mountView()
    expect(w.findAll('.hl-card')).toHaveLength(1)
    expect(w.find('.hl-card').text()).toContain('1d 1h')
    await w.findAll('button').find((b) => b.text().includes(t('system.metrics.all'))).trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/system/information/actuator/metrics')
  })

  it('shows the activity of the accounts, with links to the listed users', async () => {
    const { w } = await mountView()
    const users = card(w, 'users')
    expect(users.find('[data-id="active"]').text()).toContain('5')
    const absent = users.find('[data-id="absentAdmins"]')
    expect(absent.text()).toContain('30')
    expect(absent.findAll('a').map((a) => a.attributes('href'))).toEqual(['/system/user?login=admin01', '/system/user?login=admin02'])
    expect(absent.text()).toContain(t('system.security.dialog.more', { count: 28 }))
    expect(users.find('[data-id="dormant"]').text()).not.toContain(t('system.security.dialog.more', { count: 0 }))
    // Nobody to list
    expect(users.find('[data-id="never"] a').exists()).toBe(false)
    expect(users.find('[data-id="never"] button').exists()).toBe(false)
  })

  it('shows the age of the last full identity read', async () => {
    const { w } = await mountView()
    expect(card(w, 'identity').find('[data-id="read"]').text()).toContain('3 hours ago')
    expect(card(w, 'identity').text()).toContain('10,002')
    expect(card(w, 'identity').find('.lj-status--ok').exists()).toBe(true)
  })

  it('warns about an old identity read, and says when it is unknown', async () => {
    answers.metrics = response({ ...METRICS, identity: { ...METRICS.identity, lastFullRead: NOW - 50 * HOUR } })
    expect(card((await mountView()).w, 'identity').find('.lj-status--warn').exists()).toBe(true)
    answers.metrics = response({ ...METRICS, identity: { lastFullRead: null, users: 0, groups: 0 } })
    const { w } = await mountView()
    expect(card(w, 'identity').find('[data-id="read"]').text()).toContain(t('system.metrics.unknown'))
    // Nobody to open
    expect(card(w, 'identity').find('a.big').exists()).toBe(false)
  })

  it('compares the clocks', async () => {
    const { w } = await mountView()
    expect(calls('metrics/clock')).toHaveLength(5)
    const database = card(w, 'clocks').find('[data-id="database"]')
    expect(database.text()).toContain(t('system.metrics.clock.inSync'))
    expect(database.text()).toContain('+40 ms')
    const browser = card(w, 'clocks').find('[data-id="browser"]')
    expect(browser.text()).toContain(t('system.metrics.clock.ahead', { span: '12s' }))
    expect(browser.find('.lj-status--warn').exists()).toBe(true)
  })

  it('shows the size of the database and of its largest tables', async () => {
    const { w } = await mountView()
    const database = card(w, 'database')
    expect(database.text()).toContain('PostgreSQL 17.2')
    expect(database.text()).toContain('10 GB')
    const tables = database.findAll('.tbl')
    expect(tables.map((r) => r.find('.tbl-name').text())).toEqual(['ligoj_prov_instance_price', 'ligoj_event'])
    expect(tables.map((r) => r.find('.tbl-bar i').attributes('style'))).toEqual(['width: 100%;', 'width: 12.5%;'])
    expect(tables[0].find('.tip').text()).toContain('24,000,000')
    expect(tables[0].find('.tip').text()).toContain('80%')
    expect(tables[1].find('.tip').text()).toContain('—')
  })

  it('says what could not be read, and still shows the rest', async () => {
    answers.metrics = response({ users: null, database: { product: 'H2', version: '2', size: null, tables: [] }, identity: null })
    answers.clock = response(null, 204)
    const { w } = await mountView()
    expect(card(w, 'users').text()).toContain(t('system.metrics.unavailable'))
    expect(card(w, 'identity').text()).toContain(t('system.metrics.unavailable'))
    expect(card(w, 'database').text()).toContain(t('system.metrics.noSize'))
    expect(card(w, 'clocks').findAll('.lj-status--idle')).toHaveLength(2)
    expect(rows(w)).toHaveLength(2)
  })

  it('shows an error when the API refuses', async () => {
    answers.metrics = response({}, 500)
    answers.availability = response({}, 500)
    const { w } = await mountView()
    expect(w.findAll('.errline')).toHaveLength(2)
  })
})

describe('availability of the nodes', () => {
  it('shows the worst node first, over 90 days in the time zone of the browser', async () => {
    const { w } = await mountView()
    expect(calls('availability')).toHaveLength(1)
    const url = new URL(calls('availability')[0], 'http://x')
    expect(url.searchParams.get('days')).toBe('90')
    expect(url.searchParams.get('zone')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(names(w)).toEqual(['Jira', 'Jenkins main'])
    const [jira, jenkins] = rows(w)
    expect(jira.text()).toContain('50.00%')
    // The status is under the name, and the availability comes first: visible on a phone
    expect(jira.findAll('td')[0].text()).toContain(t('system.metrics.downSince', { span: '2h' }))
    expect(jira.findAll('td')[0].text()).toContain('service:bt:jira:prod')
    expect(jira.findAll('td')[1].text()).toBe('50.00%')
    expect(jenkins.text()).toContain('99.85%')
    expect(jenkins.text()).toContain(t('system.metrics.upSince', { span: '3d' }))
    expect(jenkins.text()).toContain('1h 30m')
    expect(w.find('.av-sum').text()).toBe(t('system.metrics.nodesDown', { count: 2, down: 1 }))
  })

  it('heads the history with its first day', async () => {
    const { w } = await mountView()
    expect(w.findAll('.axis span').map((e) => e.text())).toEqual(['Sep 30, 2026', t('system.metrics.history'), t('system.metrics.today')])
  })

  it('draws one mark per period, the down share as a height', async () => {
    const { w } = await mountView()
    const marks = rows(w)[1].findAll('.strip i')
    expect(marks).toHaveLength(90)
    expect(marks.slice(0, 3).map((m) => m.classes()[0])).toEqual(['none', 'partial', 'up'])
    expect(marks[1].attributes('style')).toContain('--down: 25%')
    expect(rows(w)[0].findAll('.strip i')[0].classes()).toContain('down')
  })

  it('changes the period, in the URL too', async () => {
    const { w, router } = await mountView()
    await w.findAll('.av .seg button')[2].trigger('click')
    await flushPromises()
    expect(new URL(calls('availability')[1], 'http://x').searchParams.get('days')).toBe('365')
    expect(rows(w)[0].findAll('.strip i')).toHaveLength(73)
    expect(router.currentRoute.value.query).toEqual({ days: '365' })
  })

  it('opens with the period and the search of the URL', async () => {
    const { w } = await mountView('/system/metrics?days=365&q=jenk')
    expect(new URL(calls('availability')[0], 'http://x').searchParams.get('days')).toBe('365')
    expect(names(w)).toEqual(['Jenkins main'])
    expect(w.find('.av-sum').text()).toBe(t('system.metrics.nodesDown', { count: 1, down: 0 }))
  })

  it('ignores a period the page does not have', async () => {
    await mountView('/system/metrics?days=12')
    expect(new URL(calls('availability')[0], 'http://x').searchParams.get('days')).toBe('90')
  })

  it('searches the nodes', async () => {
    const { w } = await mountView()
    await w.find('.search input').setValue('jira')
    expect(names(w)).toEqual(['Jira'])
    await w.find('.search input').setValue('nothing')
    expect(w.find('.vtable').text()).toContain(t('system.metrics.noMatch'))
  })

  it('details a period on hover', async () => {
    const { w } = await mountView()
    const strip = rows(w)[1].find('.strip')
    strip.element.getBoundingClientRect = () => ({ left: 100, width: 900 })
    await strip.trigger('pointermove', { clientX: 115 })
    const tip = w.find('.tip[data-open="true"]')
    expect(tip.text()).toContain('Oct 1, 2026')
    expect(tip.text()).toContain('75.00%')
    await strip.trigger('pointermove', { clientX: 101 })
    expect(w.find('.tip[data-open="true"]').text()).toContain(t('system.metrics.noStatus'))
    await strip.trigger('pointerleave')
    expect(w.find('.tip[data-open="true"]').exists()).toBe(false)
  })

  it('details a period with the keyboard', async () => {
    const { w } = await mountView()
    const strip = rows(w)[1].find('.strip')
    expect(strip.attributes()).toMatchObject({ role: 'slider', tabindex: '0', 'aria-label': 'Jenkins main', 'aria-readonly': 'true' })
    await strip.trigger('focus')
    expect(strip.attributes('aria-valuetext')).toContain('Dec 28, 2026')
    await strip.trigger('keydown', { key: 'Home' })
    await strip.trigger('keydown', { key: 'ArrowLeft' })
    await strip.trigger('keydown', { key: 'ArrowRight' })
    expect(strip.attributes('aria-valuenow')).toBe('1')
    expect(strip.attributes('aria-valuetext')).toContain('75.00%')
    await strip.trigger('keydown', { key: 'End' })
    expect(strip.attributes('aria-valuenow')).toBe('89')
    await strip.trigger('blur')
    expect(w.find('.tip[data-open="true"]').exists()).toBe(false)
  })
})

describe('rings', () => {
  const ring = (w, id) => w.find(`.ov[data-id="${id}"]`)

  it('shows the security score, and opens it', async () => {
    const { w } = await mountView()
    expect(ring(w, 'security').text()).toContain('45')
    expect(ring(w, 'security').text()).toContain(t('system.security.grade.bad'))
    expect(href(ring(w, 'security'))).toBe('/system/information')
    expect(ring(w, 'security').find('[role="meter"]').attributes('aria-valuenow')).toBe('45')
    expect(ring(w, 'security').find('.tip').text()).toContain(t('system.metrics.ring.securityTip', { fail: 2, partial: 1, pass: 1 }).split('\n')[0])
  })

  it('shows the nodes up and the good measures, and moves to them', async () => {
    const { w } = await mountView()
    expect(ring(w, 'nodes').text()).toContain('1/2')
    await ring(w, 'nodes').trigger('click')
    expect(Element.prototype.scrollIntoView.mock.contexts[0].dataset.id).toBe('nodes')
    expect(w.find('[data-id="nodes"].flash').exists()).toBe(true)
    // Latency, database and connection: this UI does not tell its own time, and the bandwidth is not measured
    expect(ring(w, 'bench').text()).toContain('2/3')
    expect(ring(w, 'bench').text()).toContain(t('system.metrics.ring.check', { count: 1 }))
  })

  it('does not ask for the score without its authorization', async () => {
    useAuthStore().session = { userName: 'jdoe', roles: ['OPS'], apiAuthorizations: [{ pattern: 'system/metrics.*' }] }
    const { w } = await mountView()
    expect(calls('security/score')).toHaveLength(0)
    expect(ring(w, 'security').exists()).toBe(false)
  })

  it('hides the score an older API does not have', async () => {
    answers.score = response({}, 404)
    const { w } = await mountView()
    expect(ring(w, 'security').exists()).toBe(false)
    expect(w.find('.al').exists()).toBe(true)
  })
})

describe('alerts', () => {
  it('lists what needs attention, the most urgent first, with the page to open', async () => {
    const { w } = await mountView()
    expect(w.findAll('.al').slice(0, 2).map((a) => a.attributes('data-id'))).toEqual(['nodes', 'security:master-weak'])
    expect(alert(w, 'security:master-weak').classes()).toContain('critical')
    expect(href(alert(w, 'security:master-weak').find('.al-main'))).toBe('/system/information?check=master-weak')
    expect(alert(w, 'security:master-weak').find('.tip').text()).toContain(enMessages['system.security.objective.master-weak'])
    // A node down has its own link, the alert moves to the table
    expect(alert(w, 'nodes').findAll('.al-items a').map(href)).toEqual(['/system/node?id=service:bt:jira:prod'])
    await alert(w, 'nodes').find('.al-main').trigger('click')
    expect(Element.prototype.scrollIntoView.mock.contexts[0].dataset.id).toBe('nodes')
  })

  it('counts the levels, and filters by area', async () => {
    const { w } = await mountView()
    expect(w.find('.al-count.critical').text()).toContain('2')
    const security = w.findAll('.alerts .seg button').find((b) => b.text().startsWith(t('system.metrics.area.security')))
    await security.trigger('click')
    expect(alert(w, 'nodes').exists()).toBe(false)
    expect(alert(w, 'security:database-superuser').exists()).toBe(true)
  })

  it('shows the first ones, then all of them', async () => {
    const { w } = await mountView()
    expect(w.findAll('.al')).toHaveLength(5)
    await w.find('.al-more').trigger('click')
    expect(w.findAll('.al').length).toBeGreaterThan(5)
    expect(w.find('.al-more').text()).toBe(t('system.metrics.showLess'))
  })

  it('reads the health of an API which is not healthy', async () => {
    answers.health = response({ status: 'DOWN' }, 503)
    const { w } = await mountView()
    expect(href(alert(w, 'health').find('.al-main'))).toBe('/system/information/actuator/health')
  })

  it('reads the server errors', async () => {
    const count = (value) => response({ measurements: [{ statistic: 'COUNT', value }] })
    answers['http.server.requests'] = count(1000)
    answers['http.server.requests?tag=outcome:SERVER_ERROR'] = count(40)
    const { w } = await mountView()
    await w.find('.al-more').trigger('click')
    expect(alert(w, 'requests').text()).toContain('4.0%')
  })

  it('says when nothing needs attention', async () => {
    answers.score = response({ ...SCORE, checks: [] })
    answers.metrics = response({ ...METRICS, users: { ...METRICS.users, dormant: { count: 0, logins: [] }, absentAdmins: { count: 0, logins: [] } } })
    answers.clock = response({ received: NOW, sent: NOW, database: { offset: 1, precision: 1 } })
    answers.bench = response({ ...BENCH, database: 1 })
    answers.availability = response({ ...availability(90), nodes: [availability(90).nodes[0]] })
    const { w } = await mountView()
    expect(w.findAll('.al')).toHaveLength(0)
    expect(w.find('.al-none').text()).toContain(t('system.metrics.noAlert'))
  })

  it('has no link to a page the user may not open', async () => {
    useAuthStore().session = { userName: 'jdoe', roles: ['OPS'], apiAuthorizations: [{ pattern: 'system/metrics.*' }] }
    const { w } = await mountView()
    expect(alert(w, 'nodes').find('.al-items').text()).toContain('Jira')
    expect(alert(w, 'nodes').find('.al-items a').exists()).toBe(false)
    expect(w.find('a.nname').exists()).toBe(false)
  })
})

describe('live runtime', () => {
  const memory = (value) => response({ measurements: [{ statistic: 'VALUE', value }] })
  const live = (w) => w.find('.live-btn')
  async function wait(seconds) {
    vi.advanceTimersByTime(seconds * 1000)
    await flushPromises(); await flushPromises()
  }

  it('opens the metric of a card', async () => {
    const { w } = await mountView()
    expect(href(w.find('.hl-card'))).toBe('/system/information/actuator/metrics?q=process.uptime')
  })

  it('draws the trend of the values read while live', async () => {
    answers['jvm.memory.used'] = memory(1024 ** 3)
    const { w } = await mountView()
    const card = () => w.findAll('.hl-card').find((c) => c.text().includes(t('system.metrics.hlMemory')))
    expect(card().find('.trend').exists()).toBe(false)
    answers['jvm.memory.used'] = memory(2 * 1024 ** 3)
    await wait(10)
    expect(card().find('.trend').exists()).toBe(true)
    expect(card().find('.tip').text()).toContain(t('system.metrics.trend', { span: '10s', min: '1 GB', max: '2 GB' }))
    // An uptime only grows
    expect(w.findAll('.hl-card').find((c) => c.text().includes(t('system.metrics.hlUptime'))).find('.trend').exists()).toBe(false)
  })

  it('pauses on demand, and by itself after 5 minutes', async () => {
    const { w } = await mountView()
    const read = () => calls('manage/metrics/process.uptime').length
    expect(live(w).text()).toContain(t('system.metrics.live'))
    await live(w).trigger('click')
    expect(live(w).text()).toContain(t('system.metrics.paused'))
    const before = read()
    await wait(60)
    expect(read()).toBe(before)
    await live(w).trigger('click')
    await wait(600)
    expect(live(w).text()).toContain(t('system.metrics.paused'))
    expect(read() - before).toBe(30)
  })

  it('does not read while the page is hidden', async () => {
    await mountView()
    const before = calls('manage/metrics/process.uptime').length
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await wait(30)
    expect(calls('manage/metrics/process.uptime')).toHaveLength(before)
    hidden.mockRestore()
  })
})

describe('path to the database', () => {
  const leg = (w, id) => w.find(`.leg[data-id="${id}"]`)

  it('measures the path when the page opens, after the clocks, without any write nor download', async () => {
    const { w } = await mountView()
    expect(calls('system/bench').map((url) => url.split('/bench/')[1].split(/[?&]/)[0])).toEqual(['ping', 'ping', 'ping', 'ping', 'ping/database'])
    expect(w.findAll('.stn').map((s) => s.attributes('data-id'))).toEqual(['browser', 'ui', 'api', 'database'])
    // 300 ms of database for 100 queries
    expect(leg(w, 'database').find('.leg-val').text()).toContain('3')
    expect(leg(w, 'database').classes()).toContain('check')
    expect(href(leg(w, 'database'))).toBe('/system/bench')
    expect(w.find('.extra[data-id="bandwidth"]').text()).toContain(t('system.bench.notMeasured'))
  })

  it('measures the bandwidth on demand', async () => {
    const { w } = await mountView()
    answers.bench = { ...response(BENCH), arrayBuffer: async () => new ArrayBuffer(1048576) }
    await w.find('.bench-run').trigger('click')
    for (let i = 0; i < 12; i++) await flushPromises()
    expect(calls('bench/download')).toHaveLength(1)
    expect(calls('bench/prepare')).toHaveLength(0)
  })

  it('says that an older API has nothing to measure, and names a failure', async () => {
    answers.bench = response({}, 404)
    expect((await mountView()).w.find('.bench-path').text()).toContain(t('system.metrics.benchOld'))
    answers.bench = response({}, 500)
    expect((await mountView()).w.find('.bench-path .errline').text()).toContain('HTTP 500')
  })

  it('opens the parts of the path', async () => {
    const { w } = await mountView()
    expect(href(w.find('.stn[data-id="api"]'))).toBe('/system/information/actuator/health')
    await w.find('.stn[data-id="database"]').trigger('click')
    expect(Element.prototype.scrollIntoView.mock.contexts[0].dataset.id).toBe('database')
  })
})

describe('resources of the cards', () => {
  it('splits the accounts by last use', async () => {
    const { w } = await mountView()
    // 12 accounts: 5 active, 2 dormant, none unused, so 5 occasional ones. An empty part draws nothing.
    expect(card(w, 'users').findAll('.split i').map((i) => [i.classes()[0], i.attributes('style')])).toEqual([
      ['active', 'flex-grow: 5;'], ['occasional', 'flex-grow: 5;'], ['dormant', 'flex-grow: 2;']])
    expect(card(w, 'users').find('[data-id="occasional"]').text()).toContain('5')
    expect(href(card(w, 'users').find('[data-id="active"] a'))).toBe('/system/user')
    expect(href(card(w, 'users').find('[data-id="admins"] a'))).toBe('/system/information?check=admins')
  })

  it('opens the identity lists', async () => {
    const { w } = await mountView()
    expect(card(w, 'identity').findAll('.big').map(href)).toEqual(['/id/user', '/id/group'])
  })

  it('places the clocks on their scale', async () => {
    const { w } = await mountView()
    const left = (id) => Number(card(w, 'clocks').find(`[data-id="${id}"] .dot`).attributes('style').match(/left: ([\d.]+)%/)[1])
    expect(left('database')).toBeCloseTo(52.9, 0)
    expect(left('browser')).toBeGreaterThan(84)
  })

  it('opens the page of a table', async () => {
    answers.metrics = response({ ...METRICS, database: { ...METRICS.database, tables: [{ name: 'ligoj_event', size: 10, rows: 1 }, { name: 'ligoj_message', size: 5, rows: 1 }] } })
    const { w } = await mountView()
    const [event, message] = card(w, 'database').findAll('.tbl')
    expect(href(event)).toBe('/system/node')
    expect(message.element.tagName).toBe('SPAN')
  })
})

describe('outages by period', () => {
  async function pointAt(w, index) {
    const chart = w.find('.outages')
    chart.element.getBoundingClientRect = () => ({ left: 0, width: 900 })
    await chart.trigger('pointermove', { clientX: index * 10 + 5 })
    return chart
  }

  it('draws one bar per period, by its number of nodes', async () => {
    const { w } = await mountView()
    const bars = w.findAll('.outages i')
    expect(bars).toHaveLength(90)
    expect(bars.slice(0, 3).map((b) => b.attributes('style'))).toEqual(['height: 100%;', 'height: 100%;', undefined])
  })

  it('names the nodes of a period', async () => {
    const { w } = await mountView()
    await pointAt(w, 1)
    const tip = w.find('.tip[data-open="true"]').text()
    expect(tip).toContain('Oct 1, 2026')
    expect(tip).toContain('Jenkins main: 75.00%')
    await pointAt(w, 5)
    expect(w.find('.tip[data-open="true"]').text()).toContain(t('system.metrics.noOutage'))
  })

  it('lists the nodes of a clicked period, and all of them again', async () => {
    const { w } = await mountView()
    const chart = await pointAt(w, 1)
    await chart.trigger('click', { clientX: 15 })
    expect(names(w)).toEqual(['Jenkins main'])
    expect(w.find('.period-chip').text()).toContain('Oct 1, 2026')
    await w.find('.period-chip').trigger('click')
    expect(names(w)).toEqual(['Jira', 'Jenkins main'])
    await chart.trigger('click', { clientX: 15 })
    await chart.trigger('click', { clientX: 15 })
    expect(names(w)).toHaveLength(2)
    // Nothing to list
    await chart.trigger('click', { clientX: 55 })
    expect(names(w)).toHaveLength(2)
  })

  it('details the next period after a click, which closes the tooltip', async () => {
    const { w } = await mountView()
    await pointAt(w, 1)
    await w.find('.tip[data-open="true"]').trigger('close')
    expect(w.find('.tip[data-open="true"]').exists()).toBe(false)
    await pointAt(w, 0)
    expect(w.find('.tip[data-open="true"]').text()).toContain('Jira: 0%')
  })

  it('is used with the keyboard', async () => {
    const { w } = await mountView()
    const chart = w.find('.outages')
    await chart.trigger('focus')
    await chart.trigger('keydown', { key: 'Home' })
    await chart.trigger('keydown', { key: 'Enter' })
    expect(names(w)).toEqual(['Jira'])
    expect(chart.attributes('aria-valuetext')).toContain('Sep 30, 2026')
  })

  it('forgets the chosen period when the days change', async () => {
    const { w } = await mountView()
    await (await pointAt(w, 1)).trigger('click', { clientX: 15 })
    expect(w.find('.period-chip').exists()).toBe(true)
    await w.findAll('.av .seg button')[2].trigger('click')
    await flushPromises()
    expect(w.find('.period-chip').exists()).toBe(false)
    expect(names(w)).toHaveLength(2)
  })

  it('opens the page of a node', async () => {
    const { w } = await mountView()
    expect(w.findAll('a.nname').map(href)).toEqual(['/system/node?id=service:bt:jira:prod', '/system/node?id=service:build:jenkins:main'])
    expect(w.find('a.nname .tip').text()).toContain('service:bt:jira:prod')
  })
})

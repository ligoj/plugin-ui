/*
 * Metrics page: key metrics of the actuator with a link to all of them, accounts, identity, clocks, database, and
 * availability of the nodes with its period, its search and its history.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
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

let t
let answers
const response = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, clone() { return response(body, status) }, json: async () => body, text: async () => JSON.stringify(body) })
const calls = (part) => globalThis.fetch.mock.calls.map(([url]) => String(url)).filter((url) => url.includes(part))

async function mountView(location = '/system/metrics') {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: { template: '<div />' } }] })
  await router.push(location)
  const w = mount(SystemMetricsView, { global: { plugins: [router], stubs: {
    LjPageHeader: true, NodeIcon: true, 'v-icon': true, 'v-chip': true, 'v-menu': { template: '<div class="menu"><slot name="activator" :props="{}" /><slot /></div>' },
    'v-tooltip': { props: ['modelValue', 'target'], template: '<div class="tip" :data-open="modelValue"><slot /></div>' },
  } } })
  await flushPromises(); await flushPromises()
  return { w, router }
}
const card = (w, id) => w.find(`.card[data-id="${id}"]`)
const rows = (w) => w.findAll('.vtable tbody tr')
/** Without the text of their tooltip. */
const names = (w) => w.findAll('.nname').map((n) => n.element.firstChild.textContent)

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  setActivePinia(createPinia())
  useI18nStore().merge(enMessages, 'en')
  t = useI18nStore().t
  useAuthStore().session = { userName: 'jdoe', roles: ['ADMIN'], apiAuthorizations: [{ pattern: '.*' }] }
  answers = {
    metrics: response(METRICS), clock: response({ received: NOW - 12000, sent: NOW - 12000, database: { offset: 40, precision: 2 } }),
    'process.uptime': response({ measurements: [{ statistic: 'VALUE', value: 90000 }] }),
  }
  globalThis.fetch = vi.fn(async (input) => {
    const url = String(input)
    if (url.includes('manage/metrics/')) return answers[url.split('manage/metrics/')[1]] ?? response({}, 404)
    if (url.includes('metrics/clock')) return answers.clock
    if (url.includes('metrics/availability')) return answers.availability ?? response(availability(Number(new URL(url, 'http://x').searchParams.get('days'))))
    return answers.metrics
  })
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
    await w.findAll('.seg button')[2].trigger('click')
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

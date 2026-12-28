/*
 * Information page: the memory and the CPU load in the header of the System card, one card for the date and the time
 * zones, and the time zone edition.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { useAuthStore, useI18nStore } from '@ligoj/host'
import SystemInfoView from '../views/SystemInfoView.vue'
import enMessages from '../i18n/en.js'

const MB = 1024 * 1024
const DATE = Date.UTC(2026, 11, 28, 16, 6, 40)
const SYSTEM = {
  memory: { totalMemory: 1000 * MB, freeMemory: 200 * MB, maxMemory: 1000 * MB }, cpu: { total: 12 },
  date: { date: DATE, timeZone: 'Europe/Paris', defaultTimeZone: 'UTC', originalDefaultTimeZone: 'Asia/Tokyo' },
}

let t
let system
let load
const response = (body, status = 200, type = 'application/json') => ({ ok: status < 400, status, headers: { get: (name) => (/content-type/i.test(name) ? type : null) }, clone() { return response(body, status, type) }, json: async () => body, text: async () => JSON.stringify(body) })
/** The actuator has its own content type. */
const metric = (body, status) => response(body, status, 'application/vnd.spring-boot.actuator.v3+json')
const calls = (part, method) => globalThis.fetch.mock.calls.filter(([url, init]) => String(url).includes(part) && (init?.method ?? 'GET') === method)

async function mountView() {
  const w = mount(SystemInfoView, { global: { stubs: {
    LjPageHeader: true, LjButton: true, SecurityScoreCard: true, 'v-icon': true, 'v-tooltip': { template: '<div class="tip"><slot /></div>' },
  } } })
  await flushPromises()
  return w
}

beforeEach(() => {
  setActivePinia(createPinia())
  useI18nStore().merge(enMessages, 'en')
  t = useI18nStore().t
  useAuthStore().session = { userName: 'jdoe', roles: ['ADMIN'], apiAuthorizations: [{ pattern: '.*' }],
    applicationSettings: { buildVersion: '1.2.3', buildNumber: 'abcdef', buildTimestamp: String(DATE) } }
  system = structuredClone(SYSTEM)
  load = metric({ measurements: [{ statistic: 'VALUE', value: 0.234 }] })
  globalThis.fetch = vi.fn(async (url, init) => {
    if (String(url).includes('metrics/system.cpu.usage')) return load
    if (init?.method === 'PUT') { system.date.timeZone = 'GMT'; return response(null, 204) }
    return response(system)
  })
})

describe('SystemInfoView', () => {
  it('shows the memory in the header of the System card', async () => {
    const w = await mountView()
    const memory = w.find('.hero .card-head .meter[data-id="memory"]')
    expect(memory.text()).toContain('800 MB / 1000 MB')
    expect(memory.text()).toContain('80%')
    expect(memory.classes()).toContain('warn')
    expect(memory.find('.used').attributes('style')).toContain('width: 80%')
    expect(memory.find('.committed').attributes('style')).toContain('width: 20%')
    expect(memory.attributes()).toMatchObject({ role: 'meter', 'aria-valuenow': '80', 'aria-label': t('system.info.memory') })
    expect(memory.find('.tip').text()).toContain('200 MB (20%)')
    // Nothing else in this card
    expect(w.find('.hero .card-body').exists()).toBe(false)
  })

  it('shows the CPU load, and the number of processors as such', async () => {
    const w = await mountView()
    const cpu = w.find('.meter[data-id="cpu"]')
    expect(cpu.text()).toContain(t('system.info.processors', { count: 12 }))
    expect(cpu.text()).toContain('23.4%')
    expect(cpu.find('.used').attributes('style')).toContain('width: 23.4%')
    expect(cpu.classes()).not.toContain('warn')
  })

  it('shows the number of processors alone when the load is not available', async () => {
    for (const answer of [metric({}, 403), metric({ measurements: [] })]) {
      load = answer
      const w = await mountView()
      const cpu = w.find('.meter[data-id="cpu"]')
      expect(cpu.text()).toContain(t('system.info.processors', { count: 12 }))
      expect(cpu.find('.meter-bar').exists()).toBe(false)
      expect(cpu.attributes('role')).toBeUndefined()
      expect(w.find('.errline').exists()).toBe(false)
    }
  })

  it('gathers the date, its timestamp and the time zones in one card', async () => {
    const w = await mountView()
    expect(w.findAll('.card h3').map((h) => h.text())).toEqual(['system', 'dateTime', 'session', 'build'].map((k) => t(`system.info.${k}`)))
    const card = w.find('.card.date')
    // In the time zone of the application: one hour after UTC
    expect(card.text()).toContain('2026-12-28 17:06:40')
    expect(card.text()).toContain(String(DATE))
    expect(card.find('.tip').text()).toContain('2026-12-28T16:06:40.000Z')
    expect(card.findAll('input').map((i) => i.element.value)).toEqual(['Europe/Paris', 'UTC'])
    expect(card.text()).toContain('Asia/Tokyo')
  })

  it('falls back to UTC for a time zone unknown by the browser', async () => {
    system.date.timeZone = 'Not/AZone'
    expect((await mountView()).find('.card.date').text()).toContain('2026-12-28 16:06:40')
  })

  it('saves a changed time zone once, then shows the one the server applied', async () => {
    const w = await mountView()
    const [application, other] = w.findAll('.card.date input')
    await application.trigger('blur')
    expect(calls('timezone', 'PUT')).toHaveLength(0)
    await application.setValue('Not/AZone')
    // Another field being typed is kept
    await other.setValue('Asia')
    await application.trigger('keyup.enter')
    await flushPromises()
    await application.trigger('blur')
    await flushPromises()
    expect(calls('timezone/application', 'PUT')).toHaveLength(1)
    expect(application.element.value).toBe('GMT')
    expect(other.element.value).toBe('Asia')
    expect(w.find('.card.date').text()).toContain('2026-12-28 16:06:40')
  })

  it('shows the build date and its timestamp in one row, and the bug report in the header of the card', async () => {
    const w = await mountView()
    const card = w.find('.card.build')
    expect(card.findAll('.frow').map((r) => r.find('.fk').text())).toEqual(['buildVersion', 'buildNumber', 'buildDate'].map((k) => t(`system.info.${k}`)))
    expect(card.findAll('.frow')[2].text()).toContain('2026-12-28 17:06:40')
    expect(card.findAll('.frow')[2].text()).toContain(String(DATE))
    expect(card.find('.card-head .bug-link').exists()).toBe(true)
  })
})

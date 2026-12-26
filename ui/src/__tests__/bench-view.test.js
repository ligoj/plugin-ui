/*
 * Bench page: eight steps split into layers, diagnosis cards, graceful display on an older server, mid-run failure,
 * entry count cap, single run at a time, report copy without the clipboard API.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { useI18nStore } from '@ligoj/host'
import SystemBenchView from '../views/SystemBenchView.vue'
import enMessages from '../i18n/en.js'

const RESULT = { duration: 5, entries: 10, server: 6, database: 3, connection: 0.5, statements: 10, connections: 1, fromRequest: true }
const OLD_RESULT = { duration: 12, entries: 10 }

const response = (body, { status = 200, timing = 'proxy;dur=8' } = {}) => ({
  ok: status < 400, status,
  headers: { get: (name) => (name.toLowerCase() === 'server-timing' ? timing : null) },
  json: async () => body, text: async () => JSON.stringify(body), arrayBuffer: async () => new ArrayBuffer(1024),
})

// [path fragment, step key], the most specific first
const PATHS = [['bench/ping/database', 'db-ping'], ['bench/ping', 'ping'], ['bench/prepare', 'insert'], ['bench/read/all', 'select-all'],
  ['bench/read', 'select'], ['bench/update', 'update'], ['bench/delete', 'delete'], ['bench/download', 'download']]
const stepOf = (url) => PATHS.find(([fragment]) => String(url).includes(fragment))?.[1]
const called = (key) => globalThis.fetch.mock.calls.filter(([url]) => stepOf(url) === key)

const stubs = {
  LjPageHeader: { template: '<div class="hdr"><slot name="actions" /></div>' },
  LjButton: {
    props: ['loading', 'disabled', 'icon', 'variant'], emits: ['click'],
    template: '<button class="ljbtn" :data-loading="String(!!loading)" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  LjSegmented: { props: ['modelValue', 'options'], template: '<div class="seg" />' },
  'v-tooltip': true, 'v-icon': true,
}

let t
async function mountView() {
  const w = mount(SystemBenchView, { global: { stubs } })
  await flushPromises()
  return w
}
async function run(w) {
  await w.find('.run-btn').trigger('click')
  await flushPromises()
}
function serve(handler) {
  globalThis.fetch = vi.fn((url, init) => Promise.resolve(handler(stepOf(url), url, init)))
}

beforeEach(() => {
  setActivePinia(createPinia())
  useI18nStore().merge(enMessages, 'en')
  t = useI18nStore().t
  // Deterministic resource timing entry for the last fetched URL
  vi.stubGlobal('PerformanceObserver', class {
    observe() { /* entries come from takeRecords */ }
    disconnect() { /* nothing to release */ }
    takeRecords() {
      const url = globalThis.fetch.mock.calls.at(-1)[0]
      return [{ name: new URL(url, location.href).href, startTime: 0, domainLookupStart: 0, connectEnd: 0, responseStart: 20,
        responseEnd: 30, duration: 30, encodedBodySize: stepOf(url) === 'download' ? 1048576 : 200 }]
    }
  })
})
afterEach(() => { vi.unstubAllGlobals() })

describe('bench page', () => {
  it('runsEightSteps', async () => {
    serve((key) => response(key === 'download' ? null : RESULT))
    const w = await mountView()
    await run(w)
    const rows = w.findAll('.step')
    expect(rows.map((r) => r.find('.st-name').text())).toEqual(
      ['ping', 'db-ping', 'insert', 'select', 'select-all', 'update', 'delete', 'download'].map((k) => t(`system.bench.step.${k}`)))
    expect(rows.every((r) => r.classes('done'))).toBe(true)
    const cards = w.findAll('.card')
    expect(cards).toHaveLength(5)
    expect(cards.every((c) => ['good', 'check', 'slow'].some((v) => c.classes(v)))).toBe(true)
    expect(w.find('.total-badge').exists()).toBe(true)
  })

  it('olderServer', async () => {
    serve((key) => (['ping', 'db-ping', 'download'].includes(key) ? response(null, { status: 404, timing: null }) : response(OLD_RESULT, { timing: null })))
    const w = await mountView()
    await run(w)
    expect(w.findAll('.step.na').map((r) => r.find('.st-name').text())).toEqual(
      ['ping', 'db-ping', 'download'].map((k) => t(`system.bench.step.${k}`)))
    expect(called('delete')).toHaveLength(1)
    expect(w.findAll('.card.unmeasured')).toHaveLength(5)
    expect(w.text()).toContain(t('system.bench.note.flat'))
    expect(w.text()).toContain(t('system.bench.note.hopMerged'))
  })

  it('midRunFailure', async () => {
    serve((key) => (key === 'update' ? response(null, { status: 500 }) : response(key === 'download' ? null : RESULT)))
    const w = await mountView()
    await run(w)
    expect(w.find('.errline').text()).toContain('UPDATE')
    expect(called('delete')).toHaveLength(0)
    expect(called('download')).toHaveLength(0)
    expect(w.find('.run-btn').attributes('data-loading')).toBe('false')
    expect(w.findAll('.step.running')).toHaveLength(0)
  })

  it('capsEntries', async () => {
    serve((key) => response(key === 'download' ? null : RESULT))
    const w = await mountView()
    await w.find('.numfield input').setValue('50000')
    await run(w)
    expect(called('insert')[0][1].body.get('nb')).toBe('10000')
    await w.find('.numfield input').setValue('0')
    await run(w)
    expect(called('insert')[1][1].body.get('nb')).toBe('1')
  })

  it('runDisabledWhileRunning', async () => {
    let release
    // Only the first request (the ping warm-up) is held
    serve((key) => (key === 'ping' && !release ? new Promise((resolve) => { release = () => resolve(response(RESULT)) }) : response(key === 'download' ? null : RESULT)))
    const w = await mountView()
    await run(w)
    expect(w.find('.run-btn').attributes('disabled')).toBeDefined()
    await w.find('.run-btn').trigger('click')
    await flushPromises()
    expect(called('ping')).toHaveLength(1)
    release()
    await flushPromises()
    expect(w.find('.run-btn').attributes('disabled')).toBeUndefined()
  })

  it('downloadAcceptsBinary', async () => {
    serve((key) => response(key === 'download' ? null : RESULT))
    const w = await mountView()
    await run(w)
    const [url, init] = called('download')[0]
    expect(init.headers?.Accept ?? '*/*').not.toContain('application/json')
    expect(url).toContain('size=4194304') // default 4 MiB: 1 MiB stays in TCP slow start on high-latency links
  })

  it('pingWarmsUpAndKeepsFastest', async () => {
    serve((key) => response(key === 'download' ? null : RESULT))
    const durations = [90, 50, 20, 40] // warm-up, then three samples
    let ping = 0
    vi.stubGlobal('PerformanceObserver', class {
      observe() { /* entries come from takeRecords */ }
      disconnect() { /* nothing to release */ }
      takeRecords() {
        const url = globalThis.fetch.mock.calls.at(-1)[0]
        const duration = stepOf(url) === 'ping' ? durations[ping++] : 30
        return [{ name: new URL(url, location.href).href, startTime: 0, domainLookupStart: 0, connectEnd: 0, responseStart: duration - 10,
          responseEnd: duration, duration, encodedBodySize: 200 }]
      }
    })
    const w = await mountView()
    await run(w)
    expect(called('ping')).toHaveLength(4)
    expect(w.findAll('.step')[0].find('.st-dur').text()).toContain('20.0')
  })

  it('cardsPendingWhileRunning', async () => {
    let release
    serve((key) => (key === 'download'
      ? new Promise((resolve) => { release = () => resolve(response(null)) })
      : response(RESULT)))
    const w = await mountView()
    await run(w)
    const bandwidth = () => w.findAll('.card')[1]
    expect(bandwidth().classes('pending')).toBe(true)
    expect(bandwidth().text()).toContain(t('system.bench.pending'))
    expect(w.findAll('.card')[0].classes('pending')).toBe(false) // the API ping is done
    release()
    await flushPromises()
    expect(bandwidth().classes('pending')).toBe(false)
    expect(['good', 'check', 'slow'].some((v) => bandwidth().classes(v))).toBe(true)
  })

  it('copyWithoutClipboard', async () => {
    serve((key) => response(key === 'download' ? null : RESULT))
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    document.execCommand = vi.fn(() => true)
    const w = await mountView()
    await run(w)
    await w.find('.copy-btn').trigger('click')
    await flushPromises()
    expect(document.execCommand).toHaveBeenCalledWith('copy')
    expect(w.find('.copy-btn').text()).toContain(t('system.bench.copied'))
  })
})

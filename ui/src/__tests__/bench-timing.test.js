/*
 * Bench timing: split of each step into layers (network, UI → API hop, API, connection, database), diagnosis cards
 * with indicative verdicts, the support report, and the timed fetch reading the browser and proxy timings.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { THRESHOLDS, parseServerTiming, splitLayers, verdict, diagnose, formatReport, timedFetch } from '../benchTiming.js'

const LABELS = {
  'system.bench.report.title': 'Ligoj bench report',
  'system.bench.report.date': 'Date',
  'system.bench.report.browser': 'Browser',
  'system.bench.report.cards': 'Diagnosis',
  'system.bench.report.steps': 'Steps',
  'system.bench.card.latency': 'User latency',
  'system.bench.card.bandwidth': 'Bandwidth',
  'system.bench.card.hop': 'UI → API hop',
  'system.bench.card.database': 'Database',
  'system.bench.card.connection': 'Connection',
  'system.bench.verdict.good': 'good',
  'system.bench.verdict.check': 'check',
  'system.bench.verdict.slow': 'slow',
  'system.bench.layer.network': 'network',
  'system.bench.layer.hop': 'UI → API hop',
  'system.bench.layer.api': 'API',
  'system.bench.layer.connection': 'connection',
  'system.bench.layer.database': 'database',
  'system.bench.step.ping': 'API ping',
  'system.bench.step.insert': 'INSERT',
  'system.bench.notMeasured': 'not measured',
  'system.bench.notAvailable': 'not available',
  'system.bench.step.update': 'UPDATE',
  'system.bench.reportFailed': 'failed: {message}',
  'system.bench.report.notes': 'Notes',
  'system.bench.note.flat': 'No breakdown on this server.',
}
const t = (key, params) => (LABELS[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => params?.[name] ?? '')

const DIAG_STEPS = () => ({
  ping: { layers: { network: 34, hop: 3 } },
  'db-ping': { result: { database: 160, entries: 100, connection: 2, connections: 1 } },
  download: { browser: { bytes: 1048576, download: 437 } },
})

afterEach(() => { vi.unstubAllGlobals() })

describe('bench timing', () => {
  it('parseServerTiming', () => {
    expect(parseServerTiming('proxy;dur=12.5')).toBe(12.5)
    expect(parseServerTiming('cache;desc=hit, proxy;dur=3')).toBe(3)
    expect(parseServerTiming('app;dur=4')).toBeNull()
    expect(parseServerTiming(null)).toBeNull()
  })

  it('splitLayers', () => {
    const result = { server: 50, database: 30, connection: 5 }
    expect(splitLayers({ browser: 100, proxy: 60, result })).toEqual(
      { network: 40, hop: 10, api: 15, connection: 5, database: 30, hopMerged: false, flat: false, clamped: false, clampedLayers: [] })
    expect(splitLayers({ browser: 100, proxy: null, result })).toMatchObject({ network: 50, hop: null, hopMerged: true })
  })

  it('splitLayersOlderServer', () => {
    expect(splitLayers({ browser: 100, proxy: null, result: { duration: 42, entries: 10 } }))
      .toMatchObject({ network: 58, hop: null, api: 42, database: null, connection: null, flat: true, hopMerged: true })
  })

  it('splitLayersDownload', () => {
    expect(splitLayers({ browser: 400, proxy: 4, result: null }))
      .toMatchObject({ network: 396, hop: 4, api: null, database: null, connection: null })
  })

  it('splitLayersClamps', () => {
    expect(splitLayers({ browser: 10, proxy: 12, result: { server: 11, database: 1, connection: 0 } }))
      .toMatchObject({ network: 0, hop: 1, clamped: true, clampedLayers: ['network'] })
    expect(splitLayers({ browser: 100, proxy: 60, result: { server: 50, database: 30, connection: 5 } }).clampedLayers).toEqual([])
  })

  it('diagnoseMarksClampedCards', () => {
    const steps = DIAG_STEPS()
    steps.ping.layers = { network: 0, hop: 3, clampedLayers: ['network'] }
    const cards = diagnose(steps)
    expect(cards[0]).toMatchObject({ key: 'latency', value: 0, clamped: true })
    expect(cards[2]).toMatchObject({ key: 'hop', clamped: false })
  })

  it('formatReportFailuresClampsNotes', () => {
    const cards = diagnose({ ping: { layers: { network: 0, hop: 3, clampedLayers: ['network'] } } })
    const steps = [
      { key: 'ping', status: 'done', total: 3, layers: { network: 0, hop: 3, api: 0, connection: 0, database: 0, clampedLayers: ['network'] } },
      { key: 'update', status: 'error', total: null, layers: null, error: 'HTTP 500' },
    ]
    const text = formatReport({ date: new Date(0), agent: 'A', cards, steps, notes: ['flat'], t })
    expect(text).toContain('User latency: 0.00 ms* (good)')
    expect(text).toContain('network 0.00 ms*')
    expect(text).toContain('UPDATE: failed: HTTP 500')
    expect(text).toContain('Notes')
    expect(text).toContain('No breakdown on this server.')
  })

  it('verdict', () => {
    expect(verdict(34, THRESHOLDS.latency)).toBe('good')
    expect(verdict(50, THRESHOLDS.latency)).toBe('check')
    expect(verdict(150, THRESHOLDS.latency)).toBe('slow')
    expect(verdict(12, THRESHOLDS.bandwidth, true)).toBe('good')
    expect(verdict(10, THRESHOLDS.bandwidth, true)).toBe('check')
    expect(verdict(2, THRESHOLDS.bandwidth, true)).toBe('slow')
    expect(verdict(null, THRESHOLDS.latency)).toBeNull()
  })

  it('diagnose', () => {
    const steps = DIAG_STEPS()
    expect(diagnose(steps).map((c) => [c.key, c.verdict])).toEqual(
      [['latency', 'good'], ['bandwidth', 'check'], ['hop', 'good'], ['database', 'good'], ['connection', 'good']])
    steps['db-ping'].result.connection = 5
    expect(diagnose(steps)[4].verdict).toBe('check') // d = 1.6, 5 <= 11.6
    steps['db-ping'].result.connection = 15
    expect(diagnose(steps)[4].verdict).toBe('slow')
    expect(diagnose({}).every((c) => c.value === null && c.verdict === null)).toBe(true)
  })

  it('formatReport', () => {
    const date = new Date(Date.UTC(2026, 11, 26, 10, 0, 0))
    const cards = diagnose(DIAG_STEPS())
    cards[1] = { ...cards[1], value: null, verdict: null }
    const steps = [
      { key: 'ping', status: 'done', total: 48.2, layers: { network: 40, hop: 3, api: 5.2, connection: 0, database: 0 } },
      { key: 'insert', status: 'na', total: null, layers: null },
    ]
    const text = formatReport({ date, agent: 'JSDOM/1.0', cards, steps, t })
    for (const part of ['Ligoj bench report', '2026-12-26T10:00:00.000Z', 'JSDOM/1.0', 'User latency', '34', 'good',
      'Bandwidth: not measured', 'Database', 'Connection', 'API ping', '48.2', 'network', '40', 'UI → API hop', 'API',
      'database', 'INSERT: not available']) {
      expect(text).toContain(part)
    }
    expect(text).not.toMatch(/undefined|NaN/)
  })
})

describe('timedFetch', () => {
  const response = (body, { status = 200, timing = null } = {}) => ({
    ok: status < 400, status,
    headers: { get: (name) => (name.toLowerCase() === 'server-timing' ? timing : null) },
    json: async () => body, text: async () => JSON.stringify(body), arrayBuffer: async () => new ArrayBuffer(64),
  })

  it('adds a unique parameter and the API headers', async () => {
    const fetchMock = vi.fn(async () => response({ server: 1 }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('PerformanceObserver', undefined)
    await timedFetch('rest/system/bench/ping/database?n=100')
    await timedFetch('rest/system/bench/ping/database?n=100')
    const [first, second] = fetchMock.mock.calls
    expect(first[0]).not.toBe(second[0])
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toMatch(/^rest\/system\/bench\/ping\/database\?n=100&_bench=/)
      expect(init.credentials).toBe('include')
      expect(init.headers['X-Requested-With']).toBe('XMLHttpRequest')
    }
  })

  it('reads the proxy timing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response({ server: 1 }, { timing: 'proxy;dur=12.5' })))
    vi.stubGlobal('PerformanceObserver', undefined)
    expect((await timedFetch('rest/system/bench/ping')).proxy).toBe(12.5)
  })

  it('falls back to time marks without a resource entry', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(null)))
    vi.stubGlobal('PerformanceObserver', undefined)
    const now = vi.spyOn(performance, 'now')
    now.mockReturnValueOnce(0).mockReturnValueOnce(10).mockReturnValueOnce(30)
    const { browser } = await timedFetch('rest/system/bench/download?size=64', {}, { read: 'arrayBuffer' })
    now.mockRestore()
    expect(browser).toEqual({ duration: 30, ttfb: 10, download: 20, bytes: 64, setup: null })
  })

  it('uses the resource timing entry', async () => {
    const fetchMock = vi.fn(async () => response({ server: 1 }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('PerformanceObserver', class {
      observe() { /* no buffered entry */ }
      disconnect() { /* nothing to release */ }
      takeRecords() {
        return [{ name: new URL(fetchMock.mock.calls.at(-1)[0], location.href).href, startTime: 0, domainLookupStart: 1,
          connectEnd: 4, responseStart: 15, responseEnd: 25, duration: 25, encodedBodySize: 1000 }]
      }
    })
    const { browser } = await timedFetch('rest/system/bench/read')
    expect(browser).toEqual({ duration: 25, ttfb: 15, download: 10, bytes: 1000, setup: 3 })
  })

  it('rejects a non-ok response with its status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(null, { status: 404 })))
    vi.stubGlobal('PerformanceObserver', undefined)
    await expect(timedFetch('rest/system/bench/ping')).rejects.toMatchObject({ status: 404 })
  })
})

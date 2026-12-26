/*
 * Bench timing: splits each bench step into layers, from the browser, the app-ui proxy and the API figures, and
 * derives the diagnosis cards and the support report.
 *
 * Layers, in display order:
 *  - network: browser duration − proxy time (or − server total without the proxy header)
 *  - hop: proxy time − server total, the network between the UI and API containers
 *  - api: server total − database − connection
 *  - connection: connection acquisition, including the pool's check query on borrow
 *  - database: JDBC statements and the commit
 * A layer that cannot be measured is null, never 0.
 */

/**
 * Indicative verdict thresholds [good, check]: milliseconds, bandwidth in MB/s (higher is better), connection
 * limits added to one database round trip.
 */
export const THRESHOLDS = Object.freeze({
  latency: [50, 150],
  bandwidth: [10, 2],
  hop: [5, 20],
  database: [2, 10],
  connection: [1, 10],
})

/** Layer names, in display order. */
export const LAYERS = ['network', 'hop', 'api', 'connection', 'database']

const round = (value) => Math.round(value * 1000) / 1000

/**
 * Return the `proxy` metric duration of a `Server-Timing` header, or null.
 */
export function parseServerTiming(header) {
  if (!header) return null
  for (const metric of header.split(',')) {
    const [name, ...params] = metric.trim().split(';')
    if (name.trim() !== 'proxy') continue
    const dur = params.map((p) => p.trim().split('=')).find(([key]) => key === 'dur')
    const value = dur ? Number(dur[1]) : Number.NaN
    return Number.isFinite(value) ? value : null
  }
  return null
}

/**
 * Split one step into layers. `result` is the API bench result, null for the download step whose body is the payload.
 */
export function splitLayers({ browser, proxy = null, result = null }) {
  // Layers below the clock precision come out negative: shown as 0 and marked
  const clampedLayers = []
  const positive = (layer, value) => {
    if (value < 0) {
      clampedLayers.push(layer)
      return 0
    }
    return round(value)
  }
  const hopMerged = proxy == null
  const done = (layers) => ({ ...layers, hopMerged, clamped: clampedLayers.length > 0, clampedLayers })
  if (!result) {
    return done({
      network: positive('network', browser - (proxy ?? 0)), hop: hopMerged ? null : positive('hop', proxy), api: null,
      connection: null, database: null, flat: false,
    })
  }
  const server = result.server ?? result.duration ?? 0
  const flat = result.database === undefined
  const network = positive('network', browser - (proxy ?? server))
  const hop = hopMerged ? null : positive('hop', proxy - server)
  const database = flat ? null : positive('database', result.database)
  const connection = flat ? null : positive('connection', result.connection ?? 0)
  const api = flat ? positive('api', server) : positive('api', server - database - connection)
  return done({ network, hop, api, connection, database, flat })
}

/**
 * Indicative verdict of a figure against its [good, check] limits, strict comparisons.
 */
export function verdict(value, [good, check], higherIsBetter = false) {
  if (value == null || Number.isNaN(value)) return null
  if (higherIsBetter) return value > good ? 'good' : value > check ? 'check' : 'slow'
  return value < good ? 'good' : value < check ? 'check' : 'slow'
}

/**
 * Connection verdict, relative to one database round trip so a remote database does not read as a slow pool.
 */
function connectionVerdict(value, database) {
  if (value == null || database == null) return null
  const [good, check] = THRESHOLDS.connection
  return value <= database + good ? 'good' : value <= database + check ? 'check' : 'slow'
}

/**
 * The five diagnosis cards, from the API ping, database ping and download steps.
 */
export function diagnose(steps) {
  const ping = steps.ping?.layers
  const db = steps['db-ping']?.result
  const download = steps.download?.browser
  const latency = ping?.network ?? null
  const hop = ping?.hop ?? null
  const database = db?.database != null && db.entries ? round(db.database / db.entries) : null
  const connection = database != null && db.connection != null ? round(db.connection / Math.max(1, db.connections || 0)) : null
  const bandwidth = download?.bytes && download.download > 0 ? round(download.bytes / download.download / 1000) : null
  const clamped = (layer) => !!ping?.clampedLayers?.includes(layer)
  return [
    { key: 'latency', value: latency, unit: 'ms', verdict: verdict(latency, THRESHOLDS.latency), clamped: clamped('network') },
    { key: 'bandwidth', value: bandwidth, unit: 'MB/s', verdict: verdict(bandwidth, THRESHOLDS.bandwidth, true), clamped: false },
    { key: 'hop', value: hop, unit: 'ms', verdict: verdict(hop, THRESHOLDS.hop), clamped: clamped('hop') },
    { key: 'database', value: database, unit: 'ms', verdict: verdict(database, THRESHOLDS.database), clamped: false },
    { key: 'connection', value: connection, unit: 'ms', verdict: connectionVerdict(connection, database), clamped: false },
  ]
}

const fixed = (value) => (value < 10 ? value.toFixed(2) : value.toFixed(1))

/** Marker of a value clamped to 0 because it was below the clock precision. */
export const CLAMPED_MARK = '*'

/**
 * Plain text report for support: date, browser, cards, steps with their layers or failure, and the notes.
 * Timings only.
 */
export function formatReport({ date, agent, cards, steps, notes = [], t }) {
  const lines = [t('system.bench.report.title'), `${t('system.bench.report.date')}: ${date.toISOString()}`,
    `${t('system.bench.report.browser')}: ${agent}`, '', t('system.bench.report.cards')]
  for (const card of cards) {
    const label = t(`system.bench.card.${card.key}`)
    lines.push(card.value == null
      ? `- ${label}: ${t('system.bench.notMeasured')}`
      : `- ${label}: ${fixed(card.value)} ${card.unit}${card.clamped ? CLAMPED_MARK : ''} (${t(`system.bench.verdict.${card.verdict}`)})`)
  }
  lines.push('', t('system.bench.report.steps'))
  for (const step of steps) {
    const label = t(`system.bench.step.${step.key}`)
    if (step.status === 'na') {
      lines.push(`- ${label}: ${t('system.bench.notAvailable')}`)
    } else if (step.status === 'error') {
      lines.push(`- ${label}: ${t('system.bench.reportFailed', { message: step.error })}`)
    } else if (step.total != null) {
      const mark = (name) => (step.layers.clampedLayers?.includes(name) ? CLAMPED_MARK : '')
      const layers = LAYERS.filter((name) => step.layers?.[name] != null)
        .map((name) => `${t(`system.bench.layer.${name}`)} ${fixed(step.layers[name])} ms${mark(name)}`)
      lines.push(`- ${label}: ${fixed(step.total)} ms (${layers.join(', ')})`)
    }
  }
  if (notes.length) {
    lines.push('', t('system.bench.report.notes'), ...notes.map((note) => `- ${t(`system.bench.note.${note}`)}`))
  }
  return lines.join('\n')
}

let sequence = 0

const sizeOf = (data) => (data instanceof ArrayBuffer ? data.byteLength : typeof data === 'string' ? data.length : null)

/**
 * Browser timings from a Resource Timing entry.
 */
function fromEntry(entry, data) {
  const setup = entry.connectEnd - entry.domainLookupStart
  return {
    duration: round(entry.duration),
    ttfb: round(entry.responseStart - entry.startTime),
    download: round(entry.responseEnd - entry.responseStart),
    bytes: entry.encodedBodySize || sizeOf(data),
    setup: setup > 0 ? round(setup) : null,
  }
}

/**
 * Fetch one bench URL and measure it: browser timings from the Resource Timing entry of the request, found by a
 * unique query parameter, else from time marks; the proxy time from the `Server-Timing` header.
 * Throws an Error with `status` on a non-ok response.
 */
export async function timedFetch(url, init = {}, { read = 'json' } = {}) {
  sequence += 1
  const target = `${url}${url.includes('?') ? '&' : '?'}_bench=${Date.now().toString(36)}-${sequence}`
  const absolute = new URL(target, globalThis.location?.href).href
  const entries = []
  // An observer still receives the entries once the page's resource timing buffer is full
  const observer = typeof PerformanceObserver === 'function'
    ? new PerformanceObserver((list) => entries.push(...list.getEntries()))
    : null
  observer?.observe({ type: 'resource' })
  try {
    const start = performance.now()
    const response = await fetch(target, {
      credentials: 'include', ...init, headers: { 'X-Requested-With': 'XMLHttpRequest', ...init.headers },
    })
    const headers = performance.now()
    if (!response.ok) {
      const error = new Error(`HTTP ${response.status}`)
      error.status = response.status
      throw error
    }
    const data = read === 'arrayBuffer' ? await response.arrayBuffer() : read === 'text' ? await response.text() : await response.json()
    const end = performance.now()
    if (observer) entries.push(...observer.takeRecords())
    const entry = entries.findLast((e) => e.name === absolute)
    const browser = entry ? fromEntry(entry, data) : {
      duration: round(end - start), ttfb: round(headers - start), download: round(end - headers), bytes: sizeOf(data), setup: null,
    }
    return { data, browser, proxy: parseServerTiming(response.headers.get('Server-Timing')) }
  } finally {
    observer?.disconnect()
  }
}

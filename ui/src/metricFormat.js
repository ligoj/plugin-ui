/*
 * Formats of the metrics, and the key metrics of the API runtime: read from the actuator, shown by its metrics view
 * and by the Metrics page.
 */

const NONE = '—'
const missing = (value) => value == null || Number.isNaN(Number(value))

/** A size with the units of the language: `8.7 GB`, or `8,7 Go` in French. */
export function formatBytes(bytes, locale = 'en') {
  if (missing(bytes)) return NONE
  let value = Number(bytes)
  let unit = 0
  while (value >= 1024 && unit < 5) { value /= 1024; unit++ }
  return `${value.toLocaleString(locale, { maximumFractionDigits: 1 })} ${'KMGTP'[unit - 1] ?? ''}${locale.startsWith('fr') ? 'o' : 'B'}`
}

export function formatNumber(value, locale) {
  return missing(value) ? NONE : Number(value).toLocaleString(locale, { maximumFractionDigits: 3 })
}

/** A ratio from 0 to 1 as a percentage. */
export function formatPercent(ratio, locale, digits = { minimumFractionDigits: 1, maximumFractionDigits: 1 }) {
  return missing(ratio) ? NONE : Number(ratio).toLocaleString(locale, { style: 'percent', ...digits })
}

const SPANS = [['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]]

/** A duration in seconds with its two largest units: `3d 4h`, `45s`. */
export function formatSpan(seconds, locale) {
  if (missing(seconds)) return NONE
  const total = Math.floor(seconds)
  const largest = Math.max(0, SPANS.findIndex(([, size]) => total >= size))
  const first = total < 1 ? SPANS.length - 1 : largest
  let rest = total
  return SPANS.slice(first, first + 2).map(([unit, size]) => {
    const count = Math.floor(rest / size)
    rest %= size
    return { unit, count }
  }).filter(({ count }, i) => count || !i)
    .map(({ unit, count }) => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'narrow' }).format(count)).join(' ')
}

/** The main measurement of an actuator metric, or null. */
export function primaryValue(metric) {
  const all = metric?.measurements
  if (!Array.isArray(all) || !all.length) return null
  return (all.find((m) => m.statistic === 'VALUE') || all.find((m) => m.statistic === 'COUNT') || all[0]).value
}

/** Rounded percentage of a part, undefined without a whole. */
const rate = (part, whole) => (whole > 0 ? Math.max(0, Math.min(100, Math.round((part / whole) * 100))) : undefined)

/** The level of a percentage: `ok`, `warning` or `critical` from these limits. */
export function levelOf(pct, limits) {
  if (pct == null || !limits) return 'ok'
  return pct >= limits[1] ? 'critical' : pct >= limits[0] ? 'warning' : 'ok'
}

/**
 * The key metrics. `other` is a second metric: a maximum, or a number of processors. `show` returns the value, its
 * complement and its percentage when there is one. `limits` are the percentages worth an alert. `watch` is the ratio
 * compared to them instead of the one shown: the memory in use is high before each garbage collection, what remains
 * after it tells whether it is short.
 */
const HIGHLIGHTS = [
  { name: 'jvm.memory.used', other: 'jvm.memory.max', key: 'hlMemory', icon: 'mdi-memory', color: '#2f6df6', watch: 'jvm.memory.usage.after.gc', limits: [80, 92], format: formatBytes,
    show: (v, max, { locale }) => ({ display: formatBytes(v, locale), sub: max > 0 ? `/ ${formatBytes(max, locale)}` : '', pct: rate(v, max) }) },
  { name: 'system.cpu.usage', other: 'system.cpu.count', key: 'hlCpu', icon: 'mdi-cpu-64-bit', color: '#d9701a', limits: [85, 95], format: formatPercent,
    show: (v, count, { locale, t }) => ({ display: formatPercent(v, locale), sub: count ? t('system.metrics.processors', { count }) : '', pct: rate(v, 1) }) },
  { name: 'process.cpu.usage', key: 'hlProcessCpu', icon: 'mdi-chip', color: '#8b5cf6', limits: [85, 95], format: formatPercent,
    show: (v, _, { locale }) => ({ display: formatPercent(v, locale), pct: rate(v, 1) }) },
  { name: 'process.uptime', key: 'hlUptime', icon: 'mdi-timer-outline', color: '#1d9d63', format: formatSpan, steady: true,
    show: (v, _, { locale }) => ({ display: formatSpan(v, locale), sub: new Date(Date.now() - v * 1000).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) }) },
  { name: 'jvm.threads.live', key: 'hlThreads', icon: 'mdi-sitemap-outline', color: '#0891b2', format: formatNumber,
    show: (v, _, { locale }) => ({ display: formatNumber(v, locale) }) },
  // The actuator gives the free space: the used one is shown when the total is known
  { name: 'disk.free', other: 'disk.total', key: 'hlDisk', icon: 'mdi-harddisk', color: '#64748b', limits: [85, 95], format: formatBytes,
    show: (v, total, { locale, t }) => (total > 0
      ? { raw: total - v, display: formatBytes(total - v, locale), sub: `/ ${formatBytes(total, locale)}`, pct: rate(total - v, total) }
      : { display: formatBytes(v, locale), sub: t('system.metrics.free') }) },
]

/**
 * Read the key metrics. A metric this API does not have, or refuses, is left out. Each card has its text (`display`,
 * `sub`), its value (`raw`) with its `format`, its percentage (`pct`), and the one to compare to its `limits` (`heat`).
 * `steady` is for a value without trend.
 *
 * @param {(path: string) => Promise<object|null>} fetch Reads an actuator path, such as `metrics/process.uptime`.
 * @param {(key: string, params?: object) => string} t The translation function.
 * @param {string} locale The language of the values.
 * @param {string[]} [names] The names of the known metrics, all of them are tried when absent.
 */
export async function loadHighlights(fetch, t, locale, names) {
  const read = async (name) => {
    if (!name || (names && !names.includes(name))) return null
    try { return primaryValue(await fetch(`metrics/${encodeURIComponent(name)}`)) } catch { return null }
  }
  const cards = await Promise.all(HIGHLIGHTS.map(async ({ name, other, watch, key, icon, color, limits, steady, format, show }) => {
    const [value, second, watched] = await Promise.all([read(name), read(other), read(watch)])
    if (value == null) return null
    const shown = show(value, second, { locale, t })
    const kept = watch && watched != null ? rate(watched, 1) : undefined
    return { name, icon, color, limits, steady, label: t(`system.metrics.${key}`), tip: t(`system.metrics.${key}Tip`), sub: '', raw: value,
      format: (v) => format(v, locale), heat: watch ? kept : limits && shown.pct, watched: kept == null ? undefined : t(`system.metrics.${key}Kept`, { pct: kept }), ...shown }
  }))
  return cards.filter(Boolean)
}

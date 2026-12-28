/*
 * Metrics page: comparison of the clocks, and availability of the nodes.
 */
import { formatPercent } from './metricFormat.js'

/** From this difference, in milliseconds, the clocks are worth a look. */
const CLOCK_WARNING = 5000
/** The MFA codes are accepted one period of 30 seconds apart: from this difference, a valid code may be refused. */
const CLOCK_ERROR = 30000

/**
 * Compare the browser and the database clocks to the one of the API. The API gives its time at the start and at the end
 * of its work, so only the network remains: the difference is exact when both ways take the same time, and its maximal
 * error is half of them. The fastest exchange is kept.
 *
 * @param {() => Promise<{received: number, sent: number, database: object|null}|null>} get Asks the API.
 * @param {number} count The number of exchanges.
 * @param {() => number} [now] The browser clock.
 * @returns {Promise<{browser: object, database: object|null}|null>} The differences in milliseconds, positive when the
 *   clock is ahead of the API. null without an answer.
 */
export async function measureClock(get, count, now = Date.now) {
  let best = null
  for (let i = 0; i < count; i++) {
    const start = now()
    const answer = await get()
    const end = now()
    if (!answer) return best
    const precision = Math.max(1, Math.ceil((end - start - (answer.sent - answer.received)) / 2))
    if (!best || precision < best.browser.precision) {
      best = { browser: { offset: Math.round((start - answer.received + end - answer.sent) / 2), precision }, database: answer.database ?? null }
    }
  }
  return best
}

/** The status of a clock, and the translation key of its description. */
export function clockState(clock) {
  if (!clock) return { level: 'idle', key: 'unknown' }
  const gap = Math.abs(clock.offset)
  const level = gap >= CLOCK_ERROR ? 'error' : gap >= CLOCK_WARNING ? 'warn' : 'ok'
  return { level, key: gap < 1000 ? 'inSync' : clock.offset > 0 ? 'ahead' : 'behind' }
}

/** One row per node. `export` is the history in the CSV: the percentage of each period, `-` when unknown. */
export function availabilityRows(vo) {
  return (vo?.nodes ?? []).map(({ availability, ...node }) => ({
    ...node, ...availability, export: availability.history.map((r) => (r == null ? '-' : Math.floor(r * 10000) / 100)).join(' '),
  }))
}

const plain = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** The rows holding all the words in their name, identifier or tool. */
export function searchRows(rows, query) {
  const words = plain(query).split(/\s+/).filter(Boolean)
  return rows.filter((row) => {
    const text = plain(`${row.name} ${row.id} ${row.tool}`)
    return words.every((word) => text.includes(word))
  })
}

/** The first and the last day of a period, in the browser time zone: the one the API was asked for. */
export function periodDates(vo, index) {
  const day = (time, days) => { const d = new Date(time); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days) }
  const last = day(vo.start, (index + 1) * vo.step - 1)
  const today = day(vo.end, 0)
  return [day(vo.start, index * vo.step), last > today ? today : last]
}

/** The state of a period, from its up ratio. */
export function stateOf(ratio) {
  return ratio == null ? 'none' : ratio >= 1 ? 'up' : ratio <= 0 ? 'down' : 'partial'
}

/** An availability with 2 decimals, none for 0% and 100%: the API rounds it down, so 100% is really without any outage. */
export const formatUptime = (ratio, locale) => formatPercent(ratio, locale, ratio > 0 && ratio < 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {})

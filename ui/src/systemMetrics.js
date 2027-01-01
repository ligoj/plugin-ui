/*
 * Metrics page: split of the accounts, comparison of the clocks, pages of the tables, and availability of the nodes.
 */
import { formatPercent } from './metricFormat.js'
import { link } from './securityLinks.js'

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

/** The scale of the clocks gives as much room to 100 ms as to 10 s. */
const clockScale = (gap) => Math.log10(1 + gap / 100) / Math.log10(1 + CLOCK_ERROR / 100)

/** The position of a clock between 30 seconds behind (0) and 30 seconds ahead (100) of the API, 50 when in sync. */
export const clockPosition = (offset) => Math.max(0, Math.min(100, 50 + Math.sign(offset) * clockScale(Math.abs(offset)) * 50))

/** The part of this scale without warning: its start and its end. */
export const CLOCK_SAFE = [clockPosition(-CLOCK_WARNING), clockPosition(CLOCK_WARNING)]

/** All the accounts by their last use, the most recent first, with their share. The occasional ones are the others. */
export function accountParts(users) {
  if (!users?.total) return []
  const counts = { active: users.active, occasional: Math.max(0, users.total - users.active - users.dormant.count - users.never.count), dormant: users.dormant.count, never: users.never.count }
  return Object.entries(counts).map(([id, count]) => ({ id, count, share: count / users.total }))
}

/** The kind of page managing the rows of a table. The names are upper case with some databases. */
const TABLE_PAGES = [
  [/^s_(authorization|role)/i, 'roles'], [/^s_user/i, 'users'], [/^s_api_token/i, 'tokens'], [/^s_configuration/i, 'configurations'], [/^s_hook/i, 'hooks'],
  [/^s_plugin/i, 'plugins'], [/^s_bench/i, 'bench'], [/^ligoj_(node|event|parameter)/i, 'nodes'], [/^ligoj_cache_/i, 'caches'],
  // The quotes belong to the projects, the other tables of plugin-prov are the prices
  [/^ligoj_(project|subscription|prov_(quote|usage|budget|optimizer))/i, 'projects'], [/^ligoj_prov_/i, 'catalog'],
]

/** The link to the page managing the rows of a table, or null. */
export function tableLink(table) {
  const [, kind] = TABLE_PAGES.find(([pattern]) => pattern.test(table)) ?? []
  return kind ? link(kind) : null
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

/** For each period, the nodes with an outage, the longest one first. */
export function outagesByPeriod(rows) {
  return (rows[0]?.history ?? []).map((_, i) => rows.filter((r) => r.history[i] != null && r.history[i] < 1).sort((a, b) => a.history[i] - b.history[i]))
}

/** The state of a period, from its up ratio. */
export function stateOf(ratio) {
  return ratio == null ? 'none' : ratio >= 1 ? 'up' : ratio <= 0 ? 'down' : 'partial'
}

/** An availability with 2 decimals, none for 0% and 100%: the API rounds it down, so 100% is really without any outage. */
export const formatUptime = (ratio, locale) => formatPercent(ratio, locale, ratio > 0 && ratio < 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {})

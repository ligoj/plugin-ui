/**
 * Security score helpers of the Information page: the browser scheme sent to the API, the order, the filter and the
 * search of the checks, the checks capping the score, the one-line summary of a check, and its documentation link.
 */

/** Documentation of the score, one section per check code. */
export const DOC_URL = 'https://github.com/ligoj/ligoj/blob/master/docs/security-score.md'

/**
 * Return the documentation link of a check.
 *
 * @param {string} id The check code.
 * @returns {string} The link to its section on GitHub.
 */
export function docUrl(id) {
  return `${DOC_URL}#${id}`
}

/** Display order of the statuses inside a category: what to fix first. */
export const STATUS_ORDER = ['fail', 'partial', 'pass', 'unknown', 'na']

/** Statuses counted in the score. The others are not applicable, or could not be read. */
const SCORED = ['fail', 'partial', 'pass']

/** Display order of the categories. */
export const CATEGORY_ORDER = ['authentication', 'secrets', 'transport', 'plugins', 'platform']

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

/**
 * Detail fields a summary needs, by check. A check missing one shows its status instead.
 * `ratio` and `total` come from the result itself.
 */
const SUMMARY_FIELDS = {
  'login-mode': ['mode'],
  'mfa-admins': ['ratio'],
  admins: ['admins'],
  'api-tokens': ['ratio'],
  'master-store': ['source'],
  'secured-values': ['ratio', 'values'],
  'secret-not-secured': ['total', 'parameters'],
  'weak-secrets': ['total', 'values'],
  'secured-configuration': ['total', 'values'],
  'actuator-values': ['total'],
  'debug-logging': ['total'],
  'url-parameters': ['total', 'urls'],
  'plugin-signatures': ['verified', 'signed', 'unsigned'],
  'plugin-updates': ['total'],
  'container-root': ['total'],
  'session-cookie': ['total'],
  'admin-api-tokens': ['ratio'],
  'mixed-permissions': ['total'],
  'max-sessions': ['sessions'],
  'run-as-duration': ['minutes'],
  'api-token-secret': ['total'],
  'plugin-repository': ['total'],
  'hook-path': ['total'],
  'file-path': ['total'],
  'cache-network': ['total'],
}

/**
 * Return the scheme the browser uses to reach Ligoj.
 *
 * @param {{protocol: string, hostname: string}} loc The page location.
 * @returns {string} `https`, `http-loopback` for plain HTTP on the local machine, or `http`.
 */
export function browserScheme(loc = window.location) {
  if (loc.protocol === 'https:') return 'https'
  return LOOPBACK.has(loc.hostname) ? 'http-loopback' : 'http'
}

/** Whether a failing check limits the whole score. */
const isCapping = (c) => c.status === 'fail' && c.cap != null

/**
 * Group the checks by category, in display order: failures first, then partial, passing, unknown, not applicable. Among
 * them, what to fix first: the lowest cap, then the most weight lost.
 *
 * @param {object[]} checks The check results.
 * @returns {{category: string, checks: object[]}[]} The non-empty groups.
 */
export function groupChecks(checks) {
  const rank = (c) => STATUS_ORDER.indexOf(c.status)
  const cap = (c) => (isCapping(c) ? c.cap : 100)
  const lost = (c) => (c.weight ?? 0) * (1 - (c.ratio ?? 1))
  return CATEGORY_ORDER.map((category) => ({
    category,
    checks: (checks || []).filter((c) => c.category === category)
      .sort((a, b) => rank(a) - rank(b) || cap(a) - cap(b) || lost(b) - lost(a) || a.id.localeCompare(b.id)),
  })).filter((g) => g.checks.length)
}

/**
 * Return the failing checks holding the score under its weighted average, the lowest cap first. The score only rises
 * once they are all fixed, or replaced by the next cap.
 *
 * @param {{uncapped: number, checks: object[]}} score The security score.
 * @returns {object[]} The capping checks, empty when no cap applies.
 */
export function capping(score) {
  return (score?.checks ?? []).filter((c) => isCapping(c) && c.cap < score.uncapped)
    .sort((a, b) => a.cap - b.cap || a.id.localeCompare(b.id))
}

/** Checks kept by each filter of the card. */
const FILTERS = {
  all: () => true,
  fail: (c) => c.status === 'fail',
  partial: (c) => c.status === 'partial',
  pass: (c) => c.status === 'pass',
  unscored: (c) => !SCORED.includes(c.status),
}

/**
 * Return the checks kept by a filter.
 *
 * @param {object[]} checks The check results.
 * @param {string} filter A key of the filters: `all`, `fail`, `partial`, `pass` or `unscored`.
 * @returns {object[]} The kept checks.
 */
export function filterChecks(checks, filter) {
  return (checks ?? []).filter(FILTERS[filter])
}

/** The words of a text, without case nor accents: `À corriger` is found by `a corriger`. */
const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * Return the checks matching every word of a search, among what their row shows, their code and their related entries.
 *
 * @param {object[]} checks The check results.
 * @param {string} query The searched words, all the checks when blank.
 * @param {Function} t The translation function.
 * @returns {object[]} The matching checks.
 */
export function searchChecks(checks, query, t) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  return (checks ?? []).filter((c) => {
    const text = fold([c.id, t(`system.security.check.${c.id}`), t(`system.security.category.${c.category}`),
      t(`system.security.status.${c.status}`), summary(c, t), ...(c.items ?? [])].join('\n'))
    return words.every((word) => text.includes(word))
  })
}

/**
 * Count the checks kept by each filter.
 *
 * @param {object[]} checks The check results.
 * @returns {Record<string, number>} The counts by filter, in display order.
 */
export function countByFilter(checks) {
  return Object.fromEntries(Object.keys(FILTERS).map((filter) => [filter, filterChecks(checks, filter).length]))
}

/**
 * Return the one-line summary of a check.
 *
 * @param {object} check The check result.
 * @param {Function} t The translation function.
 * @returns {string} The summary from the details, or the status label.
 */
export function summary(check, t) {
  const fields = SUMMARY_FIELDS[check.id]
  const params = {
    ...check.details,
    total: check.total,
    ratio: check.ratio == null ? undefined : Math.round(check.ratio * 100),
  }
  if (params.source) params.source = t(`system.security.source.${params.source}`)
  if (params.sessions != null && params.sessions <= 0) params.sessions = t('system.security.sessionsUnlimited')
  if (check.id === 'run-as-duration' && params.minutes <= 0) return t('system.security.runAsDisabled')
  // An invalid signature fails the whole check: it is what to read first
  if (check.id === 'plugin-signatures' && params.invalid > 0) return t('system.security.signaturesInvalid', params)
  // Nothing to fix: the status says it better than a count of zero
  const compliant = check.status === 'pass' && fields?.includes('total')
  if (SCORED.includes(check.status) && !compliant && fields?.every((f) => params[f] != null)) return t(`system.security.summary.${check.id}`, params)
  return t(`system.security.status.${check.status}`)
}

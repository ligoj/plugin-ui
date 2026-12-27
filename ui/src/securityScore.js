/**
 * Security score helpers of the Information page: the browser scheme sent to the API, the check grouping order, the
 * one-line summary of a check, and its documentation link.
 */

/** Documentation of the checks, one section per check code. */
const DOC_URL = 'https://github.com/ligoj/ligoj/blob/master/docs/security-score.md'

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

/**
 * Group the checks by category, in display order: failures first, then partial, passing, unknown, not applicable.
 *
 * @param {object[]} checks The check results.
 * @returns {{category: string, checks: object[]}[]} The non-empty groups.
 */
export function groupChecks(checks) {
  const rank = (c) => STATUS_ORDER.indexOf(c.status)
  return CATEGORY_ORDER.map((category) => ({
    category,
    checks: (checks || []).filter((c) => c.category === category)
      .sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id)),
  })).filter((g) => g.checks.length)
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
  if (check.id === 'run-as-duration' && params.minutes != null) {
    params.minutes = params.minutes <= 0 ? t('system.security.runAsDisabled') : t('system.security.minutes', { n: params.minutes })
  }
  const scored = ['pass', 'partial', 'fail'].includes(check.status)
  if (scored && fields?.every((f) => params[f] != null)) return t(`system.security.summary.${check.id}`, params)
  return t(`system.security.status.${check.status}`)
}

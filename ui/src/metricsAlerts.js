/*
 * Alerts of the Metrics page: what needs attention, computed from what the page has read. Each one names its level, its
 * area, and either the page to open (`link`) or the part of the page showing it (`target`).
 */
import { formatNumber, formatPercent, formatSpan } from './metricFormat.js'
import { link } from './securityLinks.js'
import { capping, summary } from './securityScore.js'
import { clockState } from './systemMetrics.js'
import { relativeAuditTime } from './utils/auditFormat.js'

/** The levels, the most urgent first. */
export const LEVELS = ['critical', 'warning', 'info']

const HOUR = 3600000
/** The identity data is read every day by default: two days without a read are worth a look. */
export const OLD_READ = 48 * HOUR
/** An outage is news for one day, then a known one. */
const NEW_OUTAGE = 24 * HOUR
/** From this share of the requests, and this number, the server errors are worth a look. */
const ERROR_SHARE = 0.01
const ERROR_COUNT = 10
/** The nodes named by the alert, each one with its link. */
const MAX_NODES = 5

/** Whether the identity data was read too long ago. An unknown date is not an old one. */
export const isOldRead = (time, now = Date.now()) => time != null && now - time > OLD_READ

function securityAlerts({ security }, { t }) {
  const caps = capping(security)
  return (security?.checks ?? []).filter((c) => c.status === 'fail').sort((a, b) => b.weight - a.weight).map((c) => ({
    id: `security:${c.id}`, level: caps.includes(c) ? 'critical' : 'warning', area: 'security', icon: 'mdi-shield-alert-outline',
    title: t(`system.security.check.${c.id}`), text: summary(c, t), tip: t(`system.security.objective.${c.id}`), link: link('check', c.id),
  }))
}

function healthAlerts({ health }, { t }) {
  if (!['DOWN', 'OUT_OF_SERVICE'].includes(health)) return []
  return [{ id: 'health', level: 'critical', icon: 'mdi-heart-broken-outline', title: t('system.metrics.alert.health'), text: t('system.metrics.alert.healthText', { status: health }),
    tip: t('system.metrics.alert.healthTip'), link: link('actuator', 'health') }]
}

function runtimeAlerts({ runtime }) {
  return (runtime ?? []).filter((m) => LEVELS.includes(m.level)).map((m) => ({
    id: `runtime:${m.name}`, level: m.level, icon: m.icon, title: m.label, text: m.watched ?? `${m.display} ${m.sub}`.trim(), tip: m.tip, link: link('metric', m.name),
  }))
}

function requestAlerts({ requests }, { t, locale }) {
  const { count = 0, errors = 0 } = requests ?? {}
  if (errors < ERROR_COUNT || errors / count < ERROR_SHARE) return []
  return [{ id: 'requests', level: 'warning', icon: 'mdi-server-off', title: t('system.metrics.alert.requests'),
    text: t('system.metrics.alert.requestsText', { count: formatNumber(errors, locale), share: formatPercent(errors / count, locale) }), tip: t('system.metrics.alert.requestsTip'), link: link('actuator', 'logfile') }]
}

function nodeAlerts({ nodes }, { t, locale, now }) {
  const down = (nodes ?? []).filter((n) => !n.up).sort((a, b) => b.since - a.since)
  if (!down.length) return []
  const span = (n) => formatSpan((now - n.since) / 1000, locale)
  const since = (n) => t('system.metrics.downSince', { span: span(n) })
  return [{ id: 'nodes', level: now - down[0].since < NEW_OUTAGE ? 'critical' : 'warning', icon: 'mdi-server-network-off', title: t('system.metrics.alert.nodes', { count: down.length }),
    text: down.length === 1 ? since(down[0]) : t('system.metrics.alert.nodesText', { span: span(down.at(-1)) }), tip: t('system.metrics.alert.nodesTip'), target: 'nodes',
    items: down.slice(0, MAX_NODES).map((n) => ({ text: n.name, tip: since(n), link: link('node', n.id) })) }]
}

function accountAlerts({ metrics }, { t, locale }) {
  const alert = (id, level, icon) => {
    const count = metrics?.users?.[id].count
    return count ? [{ id, level, area: 'security', icon, title: t(`system.metrics.alert.${id}`, { count: formatNumber(count, locale) }), text: t(`system.metrics.alert.${id}Text`), tip: t(`system.metrics.user.${id}Tip`), target: 'users' }] : []
  }
  return [...alert('absentAdmins', 'warning', 'mdi-account-alert-outline'), ...alert('dormant', 'info', 'mdi-sleep')]
}

function identityAlerts({ metrics }, { t, locale, now }) {
  const time = metrics?.identity?.lastFullRead
  return isOldRead(time, now) ? [{ id: 'identity', level: 'warning', icon: 'mdi-folder-account-outline', title: t('system.metrics.alert.identity'),
    text: t('system.metrics.alert.identityText', { age: relativeAuditTime(time, locale, now) }), tip: t('system.metrics.lastReadTip'), target: 'identity' }] : []
}

function unreadAlerts({ metrics }, { t }) {
  const parts = metrics ? ['users', 'database', 'identity'].filter((part) => !metrics[part]) : []
  return parts.length ? [{ id: 'unread', level: 'warning', icon: 'mdi-database-alert-outline', title: t('system.metrics.alert.unread'),
    text: parts.map((part) => t(`system.metrics.${part}`)).join(', '), tip: t('system.metrics.unavailable'), link: link('actuator', 'logfile') }] : []
}

function clockAlerts({ clock }, { t, locale }) {
  return ['database', 'browser'].flatMap((id) => {
    const { level, key } = clockState(clock?.[id])
    if (!['warn', 'error'].includes(level)) return []
    return [{ id: `clock:${id}`, level: level === 'error' ? 'critical' : 'warning', icon: 'mdi-clock-alert-outline', title: t('system.metrics.alert.clock', { name: t(`system.metrics.clock.${id}`) }),
      text: t(`system.metrics.clock.${key}`, { span: formatSpan(Math.abs(clock[id].offset) / 1000, locale) }), tip: t('system.metrics.clocksTip'), target: 'clocks' }]
  })
}

function benchAlerts({ bench }, { t, locale }) {
  const slow = (bench ?? []).filter((c) => c.verdict === 'slow')
  return slow.length ? [{ id: 'bench', level: 'warning', icon: 'mdi-speedometer-slow', title: t('system.metrics.alert.bench'),
    text: slow.map((c) => `${t(`system.bench.card.${c.key}`)} ${formatMeasure(c.value, locale)} ${c.unit}`).join(', '), tip: t('system.metrics.alert.benchTip'), target: 'bench' }] : []
}

/** A measure with about 3 digits: `0.63`, `8.4`, `240`. */
export function formatMeasure(value, locale) {
  return value == null ? '—' : value.toLocaleString(locale, { maximumFractionDigits: value < 1 ? 2 : value < 100 ? 1 : 0 })
}

/**
 * Compute the alerts. A source which is absent, or not read yet, has none.
 *
 * @param {object} sources `security` the score, `runtime` the key metrics with their level, `health` the status of the
 *   API, `requests` the number of requests and of server errors, `metrics` the accounts, database and identity parts,
 *   `clock` the compared clocks, `nodes` the rows of the availability, and `bench` the diagnosis cards.
 * @param {{t: Function, locale: string, now?: number}} context The translation function, the language and the time.
 * @returns {{id: string, level: string, area: string, icon: string, title: string, text: string, tip: string,
 *   link?: object, target?: string, items?: object[]}[]} The alerts, the most urgent first.
 */
export function buildAlerts(sources, { t, locale, now = Date.now() }) {
  const context = { t, locale, now }
  return [healthAlerts, nodeAlerts, securityAlerts, accountAlerts, runtimeAlerts, requestAlerts, clockAlerts, identityAlerts, unreadAlerts, benchAlerts]
    .flatMap((read) => read(sources, context)).map((a) => ({ area: 'operation', ...a })).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))
}

/** The alerts of an area: `security`, `operation`, or `all`. */
export const filterAlerts = (alerts, area) => (area === 'all' ? alerts : alerts.filter((a) => a.area === area))

/** The number of alerts of each level. */
export const countByLevel = (alerts) => Object.fromEntries(LEVELS.map((level) => [level, alerts.filter((a) => a.level === level).length]))

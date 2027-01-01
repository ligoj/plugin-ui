<!--
  SystemMetricsView — the key figures of Ligoj (Administration → Metrics), and what needs attention among them. From the
  top: the security score, the nodes up and the good measures as rings, beside the alerts (metricsAlerts.js); the runtime
  of the API from the actuator, followed live; the path to the database (BenchPath); the accounts, the identity data and
  the database from rest/system/metrics; the clocks of the API, the database and this browser from
  rest/system/metrics/clock; the availability of the nodes (NodeAvailability). Each figure opens its page, when the user
  may. Each part is read apart: one that fails is said unavailable, the others are shown. Read-only.
-->
<template>
  <div ref="page" class="metrics lj-surface">
    <LjPageHeader :title="t('system.metrics.title')" :subtitle="t('system.metrics.subtitle')"
      :crumbs="[{ icon: 'mdi-cog-outline', label: t('system.breadcrumb') }, { label: t('system.metrics.title'), current: true }]" />

    <section class="overview">
      <OverviewRings :score="score" :nodes="nodes" :bench="canBench ? bench : null" @show="show" />
      <AlertList :alerts="alerts" :loading="loading" @show="show" />
    </section>

    <div class="sec">
      <h2>{{ t('system.metrics.runtime') }}</h2>
      <LjButton class="live-btn" variant="ghost" :aria-pressed="live" @click="setLive(!live)"><i class="pulse" :class="{ live }" />{{ t(live ? 'system.metrics.live' : 'system.metrics.paused') }}<v-tooltip activator="parent" location="top" max-width="380"><LjTip :title="t(live ? 'system.metrics.live' : 'system.metrics.paused')" :text="t(live ? 'system.metrics.liveTip' : 'system.metrics.pausedTip', { seconds: LIVE_PERIOD, minutes: (LIVE_PERIOD * LIVE_READS) / 60 })" /></v-tooltip></LjButton>
      <LjButton class="all-btn" variant="ghost" icon="mdi-chart-line" @click="router.push('/system/information/actuator/metrics')">{{ t('system.metrics.all') }}</LjButton>
    </div>
    <ActHighlights ref="highlights" :fetch="fetchManage" @read="runtime = $event" />

    <BenchPath v-if="canBench" :bench="bench" :database="database ? `${database.product} ${database.version}` : ''" tabindex="-1" :class="{ flash: shown === 'bench' }" @show="show" />

    <p v-if="error" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ t('common.loadError') }}</p>
    <div class="grid">
      <!-- Accounts -->
      <section class="card" data-id="users" tabindex="-1" :class="{ flash: shown === 'users' }" :style="{ '--c': '#8b5cf6' }">
        <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-account-multiple</v-icon></span><h3>{{ t('system.metrics.users') }}</h3><b v-if="metrics?.users" class="total"><CountUp :value="metrics.users.total" :format="number" /></b></div>
        <div class="card-body">
          <p v-if="metrics && !metrics.users" class="none">{{ t('system.metrics.unavailable') }}</p>
          <template v-else>
            <div class="split" aria-hidden="true"><i v-for="p in parts.filter((part) => part.count)" :key="p.id" :class="p.id" :style="{ flexGrow: p.count }" /></div>
            <div v-for="r in userRows" :key="r.id" class="frow" :data-id="r.id">
              <span class="fk"><i v-if="r.part" class="swatch" :class="r.id" /><v-icon v-else size="15">{{ r.icon }}</v-icon>{{ t(`system.metrics.user.${r.id}`) }}<v-tooltip activator="parent" location="top"><LjTip v-bind="r.tip" /></v-tooltip></span>
              <v-menu v-if="r.logins?.length" location="bottom end">
                <template #activator="{ props: menu }">
                  <button type="button" class="list" v-bind="menu" :aria-label="t('system.metrics.showUsers')">{{ number(r.count) }}<v-icon size="16">mdi-chevron-down</v-icon><v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.showUsers')" :text="t('system.metrics.showUsersTip')" /></v-tooltip></button>
                </template>
                <div class="lj-popmenu logins">
                  <router-link v-for="login in r.logins" :key="login" :to="{ path: '/system/user', query: { login } }"><v-icon size="15">mdi-account</v-icon>{{ login }}</router-link>
                  <p v-if="r.count > r.logins.length">{{ t('system.security.dialog.more', { count: r.count - r.logins.length }) }}</p>
                </div>
              </v-menu>
              <ResourceLink v-else class="fv" :link="r.link" :tip="r.link && r.tip"><CountUp :value="r.count" :format="number" /></ResourceLink>
            </div>
          </template>
        </div>
      </section>

      <div class="stack">
        <!-- Identity data -->
        <section class="card" data-id="identity" tabindex="-1" :class="{ flash: shown === 'identity' }" :style="{ '--c': '#d9701a' }">
          <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-folder-account</v-icon></span><h3>{{ t('system.metrics.identity') }}</h3></div>
          <div class="card-body">
            <p v-if="metrics && !metrics.identity" class="none">{{ t('system.metrics.unavailable') }}</p>
            <template v-else>
              <div class="bigs">
                <ResourceLink v-for="c in identityCounts" :key="c.id" class="big" :link="c.link" :tip="c.tip"><b><CountUp :value="c.count" :format="number" /></b><span>{{ c.tip.title }}</span></ResourceLink>
              </div>
              <div class="frow" data-id="read">
                <span class="fk"><v-icon size="15">mdi-refresh</v-icon>{{ t('system.metrics.lastRead') }}<v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.lastRead')" :text="t('system.metrics.lastReadTip')" /></v-tooltip></span>
                <span class="fv"><LjStatus v-if="lastRead" :status="lastRead.old ? 'warn' : 'ok'" :tooltip="lastRead.date" />{{ lastRead ? lastRead.age : metrics ? t('system.metrics.unknown') : '—' }}</span>
              </div>
              <div v-if="lastRead" class="fresh" :class="{ old: lastRead.old }" role="meter" :aria-label="t('system.metrics.freshness')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="lastRead.left"><i :style="{ width: `${lastRead.left}%` }" /></div>
            </template>
          </div>
        </section>

        <!-- Clocks -->
        <section class="card" data-id="clocks" tabindex="-1" :class="{ flash: shown === 'clocks' }" :style="{ '--c': '#1d9d63' }">
          <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-clock-check-outline</v-icon></span><h3>{{ t('system.metrics.clocks') }}<v-icon size="16" class="help">mdi-information-outline<v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.clocks')" :text="t('system.metrics.clocksTip')" /></v-tooltip></v-icon></h3></div>
          <div class="card-body">
            <div v-for="c in clocks" :key="c.id" class="clk" :data-id="c.id">
              <div class="frow"><span class="fk"><v-icon size="15">{{ c.icon }}</v-icon>{{ t(`system.metrics.clock.${c.id}`) }}</span>
                <span class="fv"><LjStatus :status="c.level" :tooltip="c.text" /><span class="clock">{{ c.text }}<small v-if="c.detail">{{ c.detail }}</small></span></span></div>
              <ClockScale :offset="c.offset" :level="c.level" :text="c.text" />
              <v-tooltip activator="parent" location="top"><LjTip :title="t(`system.metrics.clock.${c.id}`)" :text="[c.text, c.detail, t('system.metrics.clockScale')].filter(Boolean).join('\n')" /></v-tooltip>
            </div>
          </div>
        </section>
      </div>

      <!-- Database -->
      <section class="card" data-id="database" tabindex="-1" :class="{ flash: shown === 'database' }" :style="{ '--c': '#2f6df6' }">
        <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-database</v-icon></span><h3>{{ t('system.metrics.database') }}<small v-if="database">{{ database.product }} {{ database.version }}</small></h3><b v-if="database?.size != null" class="total">{{ bytes(database.size) }}</b></div>
        <div class="card-body">
          <p v-if="metrics && !database" class="none">{{ t('system.metrics.unavailable') }}</p>
          <p v-else-if="database && database.size == null" class="none">{{ t('system.metrics.noSize') }}</p>
          <ResourceLink v-for="(table, i) in database?.tables" :key="table.name" class="tbl" :link="tableLink(table.name)" :style="{ '--i': i }"
            :tip="{ title: table.name, text: t('system.metrics.tableTip', { size: bytes(table.size), share: formatPercent(table.size / database.size, i18n.locale, { maximumFractionDigits: 1 }), rows: number(table.rows) }) }">
            <span class="tbl-name">{{ table.name }}</span><span class="tbl-size">{{ bytes(table.size) }}</span>
            <span class="tbl-bar"><i :style="{ width: `${(table.size / database.tables[0].size) * 100}%` }" /></span>
          </ResourceLink>
        </div>
      </section>
    </div>

    <NodeAvailability ref="availability" data-id="nodes" tabindex="-1" :class="{ flash: shown === 'nodes' }" @read="nodes = $event" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { APP_BASE, LjButton, LjPageHeader, LjStatus, useApi, useAppStore, useAuthStore, useI18nStore } from '@ligoj/host'
import ActHighlights from '../components/actuator/ActHighlights.vue'
import NodeAvailability from '../components/NodeAvailability.vue'
import AlertList from '../components/metrics/AlertList.vue'
import BenchPath from '../components/metrics/BenchPath.vue'
import ClockScale from '../components/metrics/ClockScale.vue'
import CountUp from '../components/metrics/CountUp.vue'
import OverviewRings from '../components/metrics/OverviewRings.vue'
import ResourceLink from '../components/metrics/ResourceLink.vue'
import { formatBytes, formatNumber, formatPercent, formatSpan } from '../metricFormat.js'
import { OLD_READ, buildAlerts, isOldRead } from '../metricsAlerts.js'
import { reveal } from '../motion.js'
import { link } from '../securityLinks.js'
import { browserScheme } from '../securityScore.js'
import { accountParts, clockState, measureClock, tableLink } from '../systemMetrics.js'
import { useBench } from '../useBench.js'
import { formatAuditDate, relativeAuditTime } from '../utils/auditFormat.js'

/** Exchanges with the API to compare the clocks: the fastest one is kept. */
const CLOCK_EXCHANGES = 5
/** Seconds between two reads of the runtime, and number of reads: then a forgotten page lets the session expire. */
const LIVE_PERIOD = 10
const LIVE_READS = 30
/** How long a part of the page is outlined once shown, in milliseconds. */
const FLASH = 1800

const api = useApi()
const app = useAppStore()
const auth = useAuthStore()
const i18n = useI18nStore()
const t = i18n.t
const router = useRouter()

const page = ref(null)
const highlights = ref(null)
const availability = ref(null)
/** The accounts, database and identity parts, each one null when it could not be read. null until the first answer. */
const metrics = ref(null)
const clock = ref(null)
const error = ref(false)
const loading = ref(true)
/** The other sources of the alerts: null until they are read, or when the API refuses. */
const score = ref(null)
const runtime = ref(null)
const nodes = ref(null)
const health = ref(null)
const requests = ref(null)

const canBench = auth.isAllowedApi(link('bench').api)
const bench = useBench()

const bytes = (size) => formatBytes(size, i18n.locale)
const number = (value) => formatNumber(value, i18n.locale)

const alerts = computed(() => buildAlerts({ security: score.value, runtime: runtime.value, health: health.value, requests: requests.value, metrics: metrics.value, clock: clock.value, nodes: nodes.value, bench: bench.cards.value }, { t, locale: i18n.locale }))

const parts = computed(() => accountParts(metrics.value?.users))
const userRows = computed(() => {
  const u = metrics.value?.users
  const row = (id, more) => ({ id, count: u?.[id]?.count, logins: u?.[id]?.logins, ...more, tip: { title: t(`system.metrics.user.${id}`), text: t(`system.metrics.user.${id}Tip`), meta: more.share == null ? undefined : t('system.metrics.share', { share: formatPercent(more.share, i18n.locale) }) } })
  const byUse = ['active', 'occasional', 'dormant', 'never'].map((id) => {
    const { count, share } = parts.value.find((p) => p.id === id) ?? {}
    return row(id, { part: true, count: count ?? (u ? 0 : undefined), share, link: count ? link('users') : null })
  })
  return [...byUse, row('admins', { icon: 'mdi-shield-account-outline', count: u?.admins, link: link('check', 'admins') }), row('absentAdmins', { icon: 'mdi-shield-alert-outline' })]
})

const lastRead = computed(() => {
  const time = metrics.value?.identity?.lastFullRead
  const left = Math.max(0, Math.round((1 - (Date.now() - time) / OLD_READ) * 100))
  return time ? { age: relativeAuditTime(time, i18n.locale), date: formatAuditDate(time, i18n.locale), old: isOldRead(time), left: Math.min(100, left) } : null
})
const identityCounts = computed(() => [['users', 'identityUsers'], ['groups', 'identityGroups']].map(([id, kind]) => ({ id, count: metrics.value?.identity?.[id], link: metrics.value?.identity?.[id] ? link(kind) : null, tip: { title: t(`system.metrics.${kind}`), text: t(`system.metrics.${kind}Tip`) } })))
const database = computed(() => metrics.value?.database)

const clocks = computed(() => [{ id: 'database', icon: 'mdi-database-outline' }, { id: 'browser', icon: 'mdi-web' }].map((c) => {
  const value = clock.value?.[c.id]
  const { level, key } = clockState(value)
  return { ...c, level, offset: value?.offset, text: t(`system.metrics.clock.${key}`, { span: formatSpan(Math.abs(value?.offset ?? 0) / 1000, i18n.locale) }), detail: value && clockDetail(value) }
}))
/** `+40 ms ± 2 ms` */
function clockDetail({ offset, precision }) {
  const signed = new Intl.NumberFormat(i18n.locale, { signDisplay: 'exceptZero' }).format(offset)
  return `${signed} ms ± ${number(precision)} ms`
}

/** The part of the page outlined for a moment. */
const shown = ref(null)
let flash
/** Show a part of the page, for an alert or a ring. */
function show(part) {
  reveal(page.value.querySelector(`section[data-id="${part}"]`))
  shown.value = part
  clearTimeout(flash)
  flash = setTimeout(() => { shown.value = null }, FLASH)
}

/** `raw`: the actuator has its own JSON content type. */
async function fetchManage(path) {
  const response = await api.get(`${APP_BASE}manage/${path}`, { silent: true, raw: true })
  return response.ok ? response.json() : null
}

async function loadMetrics() {
  error.value = false
  let answer = null
  try { answer = await api.get('rest/system/metrics') } catch { /* the error is shown below */ }
  if (answer) metrics.value = answer
  else error.value = true
}

/** An older API has no score, and its page already tells an error. */
async function loadScore() {
  if (!auth.isAllowedApi(link('score').api)) return
  try {
    const response = await api.get(`rest/system/security/score?browser=${browserScheme()}`, { silent: true, raw: true })
    score.value = response.ok ? await response.json() : null
  } catch { score.value = null }
}

/** The health of an API which is down comes with an error status. */
async function loadHealth() {
  try { health.value = (await (await api.get(`${APP_BASE}manage/health`, { silent: true, raw: true })).json()).status } catch { health.value = null }
}

/** The requests since the start of the API. Without any server error, their metric does not exist. */
async function loadRequests() {
  const count = async (tag) => (await fetchManage(`metrics/http.server.requests${tag}`))?.measurements?.find((m) => m.statistic === 'COUNT')?.value ?? 0
  try {
    const [all, errors] = await Promise.all([count(''), count('?tag=outcome:SERVER_ERROR')])
    requests.value = { count: all, errors }
  } catch { requests.value = null }
}

async function loadClock() {
  try { clock.value = await measureClock(() => api.get('rest/system/metrics/clock', { silent: true }), CLOCK_EXCHANGES) } catch { clock.value = null }
}

/** The clocks then the bench come last: the other requests would slow them down. The bench only reads. */
async function load() {
  await Promise.all([loadMetrics(), loadScore(), loadHealth(), loadRequests()])
  await loadClock()
  if (canBench) await bench.run(['ping', 'db-ping'])
  loading.value = false
}

const live = ref(false)
let timer
let reads = 0
function setLive(on) {
  clearInterval(timer)
  live.value = on
  reads = 0
  if (on) timer = setInterval(follow, LIVE_PERIOD * 1000)
}
/** Read the runtime again, unless nobody sees the page. */
function follow() {
  if (document.hidden) return
  highlights.value?.load()
  loadHealth()
  loadRequests()
  if (++reads >= LIVE_READS) setLive(false)
}

function refreshAll() {
  highlights.value?.load()
  availability.value?.load()
  load()
}

onMounted(() => {
  app.setBreadcrumbs(() => [{ title: t('nav.home'), to: '/' }, { title: t('system.breadcrumb') }, { title: t('system.metrics.title') }], { refresh: refreshAll })
  load()
  setLive(true)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  clearTimeout(flash)
})
</script>

<style scoped>
/* The page chrome comes from <LjPageHeader> and the global `.lj-surface` class. The cards are those of SystemInfoView. */
.overview { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 14px 28px; align-items: center; min-height: 216px; margin-bottom: 22px; padding: 14px 20px; border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); background: var(--card); box-shadow: var(--shadow); }
.overview :deep(.alerts) { align-self: start; }
@media (max-width: 1100px) { .overview { grid-template-columns: minmax(0, 1fr); } }
/* The part an alert or a ring has just shown */
section[data-id] { scroll-margin-top: 84px; outline: 2px solid transparent; outline-offset: 4px; transition: outline-color .4s; }
section.flash { outline-color: var(--accent); }

.sec { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 10px; }
.all-btn { margin-left: auto; }
.live-btn { padding: 5px 12px !important; font-size: 13px !important; }
.pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--ink-3); }
.pulse.live { background: #1d9d63; animation: beat 2s ease-out infinite; }
@keyframes beat { from { box-shadow: 0 0 0 0 rgba(29, 157, 99, .55); } 70%, to { box-shadow: 0 0 0 7px rgba(29, 157, 99, 0); } }
.sec h2 { margin: 0; font-family: var(--font); font-weight: var(--bold); font-size: 17px; letter-spacing: -.02em; }
.errline { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: rgb(var(--v-theme-error-text, var(--v-theme-error))); margin: 0 0 14px; }

.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-bottom: 26px; }
@media (max-width: 1100px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .card[data-id="database"] { grid-column: 1 / -1; } }
@media (max-width: 720px) { .grid { grid-template-columns: minmax(0, 1fr); } }
.stack { display: flex; flex-direction: column; gap: 16px; }
.stack .card:last-child { flex: 1; }
.card { border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); background: linear-gradient(135deg, color-mix(in srgb, var(--c) 6%, var(--card)), var(--card)); box-shadow: var(--shadow); overflow: hidden; }
.card-head { display: flex; align-items: center; gap: 12px; padding: 14px 18px 8px; }
.ch-ic { width: 40px; height: 40px; border-radius: var(--radius-sm); flex: none; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, var(--c), color-mix(in srgb, var(--c) 70%, #000)); box-shadow: 0 8px 18px -8px color-mix(in srgb, var(--c) 65%, transparent); }
.card-head h3 { font-family: var(--font); font-weight: var(--bold); font-size: 17px; margin: 0; letter-spacing: -.02em; }
.card-head h3 small { display: block; font-size: 12px; font-weight: 500; letter-spacing: 0; color: var(--ink-3); }
.help { margin-left: 6px; color: var(--ink-3); }
.total { margin-left: auto; font-size: 20px; font-weight: var(--bold); color: var(--ink); white-space: nowrap; }
.card-body { padding: 0 18px 12px; }
.none { margin: 6px 0; font-size: 13px; color: var(--ink-3); }

.frow { display: flex; align-items: center; gap: 12px; min-height: 34px; padding: 4px 8px; margin: 0 -8px; border-radius: 9px; border-bottom: 1px solid var(--border); transition: background .14s; }
.frow:hover { background: var(--hover); }
.frow:last-child { border-bottom: 0; }
.fk { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: var(--ink-3); }
.fk :deep(.v-icon) { opacity: .7; }
.fv { display: inline-flex; align-items: center; gap: 10px; margin-left: auto; font-size: 13.5px; color: var(--ink); text-align: right; }
.fv.res { padding: 1px 8px; margin-right: -8px; border-radius: 7px; text-decoration: underline; text-decoration-color: var(--border-2); text-underline-offset: 3px; }
.fv.res:hover { background: var(--card); text-decoration-color: currentColor; }

/* One hue, the most active accounts with the most contrast: the ink and the surface of the theme give both ends */
.active { --p: color-mix(in srgb, var(--c) 52%, var(--ink)); }
.occasional { --p: var(--c); }
.dormant { --p: color-mix(in srgb, var(--c) 64%, var(--card)); }
.never { --p: var(--ink-3); }
.split { display: flex; gap: 2px; height: 10px; margin: 4px 0 8px; border-radius: 3px; overflow: hidden; animation: uncover .8s cubic-bezier(.2, .7, .3, 1) both; }
.split i { flex-basis: 0; min-width: 3px; background: var(--p); transition: flex-grow .5s; }
@keyframes uncover { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
.swatch { width: 10px; height: 10px; margin: 0 2px 0 3px; border-radius: 3px; background: var(--p); }

.bigs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 2px -8px 4px; }
.big { display: flex; flex-direction: column; padding: 4px 8px; border-radius: 9px; transition: background .14s; }
.big.res:hover { background: var(--hover); }
.big b { font-size: 22px; line-height: 1.2; letter-spacing: -.02em; color: var(--ink); }
.big span { font-size: 12.5px; font-weight: 600; color: var(--ink-3); }
.big b span { font: inherit; color: inherit; }
.fresh { height: 6px; margin: 4px 0 6px; border-radius: 999px; background: color-mix(in srgb, #1d9d63 16%, transparent); overflow: hidden; }
.fresh i { display: block; height: 100%; border-radius: 999px; background: #1d9d63; transition: width .6s; animation: widen .8s cubic-bezier(.2, .7, .3, 1); transform-origin: left; }
.fresh.old { background: color-mix(in srgb, #e8a317 30%, transparent); }
@keyframes widen { from { transform: scaleX(0); } }
.frow[data-id="read"] { border-bottom: 0; }
.clk + .clk { margin-top: 6px; }
.clk .frow { border-bottom: 0; }

.clock { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.35; }
.clock small { font-size: 11px; color: var(--ink-3); }
.list { display: inline-flex; align-items: center; gap: 2px; margin-left: auto; padding: 1px 4px 1px 9px; border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13.5px; cursor: pointer; }
.list:hover { background: var(--hover); border-color: var(--border-2); }

.tbl { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 12px; padding: 3px 8px 5px; margin: 0 -8px; border-radius: 6px; font-size: 12.5px; }
.tbl.res { font-size: 12.5px; }
.tbl:hover { background: var(--hover); }
.tbl.res:hover .tbl-name { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
.tbl-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--mono); font-size: 12px; color: var(--ink-2); }
.tbl-size { font-variant-numeric: tabular-nums; color: var(--ink); }
.tbl-bar { grid-column: 1 / -1; height: 4px; }
.tbl-bar i { display: block; height: 100%; min-width: 2px; border-radius: 0 4px 4px 0; background: var(--c); transform-origin: left; animation: widen .7s cubic-bezier(.2, .7, .3, 1) calc(var(--i) * 45ms) both; }
@media (prefers-reduced-motion: reduce) { .pulse.live, .split, .fresh i, .tbl-bar i { animation: none; } .split i, .fresh i, section[data-id] { transition: none; } }
</style>

<style>
/* The menu is rendered out of the page */
.lj-popmenu.logins { max-height: 320px; overflow-y: auto; }
.lj-popmenu.logins a { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 8px; font-size: 13px; color: inherit; text-decoration: none; }
.lj-popmenu.logins a:hover { background: rgba(var(--v-theme-on-surface), .06); }
.lj-popmenu.logins p { margin: 4px 10px; font-size: 12px; opacity: .7; }
</style>

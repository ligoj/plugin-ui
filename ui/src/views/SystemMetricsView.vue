<!--
  SystemMetricsView — the key figures of Ligoj (Administration → Metrics): the runtime of the API from the actuator, with
  a link to all its metrics; the accounts, the identity data and the database from rest/system/metrics; the clocks of the
  API, the database and this browser from rest/system/metrics/clock; the availability of the nodes (NodeAvailability).
  Each part is read apart: one that fails is said unavailable, the others are shown. Read-only.
-->
<template>
  <div class="metrics lj-surface">
    <LjPageHeader :title="t('system.metrics.title')" :subtitle="t('system.metrics.subtitle')"
      :crumbs="[{ icon: 'mdi-cog-outline', label: t('system.breadcrumb') }, { label: t('system.metrics.title'), current: true }]" />

    <div class="sec">
      <h2>{{ t('system.metrics.runtime') }}</h2>
      <LjButton variant="ghost" icon="mdi-chart-line" @click="router.push('/system/information/actuator/metrics')">{{ t('system.metrics.all') }}</LjButton>
    </div>
    <ActHighlights ref="highlights" :fetch="fetchManage" />

    <p v-if="error" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ t('common.loadError') }}</p>
    <div class="grid">
      <!-- Accounts -->
      <section class="card" data-id="users" :style="{ '--c': '#8b5cf6' }">
        <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-account-multiple</v-icon></span><h3>{{ t('system.metrics.users') }}</h3></div>
        <div class="card-body">
          <p v-if="metrics && !metrics.users" class="none">{{ t('system.metrics.unavailable') }}</p>
          <div v-for="r in userRows" v-else :key="r.id" class="frow" :data-id="r.id">
            <span class="fk"><v-icon size="15">{{ r.icon }}</v-icon>{{ t(`system.metrics.user.${r.id}`) }}<v-tooltip activator="parent" location="top"><LjTip :title="t(`system.metrics.user.${r.id}`)" :text="t(`system.metrics.user.${r.id}Tip`)" /></v-tooltip></span>
            <v-menu v-if="r.logins?.length" location="bottom end">
              <template #activator="{ props: menu }">
                <button type="button" class="list" v-bind="menu" :aria-label="t('system.metrics.showUsers')">{{ r.value }}<v-icon size="16">mdi-chevron-down</v-icon><v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.showUsers')" :text="t('system.metrics.showUsersTip')" /></v-tooltip></button>
              </template>
              <div class="lj-popmenu logins">
                <router-link v-for="login in r.logins" :key="login" :to="{ path: '/system/user', query: { login } }"><v-icon size="15">mdi-account</v-icon>{{ login }}</router-link>
                <p v-if="r.count > r.logins.length">{{ t('system.security.dialog.more', { count: r.count - r.logins.length }) }}</p>
              </div>
            </v-menu>
            <span v-else class="fv">{{ r.value }}</span>
          </div>
        </div>
      </section>

      <div class="stack">
        <!-- Identity data -->
        <section class="card" data-id="identity" :style="{ '--c': '#d9701a' }">
          <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-folder-account</v-icon></span><h3>{{ t('system.metrics.identity') }}</h3></div>
          <div class="card-body">
            <p v-if="metrics && !metrics.identity" class="none">{{ t('system.metrics.unavailable') }}</p>
            <template v-else>
              <div class="frow" data-id="read">
                <span class="fk"><v-icon size="15">mdi-refresh</v-icon>{{ t('system.metrics.lastRead') }}<v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.lastRead')" :text="t('system.metrics.lastReadTip')" /></v-tooltip></span>
                <span class="fv"><LjStatus v-if="lastRead" :status="lastRead.old ? 'warn' : 'ok'" :tooltip="lastRead.date" />{{ lastRead ? lastRead.age : metrics ? t('system.metrics.unknown') : '—' }}</span>
              </div>
              <div class="frow"><span class="fk"><v-icon size="15">mdi-account-group</v-icon>{{ t('system.metrics.identityData') }}</span><span class="fv">{{ identityData }}</span></div>
            </template>
          </div>
        </section>

        <!-- Clocks -->
        <section class="card" data-id="clocks" :style="{ '--c': '#1d9d63' }">
          <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-clock-check-outline</v-icon></span><h3>{{ t('system.metrics.clocks') }}<v-icon size="16" class="help">mdi-information-outline<v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.clocks')" :text="t('system.metrics.clocksTip')" /></v-tooltip></v-icon></h3></div>
          <div class="card-body">
            <div v-for="c in clocks" :key="c.id" class="frow" :data-id="c.id">
              <span class="fk"><v-icon size="15">{{ c.icon }}</v-icon>{{ t(`system.metrics.clock.${c.id}`) }}</span>
              <span class="fv"><LjStatus :status="c.level" :tooltip="c.text" /><span class="clock">{{ c.text }}<small v-if="c.detail">{{ c.detail }}</small></span></span>
            </div>
          </div>
        </section>
      </div>

      <!-- Database -->
      <section class="card" data-id="database" :style="{ '--c': '#2f6df6' }">
        <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-database</v-icon></span><h3>{{ t('system.metrics.database') }}<small v-if="database">{{ database.product }} {{ database.version }}</small></h3><b v-if="database?.size != null" class="total">{{ bytes(database.size) }}</b></div>
        <div class="card-body">
          <p v-if="metrics && !database" class="none">{{ t('system.metrics.unavailable') }}</p>
          <p v-else-if="database && database.size == null" class="none">{{ t('system.metrics.noSize') }}</p>
          <div v-for="table in database?.tables" :key="table.name" class="tbl">
            <span class="tbl-name">{{ table.name }}</span><span class="tbl-size">{{ bytes(table.size) }}</span>
            <span class="tbl-bar"><i :style="{ width: `${(table.size / database.tables[0].size) * 100}%` }" /></span>
            <v-tooltip activator="parent" location="top"><LjTip :title="table.name" :text="t('system.metrics.tableTip', { size: bytes(table.size), share: formatPercent(table.size / database.size, i18n.locale, { maximumFractionDigits: 1 }), rows: formatNumber(table.rows, i18n.locale) })" /></v-tooltip>
          </div>
        </div>
      </section>
    </div>

    <NodeAvailability ref="availability" />
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { APP_BASE, LjButton, LjPageHeader, LjStatus, useApi, useAppStore, useI18nStore } from '@ligoj/host'
import ActHighlights from '../components/actuator/ActHighlights.vue'
import NodeAvailability from '../components/NodeAvailability.vue'
import { formatBytes, formatNumber, formatPercent, formatSpan } from '../metricFormat.js'
import { clockState, measureClock } from '../systemMetrics.js'
import { formatAuditDate, relativeAuditTime } from '../utils/auditFormat.js'

/** The identity data is read every day by default: two days without a read are worth a look. */
const OLD_READ = 48 * 3600 * 1000
/** Exchanges with the API to compare the clocks: the fastest one is kept. */
const CLOCK_EXCHANGES = 5

const api = useApi()
const app = useAppStore()
const i18n = useI18nStore()
const t = i18n.t
const router = useRouter()

const highlights = ref(null)
const availability = ref(null)
/** The accounts, database and identity parts, each one null when it could not be read. null until the first answer. */
const metrics = ref(null)
const clock = ref(null)
const error = ref(false)

const bytes = (size) => formatBytes(size, i18n.locale)
const number = (value) => formatNumber(value, i18n.locale)

const userRows = computed(() => {
  const u = metrics.value?.users
  const list = (id, icon, part) => ({ id, icon, value: number(part?.count), count: part?.count, logins: part?.logins })
  return [
    { id: 'active', icon: 'mdi-account-check-outline', value: u ? t('system.metrics.ofTotal', { count: number(u.active), total: number(u.total) }) : '—' },
    list('dormant', 'mdi-sleep', u?.dormant),
    list('never', 'mdi-account-clock-outline', u?.never),
    { id: 'admins', icon: 'mdi-shield-account-outline', value: number(u?.admins) },
    list('absentAdmins', 'mdi-shield-alert-outline', u?.absentAdmins),
  ]
})

const lastRead = computed(() => {
  const time = metrics.value?.identity?.lastFullRead
  return time ? { age: relativeAuditTime(time, i18n.locale), date: formatAuditDate(time, i18n.locale), old: Date.now() - time > OLD_READ } : null
})
const identityData = computed(() => {
  const identity = metrics.value?.identity
  return identity ? t('system.metrics.identityCount', { users: number(identity.users), groups: number(identity.groups) }) : '—'
})
const database = computed(() => metrics.value?.database)

const clocks = computed(() => [{ id: 'database', icon: 'mdi-database-outline' }, { id: 'browser', icon: 'mdi-web' }].map((c) => {
  const value = clock.value?.[c.id]
  const { level, key } = clockState(value)
  return { ...c, level, text: t(`system.metrics.clock.${key}`, { span: formatSpan(Math.abs(value?.offset ?? 0) / 1000, i18n.locale) }), detail: value && clockDetail(value) }
}))
/** `+40 ms ± 2 ms` */
function clockDetail({ offset, precision }) {
  const signed = new Intl.NumberFormat(i18n.locale, { signDisplay: 'exceptZero' }).format(offset)
  return `${signed} ms ± ${number(precision)} ms`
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

async function loadClock() {
  try { clock.value = await measureClock(() => api.get('rest/system/metrics/clock', { silent: true }), CLOCK_EXCHANGES) } catch { clock.value = null }
}

/** The clocks come last: the other requests would slow the exchanges down. */
async function load() {
  await loadMetrics()
  await loadClock()
}

function refreshAll() {
  highlights.value?.load()
  availability.value?.load()
  load()
}

onMounted(() => {
  app.setBreadcrumbs(() => [{ title: t('nav.home'), to: '/' }, { title: t('system.breadcrumb') }, { title: t('system.metrics.title') }], { refresh: refreshAll })
  load()
})
</script>

<style scoped>
/* The page chrome comes from <LjPageHeader> and the global `.lj-surface` class. The cards are those of SystemInfoView. */
.sec { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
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
.clock { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.35; }
.clock small { font-size: 11px; color: var(--ink-3); }
.list { display: inline-flex; align-items: center; gap: 2px; margin-left: auto; padding: 1px 4px 1px 9px; border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13.5px; cursor: pointer; }
.list:hover { background: var(--hover); border-color: var(--border-2); }

.tbl { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 12px; padding: 3px 8px 5px; margin: 0 -8px; border-radius: 6px; font-size: 12.5px; cursor: default; }
.tbl:hover { background: var(--hover); }
.tbl-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--mono); font-size: 12px; color: var(--ink-2); }
.tbl-size { font-variant-numeric: tabular-nums; color: var(--ink); }
.tbl-bar { grid-column: 1 / -1; height: 4px; }
.tbl-bar i { display: block; height: 100%; min-width: 2px; border-radius: 0 4px 4px 0; background: var(--c); }
</style>

<style>
/* The menu is rendered out of the page */
.lj-popmenu.logins { max-height: 320px; overflow-y: auto; }
.lj-popmenu.logins a { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 8px; font-size: 13px; color: inherit; text-decoration: none; }
.lj-popmenu.logins a:hover { background: rgba(var(--v-theme-on-surface), .06); }
.lj-popmenu.logins p { margin: 4px 10px; font-size: 12px; opacity: .7; }
</style>

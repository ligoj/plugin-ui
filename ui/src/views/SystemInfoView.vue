<!--
  SystemInfoView — runtime information dashboard
  (Administration → Information): rest/system for the date and the time zones; appSettings for the
  build; the JSESSIONID cookie + auth for the session; PUT rest/system/timezone/{type} to edit a time
  zone. The date and time, session and build cards come first, then the security score
  (SecurityScoreCard, for the users allowed to GET rest/system/security/score). The memory and the CPU
  load are on the Metrics page (SystemMetricsView). Read-only except the time zones.
-->
<template>
  <div class="sysinfo lj-surface">
    <LjPageHeader :title="t('system.info.title')" :subtitle="t('system.info.subtitle')"
      :crumbs="[{ icon: 'mdi-cog-outline', label: t('system.breadcrumb') }, { label: t('system.info.title'), current: true }]">
      <template #actions>
        <LjButton v-if="auth.isAllowedApi('rest/system/metrics')" variant="ghost" icon="mdi-chart-box-outline" @click="router.push('/system/metrics')">{{ t('nav.metrics') }}</LjButton>
        <LjButton variant="ghost" icon="mdi-text-box-outline" @click="router.push('/system/information/actuator/logfile')">{{ t('system.logs.link') }}</LjButton>
        <LjButton variant="ghost" icon="mdi-gauge" @click="router.push('/system/information/actuator/info')">{{ t('system.actuator.link') }}</LjButton>
        <LjButton variant="ghost" icon="mdi-clipboard-alert-outline" @click="router.push('/system/information/user-logs')">{{ t('system.userLog.link') }}</LjButton>
      </template>
    </LjPageHeader>

    <p v-if="error" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ error }}</p>

    <div class="grid">
      <!-- Date and time zones -->
      <section class="card date" :style="{ '--c': '#1d9d63' }">
        <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-map-clock</v-icon></span><h3>{{ t('system.info.dateTime') }}</h3></div>
        <div class="card-body">
          <div class="frow"><span class="fk"><v-icon size="15">mdi-clock-outline</v-icon>{{ t('system.info.localDate') }}</span><span class="fv mono stamp">{{ formatDate(date) }}<small>{{ date }}</small><v-tooltip activator="parent" location="top"><LjTip :title="t('system.info.localDate')" :text="dateTip(date)" /></v-tooltip></span></div>
          <label v-for="z in ZONES" :key="z.type" class="frow"><span class="fk"><v-icon size="15">mdi-map-clock-outline</v-icon>{{ t(z.label) }}</span>
            <span class="if-box"><input v-model="tz[z.type]" type="text" spellcheck="false" @blur="saveTimeZone(z.type)" @keyup.enter="saveTimeZone(z.type)" /><span v-if="updatingTz === z.type" class="mspin sm" /></span>
          </label>
          <div class="frow"><span class="fk"><v-icon size="15">mdi-map-clock-outline</v-icon>{{ t('system.info.timezoneOriginal') }}</span><span class="fv mono">{{ zones.original || '—' }}</span></div>
        </div>
      </section>

      <!-- Session -->
      <section class="card" :style="{ '--c': '#8b5cf6' }">
        <div class="card-head"><span class="ch-ic"><v-icon size="20">mdi-account-key</v-icon></span><h3>{{ t('system.info.session') }}</h3></div>
        <div class="card-body">
          <div class="frow"><span class="fk"><v-icon size="15">mdi-account-outline</v-icon>{{ t('system.info.sessionUser') }}</span><span class="fv mono">{{ auth.userName || '—' }}</span></div>
          <div class="frow"><span class="fk"><v-icon size="15">mdi-identifier</v-icon>{{ t('system.info.sessionId') }}</span><span class="fv mono ellip"><span>{{ sessionId || '—' }}<v-tooltip activator="parent" location="top"><LjTip :title="t('system.info.sessionId')" :code="sessionId || undefined" /></v-tooltip></span><button v-if="sessionId" class="copy" :aria-label="t('system.info.copy')" @click="copy(sessionId)"><v-tooltip activator="parent" location="top"><LjTip :title="t('system.info.copy')" :text="t('tip.copySession')" /></v-tooltip><v-icon size="15">mdi-content-copy</v-icon></button></span></div>
        </div>
      </section>

      <!-- Build -->
      <section class="card build" :style="{ '--c': '#d9701a' }">
        <div class="card-head">
          <span class="ch-ic"><v-icon size="20">mdi-source-commit</v-icon></span><h3>{{ t('system.info.build') }}</h3>
          <button class="bug-link" type="button" @click="app.openBugDialog()"><v-icon size="16">mdi-bug-outline</v-icon>{{ t('system.info.reportBug') }}</button>
        </div>
        <div class="card-body">
          <div class="frow"><span class="fk"><v-icon size="15">mdi-tag-outline</v-icon>{{ t('system.info.buildVersion') }}</span><span class="fv mono">{{ build.version || '—' }}</span></div>
          <div class="frow"><span class="fk"><v-icon size="15">mdi-pound</v-icon>{{ t('system.info.buildNumber') }}</span><span class="fv mono"><span class="vtxt">{{ build.number || '—' }}<v-tooltip activator="parent" location="top"><LjTip :title="t('system.info.buildNumber')" :code="build.number || undefined" /></v-tooltip></span></span></div>
          <div class="frow"><span class="fk"><v-icon size="15">mdi-clock-outline</v-icon>{{ t('system.info.buildDate') }}</span><span class="fv mono stamp">{{ formatDate(build.date) }}<small>{{ build.timestamp }}</small><v-tooltip v-if="build.date" activator="parent" location="top"><LjTip :title="t('system.info.buildDate')" :text="dateTip(build.date)" /></v-tooltip></span></div>
        </div>
      </section>

      <!-- Security score -->
      <SecurityScoreCard v-if="auth.isAllowedApi('rest/system/security/score', 'GET')" ref="security" />
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useApi, useAppStore, useAuthStore, useClipboard, useI18nStore, APP_BASE, LjPageHeader, LjButton } from '@ligoj/host'
import SecurityScoreCard from '../components/SecurityScoreCard.vue'

const router = useRouter()
const api = useApi()
const app = useAppStore()
const auth = useAuthStore()
const i18n = useI18nStore()
const t = i18n.t
const { copy } = useClipboard()

const error = ref(null)
const security = ref(null)
const updatingTz = ref(null)
const date = ref(null)

/** The editable time zones: `type` is the one of the API. */
const ZONES = [{ type: 'application', label: 'system.info.timezoneApplication' }, { type: 'default', label: 'system.info.timezoneSystem' }]

/** The time zones applied by the server, then the typed ones. */
const zones = reactive({ application: '', default: '', original: '' })
const tz = reactive({ application: '', default: '' })

const sessionId = computed(() => getCookie('JSESSIONID') || '')

const build = computed(() => {
  const s = auth.appSettings || {}
  const ts = parseInt(s.buildTimestamp, 10)
  return {
    number: s.buildNumber ?? '',
    timestamp: s.buildTimestamp ?? '',
    date: Number.isNaN(ts) ? null : ts,
    version: s.buildVersion ?? '',
  }
})

function getCookie(name) {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) return decodeURIComponent(rest.join('='))
  }
  return null
}
/** `2026-12-28 17:06:40` in the time zone of the application, or in UTC when the browser does not know it. */
function formatDate(time) {
  if (time == null) return '—'
  const format = (timeZone) => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'medium', timeZone }).format(time)
  try { return format(zones.application || 'UTC') } catch { return format('UTC') }
}
const dateTip = (time) => (time == null ? '' : t('system.info.dateTip', { timestamp: time, utc: new Date(time).toISOString() }))

/** Show the date and the time zones of the server. The typed ones are left to the caller. */
function showDate(data) {
  date.value = data?.date ?? null
  zones.application = data?.timeZone ?? ''
  zones.default = data?.defaultTimeZone ?? ''
  zones.original = data?.originalDefaultTimeZone ?? ''
}

async function load() {
  error.value = null
  let data
  try { data = await api.get('rest/system') } catch { error.value = t('common.loadError'); return }
  if (!data) return
  showDate(data.date)
  for (const { type } of ZONES) tz[type] = zones[type]
}

async function saveTimeZone(type) {
  if (!tz[type] || tz[type] === zones[type]) return
  updatingTz.value = type
  try {
    const response = await fetch(`${APP_BASE}rest/system/timezone/${type}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'text/plain' }, body: tz[type] })
    // The server replaces an unknown time zone by GMT: show what it applied, and the date in this zone
    if (response.ok) {
      showDate((await api.get('rest/system'))?.date)
      tz[type] = zones[type]
    }
  } catch { /* silent — field keeps the user's edit */ } finally { updatingTz.value = null }
}

function refreshAll() {
  load()
  security.value?.load()
}

onMounted(() => {
  app.setBreadcrumbs(() => [{ title: t('nav.home'), to: '/' }, { title: t('system.breadcrumb') }, { title: t('system.info.title') }], { refresh: refreshAll })
  load()
})
</script>

<style scoped>
/* View-specific styling only — the page header chrome comes from
   <LjPageHeader> + the global `.lj-surface` class, which supplies the ink,
   pill, radius, mono, surface, card and border vars these dashboard cards
   read. */
.errline { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: rgb(var(--v-theme-error-text, var(--v-theme-error))); margin: 0 0 14px; }

.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
/* The session and the build are stacked beside the date */
@media (max-width: 1100px) { .grid { grid-template-columns: repeat(2, 1fr); } .card.date { grid-row: span 2; } }
@media (max-width: 720px) { .grid { grid-template-columns: 1fr; } .card.date { grid-row: auto; } }
.card { border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); background: linear-gradient(135deg, color-mix(in srgb, var(--c) 6%, var(--card)), var(--card)); box-shadow: var(--shadow); overflow: hidden; }
.card-head { display: flex; align-items: center; gap: 12px; padding: 14px 18px 8px; }
.ch-ic { width: 40px; height: 40px; border-radius: var(--radius-sm); flex: none; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, var(--c), color-mix(in srgb, var(--c) 70%, #000)); box-shadow: 0 8px 18px -8px color-mix(in srgb, var(--c) 65%, transparent); }
.card-head h3 { font-family: var(--font); font-weight: var(--bold); font-size: 17px; margin: 0; letter-spacing: -.02em; }
.card-body { padding: 0 18px 12px; }

/* "Report a bug" trigger in the header of the Build card. */
.bug-link { display: inline-flex; align-items: center; gap: 7px; margin-left: auto; padding: 5px 10px; border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink-2); font-family: var(--font); font-weight: 600; font-size: 13px; cursor: pointer; transition: background .14s, color .14s, border-color .14s; }
.bug-link:hover { background: var(--hover); color: var(--ink); border-color: var(--border-2); }
.bug-link :deep(.v-icon) { color: #d9701a; }

.frow { display: flex; align-items: center; gap: 12px; min-height: 34px; padding: 4px 8px; margin: 0 -8px; border-radius: 9px; border-bottom: 1px solid var(--border); transition: background .14s; }
.frow:hover { background: var(--hover); }
.frow:last-child { border-bottom: 0; }
.fk { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: var(--ink-3); flex: none; min-width: 130px; }
.fk :deep(.v-icon) { opacity: .7; }
.fv { font-size: 13.5px; color: var(--ink); margin-left: auto; text-align: right; display: inline-flex; align-items: center; gap: 8px; justify-content: flex-end; min-width: 0; overflow: hidden; }
.fv.mono { font-family: var(--mono); font-size: 12.5px; }
.fv.ellip { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A date, its timestamp below */
.fv.stamp { flex-direction: column; align-items: flex-end; gap: 0; line-height: 1.35; }
.stamp small { font-size: 11px; color: var(--ink-3); }
.vtxt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.copy { border: 0; background: transparent; cursor: pointer; color: var(--ink-3); display: inline-grid; place-items: center; padding: 3px; border-radius: 6px; flex: none; }
.copy:hover { color: var(--accent); background: var(--hover); }

.if-box { display: flex; flex: 0 1 152px; align-items: center; gap: 8px; min-width: 0; margin-left: auto; padding: 0 9px; height: 28px; border-radius: var(--radius-sm); border: var(--border-w) var(--lj-border-style, solid) var(--border-c); background: var(--surface); transition: border-color .15s; }
.if-box:focus-within { border-color: var(--accent); }
.if-box input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ink); font-family: var(--mono); font-size: 12.5px; text-align: right; }
.mspin.sm { width: 15px; height: 15px; border: 2px solid var(--border-2); border-top-color: var(--accent); border-radius: 50%; animation: sspin .7s linear infinite; flex: none; }
@keyframes sspin { to { transform: rotate(360deg); } }
</style>

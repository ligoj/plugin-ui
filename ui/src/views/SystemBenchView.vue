<!--
  SystemBenchView — performance diagnosis (Administration → Bench).
  Runs eight steps against rest/system/bench/*: API ping (no database), database ping, INSERT (multipart `nb`),
  SELECT, SELECT *, UPDATE, DELETE and a download measuring the bandwidth. Each step is split into layers by
  benchTiming.js: network (browser), UI → API hop (app-ui proxy `Server-Timing`), API, connection and database
  (bootstrap BenchResult). Five diagnosis cards answer "where is it slow?" first; the stacked steps give the detail.
  On an older server the missing steps answer 404 and show as not available, and the bars show what is measured.
-->
<template>
  <div class="bench lj-surface">
    <LjPageHeader :title="t('system.bench.heading')" :subtitle="t('system.bench.subtitle')"
      :crumbs="[{ icon: 'mdi-cog-outline', label: t('system.breadcrumb') }, { label: t('system.bench.title'), current: true }]">
      <template v-if="totalDuration != null" #actions>
        <div class="total-badge">
          <span class="tb-label">{{ t('system.bench.total') }}</span>
          <span class="tb-num">{{ fmt(totalDuration) }}<small>{{ t('system.bench.ms') }}</small></span>
        </div>
      </template>
    </LjPageHeader>

    <div class="panel-card help">
      <span class="help-ic"><v-icon size="20">mdi-database-clock-outline</v-icon></span>
      <p>{{ t('system.bench.help') }}</p>
    </div>

    <div class="ctrl">
      <label class="numfield">
        <v-icon size="17" class="nf-ic">mdi-counter</v-icon>
        <span class="nf-label">{{ t('system.bench.fieldNb') }}</span>
        <input v-model.number="nb" type="number" min="1" :max="MAX_ENTRIES" :aria-label="t('system.bench.fieldNb')" />
      </label>
      <div class="size">
        <span class="nf-label">{{ t('system.bench.size') }}</span>
        <LjSegmented v-model="downloadSize" :options="SIZES" />
      </div>
      <LjButton class="run-btn" icon="mdi-play" :loading="running" :disabled="running" @click="run">{{ t('system.bench.run') }}</LjButton>
      <LjButton class="copy-btn" variant="ghost" :icon="copied ? 'mdi-check' : 'mdi-content-copy'" :disabled="!canCopy" @click="copyReport">
        {{ copied ? t('system.bench.copied') : t('system.bench.copy') }}
      </LjButton>
    </div>

    <p v-if="error" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ error }}</p>

    <div v-if="hasRun" class="cards">
      <div v-for="c in cards" :key="c.key" class="card" :class="cardState(c)">
        <span class="cd-verdict">{{ cardLabel(c) }}</span>
        <span class="cd-label">{{ t(`system.bench.card.${c.key}`) }}</span>
        <span class="cd-num">
          <template v-if="c.value != null">{{ fmt(c.value) }}<small>{{ c.unit }}{{ c.clamped ? CLAMPED_MARK : '' }}</small></template>
          <template v-else>—</template>
        </span>
        <span class="cd-hint">{{ t(`system.bench.cardHint.${c.key}`) }}</span>
        <v-tooltip activator="parent" location="bottom" max-width="340">{{ t(`system.bench.cardTip.${c.key}`, tipParams(c.key)) }}</v-tooltip>
      </div>
    </div>

    <div class="panel-card steps">
      <div v-if="hasRun" class="legend">
        <span v-for="layer in LAYERS" :key="layer" class="lg-item"><i :class="`ly-${layer}`" />{{ t(`system.bench.layer.${layer}`) }}</span>
      </div>
      <div v-for="(r, i) in rows" :key="r.key" class="step" :class="r.status" :style="{ animationDelay: (i * 60) + 'ms' }">
        <span class="st-badge">{{ i + 1 }}</span>
        <span class="st-name">{{ t(`system.bench.step.${r.key}`) }}</span>
        <div class="st-bar">
          <template v-if="r.layers">
            <i v-for="layer in LAYERS" v-show="r.layers[layer]" :key="layer" :class="`ly-${layer}`" :style="{ width: barWidth(r.layers[layer]) + '%' }" />
          </template>
        </div>
        <span class="st-dur">
          <span v-if="r.status === 'running'" class="mspin sm" aria-hidden="true" />
          <template v-else-if="r.status === 'na'"><span class="st-na">{{ t('system.bench.notAvailable') }}</span></template>
          <template v-else-if="r.total != null">{{ fmt(r.total) }}<small>{{ t('system.bench.ms') }}</small></template>
          <template v-else>—</template>
        </span>
        <v-tooltip v-if="r.layers" activator="parent" location="top" max-width="360">
          <div v-for="layer in LAYERS" :key="layer">
            {{ t(`system.bench.layer.${layer}`) }}: {{ r.layers[layer] == null ? t('system.bench.notMeasured') : fmt(r.layers[layer]) + ' ' + t('system.bench.ms') + (r.layers.clampedLayers.includes(layer) ? CLAMPED_MARK : '') }}
          </div>
          <div v-if="r.browser?.setup != null">{{ t('system.bench.setup') }}: {{ fmt(r.browser.setup) }} {{ t('system.bench.ms') }}</div>
          <div v-if="r.result?.statements != null">{{ t('system.bench.statements') }}: {{ r.result.statements }}</div>
          <div v-if="r.result?.entries != null">{{ t('system.bench.entries') }}: {{ r.result.entries }}</div>
        </v-tooltip>
      </div>
      <ul v-if="notes.length" class="notes">
        <li v-for="note in notes" :key="note">{{ t(`system.bench.note.${note}`) }}</li>
      </ul>
      <p v-if="!hasRun" class="idle-hint">{{ t('system.bench.idle') }}</p>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useAppStore, useI18nStore, APP_BASE, LjPageHeader, LjButton, LjSegmented } from '@ligoj/host'
import { THRESHOLDS, LAYERS, CLAMPED_MARK, splitLayers, diagnose, formatReport, timedFetch } from '../benchTiming.js'

const app = useAppStore()
const i18n = useI18nStore()
const t = i18n.t

const MAX_ENTRIES = 10000
const DEFAULT_ENTRIES = 1000
const KIB = 1024
const SIZES = [
  { value: 256 * KIB, label: '256 KiB' },
  { value: 1024 * KIB, label: '1 MiB' },
  { value: 4096 * KIB, label: '4 MiB' },
  { value: 16384 * KIB, label: '16 MiB' },
]
const BENCH = `${APP_BASE}rest/system/bench/`

// `prepare` is @Consumes(FORM_URLENCODED, MULTIPART) / @Produces(TEXT_HTML): send FormData and parse the text.
// The API ping is warmed up once, unmeasured, then the fastest of 3 samples is kept: a single cold request pays the
// connection setup and reads as latency.
const STEPS = [
  { key: 'ping', path: 'ping', warmup: true, samples: 3 },
  { key: 'db-ping', path: 'ping/database?n=100' },
  { key: 'insert', path: 'prepare', method: 'POST', form: true, read: 'text' },
  { key: 'select', path: 'read' },
  { key: 'select-all', path: 'read/all' },
  { key: 'update', path: 'update', method: 'PUT' },
  { key: 'delete', path: 'delete', method: 'DELETE' },
  { key: 'download', path: 'download', read: 'arrayBuffer' },
]

const nb = ref(DEFAULT_ENTRIES)
// 4 MiB by default: 1 MiB stays in TCP slow start on high-latency links and understates the bandwidth
const downloadSize = ref(4096 * KIB)
const running = ref(false)
const hasRun = ref(false)
const error = ref(null)
const copied = ref(false)
let copiedTimer
const newRows = () => STEPS.map((s) => ({ key: s.key, status: 'idle', layers: null, result: null, browser: null, total: null, error: null }))
const rows = ref(newRows())

/** Entry count sent to INSERT, capped to 1..MAX_ENTRIES, the default when empty. */
const entries = computed(() => {
  const n = Math.round(Number(nb.value))
  return nb.value === '' || !Number.isFinite(n) ? DEFAULT_ENTRIES : Math.min(MAX_ENTRIES, Math.max(1, n))
})

const doneRows = computed(() => rows.value.filter((r) => r.status === 'done'))
const totalDuration = computed(() => (hasRun.value && !running.value && doneRows.value.length
  ? doneRows.value.reduce((sum, r) => sum + r.total, 0) : null))
const maxTotal = computed(() => Math.max(1, ...doneRows.value.map((r) => r.total)))
const cards = computed(() => diagnose(Object.fromEntries(doneRows.value.map((r) => [r.key, r]))))
const canCopy = computed(() => hasRun.value && !running.value)

// Step feeding each card: while the run is in progress, a card whose step has not run yet is pending, not unmeasured
const CARD_STEP = { latency: 'ping', hop: 'ping', bandwidth: 'download', database: 'db-ping', connection: 'db-ping' }
function cardState(card) {
  if (card.verdict) return card.verdict
  const source = rows.value.find((r) => r.key === CARD_STEP[card.key])
  return running.value && ['idle', 'running'].includes(source?.status) ? 'pending' : 'unmeasured'
}
function cardLabel(card) {
  const state = cardState(card)
  if (state === 'pending') return t('system.bench.pending')
  return state === 'unmeasured' ? t('system.bench.notMeasured') : t(`system.bench.verdict.${state}`)
}
const notes = computed(() => {
  const done = doneRows.value
  const list = []
  if (done.some((r) => r.layers.hopMerged)) list.push('hopMerged')
  else if (done.some((r) => r.result && !r.layers.flat && r.result.fromRequest === false)) list.push('notFromRequest')
  if (done.some((r) => r.layers.flat)) list.push('flat')
  if (done.some((r) => r.layers.clamped)) list.push('clamped')
  return list
})

function fmt(value) { return value < 10 ? value.toFixed(2) : value.toFixed(1) }
function barWidth(value) { return Math.max(0.5, value / maxTotal.value * 100) }
function tipParams(key) {
  const [good, check] = THRESHOLDS[key]
  return { good, check }
}

function request(step) {
  if (step.form) {
    const body = new FormData()
    body.append('nb', String(entries.value))
    return [`${BENCH}${step.path}`, { method: 'POST', body }]
  }
  if (step.key === 'download') {
    // Binary body: a JSON Accept header would get a 406 from the octet-stream endpoint
    return [`${BENCH}${step.path}?size=${downloadSize.value}`, { method: 'GET' }]
  }
  return [`${BENCH}${step.path}`, { method: step.method || 'GET', headers: { Accept: 'application/json' } }]
}

/** Measure a step: the optional warm-up is not measured, the fastest sample is kept. */
async function measure(step) {
  const read = step.read || 'json'
  if (step.warmup) await timedFetch(...request(step), { read })
  let best = null
  for (let i = step.samples || 1; i > 0; i--) {
    const sample = await timedFetch(...request(step), { read })
    if (!best || sample.browser.duration < best.browser.duration) best = sample
  }
  return best
}

/** INSERT answers its result as text: JSON, or a bare duration on very old servers. */
function parseText(text) {
  const trimmed = (text || '').trim()
  try { return JSON.parse(trimmed) } catch { /* not JSON */ }
  const n = Number(trimmed)
  return { duration: Number.isFinite(n) ? n : 0 }
}

async function run() {
  if (running.value) return
  running.value = true
  hasRun.value = true
  error.value = null
  copied.value = false
  rows.value = newRows()
  try {
    for (const [i, step] of STEPS.entries()) {
      const row = rows.value[i]
      row.status = 'running'
      try {
        const { data, browser, proxy } = await measure(step)
        const result = step.key === 'download' ? null : step.read === 'text' ? parseText(data) : data
        Object.assign(row, { status: 'done', result, browser, total: browser.duration, layers: splitLayers({ browser: browser.duration, proxy, result }) })
      } catch (e) {
        if (e.status === 404) {
          // Older server: the step does not exist there
          row.status = 'na'
          continue
        }
        row.status = 'error'
        row.error = e.message || String(e)
        error.value = t('system.bench.failed', { step: t(`system.bench.step.${step.key}`), message: e.message || String(e) })
        break
      }
    }
  } finally {
    running.value = false
  }
}

async function copyReport() {
  const text = formatReport({ date: new Date(), agent: navigator.userAgent, cards: cards.value, steps: rows.value, notes: notes.value, t })
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard API unavailable')
    await navigator.clipboard.writeText(text)
  } catch {
    // Plain-HTTP hosts have no clipboard API: legacy copy through a hidden textarea
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.className = 'bench-copy'
    document.body.appendChild(ta)
    ta.select()
    try { document.execCommand('copy') } catch { /* the user can still copy from the page */ }
    ta.remove()
  }
  copied.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => { copied.value = false }, 2000)
}

onMounted(() => {
  app.setBreadcrumbs(() => [{ title: t('nav.home'), to: '/' }, { title: t('system.breadcrumb') }, { title: t('system.bench.title') }])
})
</script>

<style scoped>
/* View-specific styling only: chrome comes from the shared host components and the global `.lj-surface` class.
   Layer colours are view-local custom properties. */
.bench {
  --bench-network: #2f6df6; --bench-hop: #14a39a; --bench-api: #7c4dff; --bench-connection: #e8a317; --bench-database: #e4572e;
  --bench-good: #1d9d63; --bench-check: #e8a317; --bench-slow: #e4572e;
}
.total-badge { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; padding: 10px 18px; border-radius: var(--radius); border: var(--border-w) var(--lj-border-style, solid) color-mix(in srgb, var(--accent) 30%, var(--border)); background: linear-gradient(135deg, rgba(var(--v-theme-secondary), .1), var(--card)); }
.tb-label { font-family: var(--font); font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: var(--ink-3); }
.tb-num { font-family: var(--mono); font-weight: 700; font-size: 24px; line-height: 1; color: var(--accent); }
.tb-num small { font-size: 13px; margin-left: 2px; }

.panel-card { border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); background: var(--card); box-shadow: var(--shadow); margin-bottom: 16px; }
.help { display: flex; align-items: center; gap: 14px; padding: 16px 18px; }
.help-ic { width: 42px; height: 42px; border-radius: var(--radius-sm); flex: none; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, #2f6df6, #1e40af); box-shadow: 0 8px 18px -8px rgba(47, 109, 246, .55); }
.help p { margin: 0; font-size: 13.5px; color: var(--ink-2); font-weight: 500; line-height: 1.5; }

.ctrl { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
.numfield { display: inline-flex; align-items: center; gap: 8px; padding: 0 14px; height: 46px; border-radius: var(--radius-sm); border: var(--border-w) var(--lj-border-style, solid) var(--border-c); background: var(--surface); width: 200px; transition: border-color .15s; }
.numfield:focus-within { border-color: var(--border-2); }
.nf-ic { color: var(--ink-3); }
.nf-label { font-size: 12px; font-weight: 600; color: var(--ink-3); }
.numfield input { flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font-family: var(--mono); font-size: 15px; font-weight: 600; min-width: 0; }
.size { display: inline-flex; align-items: center; gap: 8px; }

.errline { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: rgb(var(--v-theme-error-text, var(--v-theme-error))); margin: 0 0 14px; }

.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-bottom: 16px; }
.card { position: relative; display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: var(--radius); background: var(--card); box-shadow: var(--shadow); border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-top: 3px solid var(--card-tone, var(--border-c)); }
.card.good { --card-tone: var(--bench-good); }
.card.check { --card-tone: var(--bench-check); }
.card.slow { --card-tone: var(--bench-slow); }
.card.pending { --card-tone: var(--accent); }
.card.pending .cd-verdict { animation: pulse 1.2s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .card.pending .cd-verdict { animation: none; } }
.cd-verdict { align-self: flex-start; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; padding: 1px 8px; border-radius: 999px; color: var(--card-tone, var(--ink-3)); background: color-mix(in srgb, var(--card-tone, var(--ink-3)) 14%, transparent); }
.cd-label { font-size: 12.5px; font-weight: 600; color: var(--ink-2); }
.cd-num { font-family: var(--mono); font-weight: 700; font-size: 22px; line-height: 1.1; color: var(--ink); }
.cd-num small { font-size: 12px; margin-left: 3px; color: var(--ink-3); }
.cd-hint { font-size: 11.5px; color: var(--ink-3); }

.steps { padding: 8px 18px; }
.legend { display: flex; flex-wrap: wrap; gap: 14px; padding: 10px 0 4px; font-size: 12px; color: var(--ink-3); font-weight: 600; }
.lg-item { display: inline-flex; align-items: center; gap: 6px; }
.lg-item i { width: 12px; height: 8px; border-radius: 3px; display: inline-block; }
.step { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--border); animation: rowin .34s cubic-bezier(.2, .7, .3, 1) both; }
@keyframes rowin { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .step { animation: none; } .st-bar i { transition: none; } .mspin { animation: none; } }
.step:last-of-type { border-bottom: 0; }
.st-badge { width: 26px; height: 26px; border-radius: var(--radius-sm); flex: none; display: grid; place-items: center; font-family: var(--mono); font-weight: 700; font-size: 12px; color: var(--ink-3); background: var(--pill); transition: background .2s, color .2s; }
.step.done .st-badge { color: #fff; background: linear-gradient(135deg, #1d9d63, #15784b); }
.step.running .st-badge { color: #fff; background: linear-gradient(135deg, #ff9436, #ff5a52); }
.step.error .st-badge { color: #fff; background: rgb(var(--v-theme-error)); }
.st-name { font-family: var(--mono); font-weight: 600; font-size: 13px; color: var(--ink); width: 130px; flex: none; }
.step.na .st-name { color: var(--ink-3); }
.st-bar { flex: 1; display: flex; height: 10px; border-radius: 5px; background: var(--pill); overflow: hidden; }
.st-bar i { display: block; height: 100%; transition: width .5s cubic-bezier(.2, .7, .3, 1); }
.ly-network { background: var(--bench-network); }
.ly-hop { background: var(--bench-hop); }
.ly-api { background: var(--bench-api); }
.ly-connection { background: var(--bench-connection); }
.ly-database { background: var(--bench-database); }
.st-dur { font-family: var(--mono); font-weight: 700; font-size: 14px; color: var(--ink-2); min-width: 92px; text-align: right; display: inline-flex; justify-content: flex-end; align-items: center; }
.st-dur small { font-size: 11px; color: var(--ink-3); margin-left: 2px; }
.st-na { font-family: var(--font); font-size: 12px; font-weight: 600; color: var(--ink-3); }
.notes { margin: 6px 0 4px; padding-left: 18px; font-size: 12px; color: var(--ink-3); line-height: 1.6; }
.idle-hint { margin: 0; padding: 14px 0 6px; font-size: 13px; color: var(--ink-3); font-weight: 500; text-align: center; }

.mspin { width: 14px; height: 14px; border: 2px solid var(--border-2); border-top-color: var(--accent); border-radius: 50%; animation: sspin .7s linear infinite; }
@keyframes sspin { to { transform: rotate(360deg); } }
</style>

<style>
/* Hidden textarea of the legacy report copy, appended to the body */
.bench-copy { position: fixed; top: 0; left: 0; width: 1px; height: 1px; opacity: 0; }
</style>

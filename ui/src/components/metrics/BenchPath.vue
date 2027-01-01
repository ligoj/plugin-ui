<!--
  BenchPath — the path of a request from this browser to the database, with the measured time of each part (useBench.js):
  a dot travels each part, slower when it takes longer. Each measure opens the bench page, and a container its own details.
-->
<template>
  <section class="bench-path" data-id="bench">
    <div class="bp-head">
      <h2>{{ t('system.metrics.bench') }}<v-icon size="16" class="help">mdi-information-outline<v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.bench')" :text="t('system.metrics.benchTip')" /></v-tooltip></v-icon></h2>
      <div class="bp-tools">
        <ResourceLink v-for="e in extras" :key="e.key" :link="benchLink" class="extra" :class="e.state" :data-id="e.key" :tip="e.tip">
          <v-icon size="15" class="verdict">{{ ICONS[e.state] }}</v-icon>{{ t(`system.bench.card.${e.key}`) }}<b>{{ e.text }}</b>
        </ResourceLink>
        <LjButton class="bench-run" variant="ghost" icon="mdi-play" :loading="bench.running.value" @click="bench.run(WITH_DOWNLOAD)">{{ t('system.metrics.benchRun') }}<v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.benchRun')" :text="t('system.metrics.benchRunTip')" /></v-tooltip></LjButton>
        <ResourceLink :link="benchLink" class="full" :tip="{ title: t('system.metrics.benchFull'), text: t('system.metrics.benchFullTip') }"><v-icon size="17">mdi-speedometer</v-icon>{{ t('system.metrics.benchFull') }}</ResourceLink>
      </div>
    </div>
    <p v-if="bench.failed.value" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ t('system.bench.failed', { step: t(`system.bench.step.${bench.failed.value.key}`), message: bench.failed.value.message }) }}</p>
    <p v-else-if="old" class="old">{{ t('system.metrics.benchOld') }}</p>

    <div class="path">
      <template v-for="s in stations" :key="s.id">
        <ResourceLink class="stn" :data-id="s.id" :link="s.link" :action="s.action" :tip="{ title: t(`system.metrics.station.${s.id}`), text: s.tip }" location="bottom">
          <span class="stn-ic"><v-icon size="24">{{ s.icon }}</v-icon></span><b>{{ t(`system.metrics.station.${s.id}`) }}</b><small>{{ s.text }}</small>
        </ResourceLink>
        <ResourceLink v-if="s.leg" class="leg" :class="s.leg.state" :data-id="s.leg.key" :link="benchLink" :style="{ '--t': `${s.leg.travel}s` }" :tip="s.leg.tip" location="bottom">
          <span class="leg-val"><v-icon size="15" class="verdict">{{ ICONS[s.leg.state] }}</v-icon>{{ s.leg.text }}</span>
          <span class="wire"><i /></span>
          <span class="leg-name">{{ t(`system.bench.card.${s.leg.key}`) }}<small>{{ t(`system.bench.cardHint.${s.leg.key}`) }}</small></span>
        </ResourceLink>
      </template>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { LjButton, useI18nStore } from '@ligoj/host'
import ResourceLink from './ResourceLink.vue'
import { THRESHOLDS } from '../../benchTiming.js'
import { formatMeasure } from '../../metricsAlerts.js'
import { link } from '../../securityLinks.js'

const WITH_DOWNLOAD = ['ping', 'db-ping', 'download']
const ICONS = { good: 'mdi-check-circle', check: 'mdi-alert', slow: 'mdi-alert-octagon', pending: 'mdi-timer-sand', unmeasured: 'mdi-minus-circle-outline' }

const props = defineProps({
  /** The bench of useBench.js. */
  bench: { type: Object, required: true },
  /** The product and the version of the database. */
  database: { type: String, default: '' },
})
const emit = defineEmits(['show'])
const i18n = useI18nStore()
const t = i18n.t
const benchLink = link('bench')

/** A dot goes through a part in about 1 second for 1 ms, and 4 for half a second: the scale of what a user feels. */
const travel = (ms) => Math.round((0.9 + Math.log10(1 + Math.max(0, ms ?? 1)) * 1.15) * 100) / 100

const measures = computed(() => Object.fromEntries(props.bench.cards.value.map((c) => {
  const state = props.bench.stateOf(c)
  const [good, check] = THRESHOLDS[c.key]
  const verdict = state === 'pending' ? t('system.bench.pending') : state === 'unmeasured' ? t('system.bench.notMeasured') : t(`system.bench.verdict.${state}`)
  return [c.key, { key: c.key, state, tip: { title: t(`system.bench.card.${c.key}`), text: t(`system.bench.cardTip.${c.key}`, { good, check }), meta: verdict }, travel: travel(c.value), text: c.value == null ? (state === 'pending' ? '…' : verdict) : `${formatMeasure(c.value, i18n.locale)} ${c.unit}` }]
})))
const extras = computed(() => [measures.value.connection, measures.value.bandwidth])
const old = computed(() => props.bench.hasRun.value && !props.bench.running.value && props.bench.rows.value.every((r) => r.status === 'na'))

const stations = computed(() => {
  const own = props.bench.rows.value.find((r) => r.key === 'ping')?.layers?.api
  const work = own == null ? '—' : `${formatMeasure(own, i18n.locale)} ms`
  return [
    { id: 'browser', icon: 'mdi-monitor', tip: t('system.metrics.station.browserTip'), leg: measures.value.latency },
    { id: 'ui', icon: 'mdi-application-outline', tip: t('system.metrics.station.uiTip'), leg: measures.value.hop },
    { id: 'api', icon: 'mdi-api', text: own == null ? '' : work, tip: t('system.metrics.station.apiTip', { span: work }), link: link('actuator', 'health'), leg: measures.value.database },
    { id: 'database', icon: 'mdi-database', text: props.database, tip: t('system.metrics.station.databaseTip', { product: props.database }).trim(), action: () => emit('show', 'database') },
  ]
})
</script>

<style scoped>
.bench-path { --good: #1d9d63; --check: #e8a317; --slow: #e4572e; container-type: inline-size; margin-bottom: 16px; padding: 14px 18px 18px; border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); background: var(--card); box-shadow: var(--shadow); }
.bp-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-bottom: 14px; }
h2 { display: flex; align-items: center; gap: 6px; margin: 0; font-family: var(--font); font-weight: var(--bold); font-size: 17px; letter-spacing: -.02em; }
.help { color: var(--ink-3); }
.bp-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.bp-tools :deep(.lj-btn) { padding: 7px 13px; font-size: 13px; }
.extra, .full { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; font-size: 12.5px; color: var(--ink-2); }
.extra { background: var(--pill); }
.extra b { color: var(--ink); font-weight: 700; }
.extra.unmeasured b { color: inherit; font-weight: 500; }
.full { font-weight: 700; }
.extra.res:hover, .full.res:hover { background: var(--hover); color: var(--ink); }
.errline, .old { display: flex; align-items: center; gap: 6px; margin: 0 0 12px; font-size: 13px; color: var(--ink-2); }
.errline { font-weight: 600; color: rgb(var(--v-theme-error-text, var(--v-theme-error))); }

.good { --v: var(--good); } .check { --v: var(--check); } .slow { --v: var(--slow); }
.pending, .unmeasured { --v: var(--ink-3); }
.verdict { color: var(--v); }
.path { display: flex; align-items: flex-start; }
.stn { flex: none; display: flex; flex-direction: column; align-items: center; gap: 2px; width: 112px; text-align: center; }
.stn-ic { display: grid; place-items: center; width: 52px; height: 52px; margin-bottom: 5px; border-radius: 50%; color: var(--ink); background: var(--pill); transition: background .16s, transform .16s; }
.stn.res:hover .stn-ic { transform: translateY(-2px); background: var(--hover); box-shadow: var(--shadow); }
.stn b { font-size: 13px; font-weight: 700; color: var(--ink); }
.stn small { font-size: 12px; color: var(--ink-3); }
/* The wire is at the height of the centre of the containers */
.leg { flex: 1 1 0; display: flex; flex-direction: column; align-items: center; min-width: 90px; margin: 0 -18px; padding-bottom: 4px; border-radius: var(--radius-sm); }
.leg-val { display: inline-flex; align-items: center; gap: 5px; height: 22px; font-size: 14px; font-weight: 700; color: var(--ink); white-space: nowrap; }
.wire { position: relative; width: 100%; height: 8px; }
.wire::before { content: ''; position: absolute; inset: 3px 0; border-radius: 1px; background: color-mix(in srgb, var(--v) 45%, transparent); transition: background .2s; }
.leg.res:hover .wire::before { background: var(--v); }
.leg-name { display: flex; flex-direction: column; align-items: center; margin-top: 3px; font-size: 12px; font-weight: 600; line-height: 1.35; color: var(--ink-2); }
.leg-name small { font-size: 11.5px; font-weight: 500; color: var(--ink-3); }
/* The mark is as wide as the wire, so its move is its own width: a transform, without layout */
.wire i { position: absolute; inset: 0; animation: go var(--t) cubic-bezier(.45, 0, .55, 1) infinite alternate; }
.wire i::before { content: ''; position: absolute; width: 8px; height: 8px; border-radius: 50%; background: var(--v); box-shadow: 0 0 0 2px var(--card); }
@keyframes go { to { transform: translateX(calc(100% - 8px)); } }
@keyframes go-down { to { transform: translateY(calc(100% - 8px)); } }
.leg.pending .leg-val { animation: wait 1.2s ease-in-out infinite; }
@keyframes wait { 50% { opacity: .4; } }
.leg.unmeasured .wire i { display: none; }

@container (max-width: 640px) {
  .path { flex-direction: column; align-items: stretch; }
  .stn { flex-direction: row; gap: 12px; width: auto; text-align: left; }
  .stn-ic { width: 44px; height: 44px; margin: 0; }
  .leg { flex-direction: row; gap: 10px; margin: 0; padding: 4px 0 4px 21px; }
  .leg-name { order: 2; flex-direction: row; gap: 6px; margin: 0; }
  .wire { order: -1; width: 2px; height: 34px; }
  .wire::before { inset: 0; }
  .wire i::before { left: -3px; }
  .wire i { animation-name: go-down; }
}
@media (prefers-reduced-motion: reduce) { .wire i { animation: none; display: none; } .leg.pending .leg-val { animation: none; } .stn-ic { transition: none; } }
</style>

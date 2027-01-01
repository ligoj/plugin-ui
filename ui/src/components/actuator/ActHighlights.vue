<!--
  ActHighlights — the key metrics of the API runtime as cards: memory, CPU, uptime, threads and disk, with a ring when
  there is a maximum, and a trend once read several times. Shown by the actuator metrics view and by the Metrics page. A
  card opens its metric. A metric this API does not have, or refuses, is left out: nothing is shown without any of them.
-->
<template>
  <div v-if="!cards || cards.length" class="hl"><div class="hl-grid" :class="{ loading: !cards }" :aria-busy="!cards">
    <ResourceLink v-for="h in cards" :key="h.name" class="hl-card" :class="h.level" :link="link('metric', h.name)" :style="{ '--c': h.color }" :tip="{ title: h.label, text: h.text, meta: h.name }">
      <span class="hl-top">
        <MetricRing :value="h.pct" :label="h.label" :color="LEVEL_COLORS[h.level] ?? h.color"><v-icon size="20" :color="h.color">{{ h.icon }}</v-icon></MetricRing>
        <span class="hl-txt"><span class="hl-label">{{ h.label }}<v-icon v-if="LEVEL_COLORS[h.level]" size="14" role="img" :aria-label="i18n.t(`system.metrics.level.${h.level}`)" :color="LEVEL_COLORS[h.level]">mdi-alert</v-icon></span>
          <span class="hl-val">{{ h.display }}<small>{{ h.sub }}</small></span></span>
      </span>
      <TrendLine v-if="h.trend" :values="h.trend" :color="h.color" />
    </ResourceLink>
  </div></div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { useI18nStore } from '@ligoj/host'
import MetricRing from '../metrics/MetricRing.vue'
import ResourceLink from '../metrics/ResourceLink.vue'
import TrendLine from '../metrics/TrendLine.vue'
import { formatSpan, levelOf, loadHighlights } from '../../metricFormat.js'
import { link } from '../../securityLinks.js'

const LEVEL_COLORS = { warning: '#e8a317', critical: '#e4572e' }
/** The values kept for the trend: 5 minutes when read every 10 seconds. */
const MAX_SAMPLES = 31
/** Without a read for this time, in milliseconds, the trend starts again: a line would hide the hole. */
const MAX_HOLE = 60000
/** The level comes from the last values: a short CPU peak is not an alert. */
const LEVEL_SAMPLES = 3

const props = defineProps({
  /** Reads an actuator path, such as `metrics/process.uptime`. */
  fetch: { type: Function, default: null },
  /** The names of the known metrics, all of them are tried when absent. */
  names: { type: Array, default: undefined },
})
/** `read`: the cards, each time they are read. */
const emit = defineEmits(['read'])
const i18n = useI18nStore()
/** null until the first answer. */
const cards = ref(null)
/** The last values of each metric: `{ time, raw, heat }`. */
const samples = new Map()

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length

/** Add the trend, the level and the text of the tooltip to a card. */
function follow(card, time) {
  const before = samples.get(card.name) ?? []
  const all = [...(time - before.at(-1)?.time > MAX_HOLE ? [] : before), { time, raw: card.raw, heat: card.heat }].slice(-MAX_SAMPLES)
  samples.set(card.name, all)
  const heats = all.slice(-LEVEL_SAMPLES).map((s) => s.heat).filter((heat) => heat != null)
  const values = all.map((s) => s.raw)
  const trend = card.steady || all.length < 2 ? null : values
  const lines = [card.tip, card.watched, trend && i18n.t('system.metrics.trend', { span: formatSpan((time - all[0].time) / 1000, i18n.locale), min: card.format(Math.min(...values)), max: card.format(Math.max(...values)) })]
  return { ...card, trend, level: levelOf(heats.length ? mean(heats) : undefined, card.limits), text: lines.filter(Boolean).join('\n') }
}

let token = 0
async function load() {
  const current = ++token
  const answer = props.fetch ? await loadHighlights(props.fetch, i18n.t, i18n.locale, props.names) : []
  // Only the last read counts
  if (current !== token) return
  const time = Date.now()
  cards.value = answer.map((card) => follow(card, time))
  emit('read', cards.value)
}

onMounted(load)
// The labels and the values are in the language of the page
watch(() => i18n.locale, load)
defineExpose({ load })
</script>

<style scoped>
.hl { container-type: inline-size; margin-bottom: 18px; }
.hl-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; }
@container (max-width: 1040px) { .hl-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@container (max-width: 620px) { .hl-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
/* The room of one row of cards */
.hl-grid.loading { min-height: 112px; }
.hl-card { display: flex; flex-direction: column; justify-content: space-between; gap: 6px; min-height: 112px; border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); padding: 12px; background: var(--surface); box-shadow: var(--shadow); transition: transform .16s, border-color .16s; }
.hl-card.res:hover { transform: translateY(-2px); border-color: var(--c); }
.hl-top { display: flex; align-items: center; gap: 9px; }
.hl-txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.hl-label { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; line-height: 1.25; color: var(--ink-2, rgba(var(--v-theme-on-surface), .7)); }
.hl-val { font-family: var(--font); font-weight: var(--bold, 800); font-size: 19px; color: var(--ink); line-height: 1.15; }
.hl-val small { display: block; min-height: 1.25em; font-size: 12px; line-height: 1.25; white-space: nowrap; font-weight: 500; color: var(--ink-3, rgba(var(--v-theme-on-surface), .5)); }
@media (prefers-reduced-motion: reduce) { .hl-card { transition: none; } .hl-card.res:hover { transform: none; } }
</style>

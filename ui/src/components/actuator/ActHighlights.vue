<!--
  ActHighlights — the key metrics of the API runtime as cards: memory, CPU, uptime, threads and disk, with a bar when
  there is a maximum. Shown by the actuator metrics view and by the Metrics page. A metric this API does not have, or
  refuses, is left out: nothing is shown without any of them.
-->
<template>
  <div v-if="!cards || cards.length" class="hl"><div class="hl-grid" :class="{ loading: !cards }" :aria-busy="!cards">
    <div v-for="h in cards" :key="h.name" class="hl-card" :style="{ '--c': h.color }">
      <div class="hl-top"><span class="hl-ic"><v-icon size="20">{{ h.icon }}</v-icon></span><span class="hl-label">{{ h.label }}</span></div>
      <div class="hl-val">{{ h.display }}<small v-if="h.sub">{{ h.sub }}</small></div>
      <div v-if="h.pct != null" class="hl-bar" role="meter" :aria-label="h.label" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="h.pct"><i :style="{ width: h.pct + '%' }" /></div>
      <v-tooltip activator="parent" location="top"><LjTip :title="h.label" :text="h.tip" :meta="h.name" /></v-tooltip>
    </div>
  </div></div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { useI18nStore } from '@ligoj/host'
import { loadHighlights } from '../../metricFormat.js'

const props = defineProps({
  /** Reads an actuator path, such as `metrics/process.uptime`. */
  fetch: { type: Function, default: null },
  /** The names of the known metrics, all of them are tried when absent. */
  names: { type: Array, default: undefined },
})
const i18n = useI18nStore()
/** null until the first answer. */
const cards = ref(null)

async function load() {
  cards.value = props.fetch ? await loadHighlights(props.fetch, i18n.t, i18n.locale, props.names) : []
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
@container (max-width: 500px) { .hl-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
/* The room of one row of cards */
.hl-grid.loading { min-height: 102px; }
.hl-card { border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); padding: 12px 14px; background: var(--surface); box-shadow: var(--shadow); cursor: default; }
.hl-top { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.hl-ic { width: 30px; height: 30px; border-radius: var(--radius-sm); display: grid; place-items: center; background: color-mix(in srgb, var(--c, #2f6df6) 16%, transparent); color: var(--c, #2f6df6); }
.hl-label { font-size: 12px; font-weight: 600; color: var(--ink-2, rgba(var(--v-theme-on-surface), .7)); }
.hl-val { font-family: var(--font); font-weight: var(--bold, 800); font-size: 22px; color: var(--ink); line-height: 1.1; white-space: nowrap; }
.hl-val small { margin-left: 4px; font-size: 12px; white-space: nowrap; font-weight: 500; color: var(--ink-3, rgba(var(--v-theme-on-surface), .5)); }
.hl-bar { margin-top: 8px; height: 6px; border-radius: 999px; background: var(--pill); overflow: hidden; }
.hl-bar i { display: block; height: 100%; border-radius: 999px; background: var(--c, #2f6df6); transition: width .4s; }
</style>

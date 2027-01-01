<!--
  TrendLine — the last values of a metric as a small line, without axis: the tooltip of its card gives the extremes. The
  scale covers at least a fifth of the highest value, so a small noise does not look like a trend.
-->
<template>
  <span class="trend" :style="{ '--c': color }" aria-hidden="true">
    <svg viewBox="0 0 100 24" preserveAspectRatio="none">
      <path :d="`${line} L100 24 L0 24 Z`" class="area" />
      <path :d="line" class="line" vector-effect="non-scaling-stroke" />
    </svg>
    <i :style="{ top: `${(points.at(-1)[1] / 24) * 100}%` }" />
  </span>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  /** At least two values. */
  values: { type: Array, required: true },
  color: { type: String, required: true },
})

const points = computed(() => {
  const low = Math.min(...props.values)
  const high = Math.max(...props.values)
  const extent = Math.max(high - low, high * 0.2) || 1
  const middle = (low + high) / 2
  const last = props.values.length - 1
  return props.values.map((v, i) => [Math.round((i / last) * 1000) / 10, Math.round((12 - ((v - middle) / extent) * 16) * 100) / 100])
})
const line = computed(() => `M${points.value.map((p) => p.join(' ')).join(' L')}`)
</script>

<style scoped>
.trend { position: relative; display: block; height: 24px; margin-right: 5px; }
svg { display: block; width: 100%; height: 100%; overflow: visible; }
.line { fill: none; stroke: var(--c); stroke-width: 2px; stroke-linejoin: round; stroke-linecap: round; }
.area { fill: var(--c); opacity: .1; }
/* The last value, ringed by the surface to stay readable over the line */
i { position: absolute; right: -5px; width: 8px; height: 8px; margin-top: -4px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 2px var(--surface); transition: top .4s; }
@media (prefers-reduced-motion: reduce) { i { transition: none; } }
</style>

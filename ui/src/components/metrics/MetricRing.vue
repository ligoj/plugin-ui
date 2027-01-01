<!--
  MetricRing — a percentage as a ring around its content, an icon or a figure. The ring fills when it appears, then moves
  to each new value. Without value, only the track is drawn.
-->
<template>
  <span class="ring" :style="{ '--size': `${size}px`, '--c': color }" v-bind="value == null ? {} : { role: 'meter', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': value }">
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" :r="18 - stroke / 2 + 1" class="track" :stroke-width="stroke" />
      <circle v-if="value" cx="20" cy="20" :r="18 - stroke / 2 + 1" class="fill" pathLength="100" :stroke-width="stroke" :style="{ strokeDasharray: `${Math.min(100, value)} 100` }" />
    </svg>
    <span class="in"><slot /></span>
  </span>
</template>

<script setup>
defineProps({
  /** From 0 to 100, null when unknown. */
  value: { type: Number, default: null },
  label: { type: String, required: true },
  color: { type: String, default: '#2f6df6' },
  size: { type: Number, default: 46 },
  /** In the 40 units of the drawing. */
  stroke: { type: Number, default: 4 },
})
</script>

<style scoped>
.ring { position: relative; display: inline-grid; place-items: center; flex: none; width: var(--size); height: var(--size); }
svg { position: absolute; inset: 0; transform: rotate(-90deg); }
circle { fill: none; }
.track { stroke: color-mix(in srgb, var(--c) 16%, transparent); }
.fill { stroke: var(--c); stroke-linecap: round; transition: stroke-dasharray .7s cubic-bezier(.2, .7, .3, 1), stroke .3s; animation: ring-in .9s cubic-bezier(.2, .7, .3, 1); }
@keyframes ring-in { from { stroke-dasharray: 0 100; } }
.in { position: relative; display: inline-flex; flex-direction: column; align-items: center; line-height: 1.1; }
@media (prefers-reduced-motion: reduce) { .fill { animation: none; transition: none; } }
</style>

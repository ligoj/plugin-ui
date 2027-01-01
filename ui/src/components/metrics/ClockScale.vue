<!--
  ClockScale — how far a clock is from the one of the API, from 30 seconds behind to 30 seconds ahead. The scale is
  logarithmic: a few milliseconds and a few seconds are both readable. The green part needs no action.
-->
<template>
  <span class="scale" role="img" :aria-label="`${t('system.metrics.clockScale')}: ${text}`">
    <i class="safe" :style="{ left: `${CLOCK_SAFE[0]}%`, right: `${100 - CLOCK_SAFE[1]}%` }" /><i class="zero" />
    <i v-if="offset != null" class="dot" :class="level" :style="{ left: `${clockPosition(offset)}%` }" />
  </span>
</template>

<script setup>
import { useI18nStore } from '@ligoj/host'
import { CLOCK_SAFE, clockPosition } from '../../systemMetrics.js'

defineProps({
  /** In milliseconds, null when unknown. */
  offset: { type: Number, default: null },
  /** The status of the clock: `ok`, `warn` or `error`. */
  level: { type: String, required: true },
  text: { type: String, required: true },
})
const t = useI18nStore().t
</script>

<style scoped>
.scale { position: relative; display: block; height: 12px; margin: 2px 6px 4px; }
.scale::before { content: ''; position: absolute; inset: 4px 0; border-radius: 2px; background: color-mix(in srgb, #e4572e 24%, transparent); }
.safe { position: absolute; top: 4px; bottom: 4px; background: var(--card); }
.safe::after { content: ''; position: absolute; inset: 0 2px; background: color-mix(in srgb, #1d9d63 34%, transparent); }
.zero { position: absolute; left: calc(50% - 1px); top: 0; bottom: 0; width: 2px; background: var(--ink-3); }
.dot { position: absolute; top: 0; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; background: #1d9d63; box-shadow: 0 0 0 2px var(--card); transition: left .6s cubic-bezier(.2, .7, .3, 1); animation: from-zero .8s cubic-bezier(.2, .7, .3, 1); }
.dot.warn { background: #e8a317; }
.dot.error { background: #e4572e; }
@keyframes from-zero { from { left: 50%; } }
@media (prefers-reduced-motion: reduce) { .dot { animation: none; transition: none; } }
</style>

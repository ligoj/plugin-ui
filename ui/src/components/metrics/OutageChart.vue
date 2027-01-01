<!--
  OutageChart — the number of nodes with an outage in each period, as columns. The pointer, or the arrow keys, tell the
  parent which period to detail; a click, Enter or Space choose it (`choose`).
-->
<template>
  <div ref="row" class="outages" :class="{ picking: chosen != null }" role="slider" tabindex="0" aria-readonly="true" :aria-label="t('system.metrics.outagesByPeriod')" aria-valuemin="0" :aria-valuemax="last"
    :aria-valuenow="index" :aria-valuetext="describe(index)" @pointermove="follow" @pointerleave="leave" @click="follow($event), pick()" @focus="focus" @blur="leave" @keydown="keydown">
    <i v-for="(count, i) in counts" :key="i" :class="{ on: shown && i === index, chosen: i === chosen, some: count }" :style="count ? { height: `${Math.round((count / highest) * 100)}%` } : null" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18nStore } from '@ligoj/host'
import { usePointedMark } from '../../usePointedMark.js'

const props = defineProps({
  /** The number of nodes of each period. */
  counts: { type: Array, required: true },
  /** The chosen period, null without. */
  chosen: { type: Number, default: null },
  /** The text of a period. */
  describe: { type: Function, required: true },
})
const emit = defineEmits(['point', 'leave', 'choose'])
const t = useI18nStore().t

const row = ref(null)
const { index, last, shown, point, follow, leave, move } = usePointedMark(row, () => props.counts.length, emit)
const highest = computed(() => Math.max(1, ...props.counts))

const pick = () => emit('choose', index.value)
/** A click also gives the focus: the pointed period stays. */
const focus = () => { if (!shown.value) point(index.value) }
function keydown(event) {
  if (event.key !== 'Enter' && event.key !== ' ') { move(event); return }
  event.preventDefault()
  pick()
}
</script>

<style scoped>
.outages { display: flex; align-items: flex-end; gap: 2px; height: 56px; padding-top: 4px; border-bottom: 1px solid var(--border-2); border-radius: 4px 4px 0 0; cursor: pointer; touch-action: pan-y; }
.outages:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 3px; }
/* The hit area of a period is the whole height: the marks only draw */
i { flex: 1 1 0; min-width: 0; height: 2px; border-radius: 2px 2px 0 0; background: rgba(var(--v-theme-on-surface), .12); transition: opacity .12s, height .5s cubic-bezier(.2, .7, .3, 1); transform-origin: bottom; }
i.some { min-height: 5px; background: #e4572e; animation: grow .6s cubic-bezier(.2, .7, .3, 1) both; }
@keyframes grow { from { transform: scaleY(0); } }
.outages:has(.on) i.some:not(.on), .picking i.some:not(.chosen, .on) { opacity: .45; }
i.on:not(.some) { background: var(--ink-3); }
@media (prefers-reduced-motion: reduce) { i { transition: none; } i.some { animation: none; } }
</style>

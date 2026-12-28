<!--
  AvailabilityStrip — the history of a node as one mark per period: green when up, red from the bottom by its down share,
  a baseline when nothing is known. The height carries the information, not only the colour. The pointer, or the arrow
  keys, tell the parent which period to detail.
-->
<template>
  <div ref="strip" class="strip" role="slider" tabindex="0" aria-readonly="true" :aria-label="label" aria-valuemin="0" :aria-valuemax="last"
    :aria-valuenow="index" :aria-valuetext="describe(index)" @pointermove="follow" @pointerdown="follow" @pointerleave="leave"
    @focus="point(index)" @blur="leave" @keydown="move">
    <i v-for="(ratio, i) in history" :key="i" :class="[stateOf(ratio), { on: shown && i === index }]" :style="stateOf(ratio) === 'partial' ? { '--down': `${round((1 - ratio) * 100)}%` } : null" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { stateOf } from '../systemMetrics.js'

const props = defineProps({
  label: { type: String, required: true },
  /** The up ratio of each period, null when nothing is known. */
  history: { type: Array, required: true },
  /** The text of a period. */
  describe: { type: Function, required: true },
})
const emit = defineEmits(['point', 'leave'])

const strip = ref(null)
const last = computed(() => props.history.length - 1)
const pointed = ref(null)
/** The period to detail: the last one at first. The number of periods may shrink. */
const index = computed(() => Math.min(pointed.value ?? last.value, last.value))
const shown = ref(false)

const round = (value) => Math.round(value * 100) / 100

function point(i) {
  pointed.value = Math.max(0, Math.min(last.value, i))
  shown.value = true
  emit('point', { index: index.value, mark: strip.value.children[index.value] })
}
function follow(event) {
  const { left, width } = strip.value.getBoundingClientRect()
  point(Math.floor(((event.clientX - left) / width) * props.history.length))
}
function leave() {
  shown.value = false
  emit('leave')
}
function move(event) {
  const target = { ArrowLeft: index.value - 1, ArrowRight: index.value + 1, Home: 0, End: last.value }[event.key]
  if (target === undefined) return
  event.preventDefault()
  point(target)
}
</script>

<style scoped>
/* A green and a red that stay distinct with a colour blindness, on light and dark surfaces: the ones of LjStatus are not */
.strip { --up: #1d9d63; --ko: #e4572e; display: flex; align-items: stretch; gap: 2px; height: 26px; min-width: 360px; border-radius: 4px; cursor: default; touch-action: pan-y; }
.strip:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 3px; }
.strip i { flex: 1 1 0; min-width: 0; border-radius: 1.5px; transition: opacity .12s; }
.strip i.up { background: var(--up); }
.strip i.down { background: var(--ko); }
/* A short outage is still visible, and a gap separates both colours */
.strip i.partial { --h: max(5px, var(--down)); background: linear-gradient(to top, var(--ko) var(--h), transparent var(--h) calc(var(--h) + 2px), var(--up) 0); }
.strip i.none { background: linear-gradient(to top, rgba(var(--v-theme-on-surface), .3) 2px, transparent 0); }
.strip:has(.on) i:not(.on) { opacity: .6; }
</style>

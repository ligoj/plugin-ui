<!--
  CountUp — a number reaching its value in a short count, at first then at each change. Shown at once when the user asks
  for less motion.
-->
<template><span>{{ value == null ? '—' : format(shown) }}</span></template>

<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { isAnimated } from '../../motion.js'

const DURATION = 700

const props = defineProps({
  value: { type: Number, default: null },
  format: { type: Function, default: String },
})
const shown = ref(0)
let frame = 0

watch(() => props.value, (to) => {
  cancelAnimationFrame(frame)
  if (to == null) return
  const from = shown.value
  if (!isAnimated() || from === to) { shown.value = to; return }
  const start = performance.now()
  const step = (now) => {
    const progress = Math.min(1, Math.max(0, (now - start) / DURATION))
    const current = from + (to - from) * (1 - (1 - progress) ** 3)
    shown.value = progress === 1 ? to : Number.isInteger(to) ? Math.round(current) : current
    if (progress < 1) frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
}, { immediate: true })
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

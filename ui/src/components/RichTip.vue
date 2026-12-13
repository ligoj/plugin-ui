<!--
  RichTip — the formatted content of a v-tooltip: an optional bold title, then one line per `\n` of the text. A line
  starting with `• ` is a list item, and a part between backticks is a sample value, shown as code. The text is
  rendered as text, never as HTML.

    <v-tooltip activator="parent"><RichTip :title="t('x')" :text="t('x-tip', { prefix })" /></v-tooltip>
-->
<template>
  <div class="rtip">
    <div v-if="title" class="rtip-title">{{ title }}</div>
    <div v-for="(line, i) in lines" :key="i" class="rtip-line" :class="{ 'rtip-item': line.item }">
      <template v-for="(part, j) in line.parts" :key="j"><code v-if="j % 2">{{ part }}</code><template v-else>{{ part }}</template></template>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  title: { type: String, default: null },
  text: { type: String, default: '' },
})
const lines = computed(() => props.text.split('\n').map((l) => ({ item: l.startsWith('• '), parts: l.split('`') })))
</script>

<style scoped>
.rtip { display: flex; flex-direction: column; gap: 3px; }
.rtip-title { font-weight: 600; }
.rtip-item { padding-left: 10px; }
.rtip code { font-family: var(--font-mono, ui-monospace, monospace); font-size: .92em; padding: 0 4px; border-radius: 3px; background: rgba(255, 255, 255, .16); overflow-wrap: anywhere; }
</style>

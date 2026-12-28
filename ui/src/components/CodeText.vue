<!--
  CodeText — a translated text whose parts between backticks are settings or values, shown as code, as in LjTip. One
  line is a paragraph, several lines are the steps of a numbered list; `inline` keeps one line in the surrounding text.
  Text only, never HTML.
-->
<template>
  <component :is="inline ? 'span' : steps ? 'ol' : 'div'" class="code-text" :class="{ inline }">
    <component :is="inline ? 'span' : steps ? 'li' : 'p'" v-for="(parts, i) in lines" :key="i">
      <template v-for="(part, j) in parts" :key="j"><code v-if="j % 2">{{ part }}</code><template v-else>{{ part }}</template></template>
    </component>
  </component>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  /** The text: a line break splits the steps, a backtick opens and closes a code part. */
  text: { type: String, required: true },
  /** A label inside a link or a caption: neither a paragraph nor its own font. */
  inline: { type: Boolean, default: false },
})
const lines = computed(() => props.text.split('\n').map((line) => line.split('`')))
const steps = computed(() => lines.value.length > 1)
</script>

<style scoped>
.code-text:not(.inline) { margin: 0; font-size: 13.5px; line-height: 1.55; color: var(--ink); }
.code-text p { margin: 0; }
ol.code-text { padding-left: 20px; }
ol.code-text li + li { margin-top: 5px; }
.code-text code { padding: 1px 5px; border-radius: 5px; font-family: var(--mono); font-size: .92em; background: var(--pill); overflow-wrap: anywhere; }
</style>

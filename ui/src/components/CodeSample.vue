<!--
  CodeSample — a sample to adapt: where it goes, its verbatim text, and a copy button when it is one to paste.
-->
<template>
  <figure class="sample">
    <figcaption><CodeText inline :text="caption" /></figcaption>
    <div class="box">
      <pre tabindex="0"><code>{{ code }}</code></pre>
      <button v-if="copyable" type="button" class="copy" :aria-label="t('system.security.copySample')" @click="copy(code)">
        <v-icon size="16">mdi-content-copy</v-icon>
        <v-tooltip activator="parent" location="top"><LjTip :title="t('system.security.copySample')" :text="t('system.security.copySampleTip')" /></v-tooltip>
      </button>
    </div>
  </figure>
</template>

<script setup>
import { useClipboard, useI18nStore } from '@ligoj/host'
import CodeText from './CodeText.vue'

defineProps({
  /** Where the sample goes. */
  caption: { type: String, required: true },
  /** The sample, verbatim. */
  code: { type: String, required: true },
  /** False for an illustration, such as a value before and after the change. */
  copyable: { type: Boolean, default: true },
})
const t = useI18nStore().t
const { copy } = useClipboard()
</script>

<style scoped>
.sample { margin: 10px 0 0; }
.sample figcaption { margin-bottom: 4px; font-size: 12.5px; line-height: 1.5; color: var(--ink-2); }
.box { display: flex; align-items: flex-start; border: 1px solid var(--border); border-radius: 8px; background: var(--pill); }
.box pre { flex: 1; min-width: 0; margin: 0; padding: 8px 10px; font-family: var(--mono); font-size: 12px; line-height: 1.55; color: var(--ink); white-space: pre-wrap; overflow-wrap: anywhere; }
.box pre code { font: inherit; color: inherit; background: none; padding: 0; }
.copy { flex: none; display: inline-grid; place-items: center; width: 28px; height: 28px; margin: 3px; border: 0; border-radius: 7px; background: transparent; color: var(--ink-2); cursor: pointer; }
.copy:hover { color: var(--ink); background: var(--hover); }
.copy:focus-visible, .box pre:focus-visible { outline: 2px solid var(--ink-2); outline-offset: -1px; }
</style>

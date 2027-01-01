<!--
  ResourceLink — a part of the Metrics page opening a resource: a link (securityLinks.js) when the user may open its page,
  a button when it has an action on the page itself, else a plain text. Its rich tooltip (`tip`) tells what a click does.
-->
<template>
  <component :is="kind.is" v-bind="kind.props"><slot />
    <v-tooltip v-if="tip" activator="parent" :location="location" max-width="380"><LjTip v-bind="tip" :text="[tip.text, kind.hint && t(kind.hint)].filter(Boolean).join('\n')" /></v-tooltip>
  </component>
</template>

<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useAuthStore, useI18nStore } from '@ligoj/host'

const props = defineProps({
  link: { type: Object, default: null },
  action: { type: Function, default: null },
  /** The properties of its LjTip: `title`, `text`, `code` and `meta`. */
  tip: { type: Object, default: null },
  location: { type: String, default: 'top' },
})
const auth = useAuthStore()
const t = useI18nStore().t

const kind = computed(() => {
  if (props.link && auth.isAllowedApi(props.link.api)) return { is: RouterLink, props: { to: props.link.to, class: 'res' }, hint: 'system.metrics.opensPage' }
  if (props.action) return { is: 'button', props: { type: 'button', class: 'res', onClick: props.action }, hint: 'system.metrics.showsPart' }
  return { is: 'span', props: {} }
})
</script>

<style scoped>
/* Without any weight: the style of the caller comes first */
:where(.res) { color: inherit; font: inherit; letter-spacing: inherit; text-align: inherit; text-decoration: none; }
:where(button.res) { border: 0; background: none; padding: 0; }
.res { cursor: pointer; }
.res:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
</style>

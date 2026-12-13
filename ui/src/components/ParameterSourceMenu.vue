<!--
  ParameterSourceMenu — the vertical dots menu choosing where the value of a text parameter comes from: typed in the
  field, or read from OpenBao. Offered by ParameterForm for a parameter carrying `externalPrefix`, the allowed path
  prefix, and for a reference whatever the prefix, so a reference can always be typed again. Each source has its icon
  and a tooltip explaining the expected value, its sample values shown as code; the current one is highlighted.
  Switching to OpenBao prefills the reference with the allowed prefix.

    <ParameterSourceMenu :parameter="p" :value="values[p.id]" @update="set(p, $event)" />
-->
<template>
  <v-menu location="bottom end">
    <template #activator="{ props: menu }">
      <v-tooltip :text="t('wizard.params.source')" location="top">
        <template #activator="{ props: tip }">
          <v-btn v-bind="mergeProps(menu, tip)" class="psource-btn" icon="mdi-dots-vertical" size="small" variant="text" density="comfortable" :aria-label="t('wizard.params.source')" />
        </template>
      </v-tooltip>
    </template>
    <v-list density="compact" class="psource-menu">
      <v-list-item v-for="s in sources" :key="s.id" :active="s.id === current" :prepend-icon="s.icon" :title="t(s.label)" color="primary" @click="choose(s)">
        <v-tooltip activator="parent" location="start" max-width="420"><RichTip :text="s.tip" /></v-tooltip>
        <template v-if="s.id === current" #append><v-icon size="small">mdi-check</v-icon></template>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

<script setup>
import { computed, mergeProps } from 'vue'
import { useAuthStore, useI18nStore } from '@ligoj/host'
import { EXTERNAL_MASTER, isExternal, externalValue } from '../utils/pluginParams.js'
import RichTip from './RichTip.vue'

const props = defineProps({
  // The text parameter, carrying `externalPrefix`
  parameter: { type: Object, required: true },
  // Its form value
  value: { type: [String, Object], default: '' },
})
const emit = defineEmits(['update'])
const i18n = useI18nStore()
const t = i18n.t
const auth = useAuthStore()

const VALUE = 'value'
const current = computed(() => (isExternal(props.value) ? props.value.external : VALUE))
// Without `#field`, the field read is the last segment of the parameter identifier
const sources = computed(() => [
  { id: VALUE, icon: 'mdi-form-textbox', label: 'wizard.params.sourceValue', tip: t('wizard.params.sourceValueTip'), value: '' },
  {
    id: EXTERNAL_MASTER, icon: 'mdi-shield-key-outline', label: 'wizard.params.sourceOpenBao', value: externalValue(props.parameter.externalPrefix ?? ''),
    tip: props.parameter.externalPrefix
      ? `${t('wizard.params.sourceOpenBaoTip', { prefix: props.parameter.externalPrefix, field: props.parameter.id.split(':').pop() })}\n${delay()}`
      : t('wizard.params.sourceOpenBaoOff'),
  },
])
const UNITS = [['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]]
// Default time to live of the resolved secrets, told by no API older than 5.0.8
const DEFAULT_TTL = 300
/* The delay of a change in OpenBao: the time to live of the resolved secrets in the API, `cache.parameter-secrets.ttl`
   in seconds, -1 when they never expire. */
function delay() {
  const seconds = Number(auth.appSettings?.data?.['external-secret-ttl'] ?? DEFAULT_TTL)
  if (seconds < 0) return t('wizard.params.sourceOpenBaoDelayNever')
  if (seconds === 0) return t('wizard.params.sourceOpenBaoDelayNone')
  const [unit, size] = UNITS.find(([, s]) => seconds % s === 0)
  return t('wizard.params.sourceOpenBaoDelay', { delay: new Intl.NumberFormat(i18n.locale, { style: 'unit', unit, unitDisplay: 'long' }).format(seconds / size) })
}
function choose(s) { if (s.id !== current.value) emit('update', s.value) }
</script>

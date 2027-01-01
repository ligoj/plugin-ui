<!--
  AlertList — the alerts of the Metrics page (metricsAlerts.js): the most urgent first, filtered by area, the first ones
  only until asked. An alert opens the page to fix it, or shows the part of this page it comes from (`show`).
-->
<template>
  <div class="alerts">
    <div class="al-head">
      <h2>{{ t('system.metrics.alerts') }}<v-icon size="16" class="help">mdi-information-outline<v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.alerts')" :text="t('system.metrics.alertsTip')" /></v-tooltip></v-icon></h2>
      <template v-for="level in LEVELS" :key="level">
        <span v-if="counts[level]" class="al-count" :class="level" role="img" :aria-label="`${t(`system.metrics.level.${level}`)}: ${counts[level]}`"><v-icon size="14">{{ ICONS[level] }}</v-icon>{{ counts[level] }}<v-tooltip activator="parent" location="top"><LjTip :title="t(`system.metrics.level.${level}`)" :text="t(`system.metrics.level.${level}Tip`)" /></v-tooltip></span>
      </template>
      <LjSegmented v-if="areas.length > 2" class="al-areas" :model-value="activeArea" :options="areas" @update:model-value="area = $event" />
    </div>

    <p v-if="!alerts.length" class="al-none" role="status">
      <template v-if="loading"><span class="mspin" />{{ t('system.metrics.checking') }}</template>
      <template v-else><v-icon size="22">mdi-check-circle-outline</v-icon>{{ t('system.metrics.noAlert') }}</template>
    </p>
    <TransitionGroup v-else tag="ul" name="al" class="al-list">
      <li v-for="(a, i) in shown" :key="a.id" class="al" :class="a.level" :data-id="a.id" :style="{ '--i': i }">
        <ResourceLink class="al-main" :link="a.link" :action="a.target ? () => emit('show', a.target) : null"
          :tip="{ title: a.title, text: a.tip, meta: `${t(`system.metrics.level.${a.level}`)} · ${t(`system.metrics.area.${a.area}`)}` }">
          <span class="al-mark" role="img" :aria-label="t(`system.metrics.level.${a.level}`)"><v-icon size="18">{{ ICONS[a.level] }}</v-icon></span>
          <span class="al-txt"><b>{{ a.title }}</b><span>{{ a.text }}</span></span>
          <v-icon v-if="!a.items" size="18" class="al-go">{{ a.target ? 'mdi-arrow-down' : 'mdi-arrow-right' }}</v-icon>
        </ResourceLink>
        <span v-if="a.items" class="al-items">
          <ResourceLink v-for="item in a.items" :key="item.text" :link="item.link" class="al-item" :tip="{ title: item.text, text: item.tip, code: item.link.name }">{{ item.text }}</ResourceLink>
        </span>
      </li>
    </TransitionGroup>
    <button v-if="kept.length > FIRST" type="button" class="al-more" :aria-expanded="all" @click="all = !all">{{ all ? t('system.metrics.showLess') : t('system.metrics.showAll', { count: kept.length }) }}</button>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { LjSegmented, useI18nStore } from '@ligoj/host'
import ResourceLink from './ResourceLink.vue'
import { LEVELS, countByLevel, filterAlerts } from '../../metricsAlerts.js'

/** The alerts shown at first. */
const FIRST = 5
const ICONS = { critical: 'mdi-alert-octagon', warning: 'mdi-alert', info: 'mdi-information' }

const props = defineProps({
  alerts: { type: Array, required: true },
  /** Whether a source of the alerts is still to be read. */
  loading: { type: Boolean, default: false },
})
const emit = defineEmits(['show'])
const t = useI18nStore().t

const area = ref('all')
const all = ref(false)

const counts = computed(() => countByLevel(props.alerts))
const areas = computed(() => ['all', 'security', 'operation'].map((value) => ({ value, label: t(`system.metrics.area.${value}`), count: filterAlerts(props.alerts, value).length })).filter((a) => a.count))
/** The chosen area, else all of them once it has no alert any more. */
const activeArea = computed(() => (areas.value.some((a) => a.value === area.value) ? area.value : 'all'))
const kept = computed(() => filterAlerts(props.alerts, activeArea.value))
const shown = computed(() => (all.value ? kept.value : kept.value.slice(0, FIRST)))
</script>

<style scoped>
.alerts { --critical: #e4572e; --warning: #e8a317; --info: #2f6df6; display: flex; flex-direction: column; min-width: 0; }
.al-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 42px; margin-bottom: 6px; }
h2 { display: flex; align-items: center; gap: 6px; margin: 0 6px 0 0; font-family: var(--font); font-weight: var(--bold); font-size: 17px; letter-spacing: -.02em; }
.help { color: var(--ink-3); }
.al-count { --l: var(--info); display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px 2px 7px; border-radius: 999px; font-size: 12.5px; font-weight: 700; color: var(--ink); background: color-mix(in srgb, var(--l) 16%, transparent); cursor: default; }
.al-count :deep(.v-icon) { color: var(--l); }
.critical { --l: var(--critical) !important; }
.warning { --l: var(--warning) !important; }
.al-areas { margin-left: auto; }
.al-areas :deep(button) { padding: 5px 11px; font-size: 12.5px; }

.al-none { display: flex; align-items: center; gap: 9px; margin: 0; padding: 18px 10px; font-size: 14px; color: var(--ink-2); }
.al-none :deep(.v-icon) { color: #1d9d63; }
.al-list { position: relative; margin: 0; padding: 0; list-style: none; }
.al { --l: var(--info); display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; border-bottom: 1px solid var(--border); animation: al-in .4s cubic-bezier(.2, .7, .3, 1) calc(var(--i) * 50ms) both; }
.al:last-child { border-bottom: 0; }
@keyframes al-in { from { opacity: 0; transform: translateX(-10px); } }
.al-leave-active { position: absolute; width: 100%; animation: none; transition: opacity .2s; }
.al-leave-to { opacity: 0; }
.al-move { transition: transform .3s; }
.al-main { flex: 1 1 260px; display: flex; align-items: center; gap: 12px; min-width: 0; margin: 2px 0; padding: 6px 8px; border-radius: var(--radius-sm); transition: background .14s; }
.res.al-main:hover { background: var(--hover); }
.al-mark { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: var(--radius-sm); color: var(--l); background: color-mix(in srgb, var(--l) 15%, transparent); }
.al.critical .al-mark { animation: al-pulse 2.4s ease-in-out 3; }
@keyframes al-pulse { 50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--l) 18%, transparent); } }
.al-txt { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; min-width: 0; line-height: 1.35; }
.al-txt b { font-size: 13.5px; font-weight: 650; color: var(--ink); }
.al-txt span { font-size: 12.5px; color: var(--ink-2); overflow-wrap: anywhere; }
.al-go { margin-left: auto; color: var(--ink-3); transition: transform .16s; }
.al-main:hover .al-go { transform: translateX(3px); color: var(--ink); }
.al-items { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 8px; }
.al-item { padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--ink-2); background: var(--pill); }
.al-item.res:hover { color: var(--ink); background: var(--hover); text-decoration: underline; text-underline-offset: 3px; }
.al-more { align-self: flex-start; margin: 6px 0 0 4px; padding: 4px 8px; border: 0; border-radius: 8px; background: transparent; color: var(--ink-2); font-family: var(--font); font-size: 12.5px; font-weight: 700; cursor: pointer; }
.al-more:hover { color: var(--ink); background: var(--hover); }
.mspin { width: 16px; height: 16px; border: 2px solid var(--border-2); border-top-color: var(--accent); border-radius: 50%; animation: sspin .7s linear infinite; }
@keyframes sspin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .al, .al.critical .al-mark, .mspin { animation: none; } .al-move, .al-go { transition: none; } }
</style>

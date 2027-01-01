<!--
  NodeAvailability — the availability of the checked node instances over 90 days to one year, from
  rest/system/metrics/availability: one row per node with its status, its history, its up ratio, its outages and its
  longest one, the worst node first. The table is searched, sorted, and exported as CSV with the history. A chart counts
  the nodes with an outage in each period: choosing a period lists them. A node opens its page.
  Deep link: `?days=365&q=jenkins`.
-->
<template>
  <section class="av">
    <div class="av-head">
      <div>
        <h2>{{ t('system.metrics.availability') }}<v-icon size="16" class="av-help">mdi-information-outline<v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.availability')" :text="t('system.metrics.availabilityTip')" /></v-tooltip></v-icon></h2>
        <p v-if="data" class="av-sum">{{ t('system.metrics.nodesDown', { count: found.length, down: found.filter((r) => !r.up).length }) }}</p>
      </div>
      <div class="av-tools">
        <LjSegmented :model-value="days" :options="periods" @update:model-value="setDays" />
        <LjSearch v-model="query" :placeholder="t('system.metrics.searchNode')" />
      </div>
    </div>
    <p v-if="error" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ t('common.loadError') }}</p>

    <div v-if="periodsDown.length" class="ob">
      <span class="ob-title">{{ t('system.metrics.outagesByPeriod') }}<v-icon size="15" class="av-help">mdi-information-outline<v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.outagesByPeriod')" :text="t('system.metrics.outagesByPeriodTip')" /></v-tooltip></v-icon></span>
      <button v-if="chosen != null" type="button" class="period-chip" @click="chosen = null"><v-icon size="15">mdi-filter-variant</v-icon>{{ t('system.metrics.outagesOf', { date: dates(chosen) }) }}<v-icon size="15">mdi-close</v-icon><v-tooltip activator="parent" location="top"><LjTip :title="t('system.metrics.clearPeriod')" :text="t('system.metrics.clearPeriodTip')" /></v-tooltip></button>
      <OutageChart class="ob-chart" :class="{ stale: loading }" :counts="periodsDown.map((nodes) => nodes.length)" :chosen="chosen" :describe="(i) => `${dates(i)}: ${outagesText(i)}`"
        @point="pointed = { ...$event, text: outagesText($event.index) }" @leave="pointed = null" @choose="choose" />
      <span class="ob-axis"><span>{{ day(data.start) }}</span><span>{{ t('system.metrics.today') }}</span></span>
    </div>

    <LjDataTable :class="{ stale: loading && data }" :headers="headers" :items="paged" :items-length="total" :loading="loading" default-sort="uptime"
      :empty-text="t(rows.length ? 'system.metrics.noMatch' : 'system.metrics.noNode')" filename="availability.csv" :fetch-all="() => sorted" @update:options="onOptions">
      <template #cell.name="{ item }">
        <span class="node"><NodeIcon :node="item" class="nicon" /><span class="ntxt"><ResourceLink class="nname" :link="link('node', item.id)" :tip="{ title: item.name, text: nodeText(item), code: item.id, meta: item.tool }">{{ item.name }}</ResourceLink>
          <span class="state"><LjStatus :status="item.up ? 'ok' : 'error'" :tooltip="t('system.metrics.sinceDate', { date: dateTime(item.since) })" />{{ t(item.up ? 'system.metrics.upSince' : 'system.metrics.downSince', { span: span((data.end - item.since) / 1000) }) }}</span></span></span>
      </template>
      <template #header.export><span class="axis"><span>{{ day(data?.start) }}</span><span>{{ t('system.metrics.history') }}</span><span>{{ t('system.metrics.today') }}</span></span></template>
      <template #cell.export="{ item }">
        <AvailabilityStrip :label="item.name" :history="item.history" :describe="(i) => `${dates(i)}: ${ratio(item.history[i])}`"
          @point="pointed = { ...$event, text: ratio(item.history[$event.index]) }" @leave="pointed = null" />
      </template>
      <template #cell.uptime="{ value }"><b class="num">{{ value == null ? '—' : formatUptime(value, i18n.locale) }}</b></template>
      <template #cell.incidents="{ value }"><span class="num">{{ value }}</span></template>
      <template #cell.longest="{ value }"><span class="num">{{ value ? span(value) : '—' }}</span></template>
    </LjDataTable>
    <ul class="legend" :aria-label="t('system.metrics.legend')">
      <li v-for="s in ['up', 'partial', 'down', 'none']" :key="s"><i :class="s" />{{ t(`system.metrics.state.${s}`) }}</li>
    </ul>

    <!-- A single tooltip for all marks: it follows the pointed one. A click closes it until the next move. -->
    <v-tooltip :model-value="!!pointed" @update:model-value="(open) => { if (!open) pointed = null }" :target="mark" location="top" :open-on-hover="false">
      <LjTip v-if="shown" :title="dates(shown.index)" :text="shown.text" />
    </v-tooltip>
  </section>
</template>

<script setup>
import { computed, inject, onMounted, ref, watch } from 'vue'
import { routerKey } from 'vue-router'
import { LjDataTable, LjSearch, LjSegmented, LjStatus, NodeIcon, useApi, useI18nStore } from '@ligoj/host'
import AvailabilityStrip from './AvailabilityStrip.vue'
import OutageChart from './metrics/OutageChart.vue'
import ResourceLink from './metrics/ResourceLink.vue'
import { link } from '../securityLinks.js'
import { availabilityRows, formatUptime, outagesByPeriod, periodDates, searchRows } from '../systemMetrics.js'
import { formatSpan } from '../metricFormat.js'
import { useClientTable } from '../useClientTable.js'
import { useSearchLink } from '../useDeepLink.js'

const DAYS = [90, 180, 365]
/** The nodes named by the tooltip of a period. */
const MAX_NAMES = 8

/** `read`: the rows of the nodes, each time they are read. */
const emit = defineEmits(['read'])

const api = useApi()
const i18n = useI18nStore()
const t = i18n.t
const router = inject(routerKey, null)

const linked = Number(router?.currentRoute.value.query.days)
const days = ref(DAYS.includes(linked) ? linked : DAYS[0])
const query = ref('')
useSearchLink(query)

const data = ref(null)
const loading = ref(false)
const error = ref(false)
/** The detailed period: its index, its text and its mark. */
const pointed = ref(null)
/** The last detailed period: the tooltip keeps its text and its place while it disappears. */
const shown = ref(null)
const mark = computed(() => shown.value?.mark)
watch(pointed, (value) => { if (value) shown.value = value }, { flush: 'sync' })

const rows = computed(() => availabilityRows(data.value))
const found = computed(() => searchRows(rows.value, query.value))
/** The found nodes with an outage, by period. */
const periodsDown = computed(() => outagesByPeriod(found.value))
/** The period whose nodes are listed, null for all of them. */
const chosen = ref(null)
const listed = computed(() => (chosen.value == null ? found.value : periodsDown.value[chosen.value] ?? []))
const { paged, total, sorted, onOptions } = useClientTable(listed, { defaultSort: 'uptime' })

const periods = computed(() => DAYS.map((value) => ({ value, label: t(`system.metrics.days${value}`) })))
const headers = computed(() => [
  { key: 'name', label: t('system.metrics.node'), sortable: true },
  { key: 'uptime', label: t('system.metrics.uptime'), sortable: true, align: 'end' },
  { key: 'export', label: t('system.metrics.history'), width: '60%' },
  { key: 'incidents', label: t('system.metrics.outages'), sortable: true, align: 'end' },
  { key: 'longest', label: t('system.metrics.longest'), sortable: true, align: 'end' },
])

const span = (seconds) => formatSpan(seconds, i18n.locale)
const day = (time) => (time ? new Date(time).toLocaleDateString(i18n.locale, { dateStyle: 'medium' }) : '')
const dateTime = (time) => new Date(time).toLocaleString(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' })
const ratio = (value) => (value == null ? t('system.metrics.noStatus') : t('system.metrics.available', { ratio: formatUptime(value, i18n.locale) }))
/** `Dec 28, 2026`, or both days of a longer period. */
function dates(index) {
  const [first, last] = periodDates(data.value, index)
  return new Intl.DateTimeFormat(i18n.locale, { dateStyle: 'medium' }).formatRange(first, last)
}
/** The nodes with an outage in a period, one per line, with their availability. */
function outagesText(index) {
  const nodes = periodsDown.value[index] ?? []
  if (!nodes.length) return t('system.metrics.noOutage')
  const lines = nodes.slice(0, MAX_NAMES).map((n) => `• ${n.name}: ${formatUptime(n.history[index], i18n.locale)}`)
  if (nodes.length > MAX_NAMES) lines.push(t('system.security.dialog.more', { count: nodes.length - MAX_NAMES }))
  return [t('system.metrics.outagesCount', { count: nodes.length }), ...lines].join('\n')
}
const nodeText = (n) => t('system.metrics.nodeTip', { ratio: ratio(n.uptime), count: n.incidents, downtime: n.downtime ? span(n.downtime) : '—' })

/** List the nodes of a period, or all of them when it is already the chosen one. A period without outage lists nothing. */
function choose(index) {
  if (periodsDown.value[index]?.length) chosen.value = chosen.value === index ? null : index
}

let token = 0
async function load() {
  const current = ++token
  loading.value = true
  error.value = false
  const zone = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)
  let answer = null
  try { answer = await api.get(`rest/system/metrics/availability?days=${days.value}&zone=${zone}`) } catch { /* the error is shown below */ }
  // Only the last requested period counts
  if (current !== token) return
  loading.value = false
  pointed.value = null
  if (answer) {
    // Another day, or another length: the chosen period is not the same any more
    if (answer.start !== data.value?.start || answer.step !== data.value?.step) chosen.value = null
    data.value = answer
    emit('read', rows.value)
  }
  else error.value = true
}

function setDays(value) {
  days.value = value
  router?.replace({ query: { ...router.currentRoute.value.query, days: value } })
  load()
}

onMounted(load)
defineExpose({ load })
</script>

<style scoped>
.av-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 10px 20px; margin-bottom: 12px; }
h2 { display: flex; align-items: center; gap: 6px; margin: 0; font-family: var(--font); font-weight: var(--bold); font-size: 17px; letter-spacing: -.02em; }
.av-help { color: var(--ink-3); }
.av-sum { margin: 2px 0 0; font-size: 13px; color: var(--ink-2); }
.av-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.errline { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: rgb(var(--v-theme-error-text, var(--v-theme-error))); margin: 0 0 14px; }
/* The previous period stays readable while the next one loads */
.stale { opacity: .55; transition: opacity .15s; }
.ob { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; align-items: center; margin-bottom: 14px; padding: 12px 16px 8px; border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); background: var(--card); box-shadow: var(--shadow); }
.ob-title { display: flex; align-items: center; gap: 6px; min-height: 26px; font-size: 13px; font-weight: 600; color: var(--ink-2); }
.ob-chart, .ob-axis { grid-column: 1 / -1; }
.ob-axis { display: flex; justify-content: space-between; font-size: 12px; color: var(--ink-3); }
.period-chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border: 0; border-radius: 999px; background: var(--pill); color: var(--ink); font-family: var(--font); font-size: 12.5px; font-weight: 600; cursor: pointer; }
.period-chip:hover { background: var(--hover); }
.node { display: flex; align-items: center; gap: 12px; }
.nicon { flex: none; width: 22px; height: 22px; }
.ntxt { display: flex; flex-direction: column; min-width: 0; max-width: 240px; line-height: 1.45; }
.nname { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nname.res:hover { text-decoration: underline; text-underline-offset: 3px; }
.state { display: inline-flex; align-items: center; gap: 9px; padding-left: 3px; font-size: 12px; color: var(--ink-2); white-space: nowrap; }
.state :deep(.lj-status) { --lj-status-size: 7px; }
.num { font-variant-numeric: tabular-nums; white-space: nowrap; }
.av :deep(.th-in:has(.axis)) { display: flex; }
.axis { display: flex; flex: 1; justify-content: space-between; gap: 12px; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 10px 4px 0; padding: 0; list-style: none; font-size: 12px; color: var(--ink-2); }
.legend li { display: inline-flex; align-items: center; gap: 7px; }
.legend i { width: 6px; height: 14px; border-radius: 1.5px; background: #1d9d63; }
.legend i.partial { background: linear-gradient(to top, #e4572e 5px, transparent 5px 7px, #1d9d63 0); }
.legend i.down { background: #e4572e; }
.legend i.none { background: linear-gradient(to top, rgba(var(--v-theme-on-surface), .3) 2px, transparent 0); }
</style>

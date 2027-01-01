<!--
  OverviewRings — the three figures heading the Metrics page: the security score, the nodes up, and the good measures of
  the path to the database. A ring opens the page of its figure, or shows the part of this page it comes from (`show`).
  A figure nobody can give is left out.
-->
<template>
  <div class="rings">
    <ResourceLink v-for="r in rings" :key="r.id" class="ov" :data-id="r.id" :link="r.link" :action="r.link ? null : () => emit('show', r.id)" :tip="{ title: r.label, text: r.tip }" location="bottom">
      <MetricRing :value="r.value" :label="r.label" :color="COLORS[r.state]" :size="112" :stroke="3.6"><b class="ov-num"><CountUp :value="r.count" /><small v-if="r.total">/{{ r.total }}</small></b></MetricRing>
      <span class="ov-name">{{ r.label }}</span>
      <span class="ov-state"><v-icon size="15" :color="COLORS[r.state]">{{ ICONS[r.state] }}</v-icon>{{ r.text }}</span>
    </ResourceLink>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18nStore } from '@ligoj/host'
import CountUp from './CountUp.vue'
import MetricRing from './MetricRing.vue'
import ResourceLink from './ResourceLink.vue'
import { link } from '../../securityLinks.js'

const COLORS = { good: '#1d9d63', check: '#e8a317', bad: '#e4572e', pending: '#8a8f98' }
const ICONS = { good: 'mdi-check-circle', check: 'mdi-alert', bad: 'mdi-alert-octagon', pending: 'mdi-timer-sand' }

const props = defineProps({
  /** The security score, null without it. */
  score: { type: Object, default: null },
  /** The rows of the checked nodes, null until they are read. */
  nodes: { type: Array, default: null },
  /** The bench of useBench.js, null when the user may not run it. */
  bench: { type: Object, default: null },
})
const emit = defineEmits(['show'])
const t = useI18nStore().t

const rings = computed(() => [security(), nodesUp(), measures()].filter(Boolean))

function security() {
  const { score, grade, checks } = props.score ?? {}
  if (score == null) return null
  const count = (status) => checks.filter((c) => c.status === status).length
  return { id: 'security', label: t('system.metrics.ring.security'), value: score, count: score, state: grade, text: t(`system.security.grade.${grade}`), link: link('score'),
    tip: t('system.metrics.ring.securityTip', { fail: count('fail'), partial: count('partial'), pass: count('pass') }) }
}

function nodesUp() {
  const total = props.nodes?.length
  if (!total) return null
  const up = props.nodes.filter((n) => n.up).length
  return { id: 'nodes', label: t('system.metrics.ring.nodes'), value: Math.round((up / total) * 100), count: up, total, state: up === total ? 'good' : up / total >= 0.9 ? 'check' : 'bad',
    text: up === total ? t('system.metrics.ring.allUp') : t('system.metrics.ring.down', { count: total - up }), tip: t('system.metrics.ring.nodesTip', { up, total }) }
}

function measures() {
  const verdicts = props.bench?.cards.value.map((c) => c.verdict).filter(Boolean) ?? []
  const total = verdicts.length
  const label = t('system.metrics.ring.bench')
  if (!total) return props.bench?.running.value ? { id: 'bench', label, value: null, count: null, state: 'pending', text: t('system.bench.pending'), tip: t('system.metrics.benchTip') } : null
  const good = verdicts.filter((v) => v === 'good').length
  const worst = ['slow', 'check', 'good'].find((v) => verdicts.includes(v))
  return { id: 'bench', label, value: Math.round((good / total) * 100), count: good, total, state: worst === 'slow' ? 'bad' : worst, text: t(`system.metrics.ring.${worst}`, { count: verdicts.filter((v) => v === worst).length }), tip: t('system.metrics.ring.benchTip', { good, total }) }
}
</script>

<style scoped>
.rings { display: flex; flex-wrap: wrap; justify-content: space-evenly; gap: 14px 10px; }
.ov { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 128px; padding: 10px 8px; border-radius: var(--radius-sm); text-align: center; transition: background .14s, transform .16s; }
.ov.res:hover { background: var(--hover); transform: translateY(-2px); }
.ov-num { font-size: 27px; font-weight: 750; letter-spacing: -.03em; color: var(--ink); font-variant-numeric: tabular-nums; }
.ov-num small { font-size: 15px; font-weight: 600; letter-spacing: 0; color: var(--ink-3); }
.ov-name { margin-top: 7px; font-size: 13px; font-weight: 700; color: var(--ink); }
.ov-state { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; color: var(--ink-2); }
@media (prefers-reduced-motion: reduce) { .ov { transition: none; } .ov.res:hover { transform: none; } }
</style>

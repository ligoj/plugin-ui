<!--
  SecurityScoreCard — security score of the Ligoj configuration, on the Information page.
  Loads rest/system/security/score with the browser scheme of the page, with its own spinner.
  Hidden when the host has no such endpoint (404, older host). Each row: status mark, check
  name, one-line summary; a click or Enter opens the check dialog: code, objective, findings,
  why it matters, how to fix, and the link to its section of docs/security-score.md on GitHub.
-->
<template>
  <section v-if="!hidden" class="card security" :style="{ '--c': color }">
    <div class="card-head">
      <span class="ch-ic"><v-icon size="20">mdi-shield-check-outline</v-icon></span>
      <h3>{{ t('system.security.title') }}</h3>
      <span v-if="loading" class="mspin" />
      <span v-else-if="data?.score != null" class="score-badge" :class="data.grade" :aria-label="t('system.security.score')">
        <b>{{ data.score }}<small>/100</small></b><span>{{ t(`system.security.grade.${data.grade}`) }}</span>
      </span>
    </div>
    <div class="card-body">
      <p v-if="error" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ t('system.security.loadError') }}</p>
      <template v-else-if="data">
        <p v-if="data.cappedBy" class="banner"><v-icon size="16">mdi-alert</v-icon>{{ t('system.security.capped', { cap: data.score, check: t(`system.security.check.${data.cappedBy}`), uncapped: data.uncapped }) }}</p>
        <p v-if="!data.uiFacts" class="note"><v-icon size="15">mdi-information-outline</v-icon>{{ t('system.security.uiMissing') }}</p>
        <div v-for="g in groups" :key="g.category" class="group">
          <span class="cat">{{ t(`system.security.category.${g.category}`) }}</span>
          <div class="rows">
            <div v-for="c in g.checks" :key="c.id" class="row" :class="c.status" :data-id="c.id" role="button" tabindex="0"
              @click="open(c)" @keydown.enter.prevent="open(c)" @keydown.space.prevent="open(c)">
              <v-icon size="17" class="mark">{{ MARKS[c.status] }}</v-icon>
              <span class="name">{{ t(`system.security.check.${c.id}`) }}</span>
              <span class="sum">{{ summary(c, t) }}</span>
            </div>
          </div>
        </div>
      </template>
    </div>

    <LjDialog v-model="dialog" :title="selected ? t(`system.security.check.${selected.id}`) : ''" :badge="selected?.id"
      :icon="selected ? MARKS[selected.status] : ''" max-width="640">
      <div v-if="selected" class="check">
        <section class="dsec sec-objective">
          <h4>{{ t('system.security.dialog.objective') }}</h4>
          <p>{{ t(`system.security.objective.${selected.id}`) }}</p>
        </section>
        <section class="dsec sec-findings">
          <h4>{{ t('system.security.dialog.findings') }}</h4>
          <p class="fline">
            <span class="st" :class="selected.status"><v-icon size="15">{{ MARKS[selected.status] }}</v-icon>{{ statusLabel }}</span>
            <span v-if="findingSummary !== statusLabel">{{ findingSummary }}</span>
          </p>
          <p v-if="selected.details?.forwardedProto === false" class="fnote">{{ t('system.security.forwardedProto') }}</p>
          <p class="fmeta">{{ t('system.security.dialog.weight', { weight: selected.weight }) }}<template v-if="selected.cap != null"> · {{ t('system.security.dialog.cap', { cap: selected.cap }) }}</template></p>
          <template v-if="selected.items?.length">
            <span class="flabel">{{ t('system.security.dialog.items') }}</span>
            <ul class="items"><li v-for="i in selected.items" :key="i" class="item">{{ i }}</li></ul>
            <p v-if="selected.total > selected.items.length" class="more">{{ t('system.security.dialog.more', { count: selected.total - selected.items.length }) }}</p>
          </template>
        </section>
        <section class="dsec sec-why">
          <h4>{{ t('system.security.dialog.why') }}</h4>
          <p>{{ t(`system.security.why.${selected.id}`) }}</p>
        </section>
        <section class="dsec sec-fix">
          <h4>{{ t('system.security.dialog.fix') }}</h4>
          <p>{{ t(`system.security.fix.${selected.id}`) }}</p>
        </section>
        <section class="dsec sec-doc">
          <h4>{{ t('system.security.dialog.doc') }}</h4>
          <a class="doc" :href="docUrl(selected.id)" target="_blank" rel="noopener noreferrer"><v-icon size="15">mdi-github</v-icon>{{ t('system.security.dialog.docLink') }}<v-icon size="13">mdi-open-in-new</v-icon></a>
        </section>
      </div>
      <template #footer>
        <LjButton variant="ghost" @click="dialog = false">{{ t('system.security.dialog.close') }}</LjButton>
      </template>
    </LjDialog>
  </section>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useApi, useI18nStore, LjDialog, LjButton } from '@ligoj/host'
import { browserScheme, docUrl, groupChecks, summary } from '../securityScore.js'

/** Grade colours, the bench verdict colours. */
const GRADE_COLORS = { good: '#1d9d63', check: '#e8a317', bad: '#e4572e' }
const MARKS = {
  pass: 'mdi-check-circle', partial: 'mdi-circle-half-full', fail: 'mdi-close-circle',
  unknown: 'mdi-help-circle-outline', na: 'mdi-minus-circle-outline',
}

const api = useApi()
const t = useI18nStore().t

const loading = ref(true)
const hidden = ref(false)
const error = ref(false)
const data = ref(null)
const dialog = ref(false)
// Kept after closing, so the content stays during the closing animation
const selected = ref(null)

const groups = computed(() => groupChecks(data.value?.checks))
const color = computed(() => GRADE_COLORS[data.value?.grade] ?? '#0f766e')
const statusLabel = computed(() => t(`system.security.status.${selected.value?.status}`))
const findingSummary = computed(() => summary(selected.value, t))

function open(check) {
  selected.value = check
  dialog.value = true
}

async function load() {
  loading.value = true
  error.value = false
  try {
    const response = await api.get(`rest/system/security/score?browser=${browserScheme()}`, { raw: true, silent: true })
    if (response.status === 404) hidden.value = true
    else if (response.ok) data.value = await response.json()
    else error.value = true
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)
defineExpose({ load })
</script>

<style scoped>
.card { grid-column: 1 / -1; border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); background: linear-gradient(135deg, color-mix(in srgb, var(--c) 6%, var(--card)), var(--card)); box-shadow: var(--shadow); overflow: hidden; }
.card-head { display: flex; align-items: center; gap: 12px; padding: 16px 18px 12px; }
.ch-ic { width: 40px; height: 40px; border-radius: var(--radius-sm); flex: none; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, var(--c), color-mix(in srgb, var(--c) 70%, #000)); box-shadow: 0 8px 18px -8px color-mix(in srgb, var(--c) 65%, transparent); }
.card-head h3 { font-family: var(--font); font-weight: var(--bold); font-size: 17px; margin: 0; letter-spacing: -.02em; }
.card-body { padding: 4px 18px 14px; }

.score-badge { margin-left: auto; display: flex; align-items: baseline; gap: 8px; padding: 6px 14px; border-radius: var(--radius-sm); background: color-mix(in srgb, var(--c) 14%, transparent); }
.score-badge b { font-family: var(--mono); font-weight: 700; font-size: 22px; line-height: 1; color: var(--c); }
.score-badge b small { font-size: 13px; margin-left: 1px; color: var(--ink-3); }
.score-badge span { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--c); }

.banner, .note, .errline { display: flex; align-items: center; gap: 7px; margin: 0 0 10px; font-size: 13px; }
.banner { padding: 8px 12px; border-radius: var(--radius-sm); font-weight: 600; color: color-mix(in srgb, #e4572e 80%, var(--ink)); background: color-mix(in srgb, #e4572e 12%, transparent); }
.note { color: var(--ink-3); }
.errline { font-weight: 600; color: rgb(var(--v-theme-error-text, var(--v-theme-error))); }

.group { display: grid; grid-template-columns: 150px 1fr; gap: 0 16px; padding: 8px 0; border-top: 1px solid var(--border); }
.group:first-of-type { border-top: 0; }
.cat { padding-top: 8px; font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-3); }
.rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 0 16px; min-width: 0; }
.row { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 8px; border-radius: 8px; cursor: pointer; transition: background .14s; }
.row:hover, .row:focus-visible { background: var(--hover); outline: none; }
.row.unknown, .row.na { opacity: .6; }
.mark { flex: none; color: var(--ink-3); }
.row.pass .mark { color: #1d9d63; }
.row.partial .mark { color: #e8a317; }
.row.fail .mark { color: #e4572e; }
.name { flex: none; font-size: 13.5px; font-weight: 600; color: var(--ink); white-space: nowrap; }
.sum { margin-left: auto; min-width: 0; overflow: hidden; font-size: 12.5px; color: var(--ink-3); text-align: right; text-overflow: ellipsis; white-space: nowrap; }

/* Check dialog: slotted into LjDialog, whose card carries the surface tokens */
.check { display: grid; gap: 14px; }
.dsec h4 { margin: 0 0 4px; font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-3); }
.dsec p { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--ink); }
.fline { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.st { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 700; color: var(--ink-2); background: var(--pill); }
.st.pass { color: #1d9d63; background: color-mix(in srgb, #1d9d63 13%, transparent); }
.st.partial { color: #b57d0d; background: color-mix(in srgb, #e8a317 16%, transparent); }
.st.fail { color: #e4572e; background: color-mix(in srgb, #e4572e 13%, transparent); }
.dsec .fnote { margin-top: 6px; color: color-mix(in srgb, #e8a317 70%, var(--ink)); }
.dsec .fmeta { margin-top: 6px; font-size: 12.5px; color: var(--ink-3); }
.flabel { display: block; margin-top: 8px; font-size: 12px; font-weight: 600; color: var(--ink-3); }
.items { margin: 4px 0 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 6px; }
.item { padding: 2px 8px; border-radius: 6px; font-family: var(--mono); font-size: 12px; color: var(--ink-2); background: var(--pill); word-break: break-word; }
.dsec .more { margin-top: 6px; font-size: 12.5px; color: var(--ink-3); }
.doc { display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 600; color: var(--accent); text-decoration: none; }
.doc:hover { text-decoration: underline; }

.mspin { margin-left: auto; width: 18px; height: 18px; border: 2px solid var(--border-2); border-top-color: var(--accent); border-radius: 50%; animation: sspin .7s linear infinite; flex: none; }
@keyframes sspin { to { transform: rotate(360deg); } }
@media (max-width: 720px) {
  .group { grid-template-columns: 1fr; }
  .cat { padding: 4px 8px 0; }
}
@media (prefers-reduced-motion: reduce) { .mspin { animation: none; } }
</style>

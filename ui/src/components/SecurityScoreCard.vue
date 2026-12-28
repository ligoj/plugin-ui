<!--
  SecurityScoreCard — security score of the Ligoj configuration, on the Information page.
  Loads rest/system/security/score with the browser scheme of the page, with its own spinner.
  Hidden when the host has no such endpoint (404, older host). The header names every failing
  check capping the score, tabs filter the checks by status, and a search reads what the rows
  show, the codes and the related entries. Each row: status mark, check
  name, one-line summary; a click or Enter opens the check dialog: code, objective, findings,
  why it matters, how to fix with samples (securitySamples.js), the link to its section of
  docs/security-score.md on GitHub, and its references (securityReferences.js).
  The related entries and the fix link to the page or the dialog to change (securityLinks.js),
  when the user may open it. The `check` query parameter tells the open check: the browser goes
  back to it from these pages.
-->
<template>
  <section v-if="!hidden" class="card security" :style="{ '--c': color }">
    <div class="card-head">
      <span class="ch-ic"><v-icon size="20">mdi-shield-check-outline</v-icon></span>
      <h3>{{ t('system.security.title') }}</h3>
      <a class="help" :href="DOC_URL" target="_blank" rel="noopener noreferrer" :aria-label="t('system.security.help')"><v-icon size="18">mdi-help-circle-outline</v-icon><v-tooltip activator="parent" location="top"><LjTip :title="t('system.security.help')" :text="t('system.security.helpTip')" /></v-tooltip></a>
      <p v-if="data && !error && caps.length" class="caps">
        <v-icon size="15">mdi-alert</v-icon>
        <span>{{ t('system.security.capped', { cap: data.score }) }}</span>
        <button v-for="c in caps" :key="c.id" type="button" @click="open(c)">{{ t(`system.security.check.${c.id}`) }}</button>
        <span class="avg">{{ t('system.security.uncapped', { uncapped: data.uncapped }) }}</span>
      </p>
      <span v-if="loading" class="mspin" />
      <span v-else-if="data?.score != null" class="score-badge" :class="data.grade" role="img" :aria-label="`${t('system.security.score')}: ${data.score}/100, ${t(`system.security.grade.${data.grade}`)}`">
        <b>{{ data.score }}<small>/100</small></b><span>{{ t(`system.security.grade.${data.grade}`) }}</span>
        <v-tooltip activator="parent" location="top"><LjTip :title="t('system.security.score')" :text="t('system.security.scoreTip')" /></v-tooltip>
      </span>
    </div>
    <div class="card-body">
      <p v-if="error" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ t('system.security.loadError') }}</p>
      <template v-else-if="data">
        <p v-if="!data.uiFacts" class="note"><v-icon size="15">mdi-information-outline</v-icon>{{ t('system.security.uiMissing') }}</p>
        <div class="tools">
          <LjSegmented v-if="filters.length > 1" class="filter" :model-value="activeFilter" :options="filters" @update:model-value="filter = $event" />
          <LjSearch v-model="query" class="find" :placeholder="t('system.security.searchPlaceholder')" />
        </div>
        <p v-if="!groups.length" class="empty">{{ t('system.security.noMatch') }}</p>
        <div v-for="g in groups" :key="g.category" class="group">
          <span class="cat">{{ t(`system.security.category.${g.category}`) }}</span>
          <div class="rows">
            <div v-for="c in g.checks" :key="c.id" class="row" :class="c.status" :data-id="c.id" role="button" tabindex="0"
              :aria-label="rowLabel(c)" @click="open(c)" @keydown.enter.prevent="open(c)" @keydown.space.prevent="open(c)">
              <span class="mark"><v-icon size="17">{{ MARKS[c.status] }}</v-icon><v-tooltip activator="parent" location="top"><LjTip :title="t(`system.security.status.${c.status}`)" :text="t(`system.security.statusHint.${c.status}`)" :meta="impact(c)" /></v-tooltip></span>
              <span class="name">{{ t(`system.security.check.${c.id}`) }}</span>
              <span class="sum"><span>{{ summary(c, t) }}</span><v-tooltip v-if="summary(c, t) !== t(`system.security.status.${c.status}`)" activator="parent" location="top"><LjTip :title="t(`system.security.check.${c.id}`)" :text="summary(c, t)" /></v-tooltip></span>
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
          <CodeText :text="t(`system.security.objective.${selected.id}`)" />
        </section>
        <section class="dsec sec-findings">
          <h4>{{ t('system.security.dialog.findings') }}</h4>
          <p class="fline">
            <span class="st" :class="selected.status"><v-icon size="15">{{ MARKS[selected.status] }}</v-icon>{{ statusLabel }}</span>
            <span v-if="findingSummary !== statusLabel">{{ findingSummary }}</span>
          </p>
          <CodeText v-if="selected.details?.forwardedProto === false" class="fnote" :text="t('system.security.forwardedProto')" />
          <CodeText v-if="selected.ratio == null" class="fmeta" :text="t(`system.security.statusHint.${selected.status}`)" />
          <p class="fmeta">{{ impact(selected) }}</p>
          <template v-if="selected.items?.length">
            <span class="flabel">{{ t('system.security.dialog.items') }}</span>
            <ul class="items">
              <li v-for="i in items" :key="i.text" class="item">
                <router-link v-if="i.link" :to="i.link.to"><v-icon size="13">{{ i.link.icon }}</v-icon>{{ i.text }}<v-tooltip activator="parent" location="top"><LjTip :title="openLabel(i.link).replaceAll('`', '')" :text="t('system.security.openTip')" /></v-tooltip></router-link>
                <template v-else>{{ i.text }}</template>
              </li>
            </ul>
            <p v-if="selected.total > selected.items.length" class="more">{{ t('system.security.dialog.more', { count: selected.total - selected.items.length }) }}</p>
          </template>
        </section>
        <section class="dsec sec-why">
          <h4>{{ t('system.security.dialog.why') }}</h4>
          <CodeText :text="t(`system.security.why.${selected.id}`)" />
        </section>
        <section class="dsec sec-fix">
          <h4>{{ t('system.security.dialog.fix') }}</h4>
          <CodeText :text="t(`system.security.fix.${selected.id}`)" />
          <ul v-if="pages.length" class="pages">
            <li v-for="p in pages" :key="p.kind + p.name"><router-link class="page" :to="p.to"><v-icon size="15">{{ p.icon }}</v-icon><CodeText inline :text="openLabel(p)" /><v-icon size="14">mdi-arrow-right</v-icon></router-link></li>
          </ul>
          <CodeSample v-for="s in SAMPLES[selected.id]" :key="s.kind" :caption="t(`system.security.sample.${s.kind}`)" :code="s.code" :copyable="!['before', 'after'].includes(s.kind)" />
        </section>
        <section class="dsec sec-doc">
          <h4>{{ t('system.security.dialog.doc') }}</h4>
          <ul class="docs">
            <li v-for="d in documentation" :key="d.url"><a class="doc" :href="d.url" target="_blank" rel="noopener noreferrer"><v-icon size="15">{{ d.url.startsWith('https://github.com/') ? 'mdi-github' : 'mdi-book-open-page-variant-outline' }}</v-icon>{{ d.label }}<v-icon size="13">mdi-open-in-new</v-icon></a></li>
          </ul>
        </section>
      </div>
      <template #footer>
        <LjButton variant="ghost" @click="dialog = false">{{ t('system.security.dialog.close') }}</LjButton>
      </template>
    </LjDialog>
  </section>
</template>

<script setup>
import { ref, computed, inject, onMounted } from 'vue'
import { routerKey } from 'vue-router'
import { useApi, useAuthStore, useI18nStore, LjDialog, LjButton, LjSearch, LjSegmented } from '@ligoj/host'
import CodeSample from './CodeSample.vue'
import CodeText from './CodeText.vue'
import { useDialogLink } from '../useDeepLink.js'
import { itemLink, pageLinks } from '../securityLinks.js'
import { REFERENCES } from '../securityReferences.js'
import { SAMPLES } from '../securitySamples.js'
import { browserScheme, capping, countByFilter, docUrl, filterChecks, groupChecks, searchChecks, summary, DOC_URL } from '../securityScore.js'

/** Grade colours of the card ground and icon, the bench verdict colours. */
const GRADE_COLORS = { good: '#1d9d63', check: '#e8a317', bad: '#e4572e' }
const MARKS = {
  pass: 'mdi-check-circle', partial: 'mdi-circle-half-full', fail: 'mdi-close-circle',
  unknown: 'mdi-help-circle-outline', na: 'mdi-minus-circle-outline',
}

const api = useApi()
const auth = useAuthStore()
const t = useI18nStore().t
const router = inject(routerKey, null)

const loading = ref(true)
const hidden = ref(false)
const error = ref(false)
const data = ref(null)
const dialog = ref(false)
// Kept after closing, so the content stays during the closing animation
const selected = ref(null)
const filter = ref('all')
const query = ref('')

const caps = computed(() => capping(data.value))
const found = computed(() => searchChecks(data.value?.checks, query.value, t))
/** The filters holding a check, with the count of what the search keeps: the tabs do not move while typing. */
const filters = computed(() => {
  const counts = countByFilter(found.value)
  return Object.entries(countByFilter(data.value?.checks)).filter(([, count]) => count)
    .map(([value]) => ({ value, count: counts[value], label: t(`system.security.filter.${value}`) }))
})
/** The chosen filter, else all the checks once it is empty: the last failure has just been fixed. */
const activeFilter = computed(() => (filters.value.some((f) => f.value === filter.value) ? filter.value : 'all'))
const groups = computed(() => groupChecks(filterChecks(found.value, activeFilter.value)))
const color = computed(() => GRADE_COLORS[data.value?.grade] ?? '#0f766e')
const statusLabel = computed(() => t(`system.security.status.${selected.value?.status}`))
const findingSummary = computed(() => summary(selected.value, t))
/** The section of the check, then its references. */
const documentation = computed(() => [{ label: t('system.security.dialog.docLink'), url: docUrl(selected.value.id) },
  ...(REFERENCES[selected.value.id] ?? [])])

/** Whether the user may open the page of a link. */
const allowed = (link) => !!link && auth.isAllowedApi(link.api)
/** The related entries, each with its in-app link, if any. */
const items = computed(() => (selected.value?.items ?? []).map((text) => {
  const link = itemLink(selected.value.id, text, auth.userName)
  return { text, link: allowed(link) ? link : null }
}))
const pages = computed(() => pageLinks(selected.value?.id).filter(allowed))
const openLabel = (link) => t(`system.security.open.${link.kind}`, { name: link.name })

/** The weight of a check, and its cap. */
function impact(check) {
  const weight = t('system.security.dialog.weight', { weight: check.weight })
  return check.cap == null ? weight : `${weight} · ${t('system.security.dialog.cap', { cap: check.cap })}`
}

/** The accessible name of a row: its status is otherwise only an icon. */
function rowLabel(check) {
  const status = t(`system.security.status.${check.status}`)
  const text = summary(check, t)
  return `${t(`system.security.check.${check.id}`)}: ${text === status ? status : `${status}, ${text}`}`
}

function open(check) {
  selected.value = check
  dialog.value = true
  const route = router?.currentRoute.value
  if (route && route.query.check !== check.id) router.replace({ query: { ...route.query, check: check.id } })
}
const checkLink = useDialogLink('check', dialog, (id) => {
  const check = data.value?.checks.find((c) => c.id === id)
  if (check) open(check)
})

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
  checkLink.ready()
}

onMounted(load)
defineExpose({ load })
</script>

<style scoped>
.card { --ok: rgb(var(--v-theme-success-text, var(--v-theme-success))); --mid: rgb(var(--v-theme-warning-text, var(--v-theme-warning))); --ko: rgb(var(--v-theme-error-text, var(--v-theme-error))); --grade: var(--ink-2); grid-column: 1 / -1; border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); background: linear-gradient(135deg, color-mix(in srgb, var(--c) 6%, var(--card)), var(--card)); box-shadow: var(--shadow); overflow: hidden; }
.card-head { display: flex; align-items: center; gap: 12px; padding: 16px 18px 12px; }
.ch-ic { width: 40px; height: 40px; border-radius: var(--radius-sm); flex: none; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, var(--c), color-mix(in srgb, var(--c) 70%, #000)); box-shadow: 0 8px 18px -8px color-mix(in srgb, var(--c) 65%, transparent); }
.card-head h3 { font-family: var(--font); font-weight: var(--bold); font-size: 17px; margin: 0; letter-spacing: -.02em; }
.card-body { padding: 4px 18px 14px; }

.help { display: inline-grid; place-items: center; padding: 4px; border-radius: 8px; color: var(--ink-3); text-decoration: none; }
.help:hover { color: var(--ink); background: var(--hover); }
.score-badge { margin-left: auto; display: flex; align-items: baseline; gap: 8px; padding: 6px 14px; border-radius: var(--radius-sm); background: color-mix(in srgb, var(--c) 14%, transparent); }
.score-badge b { font-family: var(--mono); font-weight: 700; font-size: 22px; line-height: 1; color: var(--grade); }
.score-badge b small { font-size: 13px; margin-left: 1px; color: var(--ink-2); }
.score-badge span { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--grade); }
.score-badge.good { --grade: var(--ok); } .score-badge.check { --grade: var(--mid); } .score-badge.bad { --grade: var(--ko); }

.note, .errline { display: flex; align-items: center; gap: 7px; margin: 0 0 10px; font-size: 13px; }
/* Two lines fit in the height of the header */
.caps { display: flex; flex: 1; flex-wrap: wrap; align-items: center; gap: 1px 8px; min-width: 0; margin: 0 0 0 6px; font-size: 12.5px; line-height: 1.45; font-weight: 600; color: var(--ko); }
.caps button { padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.caps .avg { font-weight: 500; color: var(--ink-2); }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 6px; }
.filter { flex-wrap: wrap; }
.find { flex: 1 1 160px; min-width: 160px; max-width: 280px; margin-left: auto; }
.empty { margin: 0; padding: 14px 8px; font-size: 13.5px; color: var(--ink-3); }
.note { color: var(--ink-3); }
.errline { font-weight: 600; color: rgb(var(--v-theme-error-text, var(--v-theme-error))); }

.group { display: grid; grid-template-columns: 118px 1fr; gap: 0 16px; padding: 6px 0; border-top: 1px solid var(--border); }
.group:not(.group + .group) { border-top: 0; }
.cat { padding-top: 7px; font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-3); }
.rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 0 14px; min-width: 0; }
.row { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 5px 8px; border-radius: 8px; cursor: pointer; transition: background .14s; }
.row:hover, .row:focus-visible { background: var(--hover); }
.row:focus-visible, .caps button:focus-visible, .help:focus-visible, .doc:focus-visible, .item a:focus-visible, .page:focus-visible { outline: 2px solid var(--ink-2); outline-offset: 1px; }
.mark { flex: none; display: inline-flex; color: var(--ink-3); }
.row.pass .mark { color: var(--ok); }
.row.partial .mark { color: var(--mid); }
.row.fail .mark { color: var(--ko); }
.name { flex: none; font-size: 13.5px; font-weight: 600; color: var(--ink); white-space: nowrap; }
.row.unknown .name, .row.na .name { font-weight: 500; color: var(--ink-2); }
.sum { margin-left: auto; min-width: 0; overflow: hidden; font-size: 12.5px; color: var(--ink-3); text-align: right; text-overflow: ellipsis; white-space: nowrap; }

/* Check dialog: slotted into LjDialog, whose card carries the surface tokens but not the ones of this card */
.check { --ok: rgb(var(--v-theme-success-text, var(--v-theme-success))); --mid: rgb(var(--v-theme-warning-text, var(--v-theme-warning))); --ko: rgb(var(--v-theme-error-text, var(--v-theme-error))); display: grid; gap: 16px; letter-spacing: 0; }
.dsec h4 { margin: 0 0 4px; font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--ink-3); }
.dsec p { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--ink); }
.fline { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.st { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 700; color: var(--ink-2); background: var(--pill); }
.st.pass { color: var(--ok); background: color-mix(in srgb, #1d9d63 10%, transparent); }
.st.partial { color: var(--mid); background: color-mix(in srgb, #e8a317 10%, transparent); }
.st.fail { color: var(--ko); background: color-mix(in srgb, #e4572e 7%, transparent); }
.check .fnote { margin-top: 6px; color: var(--mid); }
.dsec .fmeta { margin-top: 6px; font-size: 12.5px; color: var(--ink-3); }
.flabel { display: block; margin-top: 8px; font-size: 12px; font-weight: 600; color: var(--ink-3); }
.items { margin: 4px 0 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 6px; }
.item { padding: 2px 8px; border-radius: 6px; font-family: var(--mono); font-size: 12px; color: var(--ink-2); background: var(--pill); word-break: break-word; }
/* Some ink keeps a link readable on the background of a chip, in the dark themes too */
.item, .pages { --link: color-mix(in srgb, rgb(var(--v-theme-primary-text, var(--v-theme-primary))) 70%, var(--ink)); }
.item a { display: inline-flex; align-items: center; gap: 5px; margin: -2px -8px; padding: 2px 8px; border-radius: 6px; color: var(--link); text-decoration: none; }
.item a:hover { background: var(--hover); text-decoration: underline; text-underline-offset: 3px; }
.pages { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 8px 0 0; padding: 0; list-style: none; }
.page { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--link); text-decoration: none; }
.page:hover { text-decoration: underline; text-underline-offset: 3px; }
.dsec .more { margin-top: 6px; font-size: 12.5px; color: var(--ink-3); }
.docs { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; }
.doc { display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 600; color: rgb(var(--v-theme-primary-text, var(--v-theme-primary))); text-decoration: none; }
.doc:hover { text-decoration: underline; }

.mspin { margin-left: auto; width: 18px; height: 18px; border: 2px solid var(--border-2); border-top-color: var(--accent); border-radius: 50%; animation: sspin .7s linear infinite; flex: none; }
@keyframes sspin { to { transform: rotate(360deg); } }
@media (max-width: 720px) {
  .card-head { flex-wrap: wrap; }
  .caps { flex: 1 0 100%; order: 1; margin: 0; }
  .find { flex: 1 1 100%; max-width: none; }
  .group { grid-template-columns: 1fr; }
  .cat { padding: 4px 8px 0; }
}
@media (prefers-reduced-motion: reduce) { .mspin { animation: none; } }
</style>

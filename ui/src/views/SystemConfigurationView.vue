<!--
  SystemConfigurationView — configuration manager
  (Administration → Configuration). Ports plugin-ui's SystemConfigurationView
  logic (rest/system/configuration list / save / delete + the crypto encrypt
  helper) onto the shared chrome: breadcrumb-chip header, a search box, KPI
  stat cards that double as filters (Total / Secured / Overridden / Database),
  a collapsible encryption tool, LjDataTable with a cog-glyph key cell,
  masked secured values, a source pill and edit/delete row actions, plus a
  edit modal and confirm dialog. Mockup language reused from the Nodes
  view. Client-side search / sort / pagination (the key set is small).
-->
<template>
  <div class="config lj-surface">
    <LjPageHeader :title="t('system.config.title')" :crumbs="[{ icon: 'mdi-cog-outline', label: t('system.breadcrumb') }, { label: t('system.config.title'), current: true }]">
      <template #subtitle>
        <b>{{ items.length }}</b> {{ t('system.config.countLabel') }}<span v-if="filtered.length !== items.length"> · {{ filtered.length }} {{ t('system.config.filtered') }}</span>
      </template>
      <template #actions>
        <LjSearch v-model="query" :placeholder="t('system.config.searchPlaceholder')" @input="page = 1" />
        <LjButton v-if="auth.isAllowedApi(CONFIG_API, 'POST')" icon="mdi-plus" @click="openNew">{{ t('system.config.new') }}</LjButton>
      </template>
    </LjPageHeader>

    <div class="stats">
      <div v-for="(s, i) in stats" :key="s.key" class="stat" :class="{ active: filter === s.fkey }" :style="{ '--c': s.color, 'animation-delay': (i * 50) + 'ms' }" @click="pickFilter(s.fkey)">
        <div class="stop">
          <span class="sicon"><v-icon size="22">{{ s.icon }}</v-icon></span>
          <div class="sbody"><div class="snum">{{ s.value }}</div><div class="slabel">{{ s.label }}</div></div>
        </div>
        <div class="sbar"><i :style="{ width: s.pct + '%' }" /></div>
      </div>
    </div>

    <!-- Collapsible encryption tool. -->
    <div v-if="auth.isAllowedApi('rest/system/security/crypto', 'POST')" class="crypto" :class="{ open: cryptoOpen }">
      <button type="button" class="crypto-head" @click="cryptoOpen = !cryptoOpen">
        <span class="ck-ic"><v-icon size="18">mdi-shield-key</v-icon></span>
        <span class="ck-txt"><span class="ck-title">{{ t('system.config.encryptToggle') }}</span><span class="ck-hint">{{ t('system.config.encryptHint') }}</span></span>
        <span class="ck-caret"><v-icon size="20">{{ cryptoOpen ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon></span>
      </button>
      <div v-if="cryptoOpen" class="crypto-body">
        <div class="cfield">
          <v-icon size="17" class="cf-ic">mdi-lock-plus-outline</v-icon>
          <input v-model="toEncrypt" type="text" :placeholder="t('system.config.encryptInput')" @keyup.enter="encrypt" />
        </div>
        <LjButton icon="mdi-lock" :icon-size="17" :disabled="!toEncrypt" :loading="encrypting" @click="encrypt">{{ t('system.config.encrypt') }}</LjButton>
        <div class="cfield result">
          <v-icon size="17" class="cf-ic">mdi-key-variant</v-icon>
          <input :value="encrypted" type="text" readonly :placeholder="t('system.config.encryptResult')" />
          <button v-if="encrypted" class="cf-copy" :aria-label="t('common.copy')" @click="copyResult"><v-icon size="16">mdi-content-copy</v-icon><v-tooltip activator="parent" location="top"><LjTip :title="t('common.copy')" :text="t('tip.copyEncrypted')" /></v-tooltip></button>
        </div>
      </div>
    </div>

    <p v-if="error" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ error }}</p>

    <LjDataTable :headers="headers" :items="paged" :items-length="filtered.length" :loading="loading" item-value="name"
      :empty-text="query ? t('common.noData') : t('common.noData')" default-sort="name" filename="system-configuration.csv" @update:options="onOptions" @row-click="openEdit">
      <template #cell.name="{ item }">
        <code class="kname">{{ item.name }}</code>
      </template>
      <template #cell.value="{ item }">
        <span v-if="item.secured" class="masked">•••••••••</span>
        <code v-else class="cval">{{ item.value }}<v-tooltip activator="parent" location="top" :eager="false"><LjTip :title="t('tip.value')" :code="item.value" /></v-tooltip></code>
      </template>
      <template #cell.source="{ item }">
        <span class="srcpill">
          <v-icon size="15">{{ sourceIcon(item.source) }}</v-icon>
          <v-tooltip activator="parent" location="top" max-width="320">
            <div class="src-tip">
              <b class="src-tip-name">{{ sourceLabel(item.source) }}</b>
              <span class="src-tip-exp">{{ sourceExplanation(item.source) }}</span>
            </div>
          </v-tooltip>
        </span>
        <span v-if="item.overridden" class="ovr">
          <v-icon size="13">mdi-alert</v-icon>
          <v-tooltip activator="parent" location="top" :text="t('system.config.tipOverridden')" />
        </span>
      </template>
      <template #cell.lastModifiedDate="{ item }">
        <span v-if="hasAudit(item)" class="audit">
          <span class="audit-when">{{ relativeAuditTime(item.lastModifiedDate ?? item.createdDate, i18n.locale) }}</span>
          <v-tooltip activator="parent" location="top" max-width="460">
            <AuditRows :target="item" dense />
          </v-tooltip>
        </span>
        <span v-else class="audit-none">—<v-tooltip activator="parent" location="top" :text="t('system.config.auditNone')" /></span>
      </template>
      <template #actions="{ item }">
        <RowActionsCog v-if="auth.isAllowedApi(CONFIG_API, 'POST') || auth.isAllowedApi(CONFIG_API, 'DELETE')">
          <button v-if="auth.isAllowedApi(CONFIG_API, 'POST')" @click="openEdit(item)"><v-icon size="18">mdi-pencil-outline</v-icon>{{ t('common.edit') }}</button>
          <div class="sep" />
          <button v-if="auth.isAllowedApi(CONFIG_API, 'DELETE')" class="danger" @click="startDelete(item)"><v-icon size="18">mdi-delete-outline</v-icon>{{ t('common.delete') }}</button>
        </RowActionsCog>
      </template>
    </LjDataTable>

    <!-- Create / edit dialog (shared chrome). -->
    <LjDialog v-model="editDialog" :guard="editForm" :title="editTarget ? t('system.config.editTitle') : t('system.config.newTitle')" icon="mdi-cog" :max-width="560">
      <v-form ref="formRef" @submit.prevent="save">
        <LjAvailabilityField v-model="editForm.name" v-model:taken="nameTaken" endpoint="system/configuration" :enabled="!editTarget"
          prepend-inner-icon="mdi-key-outline" :label="t('system.config.fieldName')" class="mb-3" autofocus :disabled="!!editTarget" />
        <LigojTextarea v-model="editForm.value" prepend-inner-icon="mdi-text-long" :label="t('system.config.fieldValue')" :rules="[rules.required]" :counter="1023" maxlength="1023" rows="3" auto-grow variant="outlined" class="mb-2" />
        <label class="chk"><input type="checkbox" v-model="editForm.system" /><span class="chk-box" /><span>{{ t('system.config.fieldSystem') }}</span></label>
        <label class="chk"><input type="checkbox" v-model="editForm.secured" /><span class="chk-box" /><span>{{ t('system.config.fieldSecured') }}</span></label>
      </v-form>
      <div v-if="editTarget && hasAudit(editTarget)" class="cfg-audit">
        <div class="cfg-audit-title">{{ t('common.auditTitle') }}</div>
        <AuditRows :target="editTarget" />
      </div>
      <template #footer="{ close }">
        <LjButton variant="ghost" @click="close">{{ t('common.cancel') }}</LjButton>
        <LjButton v-if="auth.isAllowedApi(CONFIG_API, 'POST')" icon="mdi-content-save" :loading="saving" @click="save">{{ t('common.save') }}</LjButton>
      </template>
    </LjDialog>

    <LigojConfirmDialog v-model="deleteDialog" :title="t('system.config.deleteTitle')" icon="mdi-cog" confirm-color="error" :confirm-label="t('common.delete')" :loading="deleting" @confirm="confirmDelete">
      {{ t('system.config.deleteConfirmBefore') }}<strong class="text-error">{{ deleteTarget?.name }}</strong>{{ t('system.config.deleteConfirmAfter') }}
    </LigojConfirmDialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { LigojTextarea, useApi, useAppStore, useAuthStore, useI18nStore, useClipboard, APP_BASE } from '@ligoj/host'
import { LjDataTable, LjConfirmDialog as LigojConfirmDialog, LjPageHeader, LjButton, LjSearch, LjDialog, LjAvailabilityField } from '@ligoj/host'
import RowActionsCog from '../components/RowActionsCog.vue'
import { useDialogLink, useSearchLink } from '../useDeepLink.js'
import AuditRows from '../components/AuditRows.vue'
import { auditTime, relativeAuditTime, auditLines, hasAudit } from '../utils/auditFormat.js'

const api = useApi()
const app = useAppStore()
const auth = useAuthStore()
// API-permission gates (v-if auth.isAllowedApi) of the actions
const CONFIG_API = 'rest/system/configuration'
const i18n = useI18nStore()
const t = i18n.t
const { copy } = useClipboard()

const items = ref([])
const loading = ref(false)
const error = ref(null)

const rules = { required: (v) => (v !== '' && v != null) || t('common.required') }

/* --- search / filter / sort / pagination (all client-side) --- */
const query = ref('')
useSearchLink(query)
const filter = ref('all')
const page = ref(1)
const perPage = ref(25)
const sortKey = ref('name')
const sortOrder = ref('asc')

function pickFilter(id) { filter.value = id; page.value = 1 }
function onOptions(o) {
  page.value = o.page
  perPage.value = o.itemsPerPage
  sortKey.value = o.sortBy?.[0]?.key || 'name'
  sortOrder.value = o.sortBy?.[0]?.order || 'asc'
}

function matchFilter(it) {
  if (filter.value === 'secured') return !!it.secured
  if (filter.value === 'overridden') return !!it.overridden
  if (filter.value === 'database') return /database/i.test(it.source || '')
  return true
}

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return items.value.filter((it) => {
    if (!matchFilter(it)) return false
    if (!q) return true
    return [it.name, it.secured ? '' : it.value, it.source].some((f) => String(f || '').toLowerCase().includes(q))
  })
})

// The sort value of an entry: the time of its last modification for the audit column (null without audit data),
// its lower-cased text otherwise
function sortValue(item, key) {
  if (key === 'lastModifiedDate') return auditTime(item.lastModifiedDate ?? item.createdDate)?.getTime() ?? null
  return String(item[key] ?? '').toLowerCase()
}
const sorted = computed(() => {
  const arr = [...filtered.value]
  const k = sortKey.value
  const sign = sortOrder.value === 'desc' ? -1 : 1
  arr.sort((a, b) => {
    const va = sortValue(a, k)
    const vb = sortValue(b, k)
    // The entries without audit data stay last in both orders: most of them come from the environment
    if (va === null || vb === null) return (va === null) - (vb === null)
    return sign * (typeof va === 'number' ? va - vb : va.localeCompare(vb))
  })
  return arr
})

const paged = computed(() => {
  const start = (page.value - 1) * perPage.value
  return sorted.value.slice(start, start + perPage.value)
})

const headers = computed(() => [
  { key: 'name', label: t('system.config.headerName'), sortable: true, icon: 'mdi-key-outline' },
  { key: 'value', label: t('system.config.headerValue'), sortable: false, icon: 'mdi-text-short', exportValue: (r) => (r.secured ? '•••••••••' : (r.value ?? '')) },
  { key: 'source', label: t('system.config.headerSource'), sortable: true, align: 'center', icon: 'mdi-source-branch', exportValue: (r) => sourceLabel(r.source) },
  { key: 'lastModifiedDate', label: t('system.config.headerModified'), sortable: true, icon: 'mdi-clock-outline', width: '170px',
    exportValue: (r) => auditLines(r, t, i18n.locale).modified },
])

/* --- KPI cards (clickable filters) --- */
const stats = computed(() => {
  const total = items.value.length || 1
  const secured = items.value.filter((i) => i.secured).length
  const overridden = items.value.filter((i) => i.overridden).length
  const database = items.value.filter((i) => /database/i.test(i.source || '')).length
  const mk = (key, fkey, label, icon, color, value) => ({ key, fkey, label, icon, color, value, pct: fkey === 'all' ? 100 : Math.round(value / total * 100) })
  return [
    mk('total', 'all', t('system.config.statTotal'), 'mdi-cog-outline', 'rgb(var(--v-theme-secondary))', items.value.length),
    mk('secured', 'secured', t('system.config.statSecured'), 'mdi-lock', '#8b5cf6', secured),
    mk('overridden', 'overridden', t('system.config.statOverridden'), 'mdi-alert', '#d9701a', overridden),
    mk('database', 'database', t('system.config.statDatabase'), 'mdi-database', '#1d9d63', database),
  ]
})

/* --- source display --- */
const SOURCE_ICONS = {
  systemEnvironment: 'mdi-desktop-classic',
  systemProperties: 'mdi-language-java',
  applicationConfig: 'mdi-file-code',
  database: 'mdi-database',
  classpath: 'mdi-file-code-outline',
}
const SOURCE_EXPLANATIONS = {
  systemEnvironment: 'system.config.source.systemEnvironment',
  systemProperties: 'system.config.source.systemProperties',
  applicationConfig: 'system.config.source.applicationConfig',
  database: 'system.config.source.database',
  classpath: 'system.config.source.classpath',
}
// Map a raw source string to its known type key (shared by icon + tooltip):
// classpath wins if mentioned anywhere, otherwise the prefix before ':'.
function sourceKey(source) {
  if (!source) return null
  return source.includes('classpath') ? 'classpath' : source.split(':')[0]
}
function sourceIcon(source) {
  return SOURCE_ICONS[sourceKey(source)] || 'mdi-help-circle-outline'
}
function sourceLabel(source) {
  if (!source) return '—'
  return source.split(':')[0].replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim()
}
// Business explanation shown in the tooltip; unknown types fall back to the
// raw source string so nothing is hidden from the operator.
function sourceExplanation(source) {
  const key = sourceKey(source)
  return SOURCE_EXPLANATIONS[key] ? t(SOURCE_EXPLANATIONS[key]) : (source || '')
}

/* --- crypto helper --- */
const cryptoOpen = ref(false)
const toEncrypt = ref('')
const encrypted = ref('')
const encrypting = ref(false)
async function encrypt() {
  if (!toEncrypt.value) return
  encrypting.value = true
  try {
    // Endpoint expects a text/plain body; useApi always JSON-encodes strings,
    // so call fetch directly here (mirrors plugin-ui).
    const resp = await fetch(`${APP_BASE}rest/system/security/crypto`, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'text/plain' }, body: toEncrypt.value,
    })
    encrypted.value = resp.ok ? await resp.text() : ''
  } catch { encrypted.value = '' } finally { encrypting.value = false }
}
function copyResult() { if (encrypted.value) copy(encrypted.value) }

/* --- load --- */
async function load() {
  loading.value = true; error.value = null
  try {
    const d = await api.get('rest/system/configuration')
    items.value = Array.isArray(d) ? d : (d?.data || [])
  } catch { error.value = t('common.loadError') }
  loading.value = false
  configurationLink.ready()
}

/* --- create / edit --- */
const formRef = ref(null)
const editDialog = ref(false)
const editTarget = ref(null)
const editForm = ref({ name: '', value: '', system: false, secured: false })
const nameTaken = ref(false)
const saving = ref(false)

function openNew() {
  editTarget.value = null
  editForm.value = { name: '', value: '', system: false, secured: false }
  editDialog.value = true
}
function openEdit(item) {
  editTarget.value = item
  editForm.value = { name: item.name, value: item.secured ? '' : (item.value ?? ''), system: false, secured: !!item.secured }
  editDialog.value = true
}
// Deep link: /system/configuration?name=api.key. An entry without a value yet is one to create.
const configurationLink = useDialogLink('name', editDialog, (name) => {
  const item = items.value.find((i) => i.name === name)
  if (item) openEdit(item)
  else {
    openNew()
    editForm.value.name = name
  }
})
async function save() {
  const { valid } = await formRef.value.validate()
  if (!valid) return
  if (nameTaken.value) return
  saving.value = true
  try {
    await api.post('rest/system/configuration', {
      name: editForm.value.name,
      oldName: editTarget.value?.name || '',
      system: !!editForm.value.system,
      secured: !!editForm.value.secured,
      value: editForm.value.value,
    })
    editDialog.value = false
    load()
  } finally { saving.value = false }
}

/* --- delete --- */
const deleteDialog = ref(false)
const deleteTarget = ref(null)
const deleting = ref(false)
function startDelete(item) { deleteTarget.value = item; deleteDialog.value = true }
async function confirmDelete() {
  deleting.value = true
  try {
    await api.del(`rest/system/configuration/${encodeURIComponent(deleteTarget.value.name)}/true`)
    deleteDialog.value = false
    load()
  } finally { deleting.value = false }
}

onMounted(() => {
  app.setBreadcrumbs(() => [{ title: t('nav.home'), to: '/' }, { title: t('system.breadcrumb') }, { title: t('system.config.title') }], { refresh: load })
  load()
})
</script>

<style scoped>
/* View-specific styling only — chrome (header, search, primary/encrypt
   buttons, dialog, row icon buttons) comes from the shared host components +
   the global `.lj-surface` / `.lj-iconbtn` classes, which supply the ink,
   pill, radius, mono, surface, card and border vars these rules read. The
   `.crypto` encryption tool and `.chk` custom checkboxes are bespoke. */
.sub b { color: var(--ink-2); font-family: var(--mono); }

.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; margin-bottom: 16px; }
.stat { position: relative; display: flex; flex-direction: column; gap: 12px; padding: 16px 18px; border-radius: var(--radius); border: var(--border-w) var(--lj-border-style, solid) var(--border-c); background: linear-gradient(135deg, color-mix(in srgb, var(--c) 9%, var(--card)), var(--card)); box-shadow: var(--shadow); cursor: pointer; opacity: 0; transform: translateY(10px); animation: rise .5s cubic-bezier(.2, .7, .3, 1) forwards; transition: transform .18s cubic-bezier(.2, .7, .3, 1), box-shadow .18s, border-color .18s; }
@keyframes rise { to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .stat { animation: none; opacity: 1; transform: none; } }
.stat:hover { transform: translateY(-3px); box-shadow: 0 18px 36px -20px color-mix(in srgb, var(--c) 55%, transparent); border-color: color-mix(in srgb, var(--c) 30%, var(--border)); }
.stat.active { border-color: color-mix(in srgb, var(--c) 55%, var(--border)); box-shadow: 0 0 0 1px color-mix(in srgb, var(--c) 45%, transparent); }
.stop { display: flex; align-items: center; gap: 14px; }
.sicon { width: 46px; height: 46px; border-radius: var(--radius-sm); flex: none; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, var(--c), color-mix(in srgb, var(--c) 70%, #000)); box-shadow: 0 8px 18px -8px color-mix(in srgb, var(--c) 65%, transparent); }
.snum { font-family: var(--mono); font-weight: 700; font-size: 26px; line-height: 1; color: var(--ink); }
.slabel { font-size: 12.5px; font-weight: 600; color: var(--ink-3); margin-top: 4px; }
.sbar { height: 6px; border-radius: 4px; background: var(--pill); overflow: hidden; }
.sbar i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, var(--c), color-mix(in srgb, var(--c) 55%, white)); transition: width .5s cubic-bezier(.2, .7, .3, 1); }

/* Encryption tool. */
.crypto { border: var(--border-w) var(--lj-border-style, solid) var(--border-c); border-radius: var(--radius); background: var(--card); margin-bottom: 18px; overflow: hidden; transition: border-color .15s; }
.crypto.open { border-color: var(--border-2); }
.crypto-head { width: 100%; display: flex; align-items: center; gap: 14px; padding: 14px 18px; border: 0; background: transparent; cursor: pointer; text-align: left; }
.ck-ic { width: 42px; height: 42px; border-radius: var(--radius-sm); flex: none; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, #8b5cf6, #6d28d9); box-shadow: 0 8px 18px -8px rgba(139, 92, 246, .6); }
.ck-txt { display: flex; flex-direction: column; gap: 2px; flex: 1; }
.ck-title { font-family: var(--font); font-weight: var(--bold); font-size: 14px; color: var(--ink); }
.ck-hint { font-size: 12.5px; color: var(--ink-3); font-weight: 500; }
.ck-caret { color: var(--ink-3); }
.crypto-body { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 0 18px 18px; }
.cfield { display: flex; align-items: center; gap: 8px; padding: 0 12px; height: 44px; border-radius: var(--radius-sm); border: var(--border-w) var(--lj-border-style, solid) var(--border-c); background: var(--surface); flex: 1; min-width: 220px; transition: border-color .15s; }
.cfield:focus-within { border-color: var(--border-2); }
.cfield.result { background: var(--pill); }
.cf-ic { color: var(--ink-3); }
.cfield input { flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font-family: var(--mono); font-size: 13px; min-width: 0; }
.cfield input::placeholder { font-family: var(--font); color: var(--ink-3); }
.cf-copy { border: 0; background: transparent; cursor: pointer; color: var(--ink-3); display: grid; place-items: center; padding: 4px; border-radius: 7px; }
.cf-copy:hover { color: var(--accent); background: var(--hover); }

.errline { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: rgb(var(--v-theme-error-text, var(--v-theme-error))); margin: 0 0 14px; }

/* Table cells. */
.kname { font-family: var(--mono); font-size: 12.5px; font-weight: 600; color: var(--ink); word-break: break-all; }
.masked { font-family: var(--mono); color: var(--ink-3); letter-spacing: .1em; }
.cval { font-family: var(--mono); font-size: 12.5px; color: var(--ink-2); background: var(--pill); padding: 2px 8px; border-radius: var(--radius-sm); display: inline-block; max-width: 460px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: middle; }
/* Source column is icon-only (the name + business explanation live in the
   hover tooltip): a compact circular badge sized to the glyph. */
.srcpill { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 999px; color: var(--ink-2); background: var(--pill); cursor: default; }
.srcpill :deep(.v-icon) { flex: none; }
.src-tip { display: flex; flex-direction: column; gap: 2px; }
.src-tip-name { font-weight: 700; }
.src-tip-exp { font-size: 12px; opacity: .85; }
.ovr { color: #d9701a; margin-left: 5px; vertical-align: middle; }
.audit-none { color: var(--ink-3); }
.cfg-audit { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--border); }
.cfg-audit-title { font-size: 12px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--ink-3); }

/* Custom checkboxes inside the edit dialog (slotted content keeps this
   component's scope id; --accent/--border-2 come from the LjDialog card's
   `.lj-surface`). */
.chk { display: flex; align-items: center; gap: 10px; padding: 7px 0; cursor: pointer; font-family: var(--font); font-size: 13.5px; font-weight: 600; color: var(--ink-2); }
.chk input { position: absolute; opacity: 0; width: 0; height: 0; }
.chk-box { width: 19px; height: 19px; border-radius: 6px; border: 2px solid var(--border-2); flex: none; display: grid; place-items: center; transition: background .12s, border-color .12s; }
.chk input:checked + .chk-box { background: var(--accent); border-color: var(--accent); }
.chk input:checked + .chk-box::after { content: ""; width: 9px; height: 5px; border-left: 2px solid #fff; border-bottom: 2px solid #fff; transform: rotate(-45deg) translateY(-1px); }
.chk input:focus-visible + .chk-box { box-shadow: 0 0 0 3px rgba(var(--v-theme-secondary), .3); }
</style>

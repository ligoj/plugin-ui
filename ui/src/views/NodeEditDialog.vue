<!--
  NodeEditDialog — create/edit dialog for a Ligoj node
  (Administration → Nodes). Ports plugin-ui's SubscribeWizardView create-node
  / edit-node modes onto the .vmodal chrome, reusing the same cascading
  service/tool pickers, segmented mode control and dynamic parameter fields
  (incl. plugin-supplied fields via resolveParameterField).

  - create-node: pick service → tool, set id + name, mode, parameters →
    POST rest/node.
  - edit-node:   edit the given node's name + parameters → PUT rest/node.
-->
<template>
  <LjDialog :model-value="modelValue" :guard="changes" :title="dialogTitle" icon="mdi-server-network" :max-width="1040" @update:model-value="onDialogModel">
        <p v-if="error" class="errline"><v-icon size="16">mdi-alert-outline</v-icon>{{ error }}</p>

        <!-- Steps 1-3 share one row, like the subscription wizard: service, tool, instance identity -->
        <div class="step-row">
        <!-- 1. Service -->
        <section class="step">
          <div class="sh"><span class="n">1</span><v-icon size="18">mdi-room-service-outline</v-icon>{{ t('wizard.step.service') }}</div>
          <div v-if="isEdit" class="ro"><NodeIcon :node="selected.service" /> {{ selected.service?.name || selected.service?.id || '—' }}</div>
          <LigojSelect v-else v-model="selected.service" :items="services" item-title="name" item-value="id" return-object :placeholder="t('wizard.label.service')" :loading="loadingServices" variant="outlined" density="comfortable" hide-details>
            <template #selection="{ item }"><span v-if="item" class="opt"><NodeIcon :node="item" /> {{ item.name || item.id }}</span></template>
            <template #item="{ props: ip, item }"><v-list-item v-if="item" v-bind="ip" :title="item.name || item.id" :subtitle="item.id"><template #prepend><NodeIcon :node="item" class="mr-2" /></template></v-list-item></template>
          </LigojSelect>
        </section>

        <!-- 2. Tool -->
        <section class="step" :class="{ off: !isEdit && !selected.service }">
          <div class="sh"><span class="n">2</span><v-icon size="18">mdi-wrench-outline</v-icon>{{ t('wizard.step.tool') }}</div>
          <div v-if="isEdit" class="ro"><NodeIcon :node="selected.tool" /> {{ selected.tool?.name || selected.tool?.id || '—' }}</div>
          <LigojSelect v-else v-model="selected.tool" :items="tools" item-title="name" item-value="id" return-object :placeholder="t('wizard.label.tool')" :loading="loadingTools" :disabled="!selected.service" variant="outlined" density="comfortable" hide-details>
            <template #selection="{ item }"><span v-if="item" class="opt"><NodeIcon :node="item" /> {{ item.name || item.id }}</span></template>
            <template #item="{ props: ip, item }"><v-list-item v-if="item" v-bind="ip" :title="item.name || item.id" :subtitle="item.id"><template #prepend><NodeIcon :node="item" class="mr-2" /></template></v-list-item></template>
          </LigojSelect>
        </section>

        <!-- 3. Identity (id + name) -->
        <section class="step" :class="{ off: !isEdit && !selected.tool }">
          <div class="sh"><span class="n">3</span><v-icon size="18">mdi-server-outline</v-icon>{{ t('system.node.instanceStep') }}</div>
          <LjAvailabilityField v-if="!isEdit" v-model="form.id" v-model:taken="idTaken" endpoint="node" field="id" :min-length="3"
            :label="t('wizard.label.id')" :hint="`${selected.tool?.id || ''}:my-instance`" persistent-hint density="comfortable" class="mb-2" :rules="[rules.required, rules.nodeId]" />
          <LigojTextField v-model="form.name" :label="t('wizard.label.name')" variant="outlined" density="comfortable" hide-details="auto" :rules="[rules.required]" />
        </section>
        </div>

        <!-- 4. Mode -->
        <section class="step" :class="{ off: !isEdit && !selected.tool }">
          <div class="sh"><span class="n">4</span><v-icon size="18">mdi-link-variant</v-icon>{{ t('wizard.step.mode') }}</div>
          <!-- An existing node keeps its mode, or widens from link or create to all -->
          <NodeModeChip v-if="isEdit && !editModes.length" :mode="selected.mode || 'all'" />
          <div v-else class="mode-row">
            <LjSegmented v-model="selected.mode" :options="isEdit ? editModes : availableModes" />
            <p v-if="modeHint" class="modehint">{{ modeHint }}</p>
            <p v-if="modeConflict" class="modehint warn"><v-icon size="15">mdi-alert-outline</v-icon>{{ t('wizard.nodeModeConflict', { mode: selected.tool?.mode }) }}</p>
          </div>
        </section>

        <!-- 5. Parameters -->
        <section class="step" :class="{ off: !isEdit && (!selected.mode || !selected.tool) }">
          <div class="sh"><span class="n">5</span><v-icon size="18">mdi-tune-variant</v-icon>{{ t('wizard.step.parameters') }}<v-progress-circular v-if="loadingParams" size="13" width="2" indeterminate class="ml-2" /></div>
          <p v-if="!loadingParams && !parameters.length && (isEdit || selected.mode)" class="muted">{{ t('wizard.params.emptyEdit') }}</p>
          <!-- Parameters are ordered by display name (ascending) by default; a
               plugin may override the order and/or group them via its
               `parameterLayout` hook (see parameterGroups / resolveParameterLayout). -->
          <ParameterForm :groups="parameterGroups" :values="paramValues" :stored="storedSecrets" :creation="!isEdit" :resolve-field="resolveParameterField"
            :field-context="{ mode: selected.mode, isNode: true, nodeId: currentNodeId, instanceNodeId: currentNodeId }" @update="(id, v) => (paramValues[id] = v)" />
          <!-- Credential expiry: detected by the tool plug-in during the status check, else entered here. Only with an
               API storing it -->
          <p v-if="expiryAvailable && expiryDetected" class="cred-detected"><v-icon size="15">mdi-key-check-outline</v-icon>{{ detectedExpiryText }}</p>
          <LigojTextField v-else-if="expiryAvailable" v-model="form.credentialExpiry" type="date" :label="t('system.node.credentialExpiry')" :hint="t('system.node.credentialExpiryHint')"
            persistent-hint clearable variant="outlined" density="comfortable" hide-details="auto" class="cred-expiry-field" />
        </section>
      <template #footer="{ close }">
        <LjButton variant="ghost" @click="close">{{ t('common.cancel') }}</LjButton>
        <LjButton v-if="testable && auth.isAllowedApi(CHECK_API, 'POST')" variant="ghost" icon="mdi-lan-connect" :disabled="!testReady" :loading="testing" @click="testConnection">{{ t('system.node.test.action') }}</LjButton>
        <LjButton v-if="auth.isAllowedApi('rest/node', isEdit ? 'PUT' : 'POST')" icon="mdi-content-save" :disabled="!ready" :loading="saving" @click="submit">{{ isEdit ? t('common.save') : t('wizard.action.createNode') }}</LjButton>
      </template>
  </LjDialog>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick } from 'vue'
import { useApi, useAuthStore, useErrorStore, useI18nStore, NodeIcon, NodeModeChip, nodeType, LjDialog, LjButton, LjSegmented, LjAvailabilityField, LigojSelect, LigojTextField } from '@ligoj/host'
import { groupParameters } from '../utils/parameterGroups.js'
import { typeKind, coerce, buildParamWire, selectValue, isRedacted, UNTOUCHED, externalValue, ensureToolPluginLoaded, resolveParameterField as resolveField, resolveParameterLayout as resolveLayout, defaultParamValue, groupNaming, missingMandatory, copyValues, changedValues } from '../utils/pluginParams.js'
import ParameterForm from '../components/ParameterForm.vue'

// Connection check of the form values before they are saved
const CHECK_API = 'rest/node/status/check'
import { instanceModes, modesFromParameters, modeTransitions, nodeModeParameters, nodeModes } from '../utils/subscriptionModes.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  node: { type: Object, default: null }, // present → edit-node
  // Create-node only: pre-fill the (still editable) service + tool pickers.
  // Shape: { service: <serviceNode>, tool: <toolNode> }. e.g. "create an
  // instance" from a tool row in SystemNodeView.
  seed: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const api = useApi()
const auth = useAuthStore()
const errorStore = useErrorStore()
const i18n = useI18nStore()
const t = (k, p) => i18n.t(k, p)
const isEdit = computed(() => !!props.node)
// LjDialog takes a plain string title; fold the edited node id into it (the
// former separate `.hcode` chip in the header). Cosmetic-only change.
const dialogTitle = computed(() => isEdit.value
  ? `${t('system.node.editTitle')}${props.node?.id ? ` · ${props.node.id}` : ''}`
  : t('system.node.createTitle'))

const selected = reactive({ service: null, tool: null, node: null, mode: null })
const form = reactive({ id: '', name: '', credentialExpiry: '' })
const idTaken = ref(false)
const services = ref([])
const tools = ref([])
const parameters = ref([])
const paramValues = reactive({})
// The parameters having a stored secured value: redacted by the API, kept untouched unless replaced
const storedSecrets = ref([])
// Connection test: only an instance has a connection; the tool checks the values of the form, nothing is saved, and the
// verdict is a toast of the node
const testing = ref(false)
// Incremented by any change of the form: an answer about former values is dropped
let testRun = 0
const loadingServices = ref(false)
const loadingTools = ref(false)
const loadingParams = ref(false)
const saving = ref(false)
const error = ref(null)
// Set while pre-filling from `seed` so the cascade watchers don't clobber the
// values we assign imperatively (they reset tool/mode on service/tool change).
const seeding = ref(false)

const rules = {
  required: (v) => (v != null && v !== '' && (!Array.isArray(v) || v.length > 0)) || t('wizard.rule.required'),
  nodeId: (v) => /^[\w-]+(:[\w-]+)+$/.test(v || '') || t('wizard.rule.nodeId'),
}

// Modes offered for the new instance: what the tool's PARAMETERS support (modesFromParameters), among the ones the
// tool node's own `mode` accepts (instanceModes). A parameter without explicit mode is ALL, so most tools offer every mode.
const toolModes = ref([])
const availableModes = computed(() => toolModes.value.map((value) => ({ value, label: t('wizard.nodeMode.' + value) })))
// The server checks the mode against the tool node's mode (NodeResource#checkMode). When that stored mode accepts
// no mode of the parameters, say so up front instead of letting the save fail without explanation.
const modeConflict = computed(() => !isEdit.value && !!selected.mode && !!selected.tool && !nodeModes(selected.tool.mode).includes(selected.mode))
// Modes of an edited node: its own, and all for a link or create node whose parent allows it (NodeResource#checkModeTransition)
const editModes = computed(() => (isEdit.value ? modeTransitions(props.node?.mode, props.node?.refined?.mode) : [])
  .map((value) => ({ value, label: t('wizard.nodeMode.' + value) })))
async function loadToolModes(toolId) {
  const lists = await Promise.all(['NONE', 'LINK', 'CREATE'].map((m) => api.get(`rest/node/${encodeURIComponent(toolId)}/parameter/${m}`, { silent: true }).catch(() => null)))
  const [none, link, create] = lists.map((d) => (Array.isArray(d) ? d : (d?.data || [])))
  return modesFromParameters({ none, link, create })
}
const modeHint = computed(() => (selected.mode ? t('wizard.nodeModeHint.' + selected.mode) : ''))
const currentNodeId = computed(() => isEdit.value ? props.node?.id : selected.tool?.id)
const ready = computed(() => isEdit.value
  ? !!form.name
  : !!selected.service && !!selected.tool && !!selected.mode && !!form.id && !!form.name)

/* ---- credential expiry ---- */
// The API stores the credential expiry (session data): an older one would refuse the unknown field
const expiryAvailable = computed(() => !!auth.appSettings?.data?.['credential-expiry'])
// The tool plug-in detected it: read-only, the next status check updates it
const expiryDetected = computed(() => isEdit.value && props.node?.credentialExpirySource === 'detected')
const detectedExpiryText = computed(() => (props.node?.credentialExpiry
  ? t('system.node.credentialExpiryDetected', { date: new Date(props.node.credentialExpiry).toLocaleDateString(i18n.locale, { timeZone: 'UTC' }) })
  : t('system.node.credentialNeverExpires')))
// A day of the date input is sent as its 00:00 UTC instant, or null to remove the expiry; nothing without the feature
function expiryWire() { return expiryAvailable.value ? { credentialExpiry: form.credentialExpiry ? Date.parse(`${form.credentialExpiry}T00:00:00Z`) : null } : {} }

/* ---- param helpers ---- */
/* typeKind/isTextParam/isPassword/coerce/buildParamWire/ensureToolPluginLoaded
   and the plugin-feature resolution are shared with the subscribe wizard — see
   utils/pluginParams.js. These wrappers bind the i18n store / reactive
   selection, which stay dialog-local. */
/* Display name of a parameter (translated label, else its id). */

/* Node context (isNode = true): the form edits tool config on the node itself,
   so both nodeId and instanceNodeId are the node being created/edited. A plugin
   can group/order these (e.g. id-ldap's connection block, which includes
   node-only params like `clear-password`). */
function nodeCtx(parameter) {
  const nodeId = currentNodeId.value
  return { parameter, mode: selected.mode || null, isNode: true, formValues: paramValues, nodeId, instanceNodeId: nodeId }
}
function resolveParameterField(p) { return resolveField(currentNodeId.value, nodeCtx(p), 'node') }

const parameterGroups = computed(() =>
  groupParameters(parameters.value, resolveLayout(currentNodeId.value, nodeCtx(), 'node'), groupNaming(i18n.t)))

/* ---- loaders ---- */
/* What the user changed, for the unsaved-changes guard: the cascade of the selections, the identifier it prefixes and the
   values a load writes are none, the mode of an edited node is one. */
const loadedValues = ref({})
const autoId = computed(() => (!isEdit.value && selected.tool ? `${selected.tool.id}:` : ''))
const changes = computed(() => ({
  id: !isEdit.value && form.id === autoId.value ? '' : form.id,
  name: form.name,
  credentialExpiry: form.credentialExpiry,
  mode: isEdit.value ? selected.mode : null,
  values: changedValues(paramValues, loadedValues.value),
}))
// The values a load wrote, once their fields are shown: a field normalizing its value on mount is no change
async function markLoaded() {
  await nextTick()
  loadedValues.value = copyValues(paramValues)
}

async function fetchNodes(url) { const d = await api.get(url); const l = Array.isArray(d) ? d : (Array.isArray(d?.data) ? d.data : []); return l.filter((n) => n.enabled !== false) }
async function loadServices() { loadingServices.value = true; try { services.value = await fetchNodes('rest/node?refined=service&rows=1000') } finally { loadingServices.value = false } }
async function loadTools(id) { loadingTools.value = true; try { tools.value = await fetchNodes(`rest/node?refined=${encodeURIComponent(id)}&rows=1000`) } finally { loadingTools.value = false } }

async function loadParameters(nodeId, mode) {
  loadingParams.value = true
  await ensureToolPluginLoaded(selected.tool?.id || nodeId)
  try {
    const data = await api.get(`rest/node/${encodeURIComponent(nodeId)}/parameter/${mode.toUpperCase()}`)
    const raw = Array.isArray(data) ? data : (data?.data || [])
    parameters.value = nodeModeParameters(raw.filter((p) => p && p.availableForNode !== false), mode)
    for (const k of Object.keys(paramValues)) delete paramValues[k]
    for (const p of parameters.value) {
      if (p.defaultValue != null) paramValues[p.id] = coerce(p)
      else paramValues[p.id] = defaultParamValue(p)
    }
    markLoaded()
  } finally { loadingParams.value = false }
}

/* ---- cascade (create-node) ---- */
watch(() => selected.service, async (svc) => {
  if (isEdit.value || seeding.value) return
  selected.tool = null; tools.value = []; form.id = ''
  if (svc) {
    await loadTools(svc.id)
    // Pre-select the first tool, unless the service changed while loading (same behaviour as the subscription wizard)
    if (selected.service === svc && !selected.tool) selected.tool = tools.value[0] || null
  }
})
watch(() => selected.tool, async (tool) => {
  if (isEdit.value || seeding.value) return
  form.id = tool ? `${tool.id}:` : ''
  selected.mode = null; toolModes.value = []
  if (!tool) return
  const modes = instanceModes(await loadToolModes(tool.id), tool.mode)
  if (selected.tool !== tool) return // the tool changed while loading
  toolModes.value = modes
  // Pre-select the first, most permissive, mode
  selected.mode = modes[0] ?? null
})
// Load parameters from BOTH the tool and the mode. Watching the mode alone
// misses a tool switch that leaves the mode value unchanged (e.g. harbor→nexus,
// both single-mode 'link'): the mode ref ends on the same value so its watcher
// never refires. Keying on the tool id as well guarantees a reload.
watch([() => selected.tool?.id, () => selected.mode], async ([toolId, mode]) => {
  if (isEdit.value || seeding.value) return
  parameters.value = []
  if (!toolId || !mode) return
  await loadParameters(toolId, mode)
})

/* ---- edit bootstrap ---- */
async function bootstrapEdit(node) {
  const type = nodeType(node)
  if (type === 'instance') { selected.service = node.refined?.refined || null; selected.tool = node.refined || null; selected.node = node }
  else if (type === 'tool') { selected.service = node.refined || null; selected.tool = node; selected.node = null }
  else { selected.service = node; selected.tool = null; selected.node = null }
  selected.mode = node.mode || 'all'
  form.id = node.id; form.name = node.name || ''
  // A manual expiry is edited as a day: the UTC day of its 00:00 UTC instant
  form.credentialExpiry = node.credentialExpiry && node.credentialExpirySource === 'manual' ? new Date(node.credentialExpiry).toISOString().slice(0, 10) : ''
  editParamsMode = selected.mode
  await ensureToolPluginLoaded(node.id)
  await loadEditParameters(node.id, selected.mode)
}

// The mode whose parameters the edited node shows: a mode change reloads them
let editParamsMode = null
watch(() => selected.mode, (mode) => {
  if (!isEdit.value || !mode || mode === editParamsMode) return
  loadEditParameters(props.node.id, mode, true)
})

/* The parameters of the edited node for a mode, with their stored values. `keep`: the values already in the form win,
   for a mode change. A node in mode all lists the parameters of every mode. */
async function loadEditParameters(nodeId, mode, keep = false) {
  editParamsMode = mode
  loadingParams.value = true
  try {
    const data = await api.get(`rest/node/${encodeURIComponent(nodeId)}/parameter-value/${(mode || 'all').toUpperCase()}`)
    if (mode !== editParamsMode) return // the mode changed while loading
    const list = Array.isArray(data) ? data : (data?.data || [])
    const visible = list.filter((it) => it?.parameter && it.parameter.availableForNode !== false)
    const kept = keep ? { ...paramValues } : {}
    parameters.value = nodeModeParameters(visible.map((it) => it.parameter), mode)
    for (const k of Object.keys(paramValues)) delete paramValues[k]
    storedSecrets.value = visible.filter((it) => isRedacted(it.parameter, it.text)).map((it) => it.parameter.id)
    for (const it of visible) {
      const p = it.parameter; const k = typeKind(p)
      if (p.id in kept) paramValues[p.id] = kept[p.id]
      else if (storedSecrets.value.includes(p.id)) paramValues[p.id] = UNTOUCHED
      else if (it.external) paramValues[p.id] = externalValue(it.text ?? '')
      else if (k === 'integer') paramValues[p.id] = it.integer ?? ''
      else if (k === 'bool') paramValues[p.id] = !!it.bool
      else if (['multiple', 'multiselect', 'tags'].includes(k)) paramValues[p.id] = it.selections || []
      else if (k === 'select') paramValues[p.id] = it.index != null ? selectValue(p, it.index) : (it.text ?? '')
      else paramValues[p.id] = it.text ?? ''
    }
    markLoaded()
  } finally { loadingParams.value = false }
}

function reset() {
  editParamsMode = null
  selected.service = null; selected.tool = null; selected.node = null; selected.mode = null
  tools.value = []; parameters.value = []; form.id = ''; form.name = ''; form.credentialExpiry = ''; error.value = null
  storedSecrets.value = []
  for (const k of Object.keys(paramValues)) delete paramValues[k]
  loadedValues.value = {}
}

/* Create-node with a pre-filled service + tool (e.g. "create an instance" from
   a tool row). Assigns the selections imperatively behind the `seeding` guard
   so the cascade watchers don't reset them, then loads tools/params directly.
   The pickers stay editable — this only seeds the initial choice. */
async function seedCreate(seed) {
  seeding.value = true
  try {
    if (!services.value.length) await loadServices()
    selected.service = seed.service
    if (seed.service?.id) await loadTools(seed.service.id)
    selected.tool = seed.tool
    form.id = seed.tool?.id ? `${seed.tool.id}:` : ''
    const modes = availableModes.value
    selected.mode = modes.length === 1 ? modes[0].value : null
    // Load inside the guard so the combined [tool, mode] watcher stays quiet
    // (it would otherwise fire once seeding clears and double-load).
    if (selected.tool?.id && selected.mode) await loadParameters(selected.tool.id, selected.mode)
  } finally {
    seeding.value = false
  }
}
function onDialogModel(v) { if (!v) emit('update:modelValue', false) }

watch(() => props.modelValue, (val) => {
  if (!val) return
  reset()
  if (isEdit.value) bootstrapEdit(props.node)
  else if (props.seed) seedCreate(props.seed)
  else {
    // Pre-select the first service; the watchers cascade to the first tool and mode
    Promise.resolve(services.value.length ? null : loadServices()).then(() => {
      if (props.modelValue && !isEdit.value && !selected.service) selected.service = services.value[0] || null
    })
  }
})

/* ---- connection test ---- */
// Offered for an instance, by an API having the check (session data): an older one would answer a 404
const testable = computed(() => !!auth.appSettings?.data?.['node-connection-check'] && (isEdit.value ? nodeType(props.node) === 'instance' : !!selected.tool))
// A new identifier of its own: the tool's prefix and a name after it
const idComplete = computed(() => isEdit.value || (!!selected.tool && form.id.startsWith(`${selected.tool.id}:`) && form.id.length > selected.tool.id.length + 1))
// The form a save would accept: anything else would be refused, never a connection verdict
const testReady = computed(() => testable.value && ready.value && idComplete.value && !idTaken.value && !missingMandatory(parameters.value, paramValues).length)
watch([paramValues, () => form.id], () => { testRun += 1; testing.value = false }, { deep: true })
/* Label of a parameter named by an error: its i18n label, else the raw identifier */
function fieldLabel(field) { const v = t(field); return v === field ? field : v }
/* The verdict of a check as a toast of the node. A toast keeps no line break: the reasons of a failure are joined under
   the verdict as title. The helpers are optional: an older host shows the raw rule or code */
function toastTestResult(res) {
  const node = toastNode()
  if (res?.up) return errorStore.success(t('system.node.test.up'), { node })
  if (res?.message === 'node-check-unsupported') return errorStore.info(t('system.node.test.unsupported'), { node })
  const lines = Object.entries(res?.errors || {}).flatMap(([field, list]) => (Array.isArray(list) ? list : [list])
    .map((e) => `${fieldLabel(field)}: ${errorStore.ruleMessage?.(e?.rule, e?.parameters) ?? e?.rule}`))
  if (res?.message) lines.push(errorStore.codeMessage?.(res.message) ?? res.message)
  return errorStore.push(lines.length
    ? { severity: 'error', node, title: t('system.node.test.down'), message: lines.join(' · ') }
    : { severity: 'error', node, message: t('system.node.test.down') })
}
async function testConnection() {
  if (!testReady.value) return
  const run = ++testRun
  testing.value = true
  try {
    // A verdict only on a 200: any other answer (a refused form, a server error) is reported as for a save
    const res = await api.post(CHECK_API, nodePayload(), { raw: true })
    const body = res?.ok ? await res.json() : null
    if (run === testRun && body) toastTestResult(body)
  } finally {
    if (run === testRun) testing.value = false
  }
}

/* ---- submit ---- */
/* The node of a toast, branded with its icon. A new node does not exist yet: a node-like object from its id and the
   icon classes of the chosen tool */
function toastNode() {
  return isEdit.value ? props.node : { id: form.id, name: form.name, uiClasses: selected.tool?.uiClasses }
}
function wireMode(m) { return m ? String(m).toUpperCase() : m }
/* The node payload of the save and of the connection test: a kept stored secret is sent untouched */
function nodePayload() {
  const wire = parameters.value.map((p) => buildParamWire(p, paramValues[p.id])).filter(Boolean)
  return isEdit.value
    ? { id: props.node.id, node: props.node.refined?.id, name: form.name, mode: wireMode(selected.mode), untouchedParameters: false, parameters: wire, ...expiryWire() }
    : { id: form.id, name: form.name, node: selected.tool?.id, mode: wireMode(selected.mode), untouchedParameters: false, parameters: wire, ...expiryWire() }
}
async function submit() {
  if (!ready.value) return
  if (idTaken.value) return
  const missing = missingMandatory(parameters.value, paramValues)
  if (missing.length) {
    error.value = t('wizard.error.missingParameters', { names: missing.map((p) => t(p.id)).join(', ') })
    return
  }
  saving.value = true; error.value = null
  try {
    // Use `{ raw: true }` so we branch on the real HTTP status: a successful
    // save returns 204 No Content, which `useApi` otherwise reports as the
    // same `null` it returns on failure — that ambiguity left the dialog
    // open with no feedback. `handleResponse` (still invoked) toasts any
    // error (incl. the data-integrity case), so here we only act on success.
    const res = isEdit.value
      ? await api.put('rest/node', nodePayload(), { raw: true })
      : await api.post('rest/node', nodePayload(), { raw: true })
    if (!res || !res.ok) {
      error.value = t(isEdit.value ? 'wizard.error.saveFailed' : 'wizard.error.nodeCreationFailed')
      return
    }
    errorStore.success(t(isEdit.value ? 'wizard.success.nodeUpdated' : 'wizard.success.nodeCreated', { name: form.name }), { node: toastNode() })
    emit('saved'); emit('update:modelValue', false)
  } finally { saving.value = false }
}
</script>

<style scoped>
/* Dialog chrome (card, header, footer, mode segment, buttons, base field
   rounding) now comes from <LjDialog> / <LjSegmented> / <LjButton> + the
   global `.lj-surface` on the dialog card, which supplies the ink, font,
   mono, radius and hover vars these step rules read. Only the wizard-step
   layout specific to this form remains; it scopes onto the slotted dialog
   content via :deep() where it targets Vuetify internals. */
:deep(.v-label) { font-weight: 600; }
.errline { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: rgb(var(--v-theme-error-text, var(--v-theme-error))); margin: 6px 0; }
.step { padding: 12px 0; border-top: 1px solid var(--border); transition: opacity .2s; }
.step:first-of-type { border-top: 0; }
.step.off { opacity: .45; pointer-events: none; }
.mode-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; }
.modehint { font-size: 12.5px; color: var(--ink-3); margin: 0; flex: 1 1 260px; }
.modehint.warn { flex-basis: 100%; display: flex; align-items: center; gap: 6px; color: #b45309; }
/* Steps 1-3 side by side; they stack again on a narrow dialog (same rule as SubscribeWizardView) */
.step-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 18px; }
.step-row .step { border-top: 0; min-width: 0; }
.step-row + .step { border-top: 0; }
@media (max-width: 860px) {
  .step-row { grid-template-columns: 1fr; }
  .step-row .step + .step { border-top: 1px solid var(--border); }
}
.sh { display: flex; align-items: center; gap: 9px; font-family: var(--font); font-weight: var(--bold); font-size: 14.5px; color: var(--ink); margin-bottom: 10px; }
.sh .n { width: 22px; height: 22px; border-radius: 50%; flex: none; display: grid; place-items: center; font-size: 12px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #ff9436, #ff5a52); }
.opt { display: inline-flex; align-items: center; gap: 8px; }
.opt :deep(img.tool-icon), .opt :deep(i) { width: 20px; height: 20px; font-size: 18px; }
.ro { display: inline-flex; align-items: center; gap: 8px; font-family: var(--font); font-weight: 700; font-size: 14px; color: var(--ink); padding: 8px 12px; border-radius: var(--radius-sm); background: var(--hover); }
.ro :deep(img.tool-icon), .ro :deep(i) { width: 20px; height: 20px; font-size: 18px; }
.muted { font-size: 13px; color: var(--ink-3); }
.cred-detected { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--ink-3); margin: 4px 0 0; }
.cred-expiry-field { max-width: 320px; margin-top: 4px; }
</style>

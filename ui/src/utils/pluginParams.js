/*
 * Shared parameter-form logic for the two node/subscription dialogs
 * (SubscribeWizardView + NodeEditDialog). Kept here — pure or with its
 * dependencies passed in — so neither dialog carries a private copy.
 *
 * The dialogs still own their reactive state, i18n-bound labels and submit
 * flow; this module holds the parts that were byte-identical between them:
 * parameter typing, wire building, owning-plugin feature resolution and the
 * lazy tool-bundle loader.
 */
import { pluginRegistry, pluginIdFromKey, loadPlugin } from '@ligoj/host'

/* ---- parameter value typing ---- */

/** Lower-cased parameter type discriminator (`text`, `integer`, `bool`, …). */
export function typeKind(p) { return String(p?.type || '').toLowerCase() }

/** Whether a parameter renders as a single-line text/password/node field. */
export function isTextParam(p) { const k = typeKind(p); return !k || ['text', 'password', 'node', 'project'].includes(k) }

/* Last segment of a parameter identifier naming an address or an account: `url`, `user`, `user-dn`, `jdbc-url`... */
const IDENTIFIER = /(?:^|-)(?:url|user|dn)$/

/** Whether a secured parameter names an address or an account: stored encrypted, but no secret to the person typing it. */
export function isSecuredIdentifier(p) { return !!p?.secured && IDENTIFIER.test(String(p.id ?? '').split(':').pop()) }

/**
 * Whether a parameter's value must be masked. A creation form shows the text of a secured address or account, which
 * can then be copied.
 * @param {object}  p        Parameter definition.
 * @param {boolean} creation Whether the form creates a node or a subscription.
 */
export function isPassword(p, creation = false) {
  if (typeKind(p) === 'password') return true
  return !!p?.secured && !(creation && isSecuredIdentifier(p))
}

/* ---- stored secured values ---- */

/** Form value of a stored secured value left untouched: the API keeps it, its clear value is never read. */
export const UNTOUCHED = Symbol('untouched')

/** Whether a parameter value read from the API is a stored secured value, redacted by the API. */
export function isRedacted(p, text) { return !!p?.secured && text === '-secured-' }

/* ---- external values ---- */

/** Source of an external value read from OpenBao, through the connection of the master password. */
export const EXTERNAL_MASTER = 'master'

/**
 * Form value of an external value: the reference of a secret, as `path` or `path#field`, read when a plugin needs it.
 * Offered for a text parameter whose definition carries the allowed path prefix `externalPrefix`.
 * @param {string} text The reference.
 */
export function externalValue(text = '') { return { external: EXTERNAL_MASTER, text } }

/** Whether a form value is an external value, see externalValue. */
export function isExternal(value) { return typeof value?.external === 'string' && typeof value.text === 'string' }

/** Coerce a parameter's raw default value to the type its field expects. A
 *  SELECT is edited in the form as its option VALUE (see buildParamWire); if the
 *  default is stored as an option index, resolve it back to the value. */
export function coerce(p) {
  const k = typeKind(p)
  if (k === 'integer') return Number(p.defaultValue)
  if (k === 'bool') return p.defaultValue === true || p.defaultValue === 'true'
  if (k === 'select') return selectValue(p, p.defaultValue)
  return p.defaultValue
}

/** Resolve a SELECT raw value (which may be an option INDEX or the option value
 *  itself) to the option VALUE the form fields bind to. */
export function selectValue(p, raw) {
  const values = p?.values || []
  const i = Number(raw)
  return (Number.isInteger(i) && String(i) === String(raw) && i >= 0 && i < values.length) ? values[i] : raw
}

/**
 * Build the REST wire object for one parameter value, or `null` when an
 * optional parameter is left empty (so it is not persisted).
 * @param {object} p     Parameter definition.
 * @param {*}      value Current form value for `p`.
 */
/** `true` when a form value carries nothing: empty / blank text, null, or an empty list. */
export function isEmptyValue(value) {
  if (isExternal(value)) return isEmptyValue(value.text)
  return value == null || (typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && !value.length)
}

/**
 * The mandatory parameters left without an effective value. Checked at submit time whatever the input rendering
 * each parameter (default field or plugin custom field): the backend refuses a blank mandatory value ("NotBlank"),
 * and a blank text is never persisted.
 * @param {object[]} parameters Parameter definitions.
 * @param {object}   values     Form values keyed by parameter id.
 * @returns {object[]} The missing parameter definitions, in form order.
 */
export function missingMandatory(parameters, values) {
  return (parameters || []).filter((p) => (p.mandatory || p.required) && isEmptyValue(values?.[p.id]))
}

export function buildParamWire(p, value) {
  // The stored value is kept: the redacted value is never sent back, it would be stored as the new value
  if (value === UNTOUCHED) return { parameter: p.id, untouched: true }
  if (isEmptyValue(value) && !p.mandatory && !p.required) return null
  const base = { parameter: p.id }
  if (isExternal(value)) return { ...base, external: value.external, text: value.text }
  const k = typeKind(p)
  if (k === 'integer') return { ...base, integer: Number(value) }
  if (k === 'bool') return { ...base, bool: !!value }
  if (['multiple', 'multiselect', 'tags'].includes(k)) return { ...base, selections: value || [] }
  // A SELECT is persisted by its option INDEX (the backend's checkSelect reads
  // vo.getIndex()); the form binds the option value, so map it back here.
  if (k === 'select') {
    const values = p.values || []
    const idx = values.indexOf(value)
    return { ...base, index: idx >= 0 ? idx : Number(value) }
  }
  return { ...base, text: value }
}

/* ---- owning-plugin resolution ---- */

/**
 * Candidate plugin ids that may own a node: its tool plugin first, then the
 * parent service plugin. e.g. `service:id:ldap` → `['id-ldap', 'id']`.
 */
export function candidatePluginIds(nodeId) {
  const candidates = []
  const sub = pluginIdFromKey(nodeId)
  if (sub) candidates.push(sub)
  const parts = String(nodeId).split(':').filter(Boolean)
  if (parts.length >= 2 && parts[1] && parts[1] !== sub) candidates.push(parts[1])
  return candidates
}

/** Registered candidate plugins for a node that expose a `feature()` fn. */
function owningPlugins(nodeId) {
  return candidatePluginIds(nodeId)
    .map((id) => [id, pluginRegistry.get(id)])
    .filter(([, plugin]) => typeof plugin?.feature === 'function')
}

/** True when a feature() error is just "this plugin doesn't implement it". */
function isMissingFeature(err, action) {
  return new RegExp(`no feature ["']${action}["']`).test(err?.message || '')
}

/**
 * Plugin-supplied custom field component for parameter `ctx.parameter`, or
 * `null` — the caller then renders the default type-based field. Tries the
 * tool plugin, then the parent service plugin.
 */
export function resolveParameterField(nodeId, ctx, tag = 'params') {
  if (!nodeId) return null
  for (const [id, plugin] of owningPlugins(nodeId)) {
    try {
      const comp = plugin.feature('parameterField', ctx)
      if (comp) return comp
    } catch (err) {
      if (!isMissingFeature(err, 'parameterField')) console.warn(`[${tag}] parameterField from ${id} threw`, err)
    }
  }
  return null
}

/**
 * Plugin-supplied parameter layout (`[{ label?, parameters:[id|glob,...] }]`),
 * or `[]` — the caller then applies the default name-ascending order. Tries
 * the tool plugin, then the parent service plugin.
 */
export function resolveParameterLayout(nodeId, ctx, tag = 'params') {
  if (!nodeId) return []
  for (const [id, plugin] of owningPlugins(nodeId)) {
    try {
      const layout = plugin.feature('parameterLayout', ctx)
      if (Array.isArray(layout) && layout.length) return layout
    } catch (err) {
      if (!isMissingFeature(err, 'parameterLayout')) console.warn(`[${tag}] parameterLayout from ${id} threw`, err)
    }
  }
  return []
}

/**
 * Plugin-supplied short text of a parameter value (`ctx`: `{ parameter, value }`), e.g. a JSON role mapping shown as
 * "3 roles: admin, dev, test", or `null` — the caller then shows the value itself. Tries the tool plugin, then the
 * parent service plugin; an instance id resolves to its tool.
 */
export function resolveParameterSummary(nodeId, ctx, tag = 'params') {
  if (!nodeId) return null
  const toolId = String(nodeId).split(':').filter(Boolean).slice(0, 3).join(':')
  for (const [id, plugin] of owningPlugins(toolId)) {
    try {
      const summary = plugin.feature('parameterSummary', ctx)
      if (summary != null && summary !== '') return String(summary)
    } catch (err) {
      if (!isMissingFeature(err, 'parameterSummary')) console.warn(`[${tag}] parameterSummary from ${id} threw`, err)
    }
  }
  return null
}

/* ---- lazy tool-bundle loading ---- */

/**
 * Lazy-load a node's tool sub-plugin bundle (best effort) so its i18n labels
 * and custom parameter fields are registered before the form first renders.
 * e.g. `service:id:ldap` → loads `id-ldap`.
 */
export async function ensureToolPluginLoaded(nodeId) {
  if (typeof nodeId !== 'string') return
  const pluginId = pluginIdFromKey(nodeId.split(':').filter(Boolean).slice(0, 3).join(':'))
  if (!pluginId || pluginRegistry.has(pluginId)) return
  try {
    await loadPlugin(pluginId)
  } catch {
    // The browser module-map permanently caches a failed dynamic import by
    // URL — so if the bundle 404'd once early (e.g. before the session was
    // ready), the host loader keeps re-importing the same poisoned URL and
    // keeps failing. Retry with a cache-busting query and register the
    // freshly-loaded definition ourselves so its custom parameter fields and
    // i18n resolve. (requires/parents are already loaded at boot.)
    if (pluginRegistry.has(pluginId)) return
    try {
      const url = `${import.meta.env.BASE_URL}main/${pluginId}/vue/index.js?cb=${Date.now()}`
      const def = (await import(/* @vite-ignore */ url))?.default
      if (def && typeof def === 'object') {
        if (!def.id) def.id = pluginId
        pluginRegistry.register(def.id, def)
        if (typeof def.install === 'function') await def.install({ pluginId })
      }
    } catch { /* give up — default fields render */ }
  }
}

/** True when the definition is flagged deprecated: superseded by another parameter, still editable. */
export function isDeprecated(p) { return p?.deprecated === true }

/**
 * Notice shown under a deprecated parameter: the plugin's `<id>-deprecated` i18n
 * key when it ships one (what replaces it), else the generic text. Null when
 * the parameter is not deprecated.
 */
export function deprecationNotice(p, tOrNull, fallback) {
  if (!isDeprecated(p)) return null
  return tOrNull(`${p.id}-deprecated`) ?? fallback
}

/**
 * Initial value of a parameter without default: `false` for a boolean, an empty list for the multi-valued types,
 * else an empty string.
 */
/**
 * A copy of the parameter values once a load wrote them, see changedValues. A list and an external value are copied,
 * being edited in place.
 * @param {object} values The values by parameter identifier.
 */
export function copyValues(values) {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Array.isArray(v) ? [...v] : isExternal(v) ? { ...v } : v]))
}

/**
 * The parameter values the user changed since a load: a value the load wrote, a default or a stored one, is no change.
 * @param {object} values The values of the form by parameter identifier.
 * @param {object} loaded Their copy once loaded, see copyValues.
 * @returns {object} The changed values by parameter identifier.
 */
export function changedValues(values, loaded) {
  const same = (a, b) => a === b || (((Array.isArray(a) && Array.isArray(b)) || (isExternal(a) && isExternal(b))) && JSON.stringify(a) === JSON.stringify(b))
  return Object.fromEntries(Object.entries(values).filter(([k, v]) => !(k in loaded) || !same(v, loaded[k])))
}

export function defaultParamValue(p) {
  const k = typeKind(p)
  if (k === 'bool') return false
  return ['multiple', 'multiselect', 'tags'].includes(k) ? [] : ''
}

/**
 * Naming options of `groupParameters`, resolved against the i18n store: a parameter is named by the `<id>` key of
 * its owning plugin (raw id when missing), a group label is an i18n key with literal fallback.
 *
 * @param {(key: string) => string} t The store translator, which echoes back a missing key.
 */
export function groupNaming(t) {
  const tOrNull = (key) => { const v = t(key); return v === key ? null : v }
  return { name: (p) => { const id = p?.id; return (id ? tOrNull(id) : null) ?? id ?? '' }, label: (l) => tOrNull(l) ?? l }
}

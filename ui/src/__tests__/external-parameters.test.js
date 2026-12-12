/*
 * External parameter values: a text parameter accepting references, when OpenBao is configured, carries the allowed
 * path prefix `externalPrefix`. Its form value is then either a value, or a reference `{ external: 'master', text }`
 * read from OpenBao when a plugin needs it. A stored reference is no secret: the API returns it as is, with its source.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { useAuthStore, useI18nStore, pluginRegistry } from '@ligoj/host'
import NodeEditDialog from '../views/NodeEditDialog.vue'
import ParameterForm from '../components/ParameterForm.vue'
import { EXTERNAL_MASTER, UNTOUCHED, buildParamWire, changedValues, copyValues, externalValue, isEmptyValue, isExternal, missingMandatory } from '../utils/pluginParams.js'
import enMessages from '../i18n/en.js'

const PREFIX = 'secret/data/ligoj/service:qa:sonarqube'
const OWNER = { id: 'service:qa:sonarqube', refined: { id: 'service:qa' }, mode: 'link' }
const param = (id, secured, extra = {}) => ({ id, type: 'text', owner: OWNER, mandatory: true, secured, availableForNode: true, ...extra })
const PASSWORD = param('service:qa:sonarqube:password', true, { externalPrefix: PREFIX })
const URL_ = param('service:qa:sonarqube:url', false)
const OPTIONAL = param('service:qa:sonarqube:token', true, { mandatory: false, externalPrefix: PREFIX })
const PORT = { ...param('service:qa:sonarqube:port', false, { externalPrefix: PREFIX }), type: 'integer' }
// The response of GET rest/node/{id}/parameter-value/LINK: a stored reference is returned as is, with its source
const VALUES = [
  { text: PREFIX, external: 'master', parameter: PASSWORD },
  { text: 'http://localhost:9000', parameter: URL_ },
]
const NODE = { id: 'service:qa:sonarqube:local', name: 'SonarQube Local', mode: 'link', refined: { id: 'service:qa:sonarqube', refined: { id: 'service:qa' } } }

function response(body, status = 200) {
  return { ok: status < 300, status, headers: { get: () => 'application/json' }, clone() { return response(body, status) }, json: async () => body, text: async () => JSON.stringify(body) }
}

const stubs = {
  LjDialog: { props: ['modelValue'], template: '<div v-if="modelValue" class="ljdialog"><slot /><div class="foot"><slot name="footer" /></div></div>' },
  LjButton: { emits: ['click'], template: '<button class="ljbtn" @click="$emit(\'click\')"><slot /></button>' },
  LigojTextField: {
    name: 'LigojTextField',
    props: ['modelValue', 'label', 'readonly', 'placeholder', 'hint', 'type', 'rules', 'autofocus', 'prependInnerIcon'],
    emits: ['update:modelValue'],
    template: '<div class="tf" :data-label="label" :data-hint="hint" :data-icon="prependInnerIcon"><input :value="modelValue" :readonly="readonly" @input="$emit(\'update:modelValue\', $event.target.value)" /><slot name="append-inner" /></div>',
  },
  'v-tooltip': { props: ['text'], template: '<span class="tip" :data-text="text"><slot name="activator" :props="{}" /></span>' },
  'v-btn': { emits: ['click'], template: '<button class="vbtn" @click="$emit(\'click\')"><slot /></button>' },
  LigojSelect: true, NodeIcon: true, NodeModeChip: true, LjSegmented: true, LjAvailabilityField: true,
  'v-icon': true, 'v-chip': true, 'v-checkbox': true, 'v-progress-circular': true,
}

let t
beforeEach(() => {
  setActivePinia(createPinia())
  useI18nStore().merge(enMessages, 'en')
  t = useI18nStore().t
  useAuthStore().session = { admin: true }
  vi.spyOn(pluginRegistry, 'has').mockReturnValue(true)
  globalThis.fetch = vi.fn(async (url, opts) => {
    if ((opts?.method || 'GET') !== 'GET') return response(null, 204)
    if (String(url).includes('/parameter-value/')) return response(VALUES)
    return response([])
  })
})

describe('the wire of an external value', () => {
  it('sends the reference with its source', () => {
    expect(EXTERNAL_MASTER).toBe('master')
    expect(buildParamWire(PASSWORD, externalValue(`${PREFIX}#pwd`))).toEqual({ parameter: PASSWORD.id, external: 'master', text: `${PREFIX}#pwd` })
  })

  it('an empty reference is not sent when optional, and is missing when mandatory', () => {
    expect(externalValue()).toEqual({ external: 'master', text: '' })
    expect(isEmptyValue(externalValue(' '))).toBe(true)
    expect(isEmptyValue(externalValue('x'))).toBe(false)
    expect(buildParamWire(OPTIONAL, externalValue(''))).toBeNull()
    expect(missingMandatory([PASSWORD, OPTIONAL], { [PASSWORD.id]: externalValue(''), [OPTIONAL.id]: externalValue('') })).toEqual([PASSWORD])
  })

  it('tells a reference from the other values', () => {
    expect(isExternal(externalValue('x'))).toBe(true)
    for (const value of ['x', '', null, undefined, UNTOUCHED, [], { text: 'x' }]) expect(isExternal(value)).toBe(false)
  })

  it('a reference edited since the load is a change', () => {
    const values = { [PASSWORD.id]: externalValue(PREFIX), [URL_.id]: 'u' }
    const loaded = copyValues(values)
    expect(changedValues(values, loaded)).toEqual({})
    values[PASSWORD.id].text = `${PREFIX}/other`
    expect(changedValues(values, loaded)).toEqual({ [PASSWORD.id]: externalValue(`${PREFIX}/other`) })
  })
})

describe('the reference toggle of the parameter form', () => {
  const form = (values) => mount(ParameterForm, { props: { groups: [{ params: [PASSWORD, URL_, PORT] }], values }, global: { stubs } })
  const field = (w, p) => w.find(`.tf[data-label="${p.id} *"]`)

  it('is offered only for a text parameter with an allowed prefix, with a Vuetify tooltip', () => {
    const w = form({ [PASSWORD.id]: '', [URL_.id]: '', [PORT.id]: 1 })
    expect(w.findAll('.pexternal')).toHaveLength(1)
    const toggle = field(w, PASSWORD).find('.pexternal')
    expect(toggle.attributes('title')).toBeUndefined()
    expect(toggle.element.closest('.tip').dataset.text).toBe(t('wizard.params.externalUse'))
  })

  it('switches a value to a reference, and back', async () => {
    let w = form({ [PASSWORD.id]: 'typed', [URL_.id]: '' })
    await field(w, PASSWORD).find('.pexternal').trigger('click')
    expect(w.emitted('update')).toEqual([[PASSWORD.id, externalValue('')]])

    w = form({ [PASSWORD.id]: externalValue(PREFIX), [URL_.id]: '' })
    const reference = field(w, PASSWORD)
    expect(reference.find('input').element.value).toBe(PREFIX)
    expect(reference.attributes('data-icon')).toBe('mdi-shield-key-outline')
    expect(reference.attributes('data-hint')).toContain(PREFIX)
    expect(reference.find('.pexternal').element.closest('.tip').dataset.text).toBe(t('wizard.params.externalStop'))
    await reference.find('input').setValue(`${PREFIX}#pwd`)
    await reference.find('.pexternal').trigger('click')
    expect(w.emitted('update')).toEqual([[PASSWORD.id, externalValue(`${PREFIX}#pwd`)], [PASSWORD.id, '']])
  })
})

describe('editing a node with a stored reference', () => {
  async function openEdit() {
    const w = mount(NodeEditDialog, { props: { modelValue: false, node: NODE }, global: { stubs } })
    await w.setProps({ modelValue: true })
    await flushPromises()
    return w
  }

  it('shows the reference, never hidden, and saves it back with its source', async () => {
    const w = await openEdit()
    const reference = w.find(`.tf[data-label="${PASSWORD.id} *"]`)
    expect(reference.find('input').element.value).toBe(PREFIX)
    expect(reference.attributes('data-icon')).toBe('mdi-shield-key-outline')
    await w.findAll('.foot .ljbtn').find((b) => b.text() === t('common.save')).trigger('click')
    await flushPromises()
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT')
    const wire = JSON.parse(put[1].body).parameters
    expect(wire).toContainEqual({ parameter: PASSWORD.id, external: 'master', text: PREFIX })
    expect(wire).toContainEqual({ parameter: URL_.id, text: 'http://localhost:9000' })
  })
})

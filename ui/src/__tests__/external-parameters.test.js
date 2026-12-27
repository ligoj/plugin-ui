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
    template: '<div class="tf" :data-label="label" :data-hint="hint" :data-icon="prependInnerIcon"><slot name="prepend-inner" /><input :value="modelValue" :readonly="readonly" @input="$emit(\'update:modelValue\', $event.target.value)" /><slot name="append-inner" /></div>',
  },
  'v-tooltip': { props: ['text'], template: '<span class="tip" :data-text="text"><slot name="activator" :props="{}" /><span class="tip-body"><slot /></span></span>' },
  'v-btn': { emits: ['click'], template: '<button class="vbtn" @click="$emit(\'click\')"><slot /></button>' },
  'v-menu': { template: '<div class="vmenu"><slot name="activator" :props="{}" /><slot /></div>' },
  'v-list': { template: '<div class="vlist"><slot /></div>' },
  'v-list-item': { props: ['active', 'prependIcon', 'title'], emits: ['click'], template: '<div class="vli" :data-active="String(!!active)" :data-icon="prependIcon" @click="$emit(\'click\')">{{ title }}<slot /><slot name="append" /></div>' },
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

describe('the value source menu of the parameter form', () => {
  const form = (values) => mount(ParameterForm, { props: { groups: [{ params: [PASSWORD, URL_, PORT] }], values }, global: { stubs } })
  const field = (w, p) => w.find(`.tf[data-label="${p.id} *"]`)
  const items = (f) => f.findAll('.psource-menu .vli')
  const tip = (e) => e.element.closest('.tip')?.dataset.text ?? e.find('.tip').element.dataset.text
  // The rich tooltip body: its lines, and its sample values shown as code
  const body = (e) => e.element.closest('.tip')?.querySelector('.tip-body') ?? e.find('.tip-body').element
  const lines = (e) => [...body(e).querySelectorAll('.lj-tip-line')].map((l) => l.textContent)
  const samples = (e) => [...body(e).querySelectorAll('code')].map((c) => c.textContent)

  it('is offered only for a text parameter with an allowed prefix, behind a dots button with a Vuetify tooltip', () => {
    const w = form({ [PASSWORD.id]: '', [URL_.id]: '', [PORT.id]: 1 })
    expect(w.findAll('.psource-menu')).toHaveLength(1)
    const dots = field(w, PASSWORD).find('.psource-btn')
    expect(dots.attributes('icon')).toBe('mdi-dots-vertical')
    expect(dots.attributes('title')).toBeUndefined()
    expect(tip(dots)).toBe(t('wizard.params.source'))
  })

  it('lists each source with its icon, its explaining tooltip, and the current one', () => {
    const w = form({ [PASSWORD.id]: 'typed', [URL_.id]: '' })
    const [value, openbao] = items(field(w, PASSWORD))
    expect(value.text()).toContain(t('wizard.params.sourceValue'))
    expect(value.attributes('data-icon')).toBe('mdi-form-textbox')
    expect(value.attributes('data-active')).toBe('true')
    expect(lines(value)).toEqual(t('wizard.params.sourceValueTip').split('\n'))
    expect(openbao.text()).toContain(t('wizard.params.sourceOpenBao'))
    expect(openbao.attributes('data-icon')).toBe('mdi-shield-key-outline')
    expect(openbao.attributes('data-active')).toBe('false')
    // The expected value, its formats, the default field and the delay, one line each; an older API tells no delay: 5 minutes
    const text = lines(openbao)
    expect(text).toHaveLength(6)
    expect(text.join('\n')).toBe([t('wizard.params.sourceOpenBaoTip', { prefix: PREFIX, field: 'password' }).replaceAll('`', ''), t('wizard.params.sourceOpenBaoDelay', { delay: '5 minutes' })].join('\n'))
    expect(body(openbao).querySelectorAll('.lj-tip-item')).toHaveLength(2)
    // The sample values stand out of the text
    expect(samples(openbao)).toEqual(['path', 'password', 'path#field', PREFIX, `${PREFIX}/prod#token`])
  })

  it('tells the delay of a change in OpenBao, as configured in the API', () => {
    const delay = (ttl) => {
      useAuthStore().session = { admin: true, applicationSettings: { data: ttl === undefined ? {} : { 'external-secret-ttl': ttl } } }
      return lines(items(field(form({ [PASSWORD.id]: '', [URL_.id]: '' }), PASSWORD))[1])
    }
    expect(delay('300')).toHaveLength(6)
    expect(delay('300').at(-1)).toBe(t('wizard.params.sourceOpenBaoDelay', { delay: '5 minutes' }))
    expect(delay('7200').at(-1)).toBe(t('wizard.params.sourceOpenBaoDelay', { delay: '2 hours' }))
    expect(delay('86400').at(-1)).toBe(t('wizard.params.sourceOpenBaoDelay', { delay: '1 day' }))
    expect(delay('90').at(-1)).toBe(t('wizard.params.sourceOpenBaoDelay', { delay: '90 seconds' }))
    expect(delay('-1').at(-1)).toBe(t('wizard.params.sourceOpenBaoDelayNever'))
    expect(delay('0').at(-1)).toBe(t('wizard.params.sourceOpenBaoDelayNone'))
    // An API older than 5.0.8 tells no delay: its default one
    expect(delay(undefined).at(-1)).toBe(t('wizard.params.sourceOpenBaoDelay', { delay: '5 minutes' }))
  })

  it('a reference keeps the helper text of the parameter', () => {
    const described = { ...PASSWORD, description: 'A password or a token' }
    const w = mount(ParameterForm, { props: { groups: [{ params: [described] }], values: { [PASSWORD.id]: externalValue(PREFIX) } }, global: { stubs } })
    expect(field(w, PASSWORD).attributes('data-hint')).toBe('A password or a token')
  })

  it('a typed value shows no source icon', () => {
    const w = form({ [PASSWORD.id]: 'typed', [URL_.id]: '' })
    expect(field(w, PASSWORD).find('.psource').exists()).toBe(false)
  })

  it('switches a value to a reference, and back', async () => {
    let w = form({ [PASSWORD.id]: 'typed', [URL_.id]: '' })
    await items(field(w, PASSWORD))[0].trigger('click')
    expect(w.emitted('update')).toBeUndefined()
    // The reference starts with the allowed prefix
    await items(field(w, PASSWORD))[1].trigger('click')
    expect(w.emitted('update')).toEqual([[PASSWORD.id, externalValue(PREFIX)]])

    w = form({ [PASSWORD.id]: externalValue(PREFIX), [URL_.id]: '' })
    const reference = field(w, PASSWORD)
    expect(reference.find('input').element.value).toBe(PREFIX)
    expect(items(reference)[1].attributes('data-active')).toBe('true')
    expect(items(reference)[0].attributes('data-active')).toBe('false')
    await reference.find('input').setValue(`${PREFIX}#pwd`)
    await items(reference)[1].trigger('click')
    await items(reference)[0].trigger('click')
    expect(w.emitted('update')).toEqual([[PASSWORD.id, externalValue(`${PREFIX}#pwd`)], [PASSWORD.id, '']])
  })

  it('a reference without allowed prefix, OpenBao being no more configured, can be typed again', async () => {
    const w = form({ [URL_.id]: externalValue(PREFIX) })
    const [value, openbao] = items(field(w, URL_))
    expect(openbao.attributes('data-active')).toBe('true')
    expect(lines(openbao)).toEqual(t('wizard.params.sourceOpenBaoOff').split('\n'))
    await value.trigger('click')
    expect(w.emitted('update')).toEqual([[URL_.id, '']])
  })

  it('a reference shows a tiny source icon with a Vuetify tooltip', () => {
    const w = form({ [PASSWORD.id]: externalValue(PREFIX), [URL_.id]: '' })
    const icon = field(w, PASSWORD).find('.psource')
    expect(icon.attributes('icon')).toBe('mdi-shield-key-outline')
    expect(icon.attributes('title')).toBeUndefined()
    expect(body(icon).querySelector('.lj-tip-title').textContent).toBe(t('wizard.params.sourceOpenBao'))
    expect(lines(icon)).toEqual([t('wizard.params.sourceOpenBaoActive').replaceAll('`', '')])
    expect(samples(icon)).toEqual(['path', 'path#field'])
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
    expect(reference.find('.psource').attributes('icon')).toBe('mdi-shield-key-outline')
    await w.findAll('.foot .ljbtn').find((b) => b.text() === t('common.save')).trigger('click')
    await flushPromises()
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT')
    const wire = JSON.parse(put[1].body).parameters
    expect(wire).toContainEqual({ parameter: PASSWORD.id, external: 'master', text: PREFIX })
    expect(wire).toContainEqual({ parameter: URL_.id, text: 'http://localhost:9000' })
  })
})

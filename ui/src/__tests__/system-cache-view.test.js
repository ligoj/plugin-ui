import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { useAuthStore, useErrorStore, useI18nStore } from '@ligoj/host'
import SystemCacheView from '../views/SystemCacheView.vue'
import enMessages from '../i18n/en.js'

const ConfirmStub = {
  props: ['modelValue', 'title', 'loading'],
  emits: ['confirm', 'update:modelValue'],
  template: '<div v-if="modelValue" class="confirm-dialog"><slot /></div>',
}
const stubs = {
  LjPageHeader: { template: '<div><slot name="subtitle" /><slot name="actions" /></div>' },
  LjSearch: true,
  LjConfirmDialog: ConfirmStub,
  LigojConfirmDialog: ConfirmStub,
  LjDataTable: {
    props: ['items'],
    template: '<div><div v-for="it in items" :key="it.id" class="row"><slot name="actions" :item="it" /></div><slot name="tools-extra" /></div>',
  },
  'v-icon': true, 'v-tooltip': true, 'v-progress-circular': true,
}

const caches = [{ id: 'nodes' }, { id: 'roles/all' }]
function jsonResponse(body, status = 200) {
  return {
    ok: status < 400, status,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    clone() { return jsonResponse(body, status) },
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}
function calls(method) {
  return globalThis.fetch.mock.calls.filter((c) => (c[1]?.method || 'GET') === method).map((c) => c[0])
}
function successMessages() {
  return useErrorStore().errors.filter((e) => e.severity === 'success').map((e) => e.message)
}
async function mountView(overrides = {}) {
  const w = mount(SystemCacheView, { global: { stubs: { ...stubs, ...overrides } } })
  await flushPromises()
  return w
}
function activeDialog(w) {
  return w.findAllComponents(ConfirmStub).find((d) => d.props('modelValue'))
}

describe('SystemCacheView row invalidation', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useI18nStore().merge(enMessages, 'en')
    useAuthStore().session = { admin: true }
    globalThis.fetch = vi.fn((_url, opts) => Promise.resolve(
      (opts?.method || 'GET') === 'GET' ? jsonResponse(caches) : jsonResponse(null, 204),
    ))
  })

  it('asks for the selected cache first and sends nothing when cancelled', async () => {
    const w = await mountView()
    await w.findAll('.flush')[0].trigger('click')
    expect(calls('POST')).toEqual([])
    const dialog = activeDialog(w)
    expect(dialog.text()).toContain('nodes')
    dialog.vm.$emit('update:modelValue', false)
    await flushPromises()
    expect(activeDialog(w)).toBeUndefined()
    expect(calls('POST')).toEqual([])
  })

  it('invalidates only the confirmed cache and reports a 204 success', async () => {
    const w = await mountView()
    await w.findAll('.flush')[1].trigger('click')
    const dialog = activeDialog(w)
    expect(dialog.text()).toContain('roles/all')
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(calls('POST')).toEqual(['rest/system/cache/roles%2Fall'])
    expect(calls('GET')).toEqual(['rest/system/cache', 'rest/system/cache'])
    expect(successMessages()).toEqual(['Cache roles/all invalidated.'])
    expect(activeDialog(w)).toBeUndefined()
  })

  it('does not report a successful invalidation on an HTTP error', async () => {
    globalThis.fetch.mockImplementation((_url, opts) => Promise.resolve(
      (opts?.method || 'GET') === 'GET' ? jsonResponse(caches) : jsonResponse({ message: 'failed' }, 400),
    ))
    const w = await mountView()
    await w.findAll('.flush')[0].trigger('click')
    const dialog = activeDialog(w)
    expect(dialog.text()).toContain('nodes')
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(calls('POST')).toEqual(['rest/system/cache/nodes'])
    expect(calls('GET')).toEqual(['rest/system/cache'])
    expect(successMessages()).toEqual([])
    expect(activeDialog(w).props('loading')).toBe(false)
  })

  it('guards duplicate confirmations while the request is pending', async () => {
    let finish
    globalThis.fetch.mockImplementation((_url, opts) => (opts?.method || 'GET') === 'GET'
      ? Promise.resolve(jsonResponse(caches))
      : new Promise((resolve) => { finish = resolve }))
    const w = await mountView()
    await w.findAll('.flush')[0].trigger('click')
    const dialog = activeDialog(w)
    dialog.vm.$emit('confirm')
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(calls('POST')).toEqual(['rest/system/cache/nodes'])
    expect(activeDialog(w).props('loading')).toBe(true)
    finish(jsonResponse(null, 204))
    await flushPromises()
    expect(successMessages()).toEqual(['Cache nodes invalidated.'])
  })

  it('reports a network error and permits retry', async () => {
    globalThis.fetch.mockImplementation((_url, opts) => (opts?.method || 'GET') === 'GET'
      ? Promise.resolve(jsonResponse(caches))
      : Promise.reject(new Error('Offline')))
    const w = await mountView()
    await w.findAll('.flush')[0].trigger('click')
    const dialog = activeDialog(w)
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(successMessages()).toEqual([])
    expect(useErrorStore().errors.map((e) => e.message)).toContain('Unable to invalidate cache nodes.')
    expect(activeDialog(w).props('loading')).toBe(false)
  })

  it('keeps the cache name while the dialog fades out, and sends nothing more', async () => {
    // As Vuetify does during the leave transition, the content stays rendered once closed
    const Fading = { ...ConfirmStub, template: '<div class="confirm-dialog"><slot /></div>' }
    const w = await mountView({ LjConfirmDialog: Fading, LigojConfirmDialog: Fading })
    const dialog = w.findAllComponents(Fading)[0]

    await w.findAll('.flush')[0].trigger('click')
    dialog.vm.$emit('update:modelValue', false)
    await flushPromises()
    expect(dialog.props('modelValue')).toBe(false)
    expect(dialog.text()).toContain('Flush cache nodes?')

    await w.findAll('.flush')[1].trigger('click')
    expect(dialog.text()).toContain('Flush cache roles/all?')
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(dialog.props('modelValue')).toBe(false)
    expect(dialog.text()).toContain('Flush cache roles/all?')

    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(calls('POST')).toEqual(['rest/system/cache/roles%2Fall'])
  })
})

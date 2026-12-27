import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { useAuthStore, useErrorStore, useI18nStore, _resetToolColorCache } from '@ligoj/host'
import SystemPluginView from '../views/SystemPluginView.vue'
import enMessages from '../i18n/en.js'

const ConfirmStub = { props: ['modelValue'], emits: ['confirm'], template: '<div v-if="modelValue" class="confirm"><slot /></div>' }

function jsonResponse(body, status = 200) {
  return {
    ok: status < 400, status,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    clone() { return jsonResponse(body, status) },
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}

// Stubs render only the per-row #actions slot: the cog (RowActionsCog) exposes
// its menu items as plain buttons, like the node view.
const stubs = {
  LjPageHeader: { template: '<div class="hdr"><slot name="subtitle" /><slot name="actions" /></div>' },
  LjButton: { emits: ['click'], template: '<button class="ljbtn" @click="$emit(\'click\')"><slot /></button>' },
  LjDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
  LjStatus: { template: '<span />' },
  LigojTextField: true, LigojAutocomplete: true, NodeIcon: true, PluginAutomationDialog: true,
  RowActionsCog: { template: '<div class="cog"><slot /></div>' },
  LigojConfirmDialog: ConfirmStub, LjConfirmDialog: ConfirmStub,
  LjDataTable: {
    props: ['headers', 'items', 'itemsLength', 'loading'],
    template: '<div class="vdt">'
      + '<div v-for="it in items" :key="it.id" class="row">'
      + '<span class="enabled-cell"><slot name="cell.enabled" :item="it" /></span>'
      + '<span class="version-cell"><slot name="cell.version" :item="it" /></span>'
      + '<span class="name-cell"><slot name="cell.name" :item="it" /></span>'
      + '<slot name="actions" :item="it" /></div></div>',
  },
  'v-tooltip': { template: '<div class="tt"><slot name="activator" :props="{}" /></div>' },
  'v-icon': { template: '<i class="icon"><slot /></i>' },
  'v-progress-circular': true, 'v-checkbox': true, 'v-file-input': true, 'v-list-item': true,
}

function mountView() {
  return mount(SystemPluginView, { global: { stubs } })
}
function calls(method) {
  return globalThis.fetch.mock.calls.filter((c) => (c[1]?.method || 'GET') === method).map((c) => c[0])
}

/** The check returns the automation state, or the business error of an unreadable repository. */
function mockCheck(response) {
  globalThis.fetch = vi.fn((url, opts) => {
    const method = opts?.method || 'GET'
    if (method === 'POST' && String(url) === 'rest/system/plugin/schedule/check') return Promise.resolve(response)
    if (method === 'GET' && String(url).startsWith('rest/system/plugin?')) return Promise.resolve(jsonResponse([]))
    return Promise.resolve(jsonResponse({ repository: 'central' }))
  })
}

async function runCheck() {
  const w = mountView()
  await flushPromises()
  await w.findAll('.ljbtn').find((b) => b.text() === 'Check versions').trigger('click')
  w.findComponent(ConfirmStub).vm.$emit('confirm')
  await flushPromises()
  expect(calls('POST')).toEqual(['rest/system/plugin/schedule/check'])
  return useErrorStore().errors.map((e) => [e.severity, e.message])
}

describe('SystemPluginView version check', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useI18nStore().merge(enMessages, 'en')
    useAuthStore().session = { admin: true }
    _resetToolColorCache()
  })

  it('tells how many newer versions the check found', async () => {
    mockCheck(jsonResponse({ repository: 'central', availableUpdates: { 'plugin-vm': '5.1.0', 'plugin-prov': '5.2.0' } }))
    expect(await runCheck()).toEqual([['success', '2 newer plug-in versions found in central.']])
  })

  it('tells a single newer version', async () => {
    mockCheck(jsonResponse({ repository: 'central', availableUpdates: { 'plugin-vm': '5.1.0' } }))
    expect(await runCheck()).toEqual([['success', 'One newer plug-in version found in central.']])
  })

  it('tells when every plug-in is up to date', async () => {
    mockCheck(jsonResponse({ repository: 'central', availableUpdates: {} }))
    expect(await runCheck()).toEqual([['success', 'All plug-ins are up to date with central.']])
  })

  it('tells an unreadable repository, without a success message', async () => {
    mockCheck(jsonResponse({ code: 'business', message: 'plugin-repository-unreadable', parameters: ['central'] }, 400))
    const [[, message], ...others] = await runCheck()
    expect(message).toBe('No plug-in version could be read from the repository central: check its address and the network access of the server. The previous check result is kept.')
    expect(others).toEqual([])
  })
})

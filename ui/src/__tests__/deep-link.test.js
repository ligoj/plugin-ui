/*
 * Deep links of the views: a query parameter opens a dialog once the data is loaded, or fills the search. Closing the
 * dialog removes the parameter, so the same link works again.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { useAuthStore, useI18nStore } from '@ligoj/host'
import { useDialogLink, useSearchLink } from '../useDeepLink.js'
import SystemRoleView from '../views/SystemRoleView.vue'
import SystemConfigurationView from '../views/SystemConfigurationView.vue'
import SystemUserView from '../views/SystemUserView.vue'
import SystemNodeView from '../views/SystemNodeView.vue'
import SystemPluginView from '../views/SystemPluginView.vue'
import ApiTokenView from '../views/ApiTokenView.vue'
import ActLoggers from '../components/actuator/ActLoggers.vue'
import SubscriptionsPanel from '../components/SubscriptionsPanel.vue'
import enMessages from '../i18n/en.js'

const Empty = { template: '<div />' }

async function routerAt(location) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: Empty }] })
  await router.push(location)
  return router
}

function jsonResponse(body) {
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, clone() { return jsonResponse(body) }, json: async () => body, text: async () => JSON.stringify(body) }
}
/** The answer of the first matching URL part. */
function api(answers) {
  globalThis.fetch = vi.fn((url) => Promise.resolve(jsonResponse(Object.entries(answers).find(([part]) => String(url).includes(part))?.[1] ?? [])))
}

const stubs = {
  LjPageHeader: { template: '<div class="hdr"><slot name="actions" /></div>' },
  LjButton: { template: '<button><slot /></button>' },
  LjSearch: { props: ['modelValue'], template: '<input class="search" :value="modelValue" />' },
  LjDialog: { props: ['modelValue', 'title'], emits: ['update:modelValue'], template: '<div v-if="modelValue" class="dlg" :data-heading="title"><slot /><button class="shut" @click="$emit(\'update:modelValue\', false)" /></div>' },
  LjDataTable: {
    props: ['headers', 'items'], emits: ['update:options'],
    mounted() { this.$emit('update:options', { page: 1, itemsPerPage: 25, sortBy: [] }) },
    template: '<div class="vdt"><div v-for="it in items" :key="it.id ?? it.name ?? it.login" class="row">{{ it.id ?? it.name ?? it.login }}</div></div>',
  },
  NodeEditDialog: { props: ['modelValue', 'node'], template: '<div v-if="modelValue" class="node-dlg">{{ node?.id }}</div>' },
  LjAvailabilityField: { props: ['modelValue'], template: '<input class="name-field" :value="modelValue" />' },
  RowActionsCog: true, ApiVerifyDialog: true, LigojConfirmDialog: true, LigojAutocomplete: true, LigojTextField: true, LigojTextarea: true, LigojCombobox: true, LigojSelect: true,
  PluginAutomationDialog: true, NodeIcon: true, NodeModeChip: true, NodeStatusBadge: true, SubscriptionStatus: true, AuditRows: true,
  'v-icon': true, 'v-tooltip': true, 'v-form': { template: '<form><slot /></form>' }, 'v-checkbox': true, 'v-switch': true, 'v-file-input': true, 'v-table': { template: '<table><slot /></table>' },
  'v-chip': true, 'v-menu': true, 'v-snackbar': true, 'v-alert': true,
}

async function mountAt(component, location, props = {}) {
  const router = await routerAt(location)
  const w = mount(component, { props, global: { stubs, plugins: [router] } })
  await flushPromises()
  await flushPromises()
  return { w, router }
}
const rows = (w) => w.findAll('.row').map((r) => r.text())

beforeEach(() => {
  setActivePinia(createPinia())
  useI18nStore().merge(enMessages, 'en')
  useAuthStore().session = { roles: ['ADMIN'], apiAuthorizations: [{ pattern: '.*' }] }
})

describe('useDialogLink', () => {
  function harness(open) {
    const dialog = ref(false)
    let link
    const component = defineComponent({ setup() { link = useDialogLink('name', dialog, (value) => { open(value); dialog.value = true }); return () => h('div') } })
    return { component, dialog, ready: () => link.ready() }
  }

  it('opens once loaded, follows the URL, and forgets the parameter once closed', async () => {
    const open = vi.fn()
    const { component, dialog, ready } = harness(open)
    const { router } = await mountAt(component, '/system/role?name=ADMIN&other=1')
    // The entity is not there yet
    expect(open).not.toHaveBeenCalled()
    ready()
    expect(open).toHaveBeenCalledExactlyOnceWith('ADMIN')
    await flushPromises()
    // A later load, such as after a save, does not open it again
    ready()
    expect(open).toHaveBeenCalledTimes(1)
    dialog.value = false
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ other: '1' })
    expect(open).toHaveBeenCalledTimes(1)
    await router.push('/system/role?name=USER')
    await flushPromises()
    expect(open).toHaveBeenLastCalledWith('USER')
    // Another page uses the same parameter
    await router.push('/system/configuration?name=api.key')
    await flushPromises()
    expect(open).toHaveBeenCalledTimes(2)
    dialog.value = false
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/system/configuration?name=api.key')
  })

  it('needs no router', () => {
    const { component, ready } = harness(vi.fn())
    mount(component)
    expect(() => ready()).not.toThrow()
  })
})

describe('useSearchLink', () => {
  it('fills the search and follows the URL', async () => {
    const query = ref('')
    const component = defineComponent({ setup() { useSearchLink(query); return () => h('div') } })
    const { router } = await mountAt(component, '/system/plugin?q=git')
    expect(query.value).toBe('git')
    await router.push('/system/plugin?q=svn')
    await flushPromises()
    expect(query.value).toBe('svn')
    // The typed search stays when the parameter goes away
    await router.push('/system/plugin')
    await flushPromises()
    expect(query.value).toBe('svn')
  })
})

describe('deep links of the views', () => {
  it('role', async () => {
    api({ 'role/withAuth': { data: [{ id: 1, name: 'ADMIN', authorizations: [{ id: 1, type: 'api', pattern: '.*' }] }, { id: 2, name: 'USER', authorizations: [] }] } })
    const { w, router } = await mountAt(SystemRoleView, '/system/role?name=ADMIN')
    expect(w.find('.dlg').exists()).toBe(true)
    expect(w.find('.name-field').element.value).toBe('ADMIN')
    await w.find('.shut').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/system/role')
    // A role that is gone opens nothing
    await router.push('/system/role?name=GONE')
    await flushPromises()
    expect(w.find('.dlg').exists()).toBe(false)
  })

  it('configuration, existing or to create', async () => {
    api({ 'system/configuration': [{ name: 'api.key', value: 'v', source: 'database' }] })
    const { w, router } = await mountAt(SystemConfigurationView, '/system/configuration?name=api.key')
    expect(w.find('.dlg').attributes('data-heading')).toBe(enMessages['system.config.editTitle'])
    expect(w.find('.name-field').element.value).toBe('api.key')
    await router.push('/system/configuration?name=feature:iam:node:primary')
    await flushPromises()
    expect(w.find('.dlg').attributes('data-heading')).toBe(enMessages['system.config.newTitle'])
    expect(w.find('.name-field').element.value).toBe('feature:iam:node:primary')
  })

  it('configuration search', async () => {
    api({ 'system/configuration': [{ name: 'api.key', value: 'v' }, { name: 'plugins.repository-manager.nexus.search.url', value: 'v' }] })
    const { w } = await mountAt(SystemConfigurationView, '/system/configuration?q=plugins.repository-manager')
    expect(rows(w)).toEqual(['plugins.repository-manager.nexus.search.url'])
    expect(w.find('.dlg').exists()).toBe(false)
  })

  it('user, searched on the server', async () => {
    api({ 'system/user/roles': { data: [{ login: 'alice2', roles: [] }, { login: 'alice', roles: [] }], recordsFiltered: 2 } })
    const { w } = await mountAt(SystemUserView, '/system/user?login=alice')
    const lookups = globalThis.fetch.mock.calls.map((c) => decodeURIComponent(String(c[0]))).filter((u) => u.includes('system/user/roles'))
    expect(lookups).toHaveLength(1)
    expect(lookups[0]).toContain('search[value]=alice')
    // The exact login, not the first match
    expect(w.vm.editForm.login).toBe('alice')
    expect(w.find('.dlg').exists()).toBe(true)
  })

  /** The accounts known by Ligoj, and an identity provider knowing more users. */
  function identityApi(identity) {
    globalThis.fetch = vi.fn((input) => {
      const url = decodeURIComponent(String(input))
      if (url.includes('service/id/user/')) return Promise.resolve(identity ? jsonResponse(identity) : { ...jsonResponse({ code: 'unknown-id' }), ok: false, status: 404 })
      if (url.includes('system/security/role')) return Promise.resolve(jsonResponse({ data: [{ id: 1, name: 'ADMIN' }, { id: 2, name: 'hr-api' }] }))
      const accounts = url.includes('search[value]=carol') ? [] : [{ login: 'alice', roles: [] }, { login: 'bob', roles: [] }]
      return Promise.resolve(jsonResponse(url.includes('system/user/roles') ? { data: accounts, recordsFiltered: accounts.length } : []))
    })
  }

  it('user without an account: what the identity provider tells, and the roles of its groups', async () => {
    identityApi({ id: 'carol', firstName: 'Carol', lastName: 'Sample', mails: ['carol@sample.com'], groups: ['HR-API', 'Other'] })
    const { w } = await mountAt(SystemUserView, '/system/user?login=carol')
    await flushPromises()
    expect(w.find('.dlg').attributes('data-heading')).toBe(enMessages['system.user.newTitle'])
    expect(w.vm.editForm.login).toBe('carol')
    expect(w.find('.dlg .no-account').text()).toBe(enMessages['system.user.noAccount'])
    expect(w.vm.editDetails).toMatchObject({ firstName: 'Carol', lastName: 'Sample', mails: ['carol@sample.com'] })
    expect(w.findAll('.dlg .rchip--federated').map((c) => c.text())).toEqual(['hr-api'])
    // The search of an absent login would leave an empty list behind the dialog
    expect(w.find('.search').element.value).toBe('')
    expect(rows(w)).toEqual(['alice', 'bob'])
    // The next dialog starts from scratch
    w.vm.openNew()
    await flushPromises()
    expect(w.find('.dlg .no-account').exists()).toBe(false)
    expect(w.vm.editDetails).toBe(null)
  })

  it('user without an account nor identity details', async () => {
    identityApi(null)
    const { w } = await mountAt(SystemUserView, '/system/user?login=carol')
    await flushPromises()
    expect(w.vm.editForm.login).toBe('carol')
    expect(w.find('.dlg .no-account').exists()).toBe(true)
    expect(w.vm.editDetails).toBe(null)
    // Not asked when not allowed
    useAuthStore().session = { roles: ['USER'], apiAuthorizations: [{ pattern: '^rest/system/.*' }] }
    identityApi(null)
    const { w: other } = await mountAt(SystemUserView, '/system/user?login=carol')
    expect(other.find('.dlg .no-account').exists()).toBe(true)
    expect(globalThis.fetch.mock.calls.some((c) => String(c[0]).includes('service/id/user'))).toBe(false)
  })

  it('identity details arriving after another user is opened are dropped', async () => {
    identityApi({ id: 'carol', firstName: 'Carol', groups: [] })
    const answers = globalThis.fetch
    let answer
    globalThis.fetch = vi.fn((url) => (String(url).includes('service/id/user/') ? new Promise((resolve) => { answer = () => resolve(jsonResponse({ id: 'carol', firstName: 'Carol', groups: ['HR-API'] })) }) : answers(url)))
    const { w } = await mountAt(SystemUserView, '/system/user?login=carol')
    w.vm.openEdit({ login: 'bob', roles: [] })
    answer()
    await flushPromises()
    expect(w.vm.editForm.login).toBe('bob')
    expect(w.vm.editDetails).toBe(null)
    expect(w.find('.dlg .no-account').exists()).toBe(false)
  })

  it('user followed in place', async () => {
    api({ 'system/user/roles': { data: [{ login: 'alice', roles: [] }, { login: 'bob', roles: [] }], recordsFiltered: 2 } })
    const { w, router } = await mountAt(SystemUserView, '/system/user')
    expect(w.find('.dlg').exists()).toBe(false)
    await router.push('/system/user?login=bob')
    await flushPromises()
    await flushPromises()
    expect(w.vm.editForm.login).toBe('bob')
  })

  it('node: the dialog of an instance, the type of the others', async () => {
    const nodes = [{ id: 'service:scm', name: 'SCM' }, { id: 'service:scm:git', name: 'Git' }, { id: 'service:scm:git:main', name: 'Main' }]
    api({ 'rest/node?': nodes })
    const { w, router } = await mountAt(SystemNodeView, '/system/node?id=service:scm:git:main')
    expect(w.findAll('.node-dlg').map((d) => d.text())).toContain('service:scm:git:main')
    // A tool has no dialog: its row stays, among the tools
    await router.push('/system/node?id=service:scm:git')
    await flushPromises()
    expect(rows(w)).toEqual(['service:scm:git'])
  })

  it('plugin search, on the name, the artifact and the key', async () => {
    api({ 'system/plugin?': [{ plugin: { artifact: 'plugin-qa', type: 'SERVICE' } }, { plugin: { artifact: 'plugin-scm-git', type: 'TOOL' }, node: { id: 'service:scm:git', name: 'Git' } }] })
    const { w, router } = await mountAt(SystemPluginView, '/system/plugin?q=service:scm:git')
    expect(rows(w)).toEqual(['plugin-scm-git'])
    expect(w.find('.search').element.value).toBe('service:scm:git')
    await router.push('/system/plugin?q=PLUGIN-QA')
    await flushPromises()
    expect(rows(w)).toEqual(['plugin-qa'])
  })

  it('token search', async () => {
    api({ 'rest/api/token': ['ci', 'laptop'] })
    const { w } = await mountAt(ApiTokenView, '/api/token?q=ci')
    expect(rows(w)).toEqual(['ci'])
  })

  it('logger search', async () => {
    const data = { loggers: { 'org.apache.cxf': { effectiveLevel: 'DEBUG' }, 'org.ligoj': { effectiveLevel: 'INFO' } } }
    const { w } = await mountAt(ActLoggers, '/system/information/actuator/loggers?q=cxf', { data })
    expect(w.text()).toContain('org.apache.cxf')
    expect(w.text()).not.toContain('org.ligoj')
  })

  it('subscription of a project, marked and scrolled to', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const row = (id) => ({ name: `n${id}`, status: 'ok', pills: [], sub: { id, node: { id: `service:a:b:${id}` } } })
    const groups = [{ key: 'a', name: 'A', icon: 'span', health: 1, rows: [row(11), row(12)] }]
    const slots = { LjDataTable: { props: ['items'], template: '<div><div v-for="it in items" :key="it.id" class="row"><slot name="cell.tool" :item="it" /></div></div>' } }
    for (const defaultView of ['list', 'cards']) {
      Element.prototype.scrollIntoView.mockClear()
      const w = mount(SubscriptionsPanel, { props: { groups, defaultView, focus: '12' }, attachTo: document.body, global: { stubs: { ...stubs, ...slots, PluginFeatures: true, 'v-expand-transition': { template: '<div><slot /></div>' } } } })
      await flushPromises()
      expect(w.findAll('.focused'), defaultView).toHaveLength(1)
      expect(w.find('.focused').attributes('data-sub'), defaultView).toBe('12')
      expect(Element.prototype.scrollIntoView, defaultView).toHaveBeenCalledTimes(1)
      w.unmount()
    }
  })
})

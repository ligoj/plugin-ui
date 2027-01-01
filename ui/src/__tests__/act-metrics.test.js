/*
 * Metrics of the actuator: the filter comes from the URL, so a key figure of the Metrics page opens its own metric.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import ActMetrics from '../components/actuator/ActMetrics.vue'

const slot = { template: '<div><slot /></div>' }
async function mountAt(location) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: {} }] })
  await router.push(location)
  const w = mount(ActMetrics, { props: { data: { names: ['disk.free', 'disk.total', 'jvm.threads.live'] }, fetch: async () => null }, global: { plugins: [router], stubs: {
    ActHighlights: true, LigojTextField: { name: 'LigojTextField', props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" />' },
    'v-icon': true, 'v-chip': true, 'v-tooltip': true, 'v-alert': slot, 'v-expansion-panels': slot, 'v-expansion-panel': slot, 'v-expansion-panel-title': slot, 'v-expansion-panel-text': slot,
  } } })
  await flushPromises()
  return { w, router, names: () => w.findAll('.mt-pt .mono').map((n) => n.text()) }
}

beforeEach(() => { setActivePinia(createPinia()) })

describe('ActMetrics', () => {
  it('shows all the metrics, or the ones of the URL', async () => {
    expect((await mountAt('/system/information/actuator/metrics')).names()).toHaveLength(3)
    const { names, router } = await mountAt('/system/information/actuator/metrics?q=disk.free')
    expect(names()).toEqual(['disk.free'])
    // From one key figure to another
    await router.replace({ query: { q: 'threads' } })
    await flushPromises()
    expect(names()).toEqual(['jvm.threads.live'])
  })

  it('shows all of them again once the filter is cleared', async () => {
    const { w, names } = await mountAt('/system/information/actuator/metrics?q=disk.free')
    // The clear button gives null
    w.findComponent({ name: 'LigojTextField' }).vm.$emit('update:modelValue', null)
    await flushPromises()
    expect(names()).toHaveLength(3)
  })
})

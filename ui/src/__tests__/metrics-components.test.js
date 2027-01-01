/*
 * Small visual parts of the Metrics page: the animated number, the trend line, the ring, and the link to a resource.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { nextTick } from 'vue'
import { useAuthStore } from '@ligoj/host'
import CountUp from '../components/metrics/CountUp.vue'
import MetricRing from '../components/metrics/MetricRing.vue'
import TrendLine from '../components/metrics/TrendLine.vue'
import ResourceLink from '../components/metrics/ResourceLink.vue'
import ActHighlights from '../components/actuator/ActHighlights.vue'
import { link } from '../securityLinks.js'

beforeEach(() => { setActivePinia(createPinia()) })
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('CountUp', () => {
  let frames
  let clock
  async function at(time) {
    clock = time
    const pending = frames
    frames = []
    pending.forEach((run) => run?.(time))
    await nextTick()
  }
  function motion(accepted) {
    frames = []
    clock = 0
    vi.stubGlobal('matchMedia', () => ({ matches: accepted }))
    vi.stubGlobal('requestAnimationFrame', (run) => frames.push(run))
    vi.stubGlobal('cancelAnimationFrame', (id) => { frames[id - 1] = null })
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
  }

  it('counts up to its value, then to the next one', async () => {
    motion(true)
    const w = mount(CountUp, { props: { value: 100, format: (v) => `${v} users` } })
    expect(w.text()).toBe('0 users')
    await at(350)
    // Whole numbers on the way too
    expect(w.text()).toMatch(/^\d\d users$/)
    await at(700)
    expect(w.text()).toBe('100 users')
    await w.setProps({ value: 50 })
    await at(1050)
    expect(parseInt(w.text())).toBeLessThan(100)
    await at(1400)
    expect(w.text()).toBe('50 users')
    expect(frames).toHaveLength(0)
    w.unmount()
  })

  it('shows its value at once with less motion, and a dash without any', async () => {
    motion(false)
    const w = mount(CountUp, { props: { value: 100 } })
    expect(w.text()).toBe('100')
    await w.setProps({ value: null })
    expect(w.text()).toBe('—')
  })
})

describe('TrendLine', () => {
  const heights = (values) => mount(TrendLine, { props: { values, color: '#000' } }).find('.line').attributes('d').slice(1).split(' L').map((p) => p.split(' ').map(Number))

  it('draws the values from the left to the right, the highest at the top', () => {
    const points = heights([10, 30, 20])
    expect(points.map(([x]) => x)).toEqual([0, 50, 100])
    expect(points[1][1]).toBeLessThan(points[2][1])
    expect(points[2][1]).toBeLessThan(points[0][1])
  })

  it('does not turn a small noise into a trend', () => {
    const [[, first], [, second]] = heights([100, 101])
    expect(Math.abs(first - second)).toBeLessThan(1)
    expect(heights([0, 0])).toEqual([[0, 12], [100, 12]])
  })
})

describe('MetricRing', () => {
  it('fills by its value', () => {
    const w = mount(MetricRing, { props: { value: 45, label: 'Score' } })
    expect(w.find('.fill').attributes('style')).toContain('45 100')
    expect(w.attributes()).toMatchObject({ role: 'meter', 'aria-label': 'Score', 'aria-valuenow': '45' })
  })
  it('is only a track without value', () => {
    const w = mount(MetricRing, { props: { label: 'Threads' } })
    expect(w.find('.fill').exists()).toBe(false)
    expect(w.attributes('role')).toBeUndefined()
  })
})

describe('ResourceLink', () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: {} }] })
  const show = (props) => mount(ResourceLink, { props, slots: { default: 'Nodes' }, global: { plugins: [router], stubs: { 'v-tooltip': { template: '<div class="tip"><slot /></div>' } } } })
  const allow = (pattern) => { useAuthStore().session = { userName: 'jdoe', roles: [], apiAuthorizations: [{ pattern }] } }

  it('opens the page the user may open, and tells it', () => {
    allow('.*')
    const w = show({ link: link('nodes'), tip: { title: 'Nodes', text: 'All of them' } })
    expect(w.attributes('href')).toBe('/system/node')
    expect(w.find('.tip').text()).toContain('system.metrics.opensPage')
  })
  it('is a text when the page is not allowed', () => {
    allow('system/metrics.*')
    const w = show({ link: link('nodes'), tip: { title: 'Nodes', text: 'All of them' } })
    expect(w.element.tagName).toBe('SPAN')
    expect(w.find('.tip').text()).toContain('All of them')
    expect(w.find('.tip').text()).not.toContain('opensPage')
  })
  it('runs an action of the page', async () => {
    const action = vi.fn()
    const w = show({ action, tip: { title: 'Nodes', text: '' } })
    await w.trigger('click')
    expect(action).toHaveBeenCalledOnce()
    expect(w.find('.tip').text()).toContain('system.metrics.showsPart')
  })
})

describe('ActHighlights', () => {
  const cpu = (values) => { let i = 0; return async (path) => (path === 'metrics/system.cpu.usage' ? { measurements: [{ statistic: 'VALUE', value: values[i++] }] } : null) }
  async function read(values, periods) {
    vi.useFakeTimers({ now: 0, toFake: ['Date'] })
    const w = mount(ActHighlights, { props: { fetch: cpu(values) }, global: { stubs: { 'v-icon': true, 'v-tooltip': true } } })
    await vi.waitFor(() => expect(w.emitted('read')).toHaveLength(1))
    for (const [i, period] of periods.entries()) {
      vi.setSystemTime(Date.now() + period * 1000)
      await w.vm.load()
      expect(w.emitted('read')).toHaveLength(i + 2)
    }
    return w.emitted('read').map(([[card]]) => card)
  }

  it('warns about a lasting load, not about a peak', async () => {
    const cards = await read([0.1, 1, 0.9, 1], [10, 10, 10])
    expect(cards.map((c) => c.level)).toEqual(['ok', 'ok', 'ok', 'critical'])
  })

  it('starts the trend again after a pause', async () => {
    const cards = await read([0.1, 0.2, 0.3, 0.4], [10, 300, 10])
    expect(cards.map((c) => c.trend)).toEqual([null, [0.1, 0.2], null, [0.3, 0.4]])
  })
})

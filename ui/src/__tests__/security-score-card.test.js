/*
 * Security card of the Information page: score, grade and caps, browser scheme sent, search, failures first, hidden on
 * an older host, load error, missing UI facts, check dialog on click or Enter, no native tooltip, permission gating.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { useAuthStore, useI18nStore } from '@ligoj/host'
import SecurityScoreCard from '../components/SecurityScoreCard.vue'
import SystemInfoView from '../views/SystemInfoView.vue'
import enMessages from '../i18n/en.js'
import { createRouter, createMemoryHistory } from 'vue-router'
import { REFERENCES } from '../securityReferences.js'
import { SAMPLES } from '../securitySamples.js'

const SCORE = {
  score: 30, uncapped: 64, grade: 'bad', cappedBy: 'master-default', uiFacts: true,
  checks: [
    { id: 'mfa', category: 'authentication', weight: 2, status: 'pass', ratio: 1, details: {}, items: [], total: 0 },
    { id: 'admins', category: 'authentication', weight: 1, status: 'partial', ratio: 0.5, details: { admins: 5 }, items: ['alice', 'bob'], total: 5 },
    { id: 'master-default', category: 'secrets', weight: 3, status: 'fail', ratio: 0, cap: 30, details: {}, items: [], total: 0 },
    { id: 'master-weak', category: 'secrets', weight: 3, status: 'fail', ratio: 0, cap: 30, details: {}, items: [], total: 0 },
    { id: 'plugin-updates', category: 'plugins', weight: 1, status: 'unknown', ratio: null, details: {}, items: [], total: 0 },
    { id: 'browser-https', category: 'transport', weight: 3, status: 'pass', ratio: 1, details: { forwardedProto: false }, items: [], total: 0 },
    { id: 'login-mode', category: 'authentication', weight: 3, status: 'fail', ratio: 0, details: { mode: 'Trusted' }, items: [], total: 0 },
  ],
}

const response = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body })
const stubs = {
  'v-icon': true,
  'v-chip': true,
  // The content of the tooltip, always rendered
  'v-tooltip': { template: '<div class="tip"><slot /></div>' },
  LjDialog: {
    props: ['modelValue', 'title', 'badge', 'icon'], emits: ['update:modelValue'],
    template: '<div v-if="modelValue" class="dlg" :data-heading="title" :data-badge="badge"><slot /><slot name="footer" /></div>',
  },
  LjButton: { emits: ['click'], template: '<button class="ljbtn" @click="$emit(\'click\')"><slot /></button>' },
}

let t
/** A text as rendered: its code marks are elements, not backticks. */
const plain = (key) => t(key).replaceAll('`', '')
async function mountCard(body = SCORE, status = 200) {
  globalThis.fetch = vi.fn().mockResolvedValue(response(body, status))
  const w = mount(SecurityScoreCard, { global: { stubs } })
  await flushPromises()
  return w
}

beforeEach(() => {
  setActivePinia(createPinia())
  useI18nStore().merge(enMessages, 'en')
  t = useI18nStore().t
})

describe('SecurityScoreCard', () => {
  it('shows score, grade and caps', async () => {
    const w = await mountCard()
    expect(w.find('.score-badge').text()).toContain('30')
    expect(w.find('.score-badge').attributes('aria-label')).toBe(`${t('system.security.score')}: 30/100, ${t('system.security.grade.bad')}`)
    expect(w.find('.score-badge').classes()).toContain('bad')
    expect(w.text()).toContain(t('system.security.grade.bad'))
    // In the header, beside the score it explains
    const banner = w.find('.card-head .caps')
    expect(w.find('.card-body .caps').exists()).toBe(false)
    expect(banner.text()).toContain(t('system.security.capped', { cap: 30 }))
    expect(banner.text()).toContain(t('system.security.uncapped', { uncapped: 64 }))
    // Every failing cap, not only the first one: fixing a single one would not raise the score
    expect(banner.findAll('button').map((b) => b.text())).toEqual([t('system.security.check.master-default'), t('system.security.check.master-weak')])
    expect(w.find('.note').exists()).toBe(false)
  })

  it('sends the browser scheme', async () => {
    await mountCard()
    expect(globalThis.fetch.mock.calls[0][0]).toMatch(/rest\/system\/security\/score\?browser=http-loopback$/)
  })

  it('groups failures first', async () => {
    const w = await mountCard()
    expect(w.findAll('.row').map((r) => r.attributes('data-id'))).toEqual(['login-mode', 'admins', 'mfa', 'master-default', 'master-weak', 'browser-https', 'plugin-updates'])
    expect(w.findAll('.cat').map((r) => r.text())).toEqual([t('system.security.category.authentication'),
      t('system.security.category.secrets'), t('system.security.category.transport'), t('system.security.category.plugins')])
  })

  it('a capping check of the header opens its dialog', async () => {
    const w = await mountCard()
    await w.findAll('.caps button')[1].trigger('click')
    expect(w.find('.dlg').attributes('data-badge')).toBe('master-weak')
  })

  it('filters the checks by status, with their counts', async () => {
    const w = await mountCard()
    const filter = w.findComponent({ name: 'LjSegmented' })
    expect(filter.props('options').map((o) => [o.value, o.count])).toEqual([['all', 7], ['fail', 3], ['partial', 1], ['pass', 2], ['unscored', 1]])
    expect(filter.props('options')[1].label).toBe(t('system.security.filter.fail'))
    filter.vm.$emit('update:modelValue', 'fail')
    await flushPromises()
    expect(w.findAll('.row').map((r) => r.attributes('data-id'))).toEqual(['login-mode', 'master-default', 'master-weak'])
    // The failures are gone at the next computation: the filter falls back to all the checks
    globalThis.fetch = vi.fn().mockResolvedValue(response({ ...SCORE, checks: SCORE.checks.filter((c) => c.status !== 'fail') }))
    await w.vm.load()
    await flushPromises()
    expect(filter.props('options').map((o) => o.value)).toEqual(['all', 'partial', 'pass', 'unscored'])
    expect(filter.props('modelValue')).toBe('all')
    expect(w.findAll('.row')).toHaveLength(4)
  })

  it('tells the whole summary in a tooltip, as a narrow row cuts it', async () => {
    const w = await mountCard()
    const tip = w.find('.row[data-id="admins"] .sum .tip')
    expect(tip.text()).toContain(t('system.security.check.admins'))
    expect(tip.text()).toContain(t('system.security.summary.admins', { admins: 5 }))
    // The status alone is already in the tooltip of the mark
    expect(w.find('.row[data-id="mfa"] .sum .tip').exists()).toBe(false)
  })

  it('searches the checks, inside the chosen filter', async () => {
    const w = await mountCard()
    const search = w.findComponent({ name: 'LjSearch' })
    expect(search.props('placeholder')).toBe(t('system.security.searchPlaceholder'))
    const type = async (text) => { search.vm.$emit('update:modelValue', text); await flushPromises() }
    const ids = () => w.findAll('.row').map((r) => r.attributes('data-id'))
    await type('master')
    expect(ids()).toEqual(['master-default', 'master-weak'])
    // The tabs stay in place and count what the search keeps
    const filter = w.findComponent({ name: 'LjSegmented' })
    expect(filter.props('options').map((o) => [o.value, o.count])).toEqual([['all', 2], ['fail', 2], ['partial', 0], ['pass', 0], ['unscored', 0]])
    filter.vm.$emit('update:modelValue', 'partial')
    await flushPromises()
    expect(filter.props('modelValue')).toBe('partial')
    expect(ids()).toEqual([])
    expect(w.find('.empty').text()).toBe(t('system.security.noMatch'))
    // A related entry finds its check
    await type('alice')
    expect(ids()).toEqual(['admins'])
    expect(w.find('.empty').exists()).toBe(false)
  })

  it('a row tells its status and its impact without the colour', async () => {
    const w = await mountCard()
    const row = w.find('.row[data-id="admins"]')
    expect(row.attributes('aria-label')).toBe(`${t('system.security.check.admins')}: ${t('system.security.status.partial')}, ${t('system.security.summary.admins', { admins: 5 })}`)
    // The summary is already the status: told once
    expect(w.find('.row[data-id="mfa"]').attributes('aria-label')).toBe(`${t('system.security.check.mfa')}: ${t('system.security.status.pass')}`)
    const tip = w.find('.row[data-id="master-default"] .tip').text()
    expect(tip).toContain(t('system.security.status.fail'))
    expect(tip).toContain(t('system.security.statusHint.fail'))
    expect(tip).toContain(t('system.security.dialog.weight', { weight: 3 }))
    expect(tip).toContain(t('system.security.dialog.cap', { cap: 30 }))
  })

  it('explains the score and links its documentation', async () => {
    const w = await mountCard()
    expect(w.find('.score-badge .tip').text()).toContain(t('system.security.score'))
    const help = w.find('a.help')
    expect(help.attributes('href')).toBe('https://github.com/ligoj/ligoj/blob/master/docs/security-score.md')
    expect(help.attributes('target')).toBe('_blank')
    expect(help.attributes('rel')).toBe('noopener noreferrer')
    expect(help.attributes('aria-label')).toBe(t('system.security.help'))
    expect(help.find('.tip').text()).toContain(t('system.security.helpTip'))
  })

  it('row click opens the check dialog', async () => {
    const w = await mountCard()
    expect(w.find('.dlg').exists()).toBe(false)
    expect(w.find('.row[data-id="admins"] .sum > span').text()).toBe(t('system.security.summary.admins', { admins: 5 }))
    await w.find('.row[data-id="admins"]').trigger('click')
    const d = w.find('.dlg')
    expect(d.attributes('data-heading')).toBe(t('system.security.check.admins'))
    expect(d.attributes('data-badge')).toBe('admins')
    expect(d.find('.sec-objective').text()).toContain(plain('system.security.objective.admins'))
    expect(d.find('.sec-why').text()).toContain(plain('system.security.why.admins'))
    expect(d.find('.sec-fix').text()).toContain(plain('system.security.fix.admins'))
    const findings = d.find('.sec-findings')
    expect(findings.text()).toContain(t('system.security.summary.admins', { admins: 5 }))
    expect(findings.text()).toContain(t('system.security.status.partial'))
    expect(findings.text()).toContain(t('system.security.dialog.weight', { weight: 1 }))
    expect(findings.findAll('.item').map((i) => i.text())).toEqual(['alice', 'bob'])
    expect(findings.find('.more').text()).toBe(t('system.security.dialog.more', { count: 3 }))
    const links = d.findAll('.sec-doc a')
    expect(links[0].attributes('href')).toBe('https://github.com/ligoj/ligoj/blob/master/docs/security-score.md#admins')
    expect(links.slice(1).map((l) => [l.text(), l.attributes('href')])).toEqual(REFERENCES.admins.map((r) => [r.label, r.url]))
    for (const link of links) {
      expect(link.attributes('target')).toBe('_blank')
      expect(link.attributes('rel')).toBe('noopener noreferrer')
    }
    await d.find('.ljbtn').trigger('click')
    expect(w.find('.dlg').exists()).toBe(false)
  })

  it('Enter opens the check dialog', async () => {
    const w = await mountCard()
    await w.find('.row[data-id="master-default"]').trigger('keydown', { key: 'Enter' })
    const d = w.find('.dlg')
    expect(d.attributes('data-badge')).toBe('master-default')
    expect(d.find('.sec-findings').text()).toContain(t('system.security.dialog.cap', { cap: 30 }))
    expect(d.findAll('.sec-findings .item')).toHaveLength(0)
  })

  it('shows the settings of a text as code, and its steps as a list', async () => {
    const w = await mountCard()
    await w.find('.row[data-id="mfa"]').trigger('click')
    expect(w.findAll('.sec-fix code').map((x) => x.text())).toContain('security.mfa.enabled')
    expect(w.findAll('.sec-fix li')).toHaveLength(0)
    await w.find('.row[data-id="master-default"]').trigger('click')
    expect(w.findAll('.sec-fix li')).toHaveLength(t('system.security.fix.master-default').split('\n').length)
    expect(w.findAll('.sec-fix code').map((x) => x.text())).toContain('POST rest/system/configuration/crypto/rotate')
  })

  it('explains a check left out of the score', async () => {
    const w = await mountCard()
    await w.find('.row[data-id="plugin-updates"]').trigger('click')
    expect(w.find('.sec-findings').text()).toContain(t('system.security.statusHint.unknown'))
    await w.find('.row[data-id="mfa"]').trigger('click')
    expect(w.find('.sec-findings').text()).not.toContain(t('system.security.statusHint.pass'))
  })

  it('hides on 404', async () => {
    const w = await mountCard({}, 404)
    expect(w.find('.card').exists()).toBe(false)
  })

  it('error line on failure', async () => {
    const w = await mountCard({}, 500)
    expect(w.find('.errline').text()).toBe(t('system.security.loadError'))
    expect(w.findAll('.row')).toHaveLength(0)
  })

  it('error line on network failure', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline'))
    const w = mount(SecurityScoreCard, { global: { stubs } })
    await flushPromises()
    expect(w.find('.errline').exists()).toBe(true)
  })

  it('ui facts missing note', async () => {
    const w = await mountCard({ ...SCORE, uiFacts: false, score: 64, grade: 'check', cappedBy: null, checks: SCORE.checks.filter((c) => c.cap == null) })
    expect(w.find('.note').text()).toBe(t('system.security.uiMissing'))
    expect(w.find('.caps').exists()).toBe(false)
  })

  it('no score yet', async () => {
    const w = await mountCard({ score: null, uncapped: null, grade: null, cappedBy: null, uiFacts: true, checks: [] })
    expect(w.find('.score-badge').exists()).toBe(false)
    expect(w.find('.card').exists()).toBe(true)
  })

  it('forwarded proto in the findings', async () => {
    const w = await mountCard()
    await w.find('.row[data-id="browser-https"]').trigger('click')
    expect(w.find('.dlg .sec-findings').text()).toContain(plain('system.security.forwardedProto'))
    await w.find('.row[data-id="mfa"]').trigger('click')
    expect(w.find('.dlg').attributes('data-badge')).toBe('mfa')
    expect(w.find('.dlg .sec-findings').text()).not.toContain(plain('system.security.forwardedProto'))
  })

  it('no native tooltip', async () => {
    const w = await mountCard()
    await w.find('.row[data-id="admins"]').trigger('click')
    expect(w.findAll('[title]')).toHaveLength(0)
  })
})

describe('SecurityScoreCard links and samples', () => {
  const LINKS = {
    ...SCORE,
    checks: [
      { id: 'mixed-permissions', category: 'authentication', weight: 1, status: 'partial', ratio: 0.5, details: {}, items: ['ADMIN api GET ^rest/x', 'SUPPORT ui ALL ^home'], total: 2 },
      { id: 'iam-provider', category: 'authentication', weight: 3, status: 'fail', ratio: 0, cap: 20, details: {}, items: [], total: 0 },
      { id: 'spring-profile', category: 'platform', weight: 3, status: 'fail', ratio: 0, cap: 20, details: {}, items: ['ui'], total: 1 },
    ],
  }
  const session = (apiAuthorizations) => { useAuthStore().session = { roles: ['USER'], apiAuthorizations } }

  async function mountRouted(location = '/system/information') {
    globalThis.fetch = vi.fn().mockResolvedValue(response(LINKS))
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: { template: '<div />' } }] })
    await router.push(location)
    const w = mount(SecurityScoreCard, { global: { stubs, plugins: [router] } })
    await flushPromises()
    return { w, router }
  }

  it('an entry opens its role', async () => {
    session([{ pattern: '.*' }])
    const { w } = await mountRouted()
    await w.find('.row[data-id="mixed-permissions"]').trigger('click')
    const links = w.findAll('.sec-findings .item a')
    expect(links.map((l) => l.attributes('href'))).toEqual(['/system/role?name=ADMIN', '/system/role?name=SUPPORT'])
    expect(links[0].text()).toContain('ADMIN api GET ^rest/x')
    expect(links[0].find('.tip').text()).toContain('Open the role ADMIN')
    // An entry without a page stays a text
    await w.find('.row[data-id="spring-profile"]').trigger('click')
    expect(w.findAll('.sec-findings .item')).toHaveLength(1)
    expect(w.findAll('.sec-findings .item a')).toHaveLength(0)
  })

  it('the fix leads to the pages it names', async () => {
    session([{ pattern: '.*' }])
    const { w } = await mountRouted()
    await w.find('.row[data-id="iam-provider"]').trigger('click')
    const links = w.findAll('.sec-fix a.page')
    expect(links.map((l) => l.attributes('href'))).toEqual(['/system/configuration?name=feature:iam:node:primary', '/system/node', '/system/plugin'])
    expect(links[0].text()).toContain('feature:iam:node:primary')
    expect(links[0].find('code').text()).toBe('feature:iam:node:primary')
  })

  it('offers only the allowed pages', async () => {
    session([{ method: 'GET', pattern: '^rest/node' }])
    const { w } = await mountRouted()
    await w.find('.row[data-id="iam-provider"]').trigger('click')
    expect(w.findAll('.sec-fix a.page').map((l) => l.attributes('href'))).toEqual(['/system/node'])
    await w.find('.row[data-id="mixed-permissions"]').trigger('click')
    expect(w.findAll('.sec-findings .item a')).toHaveLength(0)
    expect(w.findAll('.sec-findings .item')).toHaveLength(2)
  })

  it('the URL tells the open check: back from the role, the dialog is there', async () => {
    session([{ pattern: '.*' }])
    const { w, router } = await mountRouted('/system/information?check=mixed-permissions')
    expect(w.find('.dlg').attributes('data-badge')).toBe('mixed-permissions')
    await w.find('.dlg .ljbtn').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/system/information')
    await w.find('.row[data-id="iam-provider"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ check: 'iam-provider' })
    // A check this API does not know
    await router.push('/system/information?check=gone')
    await flushPromises()
    expect(w.find('.dlg').attributes('data-badge')).toBe('iam-provider')
  })

  it('shows the samples, each with its copy button', async () => {
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { w } = await mountRouted()
    await w.find('.row[data-id="spring-profile"]').trigger('click')
    const samples = w.findAll('.sec-fix .sample')
    expect(samples.map((s) => s.find('pre').text())).toEqual(SAMPLES['spring-profile'].map((s) => s.code))
    expect(samples[0].text()).toContain(plain(`system.security.sample.${SAMPLES['spring-profile'][0].kind}`))
    const button = samples[0].find('button')
    expect(button.attributes('aria-label')).toBe(t('system.security.copySample'))
    expect(button.find('.tip').text()).toContain(t('system.security.copySample'))
    await button.trigger('click')
    expect(writeText).toHaveBeenCalledExactlyOnceWith(SAMPLES['spring-profile'][0].code)
    vi.unstubAllGlobals()
  })

  it('has nothing to copy from a before and after example', async () => {
    const { w } = await mountRouted()
    await w.find('.row[data-id="mixed-permissions"]').trigger('click')
    expect(w.findAll('.sec-fix .sample pre')).toHaveLength(2)
    expect(w.find('.sec-fix .sample button').exists()).toBe(false)
  })
})

describe('SystemInfoView security card', () => {
  async function mountView(apiAuthorizations) {
    useAuthStore().session = { roles: ['USER'], apiAuthorizations }
    globalThis.fetch = vi.fn().mockResolvedValue(response({}))
    const w = mount(SystemInfoView, {
      global: {
        stubs: { LjPageHeader: true, LjButton: true, SecurityScoreCard: { template: '<div class="sec-stub" />' }, 'v-icon': true },
        mocks: { $router: { push: vi.fn() } },
      },
    })
    await flushPromises()
    return w
  }

  it('shows the card only when allowed', async () => {
    expect((await mountView([])).find('.sec-stub').exists()).toBe(false)
    expect((await mountView([{ method: 'GET', pattern: '^rest/system/security/score' }])).find('.sec-stub').exists()).toBe(true)
  })
})

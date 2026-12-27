/*
 * Security card of the Information page: score and grade, cap banner, browser scheme sent, failures first, hidden on
 * an older host, load error, missing UI facts, check dialog on click or Enter, no native tooltip, permission gating.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { mount, flushPromises } from '@vue/test-utils'
import { useAuthStore, useI18nStore } from '@ligoj/host'
import SecurityScoreCard from '../components/SecurityScoreCard.vue'
import SystemInfoView from '../views/SystemInfoView.vue'
import enMessages from '../i18n/en.js'

const SCORE = {
  score: 30, uncapped: 64, grade: 'bad', cappedBy: 'master-default', uiFacts: true,
  checks: [
    { id: 'mfa', category: 'authentication', weight: 2, status: 'pass', ratio: 1, details: {}, items: [], total: 0 },
    { id: 'admins', category: 'authentication', weight: 1, status: 'partial', ratio: 0.5, details: { admins: 5 }, items: ['alice', 'bob'], total: 5 },
    { id: 'master-default', category: 'secrets', weight: 3, status: 'fail', ratio: 0, cap: 30, details: {}, items: [], total: 0 },
    { id: 'browser-https', category: 'transport', weight: 3, status: 'pass', ratio: 1, details: { forwardedProto: false }, items: [], total: 0 },
    { id: 'login-mode', category: 'authentication', weight: 3, status: 'fail', ratio: 0, details: { mode: 'Trusted' }, items: [], total: 0 },
  ],
}

const response = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body })
const stubs = {
  'v-icon': true,
  LjDialog: {
    props: ['modelValue', 'title', 'badge', 'icon'], emits: ['update:modelValue'],
    template: '<div v-if="modelValue" class="dlg" :data-heading="title" :data-badge="badge"><slot /><slot name="footer" /></div>',
  },
  LjButton: { emits: ['click'], template: '<button class="ljbtn" @click="$emit(\'click\')"><slot /></button>' },
}

let t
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
  it('shows score, grade and cap banner', async () => {
    const w = await mountCard()
    expect(w.find('.score-badge').text()).toContain('30')
    expect(w.find('.score-badge').classes()).toContain('bad')
    expect(w.text()).toContain(t('system.security.grade.bad'))
    expect(w.find('.banner').text()).toBe(t('system.security.capped',
      { cap: 30, check: t('system.security.check.master-default'), uncapped: 64 }))
    expect(w.find('.note').exists()).toBe(false)
  })

  it('sends the browser scheme', async () => {
    await mountCard()
    expect(globalThis.fetch.mock.calls[0][0]).toMatch(/rest\/system\/security\/score\?browser=http-loopback$/)
  })

  it('groups failures first', async () => {
    const w = await mountCard()
    expect(w.findAll('.row').map((r) => r.attributes('data-id'))).toEqual(['login-mode', 'admins', 'mfa', 'master-default', 'browser-https'])
    expect(w.findAll('.cat').map((r) => r.text())).toEqual([t('system.security.category.authentication'),
      t('system.security.category.secrets'), t('system.security.category.transport')])
  })

  it('row click opens the check dialog', async () => {
    const w = await mountCard()
    expect(w.find('.dlg').exists()).toBe(false)
    expect(w.find('.row[data-id="admins"] .sum').text()).toBe(t('system.security.summary.admins', { admins: 5 }))
    await w.find('.row[data-id="admins"]').trigger('click')
    const d = w.find('.dlg')
    expect(d.attributes('data-heading')).toBe(t('system.security.check.admins'))
    expect(d.attributes('data-badge')).toBe('admins')
    expect(d.find('.sec-objective').text()).toContain(t('system.security.objective.admins'))
    expect(d.find('.sec-why').text()).toContain(t('system.security.why.admins'))
    expect(d.find('.sec-fix').text()).toContain(t('system.security.fix.admins'))
    const findings = d.find('.sec-findings')
    expect(findings.text()).toContain(t('system.security.summary.admins', { admins: 5 }))
    expect(findings.text()).toContain(t('system.security.status.partial'))
    expect(findings.text()).toContain(t('system.security.dialog.weight', { weight: 1 }))
    expect(findings.findAll('.item').map((i) => i.text())).toEqual(['alice', 'bob'])
    expect(findings.find('.more').text()).toBe(t('system.security.dialog.more', { count: 3 }))
    const link = d.find('a.doc')
    expect(link.attributes('href')).toBe('https://github.com/ligoj/ligoj/blob/master/docs/security-score.md#admins')
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toBe('noopener noreferrer')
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
    const w = await mountCard({ ...SCORE, uiFacts: false, cappedBy: null })
    expect(w.find('.note').text()).toBe(t('system.security.uiMissing'))
    expect(w.find('.banner').exists()).toBe(false)
  })

  it('no score yet', async () => {
    const w = await mountCard({ score: null, uncapped: null, grade: null, cappedBy: null, uiFacts: true, checks: [] })
    expect(w.find('.score-badge').exists()).toBe(false)
    expect(w.find('.card').exists()).toBe(true)
  })

  it('forwarded proto in the findings', async () => {
    const w = await mountCard()
    await w.find('.row[data-id="browser-https"]').trigger('click')
    expect(w.find('.dlg .sec-findings').text()).toContain(t('system.security.forwardedProto'))
    await w.find('.row[data-id="mfa"]').trigger('click')
    expect(w.find('.dlg').attributes('data-badge')).toBe('mfa')
    expect(w.find('.dlg .sec-findings').text()).not.toContain(t('system.security.forwardedProto'))
  })

  it('no native tooltip', async () => {
    const w = await mountCard()
    await w.find('.row[data-id="admins"]').trigger('click')
    expect(w.findAll('[title]')).toHaveLength(0)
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

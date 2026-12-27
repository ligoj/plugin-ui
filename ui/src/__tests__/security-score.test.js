/*
 * Security score helpers: browser scheme, grouping order, summaries, and the messages of every check.
 */
import { describe, it, expect } from 'vitest'
import { browserScheme, docUrl, groupChecks, summary, STATUS_ORDER, CATEGORY_ORDER } from '../securityScore.js'
import en from '../i18n/en.js'
import fr from '../i18n/fr.js'

// The 43 checks of the design
const ALL_IDS = ['login-mode', 'mfa', 'mfa-admins', 'admins', 'api-tokens', 'session-cookie', 'user-role-admin',
  'iam-provider', 'admin-api-tokens', 'initial-token', 'mixed-permissions', 'max-sessions', 'api-key-login',
  'preauth-credentials', 'run-as-duration', 'master-weak', 'api-token-secret', 'actuator-heapdump', 'ssl-verify', 'api-exposure',
  'plugin-repository', 'spring-profile', 'hook-path', 'cache-network', 'file-path', 'master-default',
  'master-store', 'secured-values', 'secret-not-secured', 'weak-secrets', 'secured-configuration',
  'database-password', 'actuator-values', 'debug-logging', 'browser-https', 'ui-to-api', 'api-to-database',
  'database-superuser', 'url-parameters', 'plugin-signatures', 'signature-required', 'plugin-updates', 'container-root']

const c = (id, category, status, extra = {}) => ({ id, category, status, ratio: null, details: {}, items: [], total: 0, ...extra })

// Renders like the host store: the message with its {name} placeholders filled, the key when missing
const t = (key, params = {}) => (en[key] ?? key).replace(/\{(\w+)\}/g, (_, n) => params[n] ?? '')

describe('securityScore', () => {
  it('browserScheme', () => {
    expect(browserScheme({ protocol: 'https:', hostname: 'ligoj.example.com' })).toBe('https')
    expect(browserScheme({ protocol: 'http:', hostname: 'localhost' })).toBe('http-loopback')
    expect(browserScheme({ protocol: 'http:', hostname: '127.0.0.1' })).toBe('http-loopback')
    expect(browserScheme({ protocol: 'http:', hostname: '[::1]' })).toBe('http-loopback')
    expect(browserScheme({ protocol: 'http:', hostname: 'ligoj.example.com' })).toBe('http')
    expect(browserScheme()).toBe('http-loopback')
  })

  it('groupChecks orders categories and statuses', () => {
    const g = groupChecks([c('b', 'transport', 'pass'), c('a', 'transport', 'fail'), c('z', 'authentication', 'na'),
      c('c', 'transport', 'unknown'), c('d', 'transport', 'partial'), c('e', 'transport', 'na')])
    expect(g.map((x) => x.category)).toEqual(['authentication', 'transport'])
    expect(g[1].checks.map((x) => x.id)).toEqual(['a', 'd', 'b', 'c', 'e'])
    expect(groupChecks(null)).toEqual([])
    expect(STATUS_ORDER).toEqual(['fail', 'partial', 'pass', 'unknown', 'na'])
    expect(CATEGORY_ORDER).toEqual(['authentication', 'secrets', 'transport', 'plugins', 'platform'])
  })

  it('summary from the details, else the status', () => {
    expect(summary(c('secured-values', 'secrets', 'partial', { ratio: 0.983, details: { values: 120 }, total: 2 }), t))
      .toBe('98% encrypted, 120 in total')
    expect(summary(c('master-store', 'secrets', 'partial', { ratio: 0.5, details: { source: 'environment' } }), t))
      .toBe('Environment variable')
    // A missing detail falls back to the status
    expect(summary(c('master-store', 'secrets', 'partial', { ratio: 0.5 }), t)).toBe(en['system.security.status.partial'])
    // A check without summary, such as the removed master password rotation, shows its status
    expect(summary(c('master-rotation', 'secrets', 'pass', { ratio: 1, details: { rotatedAt: '2026-11-02T10:00:00Z' } }), t))
      .toBe(en['system.security.status.pass'])
    // Not scored: the status
    expect(summary(c('secured-values', 'secrets', 'na'), t)).toBe(en['system.security.status.na'])
    // No summary for this check
    expect(summary(c('mfa', 'authentication', 'pass', { ratio: 1 }), t)).toBe(en['system.security.status.pass'])
    expect(summary(c('plugin-updates', 'plugins', 'partial', { ratio: 0.5, total: 3 }), t)).toBe('To update: 3')
  })

  it('summary of the browser run-as duration', () => {
    expect(summary(c('run-as-duration', 'authentication', 'pass', { ratio: 1, details: { minutes: 20 } }), t))
      .toBe('Longest browser run-as: 20 min')
    expect(summary(c('run-as-duration', 'authentication', 'partial', { ratio: 0.5, details: { minutes: 40 } }), t))
      .toBe('Longest browser run-as: 40 min')
    expect(summary(c('run-as-duration', 'authentication', 'pass', { ratio: 1, details: { minutes: 0 } }), t))
      .toBe('Longest browser run-as: disabled')
  })

  it('summaries of the second batch', () => {
    expect(summary(c('max-sessions', 'authentication', 'pass', { ratio: 1, details: { sessions: 1 } }), t))
      .toBe('Sessions per user: 1')
    expect(summary(c('max-sessions', 'authentication', 'fail', { ratio: 0, details: { sessions: -1 } }), t))
      .toBe('Sessions per user: unlimited')
    expect(summary(c('admin-api-tokens', 'authentication', 'partial', { ratio: 0.5, total: 1 }), t)).toBe('50% expire')
    expect(summary(c('mixed-permissions', 'authentication', 'partial', { ratio: 0.5, total: 3 }), t)).toBe('Redundant: 3')
    expect(summary(c('hook-path', 'platform', 'partial', { ratio: 0.5, total: 2 }), t)).toBe('Broad patterns: 2')
    expect(summary(c('file-path', 'platform', 'fail', { ratio: 0, total: 1 }), t)).toBe('Broad patterns: 1')
    expect(summary(c('plugin-repository', 'plugins', 'fail', { ratio: 0, total: 1 }), t)).toBe('Plain HTTP URLs: 1')
    expect(summary(c('api-token-secret', 'secrets', 'partial', { ratio: 0.5, total: 4 }), t)).toBe('Readable from a dump: 4')
    expect(summary(c('cache-network', 'platform', 'fail', { ratio: 0, total: 1 }), t)).toBe('Exposed instances: 1')
    expect(summary(c('session-cookie', 'authentication', 'fail', { ratio: 0, total: 2 }), t)).toBe('Weak attributes: 2')
  })

  it('count summaries read right for a single item', () => {
    // No noun follows a count: the message stays correct for 0, 1 or many, in both languages
    for (const m of [en, fr]) for (const [key, text] of Object.entries(m).filter(([k]) => k.startsWith('system.security.summary.'))) {
      expect(text, key).not.toMatch(/\{(admins|values|parameters|urls|total|verified|signed|unsigned)\} (?!in total|au total|of |sur )[a-zà-ÿ]/)
    }
  })

  it('docUrl', () => {
    expect(docUrl('weak-secrets')).toBe('https://github.com/ligoj/ligoj/blob/master/docs/security-score.md#weak-secrets')
  })

  it('fix hints tell the safe master password rotation', () => {
    for (const m of [en, fr]) {
      expect(m['system.security.fix.master-default']).toContain('POST rest/system/configuration/crypto/rotate')
      expect(m['system.security.fix.master-default']).toContain('APP_CRYPTO_PASSWORD')
      expect(m['system.security.fix.actuator-values']).toContain('WHEN_AUTHORIZED')
      expect(m['system.security.fix.actuator-values']).toContain('management.endpoint.env.roles')
    }
    // The rotation leaves the parameter values as they are: the hints never send there to fix them
    expect(en['system.security.fix.secured-values']).not.toMatch(/rotat/i)
    expect(fr['system.security.fix.secured-values']).not.toMatch(/rotation/i)
  })

  it('every check has a name, an objective, a reason and a fix in both languages', () => {
    for (const id of ALL_IDS) for (const m of [en, fr]) {
      expect(m[`system.security.check.${id}`], id).toBeTruthy()
      expect(m[`system.security.objective.${id}`], id).toBeTruthy()
      expect(m[`system.security.why.${id}`], id).toBeTruthy()
      expect(m[`system.security.fix.${id}`], id).toBeTruthy()
    }
    // No message is left for a removed check
    for (const m of [en, fr]) {
      for (const key of Object.keys(m)) {
        const match = key.match(/^system\.security\.(check|objective|why|fix|summary)\.(.+)$/)
        if (match) expect(ALL_IDS, key).toContain(match[2])
      }
    }
    for (const k of ['objective', 'findings', 'why', 'fix', 'doc', 'docLink', 'weight', 'cap', 'more', 'close']) {
      expect(en[`system.security.dialog.${k}`], k).toBeTruthy()
    }
    for (const key of Object.keys(en).filter((k) => k.startsWith('system.security.'))) {
      expect(fr[key], key).toBeTruthy()
      expect(en[key], key).not.toMatch(/[|@]/)
      expect(fr[key], key).not.toMatch(/[|@]/)
    }
    for (const s of STATUS_ORDER) expect(en[`system.security.status.${s}`]).toBeTruthy()
    for (const g of ['good', 'check', 'bad']) expect(en[`system.security.grade.${g}`]).toBeTruthy()
    for (const k of CATEGORY_ORDER) expect(en[`system.security.category.${k}`]).toBeTruthy()
    for (const s of ['external', 'environment', 'file', 'system-property', 'properties']) {
      expect(en[`system.security.source.${s}`]).toBeTruthy()
    }
  })
})

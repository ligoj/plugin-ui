/*
 * Security score helpers: browser scheme, grouping order, summaries, and the messages of every check.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { browserScheme, capping, countByFilter, docUrl, filterChecks, groupChecks, searchChecks, summary, DOC_URL, STATUS_ORDER, CATEGORY_ORDER } from '../securityScore.js'
import { REFERENCES } from '../securityReferences.js'
import { SAMPLES } from '../securitySamples.js'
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

// The check documentation, in the host repository beside the plug-ins as the `@` alias of the tests
const DOC = readFileSync(resolve(import.meta.dirname, '../../../../../ligoj/docs/security-score.md'), 'utf8')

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

  it('groupChecks shows the costliest findings first', () => {
    const f = (id, weight, ratio, extra) => c(id, 'secrets', ratio ? 'partial' : 'fail', { weight, ratio, ...extra })
    const g = groupChecks([f('a', 1, 0), f('b', 2, 0), f('c', 3, 0, { cap: 30 }), f('d', 2, 0, { cap: 20 }), f('e', 2, 0),
      f('p', 3, 0.9), f('q', 2, 0.5)])
    // The lowest cap, then the lost weight, then the code
    expect(g[0].checks.map((x) => x.id)).toEqual(['d', 'c', 'b', 'e', 'a', 'q', 'p'])
  })

  it('capping names every failing check holding the score down', () => {
    const checks = [c('master-weak', 'secrets', 'fail', { cap: 30 }), c('master-default', 'secrets', 'fail', { cap: 30 }),
      c('login-mode', 'authentication', 'fail', { cap: 20 }), c('browser-https', 'transport', 'fail', { cap: 50 }),
      c('iam-provider', 'authentication', 'pass', { cap: 20 }), c('mfa', 'authentication', 'fail')]
    expect(capping({ uncapped: 45, checks }).map((x) => x.id)).toEqual(['login-mode', 'master-default', 'master-weak'])
    expect(capping({ uncapped: 15, checks })).toEqual([])
    expect(capping({ uncapped: null, checks: [] })).toEqual([])
    expect(capping(null)).toEqual([])
  })

  it('filterChecks and countByFilter', () => {
    const checks = [c('a', 'secrets', 'fail'), c('b', 'secrets', 'partial'), c('d', 'secrets', 'pass'),
      c('e', 'secrets', 'unknown'), c('f', 'secrets', 'na'), c('g', 'secrets', 'fail')]
    expect(countByFilter(checks)).toEqual({ all: 6, fail: 2, partial: 1, pass: 1, unscored: 2 })
    expect(countByFilter(undefined)).toEqual({ all: 0, fail: 0, partial: 0, pass: 0, unscored: 0 })
    const ids = (filter) => filterChecks(checks, filter).map((x) => x.id)
    expect(ids('all')).toEqual(['a', 'b', 'd', 'e', 'f', 'g'])
    expect(ids('fail')).toEqual(['a', 'g'])
    expect(ids('unscored')).toEqual(['e', 'f'])
    expect(filterChecks(null, 'fail')).toEqual([])
  })

  it('searchChecks reads what a row shows, its code and its entries', () => {
    const t = (key, params = {}) => fr[key].replace(/\{(\w+)\}/g, (_, name) => params[name])
    const checks = [
      { id: 'mfa-admins', category: 'authentication', status: 'partial', ratio: 0.5, details: {}, items: ['jdoe'], total: 1 },
      { id: 'database-password', category: 'secrets', status: 'pass', ratio: 1, details: {}, items: [], total: 0 },
      { id: 'weak-secrets', category: 'secrets', status: 'fail', ratio: 0, details: { values: 48 }, items: [], total: 3 },
    ]
    const ids = (query) => searchChecks(checks, query, t).map((c) => c.id)
    expect(ids('')).toHaveLength(3)
    expect(ids('  ')).toHaveLength(3)
    // Name, category, status, summary, code and entry
    expect(ids(fr['system.security.check.database-password'].toUpperCase())).toEqual(['database-password'])
    expect(ids(fr['system.security.category.secrets'])).toEqual(['database-password', 'weak-secrets'])
    expect(ids(fr['system.security.status.fail'])).toEqual(['weak-secrets'])
    expect(ids('48')).toEqual(['weak-secrets'])
    expect(ids('mfa-admins')).toEqual(['mfa-admins'])
    expect(ids('JDOE')).toEqual(['mfa-admins'])
    // Every word, in any order, the accents left out: `À corriger`, `Secrets`
    expect(ids('secrets corriger a')).toEqual(['weak-secrets'])
    expect(ids('jdoe secrets')).toEqual([])
    expect(searchChecks(undefined, 'a', t)).toEqual([])
  })

  it('summary of a compliant count is the status', () => {
    expect(summary(c('session-cookie', 'authentication', 'pass', { ratio: 1, total: 0 }), t)).toBe('OK')
    expect(summary(c('secret-not-secured', 'secrets', 'pass', { ratio: 1, details: { parameters: 31 } }), t)).toBe('OK')
    // A value worth reading stays
    expect(summary(c('login-mode', 'authentication', 'pass', { ratio: 1, details: { mode: 'Rest' } }), t)).toBe('Mode Rest')
  })

  it('summary of the signatures tells the invalid ones first', () => {
    const check = (invalid) => c('plugin-signatures', 'plugins', 'fail', { ratio: 0, total: 3, details: { verified: 9, signed: 3, unsigned: 2, invalid } })
    expect(summary(check(1), t)).toBe('Invalid: 1')
    expect(summary(check(0), t)).toBe('Verified: 9, signed: 3, unsigned: 2')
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
      .toBe('At most 20 min')
    expect(summary(c('run-as-duration', 'authentication', 'partial', { ratio: 0.5, details: { minutes: 40 } }), t))
      .toBe('At most 40 min')
    expect(summary(c('run-as-duration', 'authentication', 'pass', { ratio: 1, details: { minutes: 0 } }), t))
      .toBe('Disabled')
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
    expect(DOC_URL).toBe('https://github.com/ligoj/ligoj/blob/master/docs/security-score.md')
  })

  it('every check has references, the same as in its documentation', () => {
    expect(Object.keys(REFERENCES).sort()).toEqual([...ALL_IDS].sort())
    // The links of the documentation are relative to its directory
    const absolute = (url) => (url.startsWith('../') ? `https://github.com/ligoj/ligoj/blob/master/${url.slice(3)}` : url)
    for (const id of ALL_IDS) {
      const section = DOC.split(`\n### \`${id}\`\n`)[1]?.split(/\n##/)[0] ?? ''
      const list = section.split('- **References.**')[1] ?? ''
      const documented = [...list.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map((m) => ({ label: m[1].replace(/\s+/g, ' '), url: absolute(m[2]) }))
      expect(REFERENCES[id], id).toEqual(documented)
      expect(REFERENCES[id].length, id).toBeGreaterThan(0)
    }
  })

  it('the samples are the ones of the documentation', () => {
    for (const id of ALL_IDS) {
      const section = DOC.split(`\n### \`${id}\`\n`)[1]?.split(/\n##/)[0] ?? ''
      const fix = section.split('- **How to fix.**')[1]?.split('\n- **')[0] ?? ''
      // Code blocks of the bullet, with its indentation
      const documented = [...fix.matchAll(/\n {2}```\w*\n([\s\S]*?)\n {2}```/g)].map((m) => m[1].replace(/^ {2}/gm, ''))
      expect((SAMPLES[id] ?? []).map((s) => s.code), id).toEqual(documented)
    }
    for (const id of Object.keys(SAMPLES)) expect(ALL_IDS, id).toContain(id)
  })

  it('every sample tells where it goes', () => {
    for (const [id, samples] of Object.entries(SAMPLES)) for (const { kind, code } of samples) {
      for (const m of [en, fr]) expect(m[`system.security.sample.${kind}`], `${id}: ${kind}`).toBeTruthy()
      expect(code.trim(), id).toBe(code)
      expect(code, id).not.toContain('\t')
    }
  })

  it('the texts mark the settings and values as code', () => {
    for (const m of [en, fr]) for (const [key, text] of Object.entries(m).filter(([k]) => /^system\.security\.(objective|why|fix|statusHint|sample)\./.test(k))) {
      expect(text.split('`').length % 2, key).toBe(1)
      // Outside the code parts: no property, variable, path or command
      const prose = text.split('`').filter((_, i) => i % 2 === 0).join(' ')
      expect(prose, key).not.toMatch(/\b[a-z-]+\.[a-z][\w-]*(\.[\w-]+)+|\b[A-Z]{2,}_[A-Z_]+|\brest\/|=\w|\^\/|-D\w/)
    }
  })

  it('the pre-authentication texts do not promise a verified token', () => {
    // The UI only requires the header: its value is never verified
    expect(en['system.security.why.preauth-credentials']).toMatch(/does not verify/)
    expect(fr['system.security.why.preauth-credentials']).toMatch(/ne vérifie pas/)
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
    for (const k of ['objective', 'findings', 'why', 'fix', 'doc', 'docLink', 'weight', 'cap', 'items', 'more', 'close']) {
      expect(en[`system.security.dialog.${k}`], k).toBeTruthy()
    }
    for (const key of Object.keys(en).filter((k) => k.startsWith('system.security.'))) {
      expect(fr[key], key).toBeTruthy()
      expect(en[key], key).not.toMatch(/[|@]/)
      expect(fr[key], key).not.toMatch(/[|@]/)
    }
    for (const s of STATUS_ORDER) for (const k of ['status', 'statusHint']) expect(en[`system.security.${k}.${s}`]).toBeTruthy()
    for (const f of ['all', 'fail', 'partial', 'pass', 'unscored']) expect(en[`system.security.filter.${f}`]).toBeTruthy()
    for (const g of ['good', 'check', 'bad']) expect(en[`system.security.grade.${g}`]).toBeTruthy()
    for (const k of CATEGORY_ORDER) expect(en[`system.security.category.${k}`]).toBeTruthy()
    for (const s of ['external', 'environment', 'file', 'system-property', 'properties']) {
      expect(en[`system.security.source.${s}`]).toBeTruthy()
    }
  })
})

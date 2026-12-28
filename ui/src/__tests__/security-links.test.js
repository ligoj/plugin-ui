/*
 * In-app links of the security check dialog: the page or the dialog behind each related entry, and behind each fix.
 */
import { describe, it, expect } from 'vitest'
import { itemLink, pageLinks } from '../securityLinks.js'
import en from '../i18n/en.js'
import fr from '../i18n/fr.js'

const to = (id, item, login) => itemLink(id, item, login)?.to ?? null

describe('itemLink', () => {
  it('opens the role of a redundant authorization', () => {
    expect(to('mixed-permissions', 'ADMIN api ALL .*')).toEqual({ path: '/system/role', query: { name: 'ADMIN' } })
    expect(to('mixed-permissions', 'Support L2 ui ALL ^/home api GET .*')).toEqual({ path: '/system/role', query: { name: 'Support L2' } })
    expect(to('mixed-permissions', 'unreadable')).toBeNull()
  })

  it('opens the user of a login', () => {
    for (const id of ['admins', 'mfa-admins']) expect(to(id, 'alice')).toEqual({ path: '/system/user', query: { login: 'alice' } })
  })

  it('opens the own tokens, else their owner', () => {
    for (const id of ['api-tokens', 'admin-api-tokens', 'api-token-secret', 'initial-token']) {
      expect(to(id, 'alice:ci', 'alice'), id).toEqual({ path: '/api/token', query: { q: 'ci' } })
      expect(to(id, 'bob:ci', 'alice'), id).toEqual({ path: '/system/user', query: { login: 'bob' } })
    }
    expect(to('initial-token', 'action=reset', 'alice')).toEqual({ path: '/system/configuration', query: { name: 'ligoj.initial.user.action' } })
  })

  it('opens the node, or the project of the subscription, of a parameter value', () => {
    for (const id of ['secured-values', 'weak-secrets', 'url-parameters']) {
      expect(to(id, 'service:scm:git:main service:scm:git:password'), id).toEqual({ path: '/system/node', query: { id: 'service:scm:git:main' } })
      expect(to(id, 'project/3/subscription/12 service:scm:git:password'), id).toEqual({ path: '/project/3', query: { subscription: '12' } })
      // An older API does not tell the project
      expect(to(id, 'subscription/12 service:scm:git:password'), id).toBeNull()
    }
    expect(to('weak-secrets', 'mail.smtp.password')).toEqual({ path: '/system/configuration', query: { name: 'mail.smtp.password' } })
  })

  it('opens the configuration behind an entry', () => {
    expect(to('secured-configuration', 'api.key')).toEqual({ path: '/system/configuration', query: { name: 'api.key' } })
    expect(to('plugin-repository', 'nexus.search.url')).toEqual({ path: '/system/configuration', query: { name: 'plugins.repository-manager.nexus.search.url' } })
    expect(to('hook-path', '^/.*')).toEqual({ path: '/system/configuration', query: { name: 'ligoj.hook.path' } })
    expect(to('file-path', '^/.*')).toEqual({ path: '/system/configuration', query: { name: 'ligoj.file.path' } })
  })

  it('finds the plugin', () => {
    for (const id of ['plugin-signatures', 'plugin-updates']) expect(to(id, 'plugin-qa')).toEqual({ path: '/system/plugin', query: { q: 'plugin-qa' } })
    // The tool of the parameter, as the key column of the page
    expect(to('secret-not-secured', 'service:scm:git:password')).toEqual({ path: '/system/plugin', query: { q: 'service:scm:git' } })
  })

  it('opens the actuator and the caches', () => {
    expect(to('debug-logging', 'org.apache.cxf')).toEqual({ path: '/system/information/actuator/loggers', query: { q: 'org.apache.cxf' } })
    expect(to('debug-logging', 'ui')).toBeNull()
    expect(to('actuator-values', 'env')).toEqual({ path: '/system/information/actuator/env' })
    expect(to('actuator-heapdump', 'heapdump')).toEqual({ path: '/system/information/actuator/heapdump' })
    expect(to('cache-network', 'ligoj:5701')).toEqual({ path: '/system/cache' })
  })

  it('leaves the entries without a page as text', () => {
    for (const [id, item] of [['session-cookie', 'secure'], ['container-root', 'api'], ['spring-profile', 'ui'], ['api-exposure', '*']]) expect(to(id, item), id).toBeNull()
  })
})

describe('pageLinks', () => {
  const paths = (id) => pageLinks(id).map((l) => [l.to.path, l.to.query?.name ?? l.to.query?.q])

  it('leads to what the fix names', () => {
    expect(paths('iam-provider')).toEqual([['/system/configuration', 'feature:iam:node:primary'], ['/system/node', undefined], ['/system/plugin', undefined]])
    expect(paths('user-role-admin')).toEqual([['/system/role', 'USER']])
    expect(paths('mixed-permissions')).toEqual([['/system/role', undefined]])
    expect(paths('mfa-admins')).toEqual([['/profile', undefined], ['/system/user', undefined]])
    expect(paths('run-as-duration')).toEqual([['/system/configuration', 'ligoj.run-as.browser.max-minutes']])
    expect(paths('plugin-repository')).toEqual([['/system/configuration', 'plugins.repository-manager']])
    // Settings of the containers: no page of Ligoj changes them
    expect(paths('login-mode')).toEqual([])
    expect(pageLinks('unknown-check')).toEqual([])
  })

  it('every link has an API gate, an icon and its messages', () => {
    const ids = [...new Set(Object.keys(en).filter((k) => k.startsWith('system.security.check.')).map((k) => k.slice(22)))]
    const links = [...ids.flatMap(pageLinks), itemLink('admins', 'a'), itemLink('mixed-permissions', 'A api ALL .*'), itemLink('plugin-updates', 'p'),
      itemLink('api-tokens', 'a:b', 'a'), itemLink('secured-values', 'project/1/subscription/2 p'), itemLink('secured-values', 'service:a:b:c p'),
      itemLink('debug-logging', 'org.a'), itemLink('actuator-values', 'env'), itemLink('cache-network', 'a:1')]
    for (const link of links) {
      expect(link.api, link.kind).toMatch(/^rest\//)
      expect(link.icon, link.kind).toMatch(/^mdi-/)
      for (const m of [en, fr]) expect(m[`system.security.open.${link.kind}`], link.kind).toBeTruthy()
    }
  })
})

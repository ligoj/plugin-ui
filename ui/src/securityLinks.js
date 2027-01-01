/**
 * In-app links to the resources of Ligoj, and the ones of the check dialog of the security score: from a related entry
 * to its page or its dialog, and from the "How to fix" section to what it names. The query parameters are read by the
 * views, see useDeepLink.js.
 */

/** By kind: the API behind the page, its icon, and its route for a name. `system.security.open.<kind>` is the label. */
const KINDS = {
  role: { api: 'rest/system/security/role/withAuth', icon: 'mdi-shield-account-outline', to: (name) => ({ path: '/system/role', query: { name } }) },
  roles: { api: 'rest/system/security/role/withAuth', icon: 'mdi-shield-account-outline', to: () => ({ path: '/system/role' }) },
  user: { api: 'rest/system/user/roles', icon: 'mdi-account', to: (login) => ({ path: '/system/user', query: { login } }) },
  users: { api: 'rest/system/user/roles', icon: 'mdi-account', to: () => ({ path: '/system/user' }) },
  configuration: { api: 'rest/system/configuration', icon: 'mdi-cog-outline', to: (name) => ({ path: '/system/configuration', query: { name } }) },
  configurations: { api: 'rest/system/configuration', icon: 'mdi-cog-outline', to: (q) => ({ path: '/system/configuration', ...(q && { query: { q } }) }) },
  node: { api: 'rest/node', icon: 'mdi-server-outline', to: (id) => ({ path: '/system/node', query: { id } }) },
  nodes: { api: 'rest/node', icon: 'mdi-server-outline', to: () => ({ path: '/system/node' }) },
  subscription: { api: 'rest/project', icon: 'mdi-link-variant', to: (subscription, project) => ({ path: `/project/${project}`, query: { subscription } }) },
  plugin: { api: 'rest/system/plugin', icon: 'mdi-puzzle-outline', to: (q) => ({ path: '/system/plugin', query: { q } }) },
  plugins: { api: 'rest/system/plugin', icon: 'mdi-puzzle-outline', to: () => ({ path: '/system/plugin' }) },
  token: { api: 'rest/api/token', icon: 'mdi-key-outline', to: (q) => ({ path: '/api/token', query: { q } }) },
  tokens: { api: 'rest/api/token', icon: 'mdi-key-outline', to: () => ({ path: '/api/token' }) },
  logger: { api: 'rest/system', icon: 'mdi-text-box-outline', to: (q) => ({ path: '/system/information/actuator/loggers', query: { q } }) },
  loggers: { api: 'rest/system', icon: 'mdi-text-box-outline', to: () => ({ path: '/system/information/actuator/loggers' }) },
  actuator: { api: 'rest/system', icon: 'mdi-pulse', to: (endpoint) => ({ path: `/system/information/actuator/${endpoint}` }) },
  caches: { api: 'rest/system/cache', icon: 'mdi-database-outline', to: () => ({ path: '/system/cache' }) },
  hooks: { api: 'rest/system/hook', icon: 'mdi-hook', to: () => ({ path: '/system/hook' }) },
  profile: { api: 'rest/session', icon: 'mdi-account-circle-outline', to: () => ({ path: '/profile' }) },
  check: { api: 'rest/system/security/score', icon: 'mdi-shield-check-outline', to: (check) => ({ path: '/system/information', query: { check } }) },
  score: { api: 'rest/system/security/score', icon: 'mdi-shield-check-outline', to: () => ({ path: '/system/information' }) },
  metric: { api: 'rest/system', icon: 'mdi-chart-line', to: (q) => ({ path: '/system/information/actuator/metrics', query: { q } }) },
  bench: { api: 'rest/system/bench', icon: 'mdi-speedometer', to: () => ({ path: '/system/bench' }) },
  projects: { api: 'rest/project', icon: 'mdi-folder-outline', to: () => ({ path: '/project' }) },
  // The pages of plugin-prov and plugin-id
  catalog: { api: 'rest/service/prov/catalog', icon: 'mdi-tag-multiple-outline', to: () => ({ path: '/prov/catalog' }) },
  identityUsers: { api: 'rest/service/id/user', icon: 'mdi-account-multiple-outline', to: () => ({ path: '/id/user' }) },
  identityGroups: { api: 'rest/service/id/group', icon: 'mdi-account-group-outline', to: () => ({ path: '/id/group' }) },
}

/**
 * Build a link. The caller checks that the user may open it: `auth.isAllowedApi(link.api)`.
 *
 * @param {string} kind The kind of resource.
 * @param {string} [name] Its name, its identifier, or a search, depending on the kind.
 * @param {string} [owner] The project of a subscription.
 * @returns {{kind: string, name: string, api: string, icon: string, to: object}} The link.
 */
export function link(kind, name = '', owner) {
  const { api, icon, to } = KINDS[kind]
  return { kind, name, api, icon, to: to(name, owner) }
}

/** `<login>:<token name>`: only the owner of a token manages it, the user page tells who to contact. */
function tokenLink(item, login) {
  const at = item.indexOf(':')
  return item.slice(0, at) === login ? link('token', item.slice(at + 1)) : link('user', item.slice(0, at))
}

/** `<node> <parameter>` or `project/<id>/subscription/<id> <parameter>`, else the name of a configuration entry. */
function valueLink(item) {
  const [owner, parameter] = item.split(' ')
  if (!parameter) return link('configuration', item)
  const [, project, subscription] = owner.match(/^project\/(\d+)\/subscription\/(\d+)$/) ?? []
  if (project) return link('subscription', subscription, project)
  // Without the project, as an older API tells it, there is no page to open
  return owner.startsWith('subscription/') ? null : link('node', owner)
}

/** `<role> <type> <method> <pattern>`. */
function authorizationLink(item) {
  const [, role] = item.match(/^(.+?) (?:api|ui) [A-Z]+ /) ?? []
  return role ? link('role', role) : null
}

/** The link of an entry, by check. */
const ITEMS = {
  admins: (item) => link('user', item),
  'mfa-admins': (item) => link('user', item),
  'api-tokens': tokenLink,
  'admin-api-tokens': tokenLink,
  'api-token-secret': tokenLink,
  'initial-token': (item, login) => (item === 'action=reset' ? link('configuration', 'ligoj.initial.user.action') : tokenLink(item, login)),
  'mixed-permissions': authorizationLink,
  'secured-values': valueLink,
  'weak-secrets': valueLink,
  'url-parameters': valueLink,
  // The tool holding the parameter: `service:scm:git` for `service:scm:git:password`
  'secret-not-secured': (item) => link('plugin', item.split(':').slice(0, 3).join(':')),
  'secured-configuration': (item) => link('configuration', item),
  'plugin-repository': (item) => link('configuration', `plugins.repository-manager.${item}`),
  'plugin-signatures': (item) => link('plugin', item),
  'plugin-updates': (item) => link('plugin', item),
  'hook-path': () => link('configuration', 'ligoj.hook.path'),
  'file-path': () => link('configuration', 'ligoj.file.path'),
  // The loggers of the UI are out of the actuator of the API
  'debug-logging': (item) => (item === 'ui' ? null : link('logger', item)),
  'actuator-values': (item) => link('actuator', item),
  'actuator-heapdump': (item) => link('actuator', item),
  'cache-network': () => link('caches'),
}

/** The pages named by the "How to fix" section, by check. A setting of the containers has none. */
const PAGES = {
  'mfa-admins': [link('profile'), link('users')],
  admins: [link('users'), link('roles')],
  'api-tokens': [link('tokens')],
  'admin-api-tokens': [link('tokens')],
  'initial-token': [link('tokens')],
  'api-token-secret': [link('tokens')],
  'user-role-admin': [link('role', 'USER')],
  'iam-provider': [link('configuration', 'feature:iam:node:primary'), link('nodes'), link('plugins')],
  'mixed-permissions': [link('roles')],
  'run-as-duration': [link('configuration', 'ligoj.run-as.browser.max-minutes')],
  'secured-values': [link('nodes')],
  'secret-not-secured': [link('plugins')],
  'weak-secrets': [link('nodes'), link('configurations')],
  'secured-configuration': [link('configurations')],
  'url-parameters': [link('nodes')],
  'actuator-values': [link('actuator', 'env'), link('actuator', 'configprops')],
  'debug-logging': [link('loggers')],
  'plugin-signatures': [link('plugins')],
  'signature-required': [link('plugins')],
  'plugin-updates': [link('plugins')],
  'plugin-repository': [link('configurations', 'plugins.repository-manager')],
  'hook-path': [link('configuration', 'ligoj.hook.path'), link('hooks')],
  'file-path': [link('configuration', 'ligoj.file.path')],
  'cache-network': [link('caches')],
}

/**
 * Return the in-app link of a related entry.
 *
 * @param {string} id The check code.
 * @param {string} item The entry, as the API tells it.
 * @param {string} [login] The login of the current user, whose tokens have a page.
 * @returns {{kind: string, name: string, api: string, icon: string, to: object}|null} The link, or null without a page.
 */
export function itemLink(id, item, login) {
  return ITEMS[id]?.(item, login) ?? null
}

/**
 * Return the in-app links of the "How to fix" section.
 *
 * @param {string} id The check code.
 * @returns {{kind: string, name: string, api: string, icon: string, to: object}[]} The links, empty without a page.
 */
export function pageLinks(id) {
  return PAGES[id] ?? []
}

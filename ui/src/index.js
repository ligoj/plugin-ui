// Load the sibling index.css at runtime. Vite's library build emits it as
// a separate file but does NOT add `import './index.css'` to the JS entry
// — so when the host dynamic-imports this bundle the stylesheet never
// loads and none of the scoped or global SFC styles apply. Injecting a
// <link rel="stylesheet"> resolved against import.meta.url keeps the
// approach path-agnostic (works under /ligoj/webjars/ui/vue/... in prod
// and under the dev proxy).
if (typeof document !== 'undefined') {
  const id = 'ligoj-plugin-ui-css'
  if (!document.getElementById(id)) {
    const link = document.createElement('link')
    link.id = id
    link.rel = 'stylesheet'
    // Carry over the `?v=<digest>` cache-busting query the host puts on the JS
    // bundle URL (see app-ui plugins/loader.js): relative URL resolution drops
    // the base query, so without this the stylesheet stays unversioned while
    // the JS rotates its digest on every plugin upgrade. The scoped-style
    // `data-v-*` ids then mismatch between a freshly-loaded JS bundle and a
    // cached index.css, silently breaking every SFC layout in this plugin.
    const cssUrl = new URL(/* @vite-ignore */ './index.css', import.meta.url)
    const selfQuery = new URL(import.meta.url).search
    if (selfQuery) cssUrl.search = selfQuery
    link.href = cssUrl.href
    document.head.appendChild(link)
  }
}

/*
 * Plugin "ui" — Ligoj shared UI (dashboard, project browser, system admin,
 * API docs, subscribe wizard). Ported from the legacy Cascade.js
 * implementation that still lives at `../src/main/resources/META-INF/resources/webjars/`.
 *
 * Contract consumed by the Ligoj Vue host:
 *   - id         : stable plugin identifier
 *   - label      : display name
 *   - component  : root Vue component (the plugin shell)
 *   - routes     : dynamic routes registered at install time
 *   - install    : called once at registration; receives ctx.router
 *   - feature    : action dispatcher over the plugin's service functions
 *   - service    : raw service module
 *   - meta       : presentation hints (icon, color)
 *
 * Authored as source — compiled to `/webjars/ui/vue/index.js` by Vite.
 * Shared host surface is imported from `@ligoj/host` (kept external so the
 * plugin and host share the same pinia / reactive instances).
 */
import { useDemoMode, useI18nStore, useAppStore } from '@ligoj/host'
import UiPlugin from './UiPlugin.vue'
import service from './service.js'

import enMessages from './i18n/en.js'
import frMessages from './i18n/fr.js'

// Dialogs moved from the host (#121): the route-less ones are mounted
// persistently via registerHeaderItem and self-bind to their store flags.
import BugReportDialog from './components/BugReportDialog.vue'
import DemoSavePreviewDialog from './components/DemoSavePreviewDialog.vue'
import DemoProjectListAction from './components/DemoProjectListAction.vue'
import { openSavePreview } from './demo/savePreview.js'

/** Demo endpoint of this plugin's backend (`DemoProjectResource`), target of the demo project dialog save — a sink, nothing is persisted. */
export const DEMO_PROJECT_API = 'rest/system/demo/project'
import LoginPromptDialog from './components/LoginPromptDialog.vue'
import PluginUpdatesIndicator from './components/PluginUpdatesIndicator.vue'

import HomeView from './views/HomeView.vue'
import AboutView from './views/AboutView.vue'
import ProjectListView from './views/ProjectListView.vue'
import ProjectDetailView from './views/ProjectDetailView.vue'
import ManualView from './views/ManualView.vue'

import SystemView from './views/SystemView.vue'
import SystemInfoView from './views/SystemInfoView.vue'
import SystemUserLogView from './views/SystemUserLogView.vue'
import ActuatorView from './views/ActuatorView.vue'
import SystemConfigurationView from './views/SystemConfigurationView.vue'
import SystemHookView from './views/SystemHookView.vue'
import SystemUserView from './views/SystemUserView.vue'
import SystemRoleView from './views/SystemRoleView.vue'
import SystemPluginView from './views/SystemPluginView.vue'
import SystemNodeView from './views/SystemNodeView.vue'
import SystemCacheView from './views/SystemCacheView.vue'
import SystemBenchView from './views/SystemBenchView.vue'
import SystemMetricsView from './views/SystemMetricsView.vue'
import SystemTaskView from './views/SystemTaskView.vue'

import ApiHomeView from './views/ApiHomeView.vue'
import ApiTokenView from './views/ApiTokenView.vue'
import DemoProjectExtension from './components/DemoProjectExtension.vue'
import DemoProjectAction from './components/DemoProjectAction.vue'
import DemoShowcaseView from './views/DemoShowcaseView.vue'

// SubscribeWizardView is imported by `ProjectDetailView` and
// `SystemNodeView` directly — it's a dialog component now, not a route.

const features = {
  sample: service.sample,
  // Demo contribution to the entity edit dialogs (host `editExtension` hook):
  // when the admin-level demo mode is on, the project dialog gains a
  // demonstration section. Reading the reactive flag inside the feature makes
  // the consuming dialogs update live when the mode is toggled.
  editExtension(ctx) {
    if (ctx.target !== 'project' || !useDemoMode().enabled.value) {
      return null
    }
    return {
      component: DemoProjectExtension,
      footer: DemoProjectAction,
      // The dialog's save goes to the plugin's own endpoint instead of the
      // standard project API: `DemoProjectResource` accepts a MORE complete
      // payload (the project fields plus `tags`). It is a sink: the payload
      // is logged and dropped, nothing is persisted (no project is created).
      apiPath: DEMO_PROJECT_API,
      // Showcase of the save interception. The payload received is the WHOLE
      // dialog form, including the keys the demo section wrote into it
      // (`demoTags`, the ride-along contract): there is no separate
      // "original" payload, so the preview splits it into the dialog's own
      // fields and the extension's inputs. The value returned is the request
      // body: here the typed tags are parsed into `tags`, a field only the
      // demo endpoint above knows (the standard project API would reject it
      // as an unknown property, 400 "Mapping"). `false` aborts the save.
      beforeSave(payload) {
        const tags = String(payload.demoTags ?? '').split(',').map((tag) => tag.trim()).filter(Boolean)
        const dialog = { ...payload }
        delete dialog.demoTags
        return openSavePreview({ dialog, extension: 'demoTags' in payload ? { demoTags: payload.demoTags } : {}, sent: { ...dialog, tags } })
      },
    }
  },
  // Demo contribution to the project list TOOLBAR (host `actionExtension`
  // hook, target 'project' — mounted by LjPageHeader after the built-in
  // actions). Same live gating on the demo flag as the dialog contribution.
  actionExtension(ctx) {
    if (ctx.target !== 'project' || !useDemoMode().enabled.value) {
      return null
    }
    return { action: DemoProjectListAction }
  },
  // Demo entry in the Administration menu (host `renderNav` hook, same shape
  // as plugin-prov's). Reading the reactive demo flag makes the sidebar
  // add/remove the entry live when the mode is toggled from ProfileView.
  renderNav() {
    if (!useDemoMode().enabled.value) {
      return null
    }
    const { t } = useI18nStore()
    return {
      menu: 'nav.system',
      children: [
        { id: 'demo-showcase', label: t('demo.showcase'), icon: 'mdi-flask-outline', route: '/system/demo', divider: t('demo.navDivider') },
      ],
    }
  },
}

// Canonical route scheme — matches the host shell's sidebar nav
// (App.vue): dashboard at `/`, projects at `/project`, system/api as below.
// Legacy `/home/*` paths are kept as `alias` so existing bookmarks / emails
// still resolve to the same component.
const routes = [
  { path: '/', name: 'ui-home', component: HomeView, alias: ['/home'] },
  // Demo showcase (Administration menu entry contributed while demo mode is on)
  { path: '/system/demo', name: 'ui-demo-showcase', component: DemoShowcaseView },
  // About page — moved here from the host shell (#121).
  { path: '/about', name: 'about', component: AboutView },
  { path: '/home/manual', name: 'ui-manual', component: ManualView },
  { path: '/project', name: 'ui-project-list', component: ProjectListView, alias: ['/home/project'] },
  { path: '/project/:id', name: 'ui-project-detail', component: ProjectDetailView, alias: ['/home/project/:id'] },

  // `/system` has no landing page in the nav (children only); keep the
  // legacy SystemView reachable at `/system` so the path isn't a dead end.
  { path: '/system', name: 'ui-system', component: SystemView },
  { path: '/system/information', name: 'ui-system-information', component: SystemInfoView },
  { path: '/system/information/user-logs', name: 'ui-system-user-logs', component: SystemUserLogView },
  // Actuator browser, nested under Information; one route per endpoint, default `info`.
  { path: '/system/information/actuator', redirect: '/system/information/actuator/info' },
  { path: '/system/information/actuator/:endpoint', name: 'ui-system-actuator', component: ActuatorView },
  // Back-compat redirects for the previous flat paths.
  { path: '/system/actuator', redirect: '/system/information/actuator/info' },
  { path: '/system/logs', redirect: '/system/information/actuator/logfile' },
  { path: '/system/configuration', name: 'ui-system-configuration', component: SystemConfigurationView },
  { path: '/system/hook', name: 'ui-system-hook', component: SystemHookView },
  { path: '/system/user', name: 'ui-system-user', component: SystemUserView },
  { path: '/system/role', name: 'ui-system-role', component: SystemRoleView },
  { path: '/system/plugin', name: 'ui-system-plugin', component: SystemPluginView },
  { path: '/system/node', name: 'ui-system-node', component: SystemNodeView },
  { path: '/system/cache', name: 'ui-system-cache', component: SystemCacheView },
  { path: '/system/bench', name: 'ui-system-bench', component: SystemBenchView },
  { path: '/system/metrics', name: 'ui-system-metrics', component: SystemMetricsView },
  { path: '/system/task', name: 'ui-system-task', component: SystemTaskView },

  { path: '/api', name: 'ui-api', component: ApiHomeView },
  { path: '/api/token', name: 'ui-api-token', component: ApiTokenView },

  // SubscribeWizardView / ProjectEditDialog / NodeEditDialog / AuditDialog
  // are not routed pages — they're dialog components mounted by
  // ProjectDetailView (subscribe), SystemNodeView (edit/create node), and
  // ProjectListView/ProjectDetailView (edit + audit). They read their target
  // from props, not the route.
]

export default {
  id: 'ui',
  label: 'UI',
  component: UiPlugin,
  routes,
  install({ router }) {
    // Ship our translations alongside the plugin code: merging both
    // locales into the i18n store means the host's en.js / fr.js stay
    // free of plugin-ui-specific keys.
    const i18n = useI18nStore()
    i18n.merge(enMessages, 'en')
    i18n.merge(frMessages, 'fr')
    for (const route of routes) {
      router.addRoute(route)
    }
    // Mount the global, route-less dialogs persistently in the host shell.
    // They are v-dialogs (teleported to <body>) that self-bind to their store
    // flags — app.bugDialogOpen (footer / build card / About) and
    // auth.authPromptOpen (401 re-auth) — so 'ui' being always loaded
    // (REQUIRED_PLUGINS) keeps them available app-wide.
    const app = useAppStore()
    app.registerHeaderItem(BugReportDialog)
    // Demo-mode save preview (editExtension.beforeSave showcase); inert outside demo mode
    app.registerHeaderItem(DemoSavePreviewDialog)
    app.registerHeaderItem(LoginPromptDialog)
    // App-bar picto for administrators when plug-in updates are available (last scheduled/manual check)
    app.registerNavbarItem?.(PluginUpdatesIndicator)
  },
  feature(action, ...args) {
    const fn = features[action]
    if (!fn) throw new Error(`Plugin "ui" has no feature "${action}"`)
    return fn(...args)
  },
  service,
  meta: { icon: 'mdi-view-dashboard', color: 'indigo-darken-2' },
}

export { service }
export * from './useUiHelpers.js'

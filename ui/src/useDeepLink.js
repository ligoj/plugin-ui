/*
 * Deep links of the views: a query parameter of the route opens the dialog of an entity, such as
 * `#/system/role?name=ADMIN`, or fills the search of a list, such as `#/system/plugin?q=git`.
 */
import { inject, watch } from 'vue'
import { routerKey } from 'vue-router'

/** The value of a query parameter while the route is still the one of the view, else an empty text. */
function parameter(router, name) {
  const path = router?.currentRoute.value.path
  return () => {
    const route = router?.currentRoute.value
    return route && route.path === path ? String(route.query[name] ?? '') : ''
  }
}

/**
 * Open the dialog of the entity named by a query parameter: once the view is loaded, then each time the URL changes.
 * Closing the dialog removes the parameter, so the same link opens it again and a page refresh does not.
 *
 * @param {string} name The query parameter.
 * @param {import('vue').Ref<boolean>} dialog The model of the dialog.
 * @param {(value: string) => void} open Opens the dialog of this entity, or does nothing when there is none.
 * @returns {{ready: () => void, value: () => string}} `ready` is to call after each load: only the first one opens the
 *   dialog. `value` is the current parameter, for a view searching it on the server.
 */
export function useDialogLink(name, dialog, open) {
  const router = inject(routerKey, null)
  const value = parameter(router, name)
  let loaded = false
  const follow = () => { if (loaded && value()) open(value()) }
  watch(value, follow)
  watch(dialog, (shown) => {
    if (shown || !value()) return
    const query = { ...router.currentRoute.value.query }
    delete query[name]
    router.replace({ query })
  })
  return {
    value,
    ready() {
      if (loaded) return
      loaded = true
      follow()
    },
  }
}

/**
 * Fill the search of a list from the `q` query parameter, now and each time the URL changes.
 *
 * @param {import('vue').Ref<string>} query The model of the search.
 */
export function useSearchLink(query) {
  const value = parameter(inject(routerKey, null), 'q')
  watch(value, (q) => { if (q) query.value = q }, { immediate: true })
}

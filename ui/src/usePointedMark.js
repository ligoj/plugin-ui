/*
 * A row of marks, one per period, detailed by the pointer or by the keyboard: the row tells its parent which mark to
 * detail. Used by the history of a node and by the outages of all the nodes.
 */
import { computed, ref } from 'vue'

/**
 * @param {import('vue').Ref<HTMLElement>} row The element whose children are the marks.
 * @param {() => number} count The number of marks: it may change.
 * @param {(event: 'point'|'leave', detail?: {index: number, mark: HTMLElement}) => void} emit Tells the parent.
 */
export function usePointedMark(row, count, emit) {
  const last = computed(() => count() - 1)
  const pointed = ref(null)
  /** The mark to detail: the last one at first. */
  const index = computed(() => Math.min(pointed.value ?? last.value, last.value))
  const shown = ref(false)

  function point(i) {
    pointed.value = Math.max(0, Math.min(last.value, i))
    shown.value = true
    emit('point', { index: index.value, mark: row.value.children[index.value] })
  }
  function follow(event) {
    const { left, width } = row.value.getBoundingClientRect()
    point(Math.floor(((event.clientX - left) / width) * count()))
  }
  function leave() {
    shown.value = false
    emit('leave')
  }
  function move(event) {
    const target = { ArrowLeft: index.value - 1, ArrowRight: index.value + 1, Home: 0, End: last.value }[event.key]
    if (target === undefined) return
    event.preventDefault()
    point(target)
  }
  return { index, last, shown, point, follow, leave, move }
}

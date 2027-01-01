/*
 * Animations driven by JavaScript: only when the user did not ask for less motion. The CSS ones have their own media query.
 */

/** Whether the user accepts animations. Not where this is unknown. */
export const isAnimated = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: no-preference)').matches

/** Bring an element to the top of the page, and give it the keyboard focus. */
export function reveal(element) {
  element.scrollIntoView({ behavior: isAnimated() ? 'smooth' : 'auto', block: 'start' })
  element.focus({ preventScroll: true })
}

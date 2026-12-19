import { prefersReducedMotion } from 'svelte/motion'
import { slide } from 'svelte/transition'

/** Opens or closes an element's height. Instant for people who ask their system for less motion. */
export const unfold = (node: Element) => slide(node, { duration: prefersReducedMotion.current ? 0 : 180 })

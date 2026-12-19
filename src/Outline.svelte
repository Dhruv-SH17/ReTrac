<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion'
  import { unfold } from './lib/motion'
  import type { Branch } from './lib/tree'

  type Props = { entries: { branch: Branch; color: string | null }[]; onjump: () => void }
  let { entries, onjump }: Props = $props()

  function jump(id: string) {
    const head = document.querySelector<HTMLElement>(`section[data-branch="${id}"] > .branch-head`)
    if (!head) return
    const still = prefersReducedMotion.current
    head.querySelector('button')?.focus({ preventScroll: true })
    head.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start', inline: 'nearest' })
    // Shows which one was picked when it's already in view, or too near the end to reach the top.
    if (!still) head.querySelector('h2')?.animate({ opacity: [1, 0.25, 1] }, { duration: 500, delay: 350 })
    onjump()
  }
</script>

<nav class="outline" aria-label="Branches" transition:unfold>
  <ul>
    {#each entries as { branch, color } (branch.id)}
      <li style:--accent={color}><button onclick={() => jump(branch.id)}>{branch.title}</button></li>
    {/each}
  </ul>
</nav>

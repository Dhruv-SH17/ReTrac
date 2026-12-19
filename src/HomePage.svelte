<script lang="ts">
  import { createRoadmap, listRoadmaps } from './lib/api'
  import { follow, go } from './lib/router.svelte'
  import type { RoadmapSummary } from './lib/tree'

  let { onsignout }: { onsignout: () => void } = $props()
  let roadmaps = $state<RoadmapSummary[] | null>(null)
  let title = $state('')
  let error = $state('')
  let busy = $state(false)
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : String(e))

  listRoadmaps().then((r) => (roadmaps = r), fail)

  async function create(event: SubmitEvent) {
    event.preventDefault()
    if (!title.trim() || busy) return
    busy = true
    try {
      go(`/r/${(await createRoadmap(title.trim())).id}`)
    } catch (e) {
      fail(e)
    }
    busy = false
  }
</script>

<header class="bar"><strong>ReTrac</strong><button onclick={onsignout}>Sign out</button></header>
<main class="home">
  <h1>Your roadmaps</h1>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if roadmaps}
    <ul>
      {#each roadmaps as r (r.id)}
        <li>
          <a href="/r/{r.id}" onclick={follow}><span>{r.title}</span><span class="muted">{r.done} of {r.total} done</span></a>
        </li>
      {:else}
        <li class="muted">No roadmaps yet. Name your first one below.</li>
      {/each}
    </ul>
  {:else if !error}
    <p class="muted">Loading…</p>
  {/if}
  <form class="add" onsubmit={create}>
    <input bind:value={title} maxlength="200" placeholder="New roadmap" aria-label="New roadmap title" />
    <button disabled={!title.trim() || busy}>Create</button>
  </form>
</main>

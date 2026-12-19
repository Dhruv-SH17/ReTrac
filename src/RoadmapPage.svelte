<script lang="ts">
  import { untrack } from 'svelte'
  import { Board } from './lib/board.svelte'
  import { deleteRoadmap } from './lib/api'
  import { follow, go } from './lib/router.svelte'
  import BranchView from './BranchView.svelte'
  import DetailsForm from './DetailsForm.svelte'
  import Modal from './Modal.svelte'
  import Outline from './Outline.svelte'
  import Picture from './Picture.svelte'

  let { id }: { id: string } = $props()
  const board = new Board()
  let editRoadmap = $state(false)
  let confirmDelete = $state(false)
  untrack(() => board.load(id))

  // Open on the main path, which sits in the middle of a wide roadmap.
  function centre(canvas: HTMLElement) {
    let overflow = 0
    let left = 0 // kept here because the browser rounds scrollLeft, which would add up
    // Runs once at the start, then keeps the same spot in the middle when the space changes.
    const observer = new ResizeObserver(() => {
      const now = canvas.scrollWidth - canvas.clientWidth
      if (Math.abs(canvas.scrollLeft - left) > 1) left = canvas.scrollLeft // the user scrolled
      left = Math.min(Math.max(left + (now - overflow) / 2, 0), now)
      canvas.scrollLeft = left
      overflow = now
    })
    observer.observe(canvas)
    return { destroy: () => observer.disconnect() }
  }

  // The list of branches off the main path. On phones it covers the roadmap, so it starts closed.
  const OUTLINE_KEY = 'retrac:outline'
  const isPhone = () => matchMedia('(max-width: 760px)').matches
  let outlineOpen = $state(!isPhone() && readOutline() !== 'closed')
  const outline = $derived(
    board.main
      ? board.itemsOf(board.main.id).flatMap((item) =>
          board.branchesOf(item.id).map((branch) => ({ branch, color: branch.color ?? item.color })),
        )
      : [],
  )
  function readOutline() {
    try {
      return localStorage.getItem(OUTLINE_KEY)
    } catch {
      return null
    }
  }
  function toggleOutline() {
    outlineOpen = !outlineOpen
    if (isPhone()) return
    try {
      localStorage.setItem(OUTLINE_KEY, outlineOpen ? 'open' : 'closed')
    } catch {
      // Storage can be blocked; the list still opens and closes.
    }
  }
  function remove() {
    confirmDelete = false
    board.run(async () => {
      await deleteRoadmap(id)
      go('/')
    })
  }
</script>

<header class="bar">
  <div class="controls">
    <a href="/" onclick={follow}>← Roadmaps</a>
    {#if outline.length}
      <button class="outline-toggle" title="Branches" aria-label="List of branches" aria-expanded={outlineOpen} onclick={toggleOutline}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M5 8h9M5 12h9" /></svg>
      </button>
    {/if}
  </div>
  {#if board.roadmap}
    <div class="controls">
      <label class="switch"><input type="checkbox" role="switch" bind:checked={board.editing} /> Edit mode</label>
      <!-- Keeps its space when hidden, so it never appears under a pointer that just clicked the switch. -->
      <button class="danger" class:hidden={!board.editing} aria-label="Delete roadmap" onclick={() => (confirmDelete = true)}>DELETE</button>
    </div>
  {/if}
</header>

{#if board.error}<p class="error" role="alert">{board.error}</p>{/if}

{#if board.roadmap && board.main}
  {#if outlineOpen && outline.length}<Outline entries={outline} onjump={() => isPhone() && (outlineOpen = false)} />{/if}
  <div class="page" class:outlined={outlineOpen && outline.length}>
    <div class="heading">
      <h1>{board.roadmap.title}</h1>
      {#if board.roadmap.description}<p>{board.roadmap.description}</p>{/if}
      <p class="muted">{board.done} of {board.items.length} done</p>
      {#if board.editing}
        <div class="tools">
          <button onclick={() => (editRoadmap = true)}>Edit</button>
        </div>
      {/if}
    </div>
    <main class="canvas" use:centre><BranchView {board} branch={board.main} side="main" /></main>
  </div>
{:else if board.loading}
  <p class="notice">Loading…</p>
{:else if !board.error}
  <p class="notice">This roadmap doesn't exist, or it isn't yours.</p>
{/if}

{#if board.editItem}
  <DetailsForm {board} kind="item" target={board.editItem} onclose={() => (board.editItem = null)} />
{/if}
{#if board.editBranch}
  <DetailsForm {board} kind="branch" target={board.editBranch} onclose={() => (board.editBranch = null)} />
{/if}
{#if editRoadmap && board.roadmap}
  <DetailsForm {board} kind="roadmap" target={board.roadmap} onclose={() => (editRoadmap = false)} />
{/if}
{#if confirmDelete && board.roadmap}
  <Modal label="Delete roadmap" onclose={() => (confirmDelete = false)}>
    <div class="confirm">
      <h2>Delete "{board.roadmap.title}"?</h2>
      <p class="muted">This removes all of its items, branches and images. It can't be undone.</p>
      <div class="actions">
        <button onclick={() => (confirmDelete = false)}>Cancel</button>
        <button class="danger" onclick={remove}>DELETE</button>
      </div>
    </div>
  </Modal>
{/if}
{#if board.viewing}
  <Modal label="Image" wide onclose={() => (board.viewing = null)}>
    <Picture path={board.viewing} />
    <form method="dialog" class="actions"><button>Close</button></form>
  </Modal>
{/if}

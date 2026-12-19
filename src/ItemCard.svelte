<script lang="ts">
  import type { Board } from './lib/board.svelte'
  import { isOverdue, type Item } from './lib/tree'
  import { startDrag } from './lib/drag'
  import { unfold } from './lib/motion'
  import Picture from './Picture.svelte'

  let { board, item }: { board: Board; item: Item } = $props()
  let open = $state(false)
  const overdue = $derived(isOverdue(item))
  const hasMore = $derived(Boolean(item.description || item.images.length))
  const date = $derived(
    item.due_date &&
      new Date(`${item.due_date}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
  )

  function nudge(event: KeyboardEvent) {
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (!step) return
    event.preventDefault()
    board.move(item.id, item.branch_id, board.itemsOf(item.branch_id).findIndex((i) => i.id === item.id) + step)
  }
  function remove() {
    if (confirm(`Delete "${item.title}" and any branches under it?`)) board.removeItem(item)
  }
</script>

<article
  class="card"
  class:done={item.done}
  class:overdue
  class:lifted={board.dragging === item.id}
  data-item={item.id}
  data-branch={item.branch_id}
>
  <div class="line">
    {#if board.editing}
      <button
        class="handle"
        aria-label="Move {item.title}. Drag, or use the up and down arrow keys"
        onpointerdown={(e) => startDrag(e, board, item.id)}
        onkeydown={nudge}>⠿</button
      >
    {/if}
    <input type="checkbox" checked={item.done} onchange={() => board.toggle(item)} aria-label="Done: {item.title}" />
    {#if hasMore}
      <button class="title" aria-expanded={open} onclick={() => (open = !open)}>
        <span>{item.title}</span><span class="chevron" class:open aria-hidden="true">›</span>
      </button>
    {:else}
      <span class="title">{item.title}</span>
    {/if}
  </div>
  {#if date}<p class="date">{overdue ? 'Overdue · ' : ''}{date}</p>{/if}
  {#if open && hasMore}
    <div class="more" transition:unfold>
      {#if item.description}<p>{item.description}</p>{/if}
      {#each item.images as path (path)}
        <button class="picture" aria-label="View image full size" onclick={() => (board.viewing = path)}>
          <Picture {path} />
        </button>
      {/each}
    </div>
  {/if}
  {#if board.editing}
    <div class="tools">
      <button onclick={() => (board.editItem = item)}>Edit</button>
      <button onclick={() => board.addBranch(item.id)}>Add branch</button>
      <button onclick={remove}>Delete</button>
    </div>
  {/if}
</article>

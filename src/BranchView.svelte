<script lang="ts">
  import type { Board } from './lib/board.svelte'
  import { isOverdue, type Branch, type Item } from './lib/tree'
  import ItemCard from './ItemCard.svelte'
  import BranchView from './BranchView.svelte'

  let { board, branch, side }: { board: Board; branch: Branch; side: 'main' | 'left' | 'right' } = $props()
  let title = $state('')
  const items = $derived(board.itemsOf(branch.id))
  const collapsed = $derived(side !== 'main' && board.collapsed.includes(branch.id))
  const hidden = $derived(collapsed ? board.itemsUnder(branch.id) : [])
  const hiddenOverdue = $derived(hidden.filter(isOverdue).length)

  // Branches off the main path alternate sides; deeper ones keep going outwards.
  const sides = $derived.by(() => {
    const result: Record<string, 'left' | 'right'> = {}
    let next: 'left' | 'right' = 'right'
    for (const item of items) {
      for (const b of board.branchesOf(item.id)) {
        result[b.id] = side === 'main' ? next : side
        next = next === 'right' ? 'left' : 'right'
      }
    }
    return result
  })

  // Where the drop marker goes: before one of these items, or at the end.
  const others = $derived(items.filter((i) => i.id !== board.dragging))
  const dropIndex = $derived(board.drop?.branchId === branch.id ? board.drop.index : -1)

  async function add(event: SubmitEvent) {
    event.preventDefault()
    const value = title.trim()
    if (!value) return
    title = ''
    if (!(await board.addItem(branch.id, value))) title = value
  }
  function remove() {
    if (confirm(`Delete the branch "${branch.title}" and everything in it?`)) board.removeBranch(branch)
  }
</script>

{#snippet children(item: Item, where: 'left' | 'right')}
  <div class="side {where}">
    {#each board.branchesOf(item.id).filter((b) => sides[b.id] === where) as child (child.id)}
      <div class="offshoot"><BranchView {board} branch={child} side={where} /></div>
    {/each}
  </div>
{/snippet}

<section class="branch {side}" data-branch={branch.id} aria-label={branch.title || 'Main path'}>
  {#if side !== 'main'}
    <header class="branch-head" class:collapsed>
      <h2>
        <button aria-expanded={!collapsed} onclick={() => board.toggleBranch(branch.id)}>
          <span>{branch.title}</span><span class="chevron" class:open={!collapsed} aria-hidden="true">›</span>
        </button>
      </h2>
      {#if branch.description}<p>{branch.description}</p>{/if}
      {#if collapsed}
        <p>
          {hidden.filter((i) => i.done).length} of {hidden.length} done{#if hiddenOverdue}<span class="late"> · {hiddenOverdue} overdue</span>{/if}
        </p>
      {/if}
      {#if board.editing}
        <div class="tools">
          <button onclick={() => (board.editBranch = branch)}>Edit</button>
          <button onclick={remove}>Delete</button>
        </div>
      {/if}
    </header>
  {/if}
  {#each collapsed ? [] : items as item, i (item.id)}
    <div class="row" class:linked={board.editing || i < items.length - 1}>
      {#if side !== 'right'}{@render children(item, 'left')}{/if}
      <div class="cell">
        {#if dropIndex >= 0 && others[dropIndex]?.id === item.id}<div class="drop"></div>{/if}
        <ItemCard {board} {item} />
      </div>
      {#if side !== 'left'}{@render children(item, 'right')}{/if}
    </div>
  {/each}
  {#if dropIndex >= 0 && dropIndex === others.length}<div class="drop end"></div>{/if}
  {#if collapsed}
    <!-- Contents are hidden until the heading is clicked again. -->
  {:else if board.editing}
    <form class="add" onsubmit={add}>
      <input bind:value={title} maxlength="200" placeholder="Add an item" aria-label="New item title" />
      <button disabled={!title.trim()}>Add</button>
    </form>
  {:else if !items.length}
    <p class="empty">Nothing here yet. Turn on edit mode to add items.</p>
  {/if}
</section>

<script lang="ts">
  import { untrack } from 'svelte'
  import type { Board } from './lib/board.svelte'
  import type { Branch, Item, Roadmap } from './lib/tree'
  import { deleteImages, uploadImage } from './lib/api'
  import { compress } from './lib/image'
  import ColorPicker from './ColorPicker.svelte'
  import Modal from './Modal.svelte'
  import Picture from './Picture.svelte'

  const MAX_IMAGES = 20 // also enforced by the database
  type Props = { board: Board; kind: 'item' | 'branch' | 'roadmap'; target: Item | Branch | Roadmap; onclose: () => void }
  let { board, kind, target, onclose }: Props = $props()

  // The form edits a copy, so closing without saving changes nothing.
  const start = untrack(() => ({ ...target }))
  const item = untrack(() => (kind === 'item' ? (start as Item) : null))
  const original = item ? [...item.images] : []
  let title = $state(start.title)
  let description = $state(start.description)
  let due = $state(item?.due_date ?? '')
  let color = $state(untrack(() => (kind === 'roadmap' ? null : (start as Item | Branch).color)))
  let images = $state([...original])
  let busy = $state('')
  let problem = $state('')
  const uploaded: string[] = []
  let saving = false
  let closed = false

  async function pick(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const files = [...(input.files ?? [])]
    input.value = ''
    if (images.length + files.length > MAX_IMAGES) {
      problem = `An item can have up to ${MAX_IMAGES} images.`
      return
    }
    busy = 'Uploading…'
    problem = ''
    try {
      for (const file of files) {
        const path = await uploadImage(board.roadmap!.id, await compress(file))
        if (closed) {
          await deleteImages([path])
          return
        }
        uploaded.push(path)
        images.push(path)
      }
    } catch (e) {
      problem = e instanceof Error ? e.message : String(e)
    }
    busy = ''
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    if (!title.trim() || busy) return
    busy = 'Saving…'
    saving = true
    const changes = { title: title.trim(), description: description.trim() }
    const kept = $state.snapshot(images)
    const ok = item
      ? await board.saveItem(start.id, { ...changes, color, due_date: due || null, images: kept })
      : kind === 'branch'
        ? await board.saveBranch(start.id, { ...changes, color })
        : await board.saveRoadmap(changes)
    busy = ''
    saving = false
    if (!ok) {
      problem = board.error
      return
    }
    deleteImages([...original, ...uploaded].filter((p) => !kept.includes(p)))
    if (!closed) onclose()
  }
  function close() {
    if (closed) return
    closed = true
    if (!saving) deleteImages(uploaded)
    onclose()
  }
</script>

<Modal label="Edit {kind}" onclose={close}>
  <form class="details" onsubmit={save}>
    <label>Title <input bind:value={title} maxlength="200" required /></label>
    <label>Description <textarea bind:value={description} maxlength="10000" rows="5"></textarea></label>
    {#if kind !== 'roadmap'}
      <div class="field">Color <ColorPicker bind:color /></div>
    {/if}
    {#if item}
      <label>Target date <input type="date" bind:value={due} /></label>
      <div class="images">
        {#each images as path (path)}
          <div class="thumb">
            <Picture {path} />
            <button type="button" onclick={() => (images = images.filter((p) => p !== path))}>Remove</button>
          </div>
        {/each}
      </div>
      <label>Add images <input type="file" accept="image/*" multiple onchange={pick} disabled={Boolean(busy)} /></label>
    {/if}
    {#if problem}<p class="error" role="alert">{problem}</p>{/if}
    <div class="actions">
      <span class="muted" role="status">{busy}</span>
      <button type="button" onclick={close}>Cancel</button>
      <button class="primary" disabled={Boolean(busy) || !title.trim()}>Save</button>
    </div>
  </form>
</Modal>

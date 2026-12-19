import * as api from './api'
import { branchIdsUnder, branchIdsUnderItem, imagesUnder, type Branch, type Item, type Roadmap } from './tree'

const collapsedKey = (roadmapId: string) => `retrac:collapsed:${roadmapId}`
function readCollapsed(roadmapId: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(collapsedKey(roadmapId)) ?? '[]')
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

/** State of the open roadmap. */
export class Board {
  roadmap = $state<Roadmap | null>(null)
  branches = $state<Branch[]>([])
  items = $state<Item[]>([])
  loading = $state(true)
  editing = $state(false)
  error = $state('')
  dragging = $state<string | null>(null)
  drop = $state<{ branchId: string; index: number } | null>(null)
  editItem = $state<Item | null>(null)
  editBranch = $state<Branch | null>(null)
  viewing = $state<string | null>(null)
  /** Ids of collapsed branches, remembered on this device. */
  collapsed = $state<string[]>([])

  main = $derived(this.branches.find((b) => !b.parent_item_id))
  done = $derived(this.items.filter((i) => i.done).length)

  /** Runs a change; on failure shows the error and reloads what is really saved. */
  async run(action: () => Promise<void>) {
    this.error = ''
    try {
      await action()
      return true
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      if (this.roadmap) await this.load(this.roadmap.id)
      this.error = message
      return false
    }
  }

  async load(id: string) {
    try {
      const data = await api.loadRoadmap(id)
      this.roadmap = data.roadmap
      this.branches = data.branches
      this.items = data.items
      this.collapsed = readCollapsed(id).filter((b) => data.branches.some((branch) => branch.id === b))
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e)
    }
    this.loading = false
  }

  itemsOf(branchId: string) {
    return this.items.filter((i) => i.branch_id === branchId).sort((a, b) => a.position - b.position)
  }
  branchesOf(itemId: string) {
    return this.branches.filter((b) => b.parent_item_id === itemId)
  }

  toggleBranch(branchId: string) {
    this.collapsed = this.collapsed.includes(branchId)
      ? this.collapsed.filter((id) => id !== branchId)
      : [...this.collapsed, branchId]
    try {
      localStorage.setItem(collapsedKey(this.roadmap!.id), JSON.stringify(this.collapsed))
    } catch {
      // Storage can be full or blocked; collapsing still works until the page is closed.
    }
  }
  /** Every item in a branch, including those in branches below it. */
  itemsUnder(branchId: string) {
    const ids = branchIdsUnder([branchId], this.branches, this.items)
    return this.items.filter((i) => ids.has(i.branch_id))
  }

  /** Lets a newly picked color show through everything below it. The database does the same on save. */
  private clearColors(branchIds: Set<string>) {
    for (const b of this.branches) if (branchIds.has(b.id)) b.color = null
    for (const i of this.items) if (branchIds.has(i.branch_id)) i.color = null
  }

  toggle(item: Item) {
    return this.run(async () => {
      item.done = !item.done
      await api.updateItem(item.id, { done: item.done })
    })
  }
  addItem(branchId: string, title: string, color: string | null) {
    return this.run(async () => {
      this.items.push(await api.createItem(this.roadmap!.id, branchId, title, color))
    })
  }
  saveItem(id: string, changes: Partial<Item>) {
    return this.run(async () => {
      await api.updateItem(id, changes)
      const item = this.items.find((i) => i.id === id)
      if (!item) return
      if (changes.color && changes.color !== item.color) this.clearColors(branchIdsUnderItem(id, this.branches, this.items))
      Object.assign(item, changes)
    })
  }
  removeItem(item: Item) {
    return this.run(async () => {
      const images = imagesUnder(item.id, this.branches, this.items)
      const gone = branchIdsUnderItem(item.id, this.branches, this.items)
      await api.deleteItem(item.id)
      this.items = this.items.filter((i) => i.id !== item.id && !gone.has(i.branch_id))
      this.branches = this.branches.filter((b) => !gone.has(b.id))
      await api.deleteImages(images)
    })
  }
  addBranch(itemId: string) {
    return this.run(async () => {
      this.branches.push(await api.createBranch(this.roadmap!.id, itemId, 'New branch'))
      this.editBranch = this.branches[this.branches.length - 1]
    })
  }
  saveBranch(id: string, changes: Partial<Branch>) {
    return this.run(async () => {
      await api.updateBranch(id, changes)
      const branch = this.branches.find((b) => b.id === id)
      if (!branch) return
      if (changes.color && changes.color !== branch.color) this.clearColors(branchIdsUnder([id], this.branches, this.items))
      Object.assign(branch, changes)
    })
  }
  removeBranch(branch: Branch) {
    return this.run(async () => {
      const gone = branchIdsUnder([branch.id], this.branches, this.items)
      const images = this.items.filter((i) => gone.has(i.branch_id)).flatMap((i) => i.images)
      await api.deleteBranch(branch.id)
      this.items = this.items.filter((i) => !gone.has(i.branch_id))
      this.branches = this.branches.filter((b) => !gone.has(b.id))
      await api.deleteImages(images)
    })
  }
  saveRoadmap(changes: Partial<Roadmap>) {
    return this.run(async () => {
      await api.updateRoadmap(this.roadmap!.id, changes)
      Object.assign(this.roadmap!, changes)
    })
  }

  canDrop(itemId: string, branchId: string) {
    return !branchIdsUnderItem(itemId, this.branches, this.items).has(branchId)
  }
  /** `index` counts the branch's items without the moved one. */
  async move(itemId: string, branchId: string, index: number) {
    const item = this.items.find((i) => i.id === itemId)
    if (!item || !this.canDrop(itemId, branchId)) return
    const current = this.itemsOf(branchId)
    const siblings = current.filter((i) => i.id !== itemId)
    if (index < 0 || index > siblings.length || current[index]?.id === itemId) return
    await this.run(async () => {
      siblings.splice(index, 0, item)
      item.branch_id = branchId
      siblings.forEach((s, i) => (s.position = i))
      await api.moveItem(itemId, branchId, index)
    })
  }
}

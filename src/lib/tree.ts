export type Roadmap = { id: string; title: string; description: string }
export type RoadmapSummary = Roadmap & { total: number; done: number }
export type Branch = {
  id: string
  roadmap_id: string
  parent_item_id: string | null
  title: string
  description: string
  color: string | null // null means it takes the color of whatever it hangs off
}
export type Item = {
  id: string
  roadmap_id: string
  branch_id: string
  title: string
  description: string
  due_date: string | null
  done: boolean
  images: string[]
  color: string | null // as for branches
  position: number
}

/** Nested view of a roadmap, as given to Claude. */
export function buildTree(branches: Branch[], items: Item[]) {
  const build = (branch: Branch): object => ({
    branch_id: branch.id,
    title: branch.title,
    description: branch.description,
    items: items
      .filter((i) => i.branch_id === branch.id)
      .map((i) => ({
        item_id: i.id,
        title: i.title,
        description: i.description,
        due_date: i.due_date,
        done: i.done,
        image_count: i.images.length,
        branches: branches.filter((b) => b.parent_item_id === i.id).map(build),
      })),
  })
  const main = branches.find((b) => !b.parent_item_id)
  return main ? build(main) : null
}

/** The given branches plus every branch nested below them. */
export function branchIdsUnder(start: string[], branches: Branch[], items: Item[]) {
  const found = new Set(start)
  const queue = [...start]
  while (queue.length) {
    const branchId = queue.pop()
    const itemIds = new Set(items.filter((i) => i.branch_id === branchId).map((i) => i.id))
    for (const b of branches) {
      if (b.parent_item_id && itemIds.has(b.parent_item_id) && !found.has(b.id)) {
        found.add(b.id)
        queue.push(b.id)
      }
    }
  }
  return found
}

/** Branches that hang off an item, at any depth. */
export function branchIdsUnderItem(itemId: string, branches: Branch[], items: Item[]) {
  const direct = branches.filter((b) => b.parent_item_id === itemId).map((b) => b.id)
  return branchIdsUnder(direct, branches, items)
}

/** Image paths of an item and everything below it. */
export function imagesUnder(itemId: string, branches: Branch[], items: Item[]) {
  const under = branchIdsUnderItem(itemId, branches, items)
  return items.filter((i) => i.id === itemId || under.has(i.branch_id)).flatMap((i) => i.images)
}

/** Today in the user's timezone, as YYYY-MM-DD. */
export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const isOverdue = (item: Item) => !item.done && item.due_date !== null && item.due_date < today()

import { supabase } from './supabase'
import type { Branch, Item, Roadmap, RoadmapSummary } from './tree'

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  return result.data
}

export async function listRoadmaps() {
  return check(await supabase.from('roadmap_progress').select('*').order('created_at')) as RoadmapSummary[]
}

export async function loadRoadmap(id: string) {
  const [roadmap, branches, items] = await Promise.all([
    supabase.from('roadmaps').select('*').eq('id', id).maybeSingle(),
    supabase.from('branches').select('*').eq('roadmap_id', id).order('created_at'),
    supabase.from('items').select('*').eq('roadmap_id', id).order('position'),
  ])
  return {
    roadmap: check(roadmap) as Roadmap | null,
    branches: check(branches) as Branch[],
    items: check(items) as Item[],
  }
}

export async function createRoadmap(title: string) {
  return check(await supabase.from('roadmaps').insert({ title }).select().single()) as Roadmap
}
export async function updateRoadmap(id: string, changes: Partial<Roadmap>) {
  check(await supabase.from('roadmaps').update(changes).eq('id', id).select('id').single())
}
export async function deleteRoadmap(id: string) {
  const rows = check(await supabase.from('items').select('images').eq('roadmap_id', id)) as { images: string[] }[]
  check(await supabase.from('roadmaps').delete().eq('id', id))
  await deleteImages(rows.flatMap((r) => r.images))
}

export async function createBranch(roadmap_id: string, parent_item_id: string, title: string) {
  return check(await supabase.from('branches').insert({ roadmap_id, parent_item_id, title }).select().single()) as Branch
}
export async function updateBranch(id: string, changes: Partial<Branch>) {
  check(await supabase.from('branches').update(changes).eq('id', id).select('id').single())
}
export async function deleteBranch(id: string) {
  check(await supabase.from('branches').delete().eq('id', id))
}

export async function createItem(roadmap_id: string, branch_id: string, title: string, color: string | null) {
  return check(await supabase.from('items').insert({ roadmap_id, branch_id, title, color }).select().single()) as Item
}
export async function updateItem(id: string, changes: Partial<Item>) {
  check(await supabase.from('items').update(changes).eq('id', id).select('id').single())
}
export async function deleteItem(id: string) {
  check(await supabase.from('items').delete().eq('id', id))
}
export async function moveItem(id: string, branchId: string, index: number) {
  check(await supabase.rpc('move_item', { p_item: id, p_branch: branchId, p_index: index }))
}

export async function uploadImage(roadmapId: string, blob: Blob) {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Please sign in again')
  const extension = blob.type.split('/')[1]
  const path = `${data.session.user.id}/${roadmapId}/${crypto.randomUUID()}.${extension}`
  const { error } = await supabase.storage.from('images').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' })
  // Uploads only go to the user's own folder, so a refusal means the image limit was reached.
  if (error?.message.includes('row-level security')) {
    throw new Error('You have reached the limit of 50 images. Delete some to add more.')
  }
  if (error) throw new Error(error.message)
  return path
}
/** Leftover files are harmless, so a failed cleanup never blocks the user. */
export async function deleteImages(paths: string[]) {
  if (!paths.length) return
  const { error } = await supabase.storage.from('images').remove(paths)
  if (error) console.warn('Could not remove images', error)
}
export async function imageUrl(path: string) {
  return check(await supabase.storage.from('images').createSignedUrl(path, 3600))!.signedUrl
}

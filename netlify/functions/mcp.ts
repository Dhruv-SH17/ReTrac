import type { Config } from '@netlify/functions'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { branchIdsUnder, buildTree, imagesUnder, type Branch, type Item, type Roadmap } from '../../src/lib/tree'

const METADATA_PATH = '/.well-known/oauth-protected-resource'

const title = z.string().trim().min(1).max(200)
const description = z.string().max(10000)
const dueDate = z.iso.date().describe('YYYY-MM-DD')
const id = z.uuid()

type NewItem = { title: string; description?: string; due_date?: string; done?: boolean; branches?: NewBranch[] }
type NewBranch = { title: string; description?: string; items: NewItem[] }

// Spelled out to a fixed depth because recursive schemas are poorly supported by clients.
function itemSchema(depth: number): z.ZodType<NewItem> {
  const base = z.object({
    title,
    description: description.optional(),
    due_date: dueDate.optional(),
    done: z.boolean().optional(),
  })
  if (depth === 0) return base
  return base.extend({
    branches: z.array(branchSchema(depth - 1)).optional().describe('Side paths that split off from this item'),
  })
}
function branchSchema(depth: number): z.ZodType<NewBranch> {
  return z.object({ title, description: description.optional(), items: z.array(itemSchema(depth)) })
}

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  return result.data
}

/** Inserts items and everything nested under them, one level at a time. */
async function insertItems(db: SupabaseClient, roadmapId: string, branchId: string, items: NewItem[], start = 0) {
  let level = [{ branchId, items, start }]
  const topIds: string[] = []
  try {
    while (level.length) {
      const rows: object[] = []
      const branches: object[] = []
      const next: typeof level = []
      for (const group of level) {
        group.items.forEach((item, i) => {
          const itemId = crypto.randomUUID()
          if (group.branchId === branchId) topIds.push(itemId)
          rows.push({
            id: itemId,
            roadmap_id: roadmapId,
            branch_id: group.branchId,
            position: group.start + i,
            title: item.title,
            description: item.description ?? '',
            due_date: item.due_date ?? null,
            done: item.done ?? false,
          })
          for (const branch of item.branches ?? []) {
            const newId = crypto.randomUUID()
            branches.push({
              id: newId,
              roadmap_id: roadmapId,
              parent_item_id: itemId,
              title: branch.title,
              description: branch.description ?? '',
            })
            next.push({ branchId: newId, items: branch.items, start: 0 })
          }
        })
      }
      if (rows.length) check(await db.from('items').insert(rows))
      if (branches.length) check(await db.from('branches').insert(branches))
      level = next
    }
  } catch (error) {
    if (topIds.length) await db.from('items').delete().in('id', topIds)
    throw error
  }
  return topIds
}

async function loadRows(db: SupabaseClient, roadmapId: string) {
  const [branches, items] = await Promise.all([
    db.from('branches').select('*').eq('roadmap_id', roadmapId).order('created_at'),
    db.from('items').select('*').eq('roadmap_id', roadmapId).order('position'),
  ])
  return { branches: check(branches) as Branch[], items: check(items) as Item[] }
}

async function removeImages(db: SupabaseClient, paths: string[]) {
  if (!paths.length) return
  const { error } = await db.storage.from('images').remove(paths)
  if (error) console.warn('Could not remove images', error)
}

const NAMES = { roadmaps: 'roadmap', branches: 'branch', items: 'item' }
type Table = keyof typeof NAMES

async function findOne<T>(db: SupabaseClient, table: Table, rowId: string): Promise<T> {
  const row = check(await db.from(table).select('*').eq('id', rowId).maybeSingle())
  if (!row) throw new Error(`No ${NAMES[table]} with id ${rowId}`)
  return row as T
}

async function updateOne(db: SupabaseClient, table: Table, rowId: string, changes: object) {
  if (!Object.values(changes).some((v) => v !== undefined)) throw new Error('Nothing to change')
  const row = check(await db.from(table).update(changes).eq('id', rowId).select().maybeSingle())
  if (!row) throw new Error(`No ${NAMES[table]} with id ${rowId}`)
  return row
}

const reply = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] })

function createServer(db: SupabaseClient, origin: string) {
  const server = new McpServer(
    { name: 'ReTrac', version: '0.1.0' },
    {
      instructions:
        'ReTrac stores progress roadmaps. A roadmap has a main path of checklist items in order; any item can have branches, which are titled side paths with their own items. Call get_roadmap to find item and branch ids before changing a roadmap. Only delete things when the user asks for it.',
    },
  )
  const read = { readOnlyHint: true, openWorldHint: false }
  const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  const destroy = { readOnlyHint: false, destructiveHint: true, openWorldHint: false }

  server.registerTool(
    'list_roadmaps',
    { description: "List the user's roadmaps with their progress.", annotations: read },
    async () => reply(check(await db.from('roadmap_progress').select('*').order('created_at'))),
  )

  server.registerTool(
    'get_roadmap',
    {
      description: 'Get a full roadmap: its main path, items and nested branches, with ids.',
      inputSchema: { roadmap_id: id },
      annotations: read,
    },
    async ({ roadmap_id }) => {
      const roadmap = await findOne<Roadmap>(db, 'roadmaps', roadmap_id)
      const { branches, items } = await loadRows(db, roadmap_id)
      return reply({
        id: roadmap.id,
        title: roadmap.title,
        description: roadmap.description,
        main_path: buildTree(branches, items),
      })
    },
  )

  server.registerTool(
    'create_roadmap',
    {
      description: 'Create a roadmap. Items are in order; give an item branches for optional or parallel side paths.',
      inputSchema: { title, description: description.optional(), items: z.array(itemSchema(3)) },
      annotations: write,
    },
    async (input) => {
      const roadmap = check(
        await db.from('roadmaps').insert({ title: input.title, description: input.description ?? '' }).select('id').single(),
      ) as { id: string }
      try {
        const main = check(
          await db.from('branches').select('id').eq('roadmap_id', roadmap.id).is('parent_item_id', null).single(),
        ) as { id: string }
        await insertItems(db, roadmap.id, main.id, input.items)
      } catch (error) {
        await db.from('roadmaps').delete().eq('id', roadmap.id)
        throw error
      }
      return reply({ roadmap_id: roadmap.id, url: `${origin}/r/${roadmap.id}` })
    },
  )

  server.registerTool(
    'update_roadmap',
    {
      description: "Change a roadmap's title or description.",
      inputSchema: { roadmap_id: id, title: title.optional(), description: description.optional() },
      annotations: write,
    },
    async ({ roadmap_id, ...changes }) => reply(await updateOne(db, 'roadmaps', roadmap_id, changes)),
  )

  server.registerTool(
    'delete_roadmap',
    {
      description: 'Permanently delete a roadmap and everything in it.',
      inputSchema: { roadmap_id: id },
      annotations: destroy,
    },
    async ({ roadmap_id }) => {
      await findOne(db, 'roadmaps', roadmap_id)
      const { items } = await loadRows(db, roadmap_id)
      check(await db.from('roadmaps').delete().eq('id', roadmap_id))
      await removeImages(db, items.flatMap((i) => i.images))
      return reply({ deleted: roadmap_id })
    },
  )

  server.registerTool(
    'add_items',
    {
      description: 'Add items to the end of a branch (or of the main path, using its branch id).',
      inputSchema: { branch_id: id, items: z.array(itemSchema(3)).min(1) },
      annotations: write,
    },
    async ({ branch_id, items }) => {
      const branch = await findOne<Branch>(db, 'branches', branch_id)
      const last = check(
        await db.from('items').select('position').eq('branch_id', branch_id).order('position', { ascending: false }).limit(1),
      ) as { position: number }[]
      const start = last.length ? last[0].position + 1 : 0
      return reply({ item_ids: await insertItems(db, branch.roadmap_id, branch_id, items, start) })
    },
  )

  server.registerTool(
    'update_item',
    {
      description: 'Change an item: title, description, due date (null clears it) or whether it is done.',
      inputSchema: {
        item_id: id,
        title: title.optional(),
        description: description.optional(),
        due_date: dueDate.nullable().optional(),
        done: z.boolean().optional(),
      },
      annotations: write,
    },
    async ({ item_id, ...changes }) => reply(await updateOne(db, 'items', item_id, changes)),
  )

  server.registerTool(
    'move_item',
    {
      description: 'Move an item, with its branches, to a zero-based place in any branch of the same roadmap.',
      inputSchema: { item_id: id, branch_id: id, index: z.int().min(0) },
      annotations: write,
    },
    async ({ item_id, branch_id, index }) => {
      check(await db.rpc('move_item', { p_item: item_id, p_branch: branch_id, p_index: index }))
      return reply({ moved: item_id })
    },
  )

  server.registerTool(
    'delete_item',
    {
      description: 'Permanently delete an item and every branch under it.',
      inputSchema: { item_id: id },
      annotations: destroy,
    },
    async ({ item_id }) => {
      const item = await findOne<Item>(db, 'items', item_id)
      const { branches, items } = await loadRows(db, item.roadmap_id)
      check(await db.from('items').delete().eq('id', item_id))
      await removeImages(db, imagesUnder(item_id, branches, items))
      return reply({ deleted: item_id })
    },
  )

  server.registerTool(
    'add_branch',
    {
      description: 'Add a branch with its items to an existing item.',
      inputSchema: { item_id: id, title, description: description.optional(), items: z.array(itemSchema(2)) },
      annotations: write,
    },
    async (input) => {
      const parent = await findOne<Item>(db, 'items', input.item_id)
      const branch = check(
        await db
          .from('branches')
          .insert({
            roadmap_id: parent.roadmap_id,
            parent_item_id: parent.id,
            title: input.title,
            description: input.description ?? '',
          })
          .select('id')
          .single(),
      ) as { id: string }
      try {
        await insertItems(db, parent.roadmap_id, branch.id, input.items)
      } catch (error) {
        await db.from('branches').delete().eq('id', branch.id)
        throw error
      }
      return reply({ branch_id: branch.id })
    },
  )

  server.registerTool(
    'update_branch',
    {
      description: "Change a branch's title or description.",
      inputSchema: { branch_id: id, title: title.optional(), description: description.optional() },
      annotations: write,
    },
    async ({ branch_id, ...changes }) => reply(await updateOne(db, 'branches', branch_id, changes)),
  )

  server.registerTool(
    'delete_branch',
    {
      description: 'Permanently delete a side branch and everything in it. The main path cannot be deleted.',
      inputSchema: { branch_id: id },
      annotations: destroy,
    },
    async ({ branch_id }) => {
      const branch = await findOne<Branch>(db, 'branches', branch_id)
      if (!branch.parent_item_id) throw new Error('The main path cannot be deleted; delete the roadmap instead')
      const { branches, items } = await loadRows(db, branch.roadmap_id)
      const gone = branchIdsUnder([branch_id], branches, items)
      check(await db.from('branches').delete().eq('id', branch_id))
      await removeImages(db, items.filter((i) => gone.has(i.branch_id)).flatMap((i) => i.images))
      return reply({ deleted: branch_id })
    },
  )

  return server
}

async function isValid(db: SupabaseClient, token: string) {
  try {
    const { data, error } = await db.auth.getClaims(token)
    return !error && Boolean(data?.claims.sub)
  } catch {
    return false
  }
}

export default async (req: Request) => {
  const { origin, pathname } = new URL(req.url)
  const supabaseUrl = process.env.VITE_SUPABASE_URL!

  if (pathname.startsWith(METADATA_PATH)) {
    return Response.json({
      resource: `${origin}/mcp`,
      authorization_servers: [`${supabaseUrl}/auth/v1`],
      bearer_methods_supported: ['header'],
      resource_name: 'ReTrac',
    })
  }

  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  // Requests run as the signed-in user, so the database's row security applies to Claude too.
  const db = createClient(supabaseUrl, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  })
  // Checked against Supabase's public signing keys, so most requests need no call to its rate-limited auth API.
  if (!token || !(await isValid(db, token))) {
    return Response.json(
      { error: 'unauthorized' },
      {
        status: 401,
        headers: { 'WWW-Authenticate': `Bearer resource_metadata="${origin}${METADATA_PATH}/mcp"` },
      },
    )
  }
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  await createServer(db, origin).connect(transport)
  return transport.handleRequest(req)
}

// Netlify reads this without running the file, so the values must be written out in full.
export const config: Config = {
  path: ['/mcp', '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'],
  // Per visitor. Claude's users share its addresses, so this is generous; the database limits each account.
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}

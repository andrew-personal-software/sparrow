import { generateKeyBetween } from 'fractional-indexing'
import type { Attachment, Config, CreateInput, Index, Link, Op, Project, Task, TaskView } from '@/core'
import type { Backlink } from '@/core/indexer'
import { columnByRole, isActive, isDone } from '@/core/columns'
import { PROJECT_COLORS, pickColor } from '@/core/colors'
import { KbError } from '@/core/errors'
import { INBOX, MENTION_RE, normalizeProjectKey, normalizeTaskKey } from '@/core/keys'
import type { ServerEvent } from '@/server/state'
import { seed } from './demo-seed'

/**
 * The demo build's stand-in for the server: same calls as api.ts, but the data lives in this
 * browser's localStorage. Mirrors src/core/ops.ts and src/core/indexer.ts on plain objects.
 */

export type DemoTask = Task & { uid: string; deleted?: boolean; clientId?: string }
export type DemoAttachment = Attachment & { data: string }
export type DemoState = {
  config: Config
  projects: (Project & { next: number })[]
  tasks: DemoTask[]
  // Old key -> uid, for tasks that moved project.
  aliases: Record<string, string>
  // uid -> attachments
  attachments: Record<string, DemoAttachment[]>
}

// Bump the suffix when the seed changes, so visitors with old data get the new seed.
const KEY = 'sparrow-demo-v2'
const ME = { username: 'demo', admin: true }
const MAX_DEMO_BYTES = 2 * 1024 * 1024

let state: DemoState | null = null

function db(): DemoState {
  if (state) return state
  try {
    const raw = localStorage.getItem(KEY)
    state = raw ? (JSON.parse(raw) as DemoState) : seed()
  } catch {
    state = seed()
  }
  return state
}

function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(db()))
  } catch {
    throw new KbError('too_large', 'browser storage is full; remove an attachment or reset the demo')
  }
}

export function resetDemo(): void {
  localStorage.removeItem(KEY)
  state = null
}

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')

function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

const live = () => db().tasks.filter((t) => !t.deleted)
const strip = ({ uid: _u, deleted: _d, clientId: _c, ...task }: DemoTask): Task => task

function readTask(id: string): DemoTask {
  const key = normalizeTaskKey(id)
  const uid = db().aliases[key]
  const task = live().find((t) => t.id === key || (uid && t.uid === uid))
  if (!task) throw new KbError('not_found', `task ${key} not found`)
  return task
}

function rankAtEnd(status: string): string {
  const ranks = live().filter((t) => t.status === status).map((t) => t.rank)
  return generateKeyBetween(ranks.length ? ranks.reduce((a, b) => (a > b ? a : b)) : null, null)
}

function moved(): Record<string, string> {
  const byUid = new Map(db().tasks.map((t) => [t.uid, t.id]))
  return Object.fromEntries(Object.entries(db().aliases).flatMap(([old, uid]) => (byUid.has(uid) ? [[old, byUid.get(uid)!]] : [])))
}

function buildIndex(): Index {
  const { config, projects, attachments } = db()
  const tasks = live()
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const aliases = moved()
  const backlinks = new Map<string, Backlink[]>()
  const children = new Map<string, string[]>()
  const add = (id: string, bl: Backlink) => {
    if (byId.has(id)) backlinks.set(id, [...(backlinks.get(id) ?? []), bl])
  }
  for (const t of tasks) {
    const done = isDone(config, t.status)
    for (const l of t.links) add(l.id, l.type === 'blocks' ? { type: 'blocked-by', id: t.id, ...(done ? { done: true } : {}) } : { type: 'relates', id: t.id })
    const mentions = new Set<string>()
    for (const text of [t.body, ...t.comments.map((c) => c.body)]) for (const m of text.matchAll(MENTION_RE)) mentions.add(m[1].toUpperCase())
    for (const m of mentions) add(aliases[m] ?? m, { type: 'mentioned-in', id: t.id })
    if (t.parent) children.set(t.parent, [...(children.get(t.parent) ?? []), t.id])
  }
  const views: TaskView[] = tasks.map((t) => {
    const kids = children.get(t.id) ?? []
    const bls = backlinks.get(t.id) ?? []
    return {
      ...strip(t),
      titleHash: hash(t.title),
      bodyHash: hash(t.body),
      backlinks: bls,
      blocked: bls.some((b) => b.type === 'blocked-by' && !b.done),
      children: kids,
      progress: { done: kids.filter((id) => isDone(config, byId.get(id)!.status)).length, total: kids.length },
      attachments: (attachments[t.uid] ?? []).map(({ data: _, ...a }) => a),
    }
  })
  views.sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0))
  return {
    config,
    projects: projects.map(({ next: _, ...p }) => p).sort((a, b) => (a.key < b.key ? -1 : 1)),
    tasks: views,
    moved: aliases,
    me: ME,
  }
}

// ---- events: what /api/events would send after each write (see refresh in src/server/state.ts)

type Source = { onopen: (() => void) | null; onerror: (() => void) | null; onmessage: ((ev: MessageEvent<string>) => void) | null; close(): void }
const sources = new Set<Source>()
let last: Index | null = null
const revOf = (index: Index) => hash(JSON.stringify(index))

function send(s: Source, event: ServerEvent): void {
  s.onmessage?.({ data: JSON.stringify(event) } as MessageEvent<string>)
}

function emit(event: ServerEvent): void {
  for (const s of sources) send(s, event)
}

export function demoEvents(rev: string | null): Source {
  const s: Source = { onopen: null, onerror: null, onmessage: null, close: () => sources.delete(s) }
  sources.add(s)
  setTimeout(() => {
    if (!sources.has(s)) return
    last = buildIndex()
    const current = revOf(last)
    s.onopen?.()
    send(s, rev === current ? { type: 'unchanged', rev: current } : { type: 'snapshot', index: last, rev: current })
  })
  return s
}

function commit(): Index {
  persist()
  const prev = last ?? buildIndex()
  const next = buildIndex()
  last = next
  const oldById = new Map(prev.tasks.map((t) => [t.id, t]))
  const nextById = new Map(next.tasks.map((t) => [t.id, t]))
  const events: ServerEvent[] = []
  for (const [id, t] of nextById) if (JSON.stringify(oldById.get(id)) !== JSON.stringify(t)) events.push({ type: 'upsert', task: t })
  for (const id of oldById.keys()) if (!nextById.has(id)) events.push({ type: 'remove', id })
  const changed = ['config', 'projects', 'moved'].some((k) => JSON.stringify(next[k as keyof Index]) !== JSON.stringify(prev[k as keyof Index]))
  const rev = revOf(next)
  events.push(changed ? { type: 'snapshot', index: next, rev } : { type: 'rev', rev })
  // After the caller's response settles, like a real SSE push.
  setTimeout(() => events.forEach(emit))
  return next
}

function view(index: Index, id: string): TaskView {
  return index.tasks.find((t) => t.id === id)!
}

// ---- writes, mirroring src/core/ops.ts

function setStatus(task: Task, status: string, at: string): void {
  const { config } = db()
  if (!config.columns.some((c) => c.key === status)) throw new KbError('usage', `unknown status "${status}"`)
  if (status !== task.status && isActive(config, status)) task.started = at
  task.status = status
  if (isDone(config, status)) task.started ??= task.created
  task.completed = isDone(config, status) ? (task.completed ?? at) : undefined
}

function checkParent(task: DemoTask, parentId: string): string {
  const parent = readTask(parentId)
  if (parent.project !== task.project) throw new KbError('usage', `${task.project} task cannot have parent ${parent.id} from another project`)
  const seen = new Set<string>()
  for (let cur: string | undefined = parent.id; cur && !seen.has(cur); cur = live().find((t) => t.id === cur)?.parent) {
    if (cur === task.id) throw new KbError('usage', `setting parent ${parent.id} on ${task.id} would create a cycle`)
    seen.add(cur)
  }
  return parent.id
}

function takeNumber(key: string): number {
  const project = db().projects.find((p) => p.key === key)
  if (!project) throw new KbError('not_found', `project ${key} not found`)
  return project.next++
}

function setProject(task: DemoTask, project: string): void {
  if (project === task.project) return
  const group = [task]
  for (let i = 0; i < group.length; i++) group.push(...live().filter((t) => t.parent === group[i].id))
  const renamed = new Map<string, string>()
  for (const t of group) {
    const id = `${project}-${takeNumber(project)}`
    db().aliases[t.id] = t.uid
    renamed.set(t.id, id)
    t.id = id
    t.project = project
  }
  for (const t of group.slice(1)) t.parent = renamed.get(t.parent!)
  task.parent = undefined
  for (const t of db().tasks) for (const l of t.links) l.id = renamed.get(l.id) ?? l.id
}

function checkHash(field: string, current: string, baseHash?: string): void {
  if (baseHash !== undefined && baseHash !== hash(current)) throw new KbError('conflict', `${field} changed since it was read`)
}

const normalizeLink = (l: Link): Link => ({ type: l.type, id: normalizeTaskKey(l.id) })

function apply(task: DemoTask, op: Op, at: string): void {
  switch (op.type) {
    case 'setStatus': {
      const movedColumn = op.status !== task.status
      setStatus(task, op.status, at)
      if (op.rank) task.rank = op.rank
      else if (movedColumn) task.rank = rankAtEnd(op.status)
      return
    }
    case 'setRank':
      task.rank = op.rank
      return
    case 'setDue':
      task.due = op.due ?? undefined
      return
    case 'setParent':
      task.parent = op.parent ? checkParent(task, op.parent) : undefined
      return
    case 'setOneShot':
      task.oneShot = op.oneShot
      return
    case 'setProject':
      return setProject(task, normalizeProjectKey(op.project))
    case 'setTitle':
      checkHash('title', task.title, op.baseHash)
      task.title = op.title
      return
    case 'setBody':
      checkHash('body', task.body, op.baseHash)
      task.body = op.body
      return
    case 'addLink': {
      const link = normalizeLink(op.link)
      if (link.id === task.id) throw new KbError('usage', 'a task cannot link to itself')
      readTask(link.id)
      if (!task.links.some((l) => l.type === link.type && l.id === link.id)) task.links.push(link)
      return
    }
    case 'removeLink': {
      const link = normalizeLink(op.link)
      task.links = task.links.filter((l) => !(l.type === link.type && l.id === link.id))
      return
    }
    case 'addRef':
      if (!task.refs.some((r) => r.url === op.ref.url)) task.refs.push(op.ref)
      return
    case 'removeRef':
      task.refs = task.refs.filter((r) => r.url !== op.url)
      return
    case 'addComment':
      task.comments.push({ at, author: ME.username, body: op.body })
      return
    case 'editComment':
      if (task.comments[op.index]?.at !== op.at) throw new KbError('conflict', 'comment changed since it was read')
      task.comments[op.index].body = op.body
      return
  }
}

// Runs a write on a copy, so a throw leaves the stored data as it was (like a rolled-back transaction).
function write<T>(fn: () => T): T {
  const before = JSON.stringify(db())
  try {
    return fn()
  } catch (err) {
    state = JSON.parse(before) as DemoState
    throw err
  }
}

export const demo = {
  fetchIndex: async (): Promise<Index> => buildIndex(),

  createTask: async (input: CreateInput): Promise<TaskView> =>
    write(() => {
      const existing = input.clientId && db().tasks.find((t) => t.clientId === input.clientId)
      if (existing) {
        if (existing.deleted) throw new KbError('not_found', `task ${existing.id} not found`)
        return view(buildIndex(), existing.id)
      }
      let project = input.project ? normalizeProjectKey(input.project) : undefined
      const parent = input.parent ? readTask(input.parent) : undefined
      if (parent) {
        if (project && project !== parent.project) throw new KbError('usage', `${project} task cannot have parent ${parent.id} from another project`)
        project = parent.project
      }
      // The demo has no inbox project, so tasks without one go to the first project.
      project ??= db().projects.some((p) => p.key === INBOX) ? INBOX : db().projects[0]?.key ?? INBOX
      const status = input.status ?? columnByRole(db().config, 'ready').key
      const at = now()
      const task: DemoTask = {
        uid: crypto.randomUUID(),
        clientId: input.clientId,
        id: `${project}-${takeNumber(project)}`,
        project,
        title: input.title,
        status,
        rank: '',
        parent: parent?.id,
        due: input.due,
        started: isActive(db().config, status) ? at : undefined,
        oneShot: input.oneShot ?? false,
        links: (input.links ?? []).map(normalizeLink),
        refs: input.refs ?? [],
        created: at,
        updated: at,
        body: input.body ?? '',
        comments: [],
        extra: {},
      }
      setStatus(task, status, at)
      task.rank = input.rank ?? rankAtEnd(status)
      db().tasks.push(task)
      return view(commit(), task.id)
    }),

  applyOp: async (id: string, op: Op): Promise<TaskView> =>
    write(() => {
      const task = readTask(id)
      const at = now()
      apply(task, op, at)
      task.updated = at
      return view(commit(), task.id)
    }),

  removeTask: async (id: string): Promise<{ ok: true }> =>
    write(() => {
      readTask(id).deleted = true
      commit()
      return { ok: true }
    }),

  uploadAttachment: async (id: string, file: File): Promise<TaskView> => {
    if (file.size > MAX_DEMO_BYTES) throw new KbError('too_large', 'the demo keeps files in this browser, so the limit is 2 MB')
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    return write(() => {
      const task = readTask(id)
      const att: DemoAttachment = { id: crypto.randomUUID(), filename: file.name || 'file', mime: file.type || 'application/octet-stream', size: file.size, created: now(), data }
      db().attachments[task.uid] = [...(db().attachments[task.uid] ?? []), att]
      task.updated = att.created
      return view(commit(), task.id)
    })
  },

  removeAttachment: async (id: string, attId: string): Promise<TaskView> =>
    write(() => {
      const task = readTask(id)
      db().attachments[task.uid] = (db().attachments[task.uid] ?? []).filter((a) => a.id !== attId)
      task.updated = now()
      return view(commit(), task.id)
    }),

  attachmentUrl(taskId: string, attId: string): string {
    const uid = live().find((t) => t.id === taskId)?.uid
    return (uid && db().attachments[uid]?.find((a) => a.id === attId)?.data) || '#'
  },

  createProject: async (input: { key: string; name?: string }): Promise<Project> =>
    write(() => {
      const key = normalizeProjectKey(input.key)
      if (db().projects.some((p) => p.key === key)) throw new KbError('conflict', `project ${key} already exists`)
      const project = { key, name: input.name?.trim() || key, color: pickColor(db().projects.map((p) => p.color)), owner: ME.username, members: [], next: 1 }
      db().projects.push(project)
      commit()
      const { next: _, ...out } = project
      return out
    }),

  updateProject: async (key: string, patch: { name?: string; color?: string }): Promise<Project> =>
    write(() => {
      const project = db().projects.find((p) => p.key === normalizeProjectKey(key))
      if (!project) throw new KbError('not_found', `project ${key} not found`)
      const name = patch.name === undefined ? project.name : patch.name.trim()
      if (!name) throw new KbError('usage', 'project name cannot be empty')
      if (patch.color && !PROJECT_COLORS.includes(patch.color)) throw new KbError('invalid', `color ${patch.color} is not in the palette`)
      project.name = name
      project.color = patch.color ?? project.color
      commit()
      const { next: _, ...out } = project
      return out
    }),

  listUsers: async (): Promise<string[]> => ['demo', 'robin', 'wren'],

  changeMember: async (key: string, username: string, method: 'POST' | 'DELETE'): Promise<Project> =>
    write(() => {
      const project = db().projects.find((p) => p.key === normalizeProjectKey(key))
      if (!project) throw new KbError('not_found', `project ${key} not found`)
      project.members = method === 'POST' ? [...new Set([...project.members, username])] : project.members.filter((m) => m !== username)
      commit()
      const { next: _, ...out } = project
      return out
    }),
}

import { generateKeyBetween } from 'fractional-indexing'
import { PROJECT_COLORS } from '@/core/colors'
import type { DemoState, DemoTask } from './demo'

const DAY = 24 * 60 * 60 * 1000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString().replace(/\.\d{3}Z$/, 'Z')
const dueIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)

type Draft = Partial<DemoTask> & { id: string; title: string; status: string }

const DRAFTS: Draft[] = [
  { id: 'SPAR-1', title: 'Drag cards between columns', status: 'done', body: 'Uses `@dnd-kit` with fractional ranks so a move only rewrites one row.' },
  { id: 'SPAR-2', title: 'Offline outbox for new tasks', status: 'done', body: 'Tasks created offline wait in IndexedDB and send when the connection is back.' },
  { id: 'SPAR-3', title: 'Markdown task bodies', status: 'review', body: 'Supports **GFM**, code blocks and `[[SPAR-1]]` style mentions.\n\n- [x] tables\n- [x] task lists\n- [ ] footnotes' },
  { id: 'SPAR-4', title: 'Subtasks with progress', status: 'in-progress', body: 'A parent card shows how many of its subtasks are done.' },
  { id: 'SPAR-5', title: 'Show progress bar on parent cards', status: 'done', parent: 'SPAR-4' },
  { id: 'SPAR-6', title: 'Move subtasks with their parent', status: 'todo', parent: 'SPAR-4', links: [{ type: 'blocks', id: 'SPAR-7' }] },
  { id: 'SPAR-7', title: 'Project-level burndown chart', status: 'backlog', due: dueIn(10) },
  { id: 'SPAR-8', title: 'Keyboard shortcuts', status: 'todo', body: 'Press `c` to create a task and `/` to search.', due: dueIn(1) },
]

export function seed(): DemoState {
  const ranks: Record<string, string | null> = {}
  const tasks = DRAFTS.map((d, i): DemoTask => {
    const rank = generateKeyBetween(ranks[d.status] ?? null, null)
    ranks[d.status] = rank
    const created = ago(DRAFTS.length - i + 3)
    const done = d.status === 'done'
    return {
      uid: d.id,
      project: d.id.split('-')[0],
      rank,
      oneShot: false,
      links: [],
      refs: [],
      body: '',
      comments: [],
      extra: {},
      created,
      updated: created,
      started: done || d.status === 'in-progress' || d.status === 'review' ? ago(3) : undefined,
      completed: done ? ago(1) : undefined,
      ...d,
    }
  })
  const project = (key: string, name: string, color: string, count: number) => ({ key, name, color, owner: 'demo', members: [], next: count + 1 })
  const count = (key: string) => tasks.filter((t) => t.project === key).length
  return {
    config: {
      user: 'demo',
      columns: [
        { key: 'backlog', name: 'Backlog' },
        { key: 'todo', name: 'To do', role: 'ready' },
        { key: 'in-progress', name: 'In progress', role: 'active' },
        { key: 'review', name: 'In review' },
        { key: 'done', name: 'Done', role: 'done' },
      ],
    },
    projects: [
      project('SPAR', 'sparrow', PROJECT_COLORS[0], count('SPAR')),
      project('TASK', 'Inbox', PROJECT_COLORS[11], count('TASK')),
    ],
    tasks,
    aliases: {},
    attachments: {},
  }
}

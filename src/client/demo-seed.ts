import { PROJECT_COLORS } from '@/core/colors'
import type { DemoState } from './demo'

/** A fresh demo: two empty projects and the usual columns. */
export function seed(): DemoState {
  const project = (key: string, name: string, color: string) => ({ key, name, color, owner: 'demo', members: [], next: 1 })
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
    projects: [project('PERS', 'personal', PROJECT_COLORS[2]), project('SPAR', 'sparrow', PROJECT_COLORS[0])],
    tasks: [],
    aliases: {},
    attachments: {},
  }
}

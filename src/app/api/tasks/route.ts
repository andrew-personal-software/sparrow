import { canSee, checkCreate, createTask, KbError, viewTask, visibleIndex } from '@/core'
import type { CreateInput } from '@/core'
import { requireIdentity, requireUser } from '@/server/auth'
import { errorResponse, getState, refresh, userRev } from '@/server/state'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request): Promise<Response> {
  try {
    const id = requireUser(req)
    const state = getState()
    const etag = `"${userRev(state.rev, id.username)}"`
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { ETag: etag } })
    return Response.json(visibleIndex(state.index, id), { headers: { ETag: etag } })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(req: Request): Promise<Response> {
  try {
    const id = requireIdentity(req)
    const state = getState()
    const input = (await req.json()) as CreateInput
    checkCreate(state.index, id, input)
    const task = createTask(state.db, input)
    refresh(state)
    // A clientId retry returns the task it made before, which must still be one the caller can see.
    if (!canSee(state.index, id, task)) throw new KbError('not_found', `task ${task.id} not found`)
    return Response.json(viewTask(id.kind === 'user' ? visibleIndex(state.index, id) : state.index, task.id))
  } catch (err) {
    return errorResponse(err)
  }
}

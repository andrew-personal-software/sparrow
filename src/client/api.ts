import type { CreateInput, ErrorCode, Index, Op, Project, TaskView } from '@/core'
import { KbError } from '@/core/errors'
import { VERSION, VERSION_HEADER } from '@/core/version'
import { demo, demoEvents } from './demo'
import { DEMO } from './env'

export class ApiError extends Error {
  code: ErrorCode | 'internal'
  constructor(code: ErrorCode | 'internal', message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new ApiError(body?.error?.code ?? 'internal', body?.error?.message ?? res.statusText)
  }
  return res.json() as Promise<T>
}

// The demo build answers every call from browser storage instead of the server.
function viaDemo<T>(run: () => Promise<T>): Promise<T> {
  return run().catch((err) => {
    throw err instanceof KbError ? new ApiError(err.code, err.message) : err
  })
}

export function openEvents(rev: string | null): Pick<EventSource, 'onopen' | 'onerror' | 'onmessage' | 'close'> {
  if (DEMO) return demoEvents(rev)
  return new EventSource('/api/events' + (rev ? '?rev=' + encodeURIComponent(rev) : ''))
}

export function attachmentUrl(taskId: string, attId: string): string {
  return DEMO ? demo.attachmentUrl(taskId, attId) : `/api/tasks/${taskId}/attachments/${attId}`
}

const HEADERS = { [VERSION_HEADER]: VERSION }
const JSON_HEADERS = { ...HEADERS, 'Content-Type': 'application/json' }

export function fetchIndex(): Promise<Index> {
  if (DEMO) return viaDemo(() => demo.fetchIndex())
  return fetch('/api/tasks', { headers: HEADERS }).then((res) => handle<Index>(res))
}

export function createTask(input: CreateInput, signal?: AbortSignal): Promise<TaskView> {
  if (DEMO) return viaDemo(() => demo.createTask(input))
  return fetch('/api/tasks', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(input), signal }).then(
    (res) => handle<TaskView>(res),
  )
}

export function applyOp(id: string, op: Op): Promise<TaskView> {
  if (DEMO) return viaDemo(() => demo.applyOp(id, op))
  return fetch(`/api/tasks/${id}`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ op }) }).then(
    (res) => handle<TaskView>(res),
  )
}

export function removeTask(id: string): Promise<{ ok: true }> {
  if (DEMO) return viaDemo(() => demo.removeTask(id))
  return fetch(`/api/tasks/${id}`, { method: 'DELETE', headers: HEADERS }).then((res) => handle<{ ok: true }>(res))
}

export function uploadAttachment(id: string, file: File, signal?: AbortSignal): Promise<TaskView> {
  if (DEMO) return viaDemo(() => demo.uploadAttachment(id, file))
  const form = new FormData()
  form.append('file', file)
  return fetch(`/api/tasks/${id}/attachments`, { method: 'POST', body: form, signal }).then((res) => handle<TaskView>(res))
}

export function removeAttachment(id: string, attId: string): Promise<TaskView> {
  if (DEMO) return viaDemo(() => demo.removeAttachment(id, attId))
  return fetch(`/api/tasks/${id}/attachments/${attId}`, { method: 'DELETE' }).then((res) => handle<TaskView>(res))
}

export function createProject(input: { key: string; name?: string }): Promise<Project> {
  if (DEMO) return viaDemo(() => demo.createProject(input))
  return fetch('/api/projects', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(input) }).then((res) => handle<Project>(res))
}

export function updateProject(key: string, patch: { name?: string; color?: string }): Promise<Project> {
  if (DEMO) return viaDemo(() => demo.updateProject(key, patch))
  return fetch(`/api/projects/${key}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) }).then((res) =>
    handle<Project>(res),
  )
}

export function listUsers(): Promise<string[]> {
  if (DEMO) return viaDemo(() => demo.listUsers())
  return fetch('/api/users', { headers: HEADERS }).then((res) => handle<string[]>(res))
}

export function changeMember(key: string, username: string, method: 'POST' | 'DELETE'): Promise<Project> {
  if (DEMO) return viaDemo(() => demo.changeMember(key, username, method))
  return fetch(`/api/projects/${key}/members`, { method, headers: JSON_HEADERS, body: JSON.stringify({ username }) }).then((res) =>
    handle<Project>(res),
  )
}

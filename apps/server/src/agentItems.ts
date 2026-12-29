/**
 * 에이전트 대화의 줄로 보일 것 (agentChats.ts에서 나눔, 10/30): 노트 · 파일 고침의 앞뒤 글, git diff 덩어리, 명령으로 고친 파일, 할 일 목록.
 */
import type { ChatItem, Todo } from '@rw/core/contract/agentChats'
import { LIBRARY_RID } from '@rw/core'
import type { AppWork, FileDiff } from './appWorktree.js'
import { clip, MCP, str } from './agentPolicy.js'
import { refreshBranchFiles, type BranchFiles } from './branchFiles.js'

/** 노트 고침 입력에서 보일 것 (앞뒤 글은 줄여서) */
export function editOf(input: Record<string, unknown>): { parts: { old: string; new: string }[]; added: number; removed: number; reason?: string; small?: true } {
  const edits = Array.isArray(input.edits) ? (input.edits as { old?: unknown; new?: unknown; reason?: unknown; small?: unknown }[]) : []
  const lines = (s: string) => (s ? s.split('\n').length : 0)
  let added = 0
  let removed = 0
  const parts = edits.slice(0, 6).map((e) => ({ old: clip(str(e.old), 400), new: clip(str(e.new), 400) }))
  for (const e of edits) { added += lines(str(e.new)); removed += lines(str(e.old)) }
  const reason = str(input.summary) || str(edits[0]?.reason)
  return { parts, added, removed, ...(reason && { reason: clip(reason, 300) }), ...(edits.length > 0 && edits.every((e) => e.small === true) && { small: true as const }) }
}

const conceptDir = (rid: string) => `${rid === LIBRARY_RID ? '' : `${LIBRARY_RID}:`}concepts/`
/**
 * 고친 개념노트를 대화의 고친 파일에 적는다 (12/28): 그 노트의 「관련 대화」와 대화 안의 수정 검토가 이 목록으로 찾는다.
 * 라이브러리 대화는 concepts/<id>.md, 다른 대화는 note_edit처럼 「<프로젝트>:<파일>」. 고친 줄(edit)은 만들지 않는다: 개념노트의 고친 줄은 수정 검토가 보인다
 */
export function noteConcept(c: { rid: string; changed: string[] }, tool: string, input: Record<string, unknown>): void {
  const id = tool === `${MCP}concept_edit` ? str(input.id).trim() : ''
  if (!id) return
  const file = `${conceptDir(c.rid)}${id}.md`
  if (!c.changed.includes(file)) c.changed.push(file)
}
/** 되돌린 대화의 고친 파일: 남은 고친 줄의 파일과, 고친 줄이 없는 개념노트 */
export const changedAfterRewind = (c: { rid: string; items: ChatItem[]; changed: string[] }): string[] =>
  [...new Set([...c.items.flatMap((x) => (x.kind === 'edit' ? [x.file] : [])), ...c.changed.filter((f) => f.startsWith(conceptDir(c.rid)))])]

/** 파일 고침(Edit · MultiEdit · Write) 입력에서 보일 것 (앱 고치기 대화) */
export function fileEditOf(tool: string, input: Record<string, unknown>): { parts: { old: string; new: string }[]; added: number; removed: number } {
  const lines = (s: string) => (s ? s.split('\n').length : 0)
  const pairs = tool === 'MultiEdit' && Array.isArray(input.edits)
    ? (input.edits as { old_string?: unknown; new_string?: unknown }[]).map((e) => ({ old: str(e.old_string), new: str(e.new_string) }))
    : tool === 'Write' ? [{ old: '', new: str(input.content) }]
      : [{ old: str(input.old_string), new: str(input.new_string) }]
  let added = 0
  let removed = 0
  for (const e of pairs) { added += lines(e.new); removed += lines(e.old) }
  return { parts: pairs.slice(0, 6).map((e) => ({ old: clip(e.old, 400), new: clip(e.new, 400) })), added, removed }
}

/** git diff 한 파일을 고친 곳들로 (덩어리마다 뺀 줄 · 더한 줄, 보이려고 줄인다) */
export function partsOfPatch(patch: string, max = 8): { old: string; new: string }[] {
  const parts: { old: string[]; new: string[] }[] = []
  let cur: { old: string[]; new: string[] } | undefined
  for (const line of patch.split('\n')) {
    if (line.startsWith('@@')) { cur = { old: [], new: [] }; parts.push(cur); continue }
    if (!cur || line.startsWith('---') || line.startsWith('+++')) continue
    if (line.startsWith('-')) cur.old.push(line.slice(1))
    else if (line.startsWith('+')) cur.new.push(line.slice(1))
  }
  return parts.filter((x) => x.old.length || x.new.length).slice(0, max).map((x) => ({ old: clip(x.old.join('\n'), 1200), new: clip(x.new.join('\n'), 1200) }))
}

const TODO_STATE: Record<string, Todo['state']> = { pending: 'pending', in_progress: 'in_progress', completed: 'completed' }
/** TodoWrite 입력의 할 일 목록 */
export function todosOf(input: Record<string, unknown>): Todo[] {
  const list = Array.isArray(input.todos) ? (input.todos as { content?: unknown; activeForm?: unknown; status?: unknown }[]) : []
  return list.slice(0, 30).map((x) => ({ text: clip(str(x.content), 200), state: TODO_STATE[str(x.status)] ?? 'pending' }))
}

/**
 * 앱 고치기 대화: 고치기 도구를 거치지 않고(명령 · 스크립트) 바뀐 파일을 작업 폴더의 git diff에서 찾아 고친 줄로 보인다.
 * 고치기 도구로 고친 파일은 이미 줄이 있으니 뺀다. 그 목록은 메모리(edited)에만 두지 않고 지난 차례 끝 줄 뒤의 고친 줄에서도 읽는다:
 * 앱이 다시 켜져 끊긴 차례를 이어 가면 메모리의 목록이 비어, 앞서 고친 파일이 모두 「명령으로 고침」으로 한 번 더 적혔다 (12/26 피드백)
 * 차례 끝이므로 아직 합치지 않은 파일의 목록(branchFiles.ts)도 여기서 맞춘다.
 */
export async function commandEdits(c: { items: ChatItem[]; diffSeen?: Record<string, string> } & BranchFiles, app: AppWork, repo: string, edited: ReadonlySet<string>): Promise<void> {
  await refreshBranchFiles(c)
  if (!app.diff) return
  let files: FileDiff[]
  try { files = await app.diff(repo) } catch { return }
  const turn = c.items.slice(c.items.map((x) => x.kind).lastIndexOf('result') + 1)
  const touched = new Set([...edited, ...turn.flatMap((x) => (x.kind === 'edit' && x.via !== 'command' ? [x.file] : []))])
  const seen = c.diffSeen ?? {}
  const next: Record<string, string> = {}
  for (const f of files) {
    const sig = `${f.added}/${f.removed}`
    next[f.file] = sig
    if (seen[f.file] === sig || touched.has(f.file)) continue
    const [a0 = 0, r0 = 0] = (seen[f.file] ?? '0/0').split('/').map(Number)
    c.items.push({ kind: 'edit', at: new Date().toISOString(), file: f.file, parts: partsOfPatch(f.patch), added: Math.max(0, f.added - a0), removed: Math.max(0, f.removed - r0), via: 'command' })
    if (!c.changed.includes(f.file)) c.changed.push(f.file)
  }
  c.diffSeen = next
}

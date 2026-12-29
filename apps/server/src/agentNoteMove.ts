/**
 * note_move · note_rename의 허락 판정 (12/28 사용자 결정, agentPolicy.ts judge가 읽기 전용 · 계획 승인 전을 막은 뒤 부른다).
 * 옮기기는 두 곳을 고치므로 떠나는 곳과 옮길 곳을 모두 본다. 어느 쪽이든 이 대화가 고치는 곳이 아니면 note_edit · concept_edit와 같게 막거나(전체 범위면) 묻는다.
 * 제목 바꾸기는 자리가 그대로라 그 노트의 자리만 본다.
 * 다른 노트의 링크는 앱이 가리키는 곳만 고친다: 에이전트가 글을 정하지 않으므로 그 노트의 프로젝트는 보지 않는다.
 */
import path from 'node:path'
import { LIBRARY_RID } from '@rw/core'
import type { PolicyCtx, Verdict } from './agentPolicy.js'
import { t } from './i18n.js'

export const NOTE_MOVE = 'note_move', NOTE_RENAME = 'note_rename'
export type PlaceTool = typeof NOTE_MOVE | typeof NOTE_RENAME
export const isPlaceTool = (name: string): name is PlaceTool => name === NOTE_MOVE || name === NOTE_RENAME
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** 이 대화가 고치는 프로젝트들과, 그 범위의 폴더 · 안인지. 판정(agentPolicy.ts)이 건넨다: 여기서 부르면 두 모듈이 서로 물린다 */
export interface MoveScope { projects: readonly string[]; dir: string; holds: (file: string) => boolean }

/** 도구 입력에서 떠나는 곳과 옮길 곳 (to_project가 없으면 같은 곳) */
export const moveEnds = (input: Record<string, unknown>) => { const from = str(input.project); return { from, to: str(input.to_project) || from, file: str(input.file) } }

/** 같은 프로젝트에서 옮긴 뒤의 자리: 주제의 폴더나, 주제가 없으면 notes 폴더. 노트 폴더의 이름은 그대로다. `..`은 풀어서 본다 */
const landsAt = (file: string, group: string) => path.posix.normalize(`workbench/${group ? `topics/${group}` : 'notes'}/${path.posix.basename(path.posix.dirname(file))}/${path.posix.basename(file)}`)

/** 지식 라이브러리는 라이브러리의 대화만, 프로젝트는 제 프로젝트와 함께 고른 것만 */
const canMoveIn = (ctx: PolicyCtx, scope: MoveScope, place: string) => (place === LIBRARY_RID ? ctx.rid === LIBRARY_RID : scope.projects.includes(place))

export function judgeNoteMove(ctx: PolicyCtx, tool: PlaceTool, input: Record<string, unknown>, scope: MoveScope): Verdict {
  const rename = tool === NOTE_RENAME, ends = moveEnds(input), { from, file } = ends, to = rename ? from : ends.to
  const claim = from === ctx.rid ? file : `${from}:${file}`
  const at = `${from === ctx.rid ? '' : `${from} · `}${file}`
  const what = rename ? `${at} → 「${str(input.title).replace(/\s+/g, ' ').trim().slice(0, 120)}」` : `${at} → ${to}${str(input.to_group) ? ` › ${str(input.to_group)}` : ''}`
  const name = rename ? t('노트 제목 바꾸기', 'Rename note') : t('노트 옮기기', 'Move note'), verb = rename ? 'rename' : 'move'
  const self = rename ? 'rename it themselves on the note screen' : 'move it themselves with "Move…" in the ⋯ menu of the note'
  // does: 연구 노트를 고치는 카드라 중앙이 대신 답하지 않는다 (critical.ts criticalCard). once: 한 번의 일이라 「늘」이 없다
  const card = { does: 'edit' as const, once: true, summary: `${name}: ${what}`, key: `${tool}:${what}`, label: `${name} · ${what}`, claim }
  const by = from === ctx.rid ? ctx.claimedBy(file) : ctx.claimedBy(file, from)
  if (by) {
    return {
      kind: 'deny',
      reason: t(`다른 대화(「${by}」)가 고치는 중인 파일입니다: ${file}`, `Another conversation ("${by}") is changing ${file}`),
      message: `Another conversation ("${by}") is changing ${file} right now. Do not ${verb} it; tell the user and try again when that conversation is done.`,
    }
  }
  if (from === ctx.rid && !scope.holds(file)) {
    return {
      kind: 'deny',
      reason: rename ? t(`범위 밖 노트라 제목을 바꾸지 않습니다: ${file}`, `Not renamed: note outside this conversation's scope: ${file}`) : t(`범위 밖 노트라 옮기지 않습니다: ${file}`, `Note outside this conversation's scope: ${file}`),
      message: `${file} is outside this conversation's scope (${scope.dir}). Do not ${verb} it; tell the user what should change and why.`,
    }
  }
  const lands = landsAt(file, str(input.to_group))
  if (!rename && to === ctx.rid && to !== LIBRARY_RID && !scope.holds(lands)) {
    return {
      kind: 'deny',
      reason: t('옮길 곳이 이 대화의 범위 밖이라 옮기지 않습니다', "Not moved: the destination is outside this conversation's scope"),
      message: `The destination (${path.posix.dirname(lands)}) is outside this conversation's scope (${scope.dir}). Nothing was moved. Tell the user what should move and where; they can ${self}.`,
    }
  }
  const outside = [...new Set([from, to])].filter((p) => !canMoveIn(ctx, scope, p))
  if (outside.length) {
    if (ctx.scope.kind === 'all') return { kind: 'ask', ...card }
    const names = outside.map((p) => (p === LIBRARY_RID ? 'the concept library' : p || '(no project)')).join(', ')
    return {
      kind: 'deny',
      reason: rename ? t('이 대화가 고치지 않는 곳의 노트라 제목을 바꾸지 않습니다', 'Not renamed: the note is in a place this conversation does not change') : t('이 대화가 고치지 않는 곳에서 옮기거나 그곳으로 옮기는 일이라 하지 않습니다', 'Not moved: from or to a place this conversation does not change'),
      message: `This conversation may not ${rename ? 'rename notes in' : 'move notes from or into'} ${names} (it changes only ${scope.projects.join(', ')}). Nothing was changed. Tell the user they can ${self}, or call central_help so the central conversation can hand it to the right conversation.`,
    }
  }
  return ctx.mode === 'ask' ? { kind: 'ask', ...card } : { kind: 'allow', claim }
}

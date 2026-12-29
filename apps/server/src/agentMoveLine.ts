/**
 * 에이전트가 노트를 옮긴 뒤 대화에 남기는 줄과 「되돌리기」 (12/28, contract/agentMove.ts). 옮기는 일은 routes/agentMoves.ts가 한다.
 * 되돌리기는 사용자만 하고, 되돌렸다는 사실을 다음 말 앞에 한 번 붙여 전한다 (agentInfoCard.ts): 에이전트가 옮긴 뒤의 경로를 계속 쓰지 않게.
 */
import crypto from 'node:crypto'
import type { Chat } from '@rw/core/contract/agentChats'
import type { MovedLine } from '@rw/core/contract/agentMove'
import { now, wireOf, type Stored } from './agentChatsBase.js'
import type { Answered } from './agentInfoCard.js'
import { NOTE_MOVE, NOTE_RENAME } from './agentNoteMove.js'
import { judge, MCP } from './agentPolicy.js'
import { TopicCardChats } from './agentTopicCard.js'
import { undoChanges } from './fileChanges.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const linesOf = (c: Stored): MovedLine[] => c.packed ? [] : c.items.filter((x): x is MovedLine => x.kind === 'moved')

/** 대화가 잡은 파일의 이름: 다른 프로젝트의 것은 `프로젝트:파일` (agentChatsBase.ts claimedBy) */
const heldAs = (c: Stored, at: MovedLine['to']): string => (at.rid === c.rid ? at.doc : `${at.rid}:${at.doc}`)

const undoneNote = (it: MovedLine): string => it.was !== undefined
  ? `The user undid your rename of the note at ${it.to.doc} (project ${it.to.rid}): its title is "${it.was}" again, not "${it.title}". Do not rename it again unless the user asks.`
  : `The user undid your move of the note "${it.title}": it is back at ${it.from.doc} (project ${it.from.rid}). Do not move it again unless the user asks.`

export abstract class MoveLineChats extends TopicCardChats {
  /**
   * 이 대화가 옮겨도 되는지 옮기기 전에 서버가 한 번 더 본다: 도구를 거치지 않고 부른 길도 대화의 권한을 넘지 못하게 (읽기 전용 · 계획 승인 전 · 범위 · 다른 대화가 잡은 노트).
   * 묻는 판정은 도구를 부를 때 이미 카드로 답을 받았다 (agentChatsRun.ts). 줄을 남길 수 없는 대화면 옮기지 않는다: 되돌릴 줄이 없는 일이 없게
   */
  assertMayMove(id: string, input: { project: string; file: string } & ({ to_project: string; to_group: string | null } | { title: string })): void {
    const c = this.must(id), tool = 'title' in input ? NOTE_RENAME : NOTE_MOVE
    if (c.machine) throw new WorkbenchError(409, t('이 대화에는 바꾼 줄을 남길 수 없어 바꾸지 않았습니다', 'Nothing was changed: this conversation cannot show the change'))
    const v = judge({ rid: c.rid, write: c.write, mode: c.mode, planOk: !!c.planOk, scope: c.scope, repo: '', readable: [], claimedBy: (f, r) => this.claimedBy(id, f, r ?? c.rid) }, `${MCP}${tool}`, input)
    if (v.kind === 'deny') throw new WorkbenchError(403, v.message)
  }

  /** 옮긴 줄을 남기고, 새 자리의 노트도 이 대화가 잡는다 (다른 대화가 그사이 고치지 못하게) */
  noteMoved(id: string, line: Omit<MovedLine, 'kind' | 'at' | 'id'>): void {
    const c = this.must(id), at = heldAs(c, line.to)
    for (const list of [c.claims, c.changed]) if (!list.includes(at)) list.push(at)
    this.push(c, { kind: 'moved', at: now(), id: crypto.randomBytes(6).toString('hex'), ...line })
  }

  /** 사용자가 줄에서 되돌린다 (화면의 길만, routes/agentMoves.ts). skipped = 그사이 바뀌어 그대로 둔 노트 */
  undoMoved(id: string, line: string): { chat: Chat; skipped: string[] } {
    const c = this.must(id), it = linesOf(c).find((x) => x.id === line)
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 되돌렸거나 없는 줄입니다', 'This move was already undone or does not exist'))
    const { skipped } = undoChanges(it.undo)
    // 되돌려 없어진 자리는 잡지 않고 고친 곳에도 두지 않는다. 제목만 바꾼 노트는 자리가 그대로라 둔다
    const gone = heldAs(c, it.to)
    if (gone !== heldAs(c, it.from)) {
      c.claims = c.claims.filter((f) => f !== gone)
      c.changed = c.changed.filter((f) => f !== gone)
    }
    it.answer = 'undone'
    it.answeredAt = now()
    this.touch(c)
    return { chat: wireOf(c), skipped }
  }

  protected override answered(c: Stored): Answered[] {
    return [...super.answered(c), ...linesOf(c).map((card) => ({ card, note: () => undoneNote(card) }))]
  }
}

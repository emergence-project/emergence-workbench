/**
 * 라이브러리에 올리기 (명세 123): 프로젝트에서 승인한 블록을 개념노트로 옮기고, 원래 자리에는 끼워 넣는다.
 * 라이브러리는 프로젝트의 검증에 기대지 않으므로, 옮긴 블록은 라이브러리의 작업에서 다시 검사하고 사용자가 다시 승인한다.
 * 노트 여러 개를 함께 고친다: 하나라도 실패하면 앞에서 고친 것을 되돌린다.
 */
import type { z } from 'zod'
import { cutNoteBlock, LIBRARY_RID, moveBlockRefs } from '@rw/core'
import type { Task } from '@rw/core/contract/tasks'
import type { PromoteBody, VerificationBlock } from '@rw/core/contract/verification'
import type { AgentChats } from '../../agentChats.js'
import { assertUnlocked, readDoc, writeDocBody, type DocPlace } from '../../docs.js'
import { t } from '../../i18n.js'
import { placedBlocks } from '../../noteBlocks.js'
import { WorkbenchError } from '../../workbench.js'
import type { CheckAt } from './check.js'
import { handBlock } from './handOver.js'
import { moving, sharedLabels } from './promotePlan.js'

/** 새 대화에 주는 안내 (영어): 어디에서 검증했고, 무엇을 옮기고, 무엇으로 끝나는지 */
const guide = (from: string, code: string, moves: readonly VerificationBlock[], main: string) => [
  `The user moved these blocks from project "${from}" into the library. Nothing is verified in the library yet: each has a claim in this task, and the user approves each again here.`,
  ...moves.map((b) => `- ${b.label}${b.label === main ? ' (C-01)' : ''} "${b.title}": ${b.claim ? `task ${b.claim.task}, claim ${b.claim.id} of project "${from}"` : 'never verified'}${b.lean ? `; Lean ${b.lean.name} in ${b.lean.file}` : ''}`),
  from === code ? 'The code already lives in this repository. Do not copy it; check it here and report.'
    : `Move the code of these blocks into this repository: the Lean declarations with their @[claim "label"] attribute and everything they need, and the calculation scripts. Read the old task with task_read and project "${from}". Keep one definition in one place: after the check passes here, remove it from "${from}" and let that project import it (Lake require with a git revision, both on the same lean-toolchain and mathlib revision). If the versions differ, leave the old code there and say so in issues.`,
  'Then run the calculations again with task_run_add and the Lean check with verification_check, and report the evidence on every claim of this task.',
].join('\n')

export interface PromoteWith { from: string; own: readonly VerificationBlock[]; code: string | undefined; check?: CheckAt | undefined; known: VerificationBlock[] }
export async function promote(place: DocPlace, { label, concept, seen, start }: z.output<typeof PromoteBody>, { from, own, code, check, known }: PromoteWith, chats: AgentChats | undefined): Promise<Task> {
  if (!code) throw new WorkbenchError(409, t('라이브러리의 검증 코드를 둘 프로젝트를 먼저 고르세요', 'First choose the project that keeps the library\'s verification code'))
  const inLibrary = sharedLabels(place), { moves, stop } = moving(own, inLibrary, label)
  if (stop) throw new WorkbenchError(409, stop)
  const labels = moves.map((b) => b.label!)
  if (labels.length !== seen.length || labels.some((l) => !seen.includes(l))) throw new WorkbenchError(409, t('함께 옮길 블록이 그 사이 바뀌었습니다. 다시 확인하세요', 'The blocks to move changed meanwhile. Check them again'))

  // 쓰기 전에 새 글을 모두 만든다
  const target = readDoc(place, LIBRARY_RID, concept), there = new Set(labels)
  assertUnlocked(target)
  const inTarget = new Set(placedBlocks(place.wbOf(LIBRARY_RID), true).flatMap(({ block: b }) => (b.doc === target.doc && b.label ? [b.label] : [])))
  const title = target.title.replace(/[[\]|#^]/g, ' ').replace(/\s+/g, ' ').trim(), away = (l: string) => (there.has(l) ? `${title}#^${l}` : null)
  const texts = new Map<string, string>(), notes = [...new Set(moves.map((b) => b.doc))].map((doc) => {
    const note = readDoc(place, from, doc)
    assertUnlocked(note)
    let body = note.body
    for (const b of moves.filter((x) => x.doc === doc)) {
      const cut = cutNoteBlock(body, b.label!, `![[${away(b.label!)}]]`)
      if (!cut) throw new WorkbenchError(409, t('그 사이 노트가 바뀌었습니다. 다시 하세요', 'The note changed meanwhile. Try again'))
      texts.set(b.label!, moveBlockRefs(cut.text.replace(/\r\n/g, '\n'), (l) => (there.has(l) || inTarget.has(l) ? `#^${l}` : null)))
      body = cut.rest
    }
    return { rid: from, doc: note.doc, was: note, body: moveBlockRefs(body, away) }
  })
  const added = `${target.body.trimEnd()}\n\n${labels.map((l) => texts.get(l)!).join('\n\n')}\n`

  const done: { rid: string; doc: string; was: string; hash: string }[] = []
  const write = (rid: string, doc: string, was: { body: string; hash: string }, body: string) => { const now = writeDocBody(place, rid, doc, body, was.hash); done.push({ rid, doc: now.doc, was: was.body, hash: now.hash }) }
  try {
    write(LIBRARY_RID, target.doc, target, added)
    for (const n of notes) write(n.rid, n.doc, n.was, n.body)
    const now = placedBlocks(place.wbOf(LIBRARY_RID), true).find((p) => p.block.label === label)!.block
    const rest = moves.filter((b) => b.label !== label).map((b) => ({ statement: b.body.trim(), block: b.label! }))
    return await handBlock(place, LIBRARY_RID, { block: { doc: now.doc, n: now.n, kind: now.kind, title: now.title, body: now.body }, start }, chats, check, { shared: code, known, moved: { from, rest, guide: guide(from, code, moves, label) } })
  } catch (e) {
    // 그 사이 다른 곳에서 고친 노트는 건드리지 않는다: 지문이 다르면 쓰지 않는다
    const left = done.reverse().filter((d) => { try { writeDocBody(place, d.rid, d.doc, d.was, d.hash); return false } catch { return true } })
    if (left.length) throw new WorkbenchError(500, t(`올리지 못했고, 다음 노트를 되돌리지 못했습니다: ${left.map((d) => d.doc).join(', ')}. ${(e as Error).message}`, `Not moved, and these notes could not be restored: ${left.map((d) => d.doc).join(', ')}. ${(e as Error).message}`))
    throw e
  }
}

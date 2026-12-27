/**
 * 블록 맡기기 (명세 123): 노트의 블록 하나를 새 작업의 주장 C-01로 만들어 새 대화에 맡긴다.
 * 작업을 만들고 대화를 여는 길은 본체의 「작업 추가」와 같다(taskStart.ts). 여기서는 1절의 글과 주장, 새 대화에 줄 안내만 정한다.
 */
import type { z } from 'zod'
import { blockKindName, LIBRARY_RID } from '@rw/core'
import type { Task } from '@rw/core/contract/tasks'
import type { HandBlockBody, VerificationBlock } from '@rw/core/contract/verification'
import { canHandOver } from '@rw/core/plugins/verification'
import type { AgentChats } from '../../agentChats.js'
import type { DocPlace } from '../../docs.js'
import { t } from '../../i18n.js'
import { labelBlock, placedBlocks } from '../../noteBlocks.js'
import { writesFormat2 } from '../../taskFormat2.js'
import { startTask } from '../../taskStart.js'
import { TITLE_MAX } from '../../tasks.js'
import { WorkbenchError } from '../../workbench.js'
import type { CheckAt } from './check.js'
import { verificationList } from './list.js'
import { materialText } from './material.js'

/** 새 대화에 주는 안내 (도구 안내처럼 영어) */
const guide = (label: string) => [
  `Claim C-01 already holds the block (label ${label}). Report on that claim: task_read for baseHash, then task_report claims.update with id C-01 and its evidence, condition and question. Do not add a second claim for the same statement.`,
  'First search with verification_find whether this is already verified in another project or in Mathlib. If it is, link it and check its conditions here. If not, write what you searched for in the process section.',
  'Look for a counterexample by computation first, and say what range you covered. If you find one, set negative: true with the run as evidence. If not, prove as much as the statement needs. Log every calculation and formal check with task_run_add, and give each calculation its finding.',
  'Do not edit the block in the note. If the statement has to change, say how in the claim question and let the user decide. If you use another theorem, list it in uses of the claim with each of its conditions checked here; one whose conditions do not hold is refused.',
  'When a method fails, add it to tried of the claim at once, with the run, counterexample or error that shows it. That does not change the state of the claim.',
].join('\n')

/** 라이브러리의 블록을 맡은 대화는 짝 저장소에서 연다: 코드는 그곳에 있고, 작업은 라이브러리에 있다 */
const sharedGuide = `This block belongs to the knowledge library, and so does its task: pass project "${LIBRARY_RID}" to task_read (with the task id), task_run_add (with taskId) and task_report. The code belongs to this repository, the one that keeps the code shared by every project: pass this project to verification_check and verification_result, and give files in task_run_add relative to this repository. Do not rest on anything that is only verified in a single project; bring it here first.`

/** 라이브러리에 올린 블록 (promote.ts): 함께 옮긴 블록과, 원래 프로젝트와, 새 대화에 줄 안내 */
export interface Moved { from: string; rest: { statement: string; block: string }[]; guide: string }

/** shared = 라이브러리의 블록일 때 코드를 둘 짝 저장소(없으면 거절). known = 시작 자료로 함께 줄 라이브러리의 블록 */
export async function handBlock(place: DocPlace, rid: string, { block: seen, note, start, material = true }: z.output<typeof HandBlockBody>, chats: AgentChats | undefined, check?: CheckAt, { shared, known = [], moved }: { shared?: string | undefined; known?: VerificationBlock[]; moved?: Moved } = {}, now = new Date()): Promise<Task> {
  const wb = place.wbOf(rid), library = rid === LIBRARY_RID
  if (library && !shared) throw new WorkbenchError(409, t('라이브러리의 검증 코드를 둘 저장소를 먼저 고르세요 (기계 검증 › 검사 설정)', 'First choose the repository that keeps the library\'s verification code (Machine verification > Check settings)'))
  // 노트에 이름표를 적기 전에 거절할 것을 먼저 본다
  if (!writesFormat2(wb)) throw new WorkbenchError(409, t('이 프로젝트는 작업 형식 2를 켜지 않아 맡길 수 없습니다', 'This project has not turned on task format 2, so blocks cannot be handed over'))
  const busy = () => new WorkbenchError(409, t('이미 맡긴 블록입니다. 그 작업에서 의견을 보내 이어 가세요', 'This block is already handed over. Send a comment in its task to continue'))
  const list = (await verificationList(wb, place.lib, null, check)).blocks
  const current = list.find((b) => b.doc === seen.doc && b.n === seen.n)
  if (current && !canHandOver(current.state, !!current.claim?.closed)) throw busy()
  // 여기부터는 동기다: 다른 요청이 끼어 같은 블록을 두 번 맡기지 않는다 (taskStart.ts와 같다)
  const label = labelBlock(place, rid, seen)
  // 이름표를 막 붙인 블록이면 앞에서 읽은 목록에 아직 없다
  const more = material ? materialText(wb, [...list.map((b) => (b === current ? { ...b, label } : b)), ...known], label) : ''
  const kind = blockKindName(seen.kind), found = placedBlocks(wb).find((p) => p.block.label === label)?.block
  const first = seen.body.split('\n').find((l) => l.trim())?.trim() ?? label
  const title = [...`${kind}: ${seen.title || first}`].slice(0, TITLE_MAX).join('')
  const quoted = seen.body.trim().split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n')
  const goal = [
    seen.kind === 'definition' ? t('이 정의가 뜻한 대로인지, 답을 아는 예에서 확인한다.', 'Check that this definition means what it should, on examples with known answers.') : t('이 문장이 참인지 확인한다.', 'Check whether this statement is true.'),
    `> **${kind}**${seen.title ? ` (${seen.title})` : ''}\n>\n${quoted}`,
    `${t('출처', 'Source')}: ${found?.note ?? seen.doc} (${seen.doc}, ${label})`,
    ...(note?.trim() ? [note.trim()] : []),
  ].join('\n\n')
  const end = seen.kind === 'definition'
    ? t('주장 C-01에 답을 아는 예에서 계산한 값과, 알려진 답과 견준 결과가 근거로 있다.', 'Claim C-01 has values computed on examples with known answers, compared with those answers, as evidence.')
    : t('주장 C-01에 근거가 있다: 반례, 또는 범위를 적은 계산이나 증명.', 'Claim C-01 has evidence: a counterexample, or a computation with its range or a proof.')
  return startTask(wb, library ? { rid: shared!, also: [rid, ...(moved && moved.from !== shared ? [moved.from] : [])] } : rid, { title, task: goal, endCondition: end, references: [seen.doc], slug: `${seen.kind}-${label}`, start }, chats, now, { statement: seen.body.trim(), block: label, ...(moved && { rest: moved.rest }), more: [guide(label), ...(library ? [sharedGuide] : []), ...(moved ? [moved.guide] : []), ...(more ? [more] : [])].join('\n\n') }).task
}

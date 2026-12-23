/**
 * 뜻 점검 (명세 123 차례 4): 검증한 것(Lean 문장이나 계산)이 블록의 글과 같은 뜻인지, 검증하지 않은 새 대화가 본다.
 * - 대화는 사용자가 연다. 받는 것은 블록의 글과 정의, Lean 문장, 계산의 명령 · 코드 · 결과뿐이고, 검증한 대화의 설명과 판정은 주지 않는다.
 * - 결과는 앱이 연 그 대화에서만 받는다. 그래서 검증한 대화가 자기 일을 점검하지 못한다.
 * - 기록의 정본은 저장소의 workbench/verification/meaning/<이름표>.json이다. 점검한 것의 지문을 함께 적어, 그 뒤 바뀌면 「다시 확인」이 붙는다.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { blockKindName, blocksBehind } from '@rw/core'
import type { TaskStart } from '@rw/core/contract/tasks'
import type { MeaningBody, VerificationBlock } from '@rw/core/contract/verification'
import type { LinkedClaim } from '@rw/core/plugins/verification'
import { writeAtomic } from '../../fsutil.js'
import { t } from '../../i18n.js'
import { placedBlocks } from '../../noteBlocks.js'
import { planClaims, takePrints } from '../../taskMarks.js'
import { readRuns } from '../../taskRuns.js'
import { WorkbenchError, type Workbench } from '../../workbench.js'

export const MEANING_DIR = 'workbench/verification/meaning'
const Seen = z.object({ block: z.string(), lean: z.string().optional(), runs: z.string().optional() })
/** 무엇을 점검했는지의 지문: 글(과 그 뜻이 기대는 정의), Lean 문장, 계산(실행 기록과 그 파일) */
export type Seen = z.infer<typeof Seen>
const Saved = z.object({ format: z.literal(1), at: z.string(), agent: z.string(), model: z.string().optional(), result: z.enum(['same', 'different']), statement: z.string(), differences: z.array(z.string()), seen: Seen })
type Saved = z.infer<typeof Saved>
type Lean = VerificationBlock['lean']

const sha = (v: unknown) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex')
const LABEL = /^[a-z0-9]{5}$/
const fileOf = (repo: string, label: string) => path.join(repo, MEANING_DIR, `${label}.json`)
export function readMeaning(repo: string, label: string): Saved | undefined {
  if (!LABEL.test(label)) return undefined
  try { return Saved.parse(JSON.parse(fs.readFileSync(fileOf(repo, label), 'utf8'))) } catch { return undefined }
}

/** 지금 것의 지문. 파일을 해시하므로 점검한 적이 있는 블록과 점검을 시작할 때만 부른다 */
export async function seenNow(wb: Workbench, library: string | undefined, linked: LinkedClaim, lean: Lean): Promise<Seen> {
  const [p] = await takePrints(planClaims(wb, linked.task, [linked.claim], library))
  const of = (...kinds: string[]) => (p?.parts ?? []).filter((x) => kinds.includes(x.kind)).map((x) => [x.kind, x.ref ?? x.path ?? '', x.hash ?? x.why ?? ''])
  const runs = linked.claim.evidence.some((e) => e.kind === 'run') ? of('run', 'file') : []
  return { block: sha(of('block', 'block-ref')), ...(lean && { lean: sha([lean.name, lean.statement]) }), ...(runs.length && { runs: sha(runs) }) }
}
/** 점검한 뒤 바뀐 것. Lean 결과가 이 컴퓨터에 없으면(다른 컴퓨터) 문장을 견줄 수 없어 바뀌었다고 하지 않는다 */
export const meaningStale = (was: Seen, now: Seen): ('block' | 'lean' | 'runs')[] =>
  (['block', 'lean', 'runs'] as const).filter((k) => (k === 'lean' ? now.lean !== undefined && now.lean !== was.lean : now[k] !== was[k]))

/** 앱이 점검하라고 연 대화 (이 컴퓨터에만) */
const Asked = z.record(z.string(), z.object({ rid: z.string(), label: z.string(), seen: Seen }))
const ASKED_MAX = 500
const askedFile = (configDir: string) => path.join(configDir, 'verification', 'meaning.json')
function asked(configDir: string): z.infer<typeof Asked> { try { return Asked.parse(JSON.parse(fs.readFileSync(askedFile(configDir), 'utf8'))) } catch { return {} } }

/** 새 대화에 줄 글. 검증한 대화의 말(주장의 조건 · 근거의 글 · 보고)은 넣지 않는다 */
function materials(wb: Workbench, linked: LinkedClaim, label: string, lean: Lean): string {
  const all = placedBlocks(wb).map(({ block, refs }) => ({ ...block, refs })), own = all.find((b) => b.label === label)
  if (!own) throw new WorkbenchError(404, t('블록을 찾을 수 없습니다', 'The block was not found'))
  const text = (b: { kind: typeof own.kind; title: string; body: string }) => `${blockKindName(b.kind)}${b.title ? ` (${b.title})` : ''}:\n${b.body.trim()}`
  const behind = blocksBehind(all, own).flatMap(({ block }) => (block ? [text(block)] : []))
  const runs = readRuns(wb, linked.task).runs, cited = linked.claim.evidence.flatMap((e) => (e.kind === 'run' ? runs.filter((r) => r.id === e.ref) : []))
  return [
    `# The block (label ${label})\n${text(own)}`,
    ...(behind.length ? [`# Definitions it uses\n${behind.join('\n\n')}`] : []),
    ...(lean ? [`# The Lean statement that was checked\n${lean.name} in ${lean.file}${lean.line ? `:${lean.line}` : ''}\n${lean.statement}${lean.assumes.length ? `\nHypotheses not proved yet: ${lean.assumes.join(', ')}` : ''}`] : []),
    ...(cited.length ? [`# The computations that were run\n${cited.map((r) => `${r.id}: ${r.cmd}${r.in?.length ? `\nFiles: ${r.in.map((x) => x.replace(/#[0-9a-f]{7,64}$/i, '')).join(', ')}` : ''}${r.finding ? `\nReported finding: ${JSON.stringify(r.finding)}` : ''}`).join('\n\n')}`] : []),
  ].join('\n\n')
}

const GUIDE = `You check meaning, not truth. Another conversation did the verification below; you did not, and you must judge from the code itself. Do not open its task, report or conversation.
1. Read the Lean statement (follow every definition in it to its source) or the code of the computations, and write what was actually checked as one self-contained mathematical statement in Markdown with LaTeX: objects, hypotheses, conclusion, and for a computation the range and the tolerance. Write it from the code, before comparing it with the block.
2. Then compare it with the block's text: quantifiers and their order, hypotheses added or missing, dimensions and ranges, constants, bases of logarithms, strict or not, empty and degenerate cases, and whether the definitions mean the same.
3. Report once with the tool verification_meaning: result same or different, statement (from step 1), and for different, each difference as one short question the user can answer without reading Lean. A hypothesis not proved yet is not a difference, but it belongs in the statement.
Change no file.`

export interface ChatDoor { create(body: TaskStart & { rid: string; text: string; title: string }, link: Record<string, never>, prompt: string): { id: string } }
/** 사용자가 연다: 새 대화에 자료를 주고, 그 대화를 기억한다 */
export async function startMeaning(wb: Workbench, library: string | undefined, configDir: string, o: { rid: string; label: string; title: string; linked: LinkedClaim | undefined; lean: Lean; start: TaskStart }, chats: ChatDoor | undefined): Promise<string> {
  if (!chats) throw new WorkbenchError(409, t('이 앱에서는 대화를 열 수 없습니다', 'Conversations are not available in this app'))
  if (!o.linked || (!o.lean && !o.linked.claim.evidence.some((e) => e.kind === 'run'))) throw new WorkbenchError(409, t('아직 견줄 Lean 문장이나 계산이 없습니다', 'There is no Lean statement or computation to compare yet'))
  const seen = await seenNow(wb, library, o.linked, o.lean), given = materials(wb, o.linked, o.label, o.lean)
  const shown = t(`「${o.title}」의 글과 검증한 것이 같은 뜻인지 점검해 주세요.`, `Check whether what was verified means the same as the text of "${o.title}".`)
  const chat = chats.create({ ...o.start, rid: o.rid, text: shown, title: t(`뜻 점검: ${o.title}`, `Meaning check: ${o.title}`) }, {}, `${GUIDE}\n\n${given}`).id
  fs.mkdirSync(path.dirname(askedFile(configDir)), { recursive: true })
  writeAtomic(askedFile(configDir), JSON.stringify(Object.fromEntries([...Object.entries(asked(configDir)), [chat, { rid: o.rid, label: o.label, seen }]].slice(-ASKED_MAX))))
  return chat
}

/** 점검한 대화의 보고. 다시 보고하면 앞의 것을 바꾼다 (앞의 것은 git 이력에 있다) */
export function saveMeaning(wb: Workbench, configDir: string, rid: string, b: z.output<typeof MeaningBody>, by: { agent: string; model?: string | undefined }, now = new Date()): void {
  const ask = asked(configDir)[b.chat]
  if (ask?.rid !== rid || ask.label !== b.label) throw new WorkbenchError(403, t('뜻 점검은 앱이 그 블록을 점검하라고 연 대화만 보고합니다. 검증한 대화는 자기 일을 점검하지 못합니다', 'Only the conversation that the app opened to check this block reports its meaning. The conversation that verified it cannot check its own work'))
  if (b.result === 'different' && !b.differences.length) throw new WorkbenchError(400, t('다르면 갈리는 점을 하나 이상 적어야 합니다', 'Give at least one difference when the result is different'))
  if (b.result === 'same' && b.differences.length) throw new WorkbenchError(400, t('갈리는 점이 있으면 결과는 different입니다', 'With differences the result is different'))
  const file = fileOf(wb.repo, b.label), dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true })
  if (fs.realpathSync(dir) !== path.join(fs.realpathSync(wb.repo), MEANING_DIR)) throw new WorkbenchError(409, t('기록할 폴더가 링크라 적지 않습니다', 'Not written: the folder is a link'))
  writeAtomic(file, `${JSON.stringify({ format: 1, at: now.toISOString(), agent: by.agent, ...(by.model && { model: by.model }), result: b.result, statement: b.statement, differences: b.differences, seen: ask.seen } satisfies Saved, null, 1)}\n`)
}

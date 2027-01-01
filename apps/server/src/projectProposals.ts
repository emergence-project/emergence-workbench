/**
 * 프로젝트 제안의 저장 (명세 164): 제안 하나에 파일 하나, workbench/proposals/<날짜>-<이름>.md (docs/repo-format.md §7.2).
 * 여러 컴퓨터가 따로 더해도 같은 파일을 고치지 않는다. 앱이 쓰는 칸은 머리말뿐이고, 모르는 칸과 본문은 그대로 둔다.
 * 읽지 못하는 파일은 까닭과 함께 알리고 쓰지 않는다. 상태는 저장하지 않고 판정과 답에서 읽는다(core proposalState)
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { CLAIM_ID, type Task } from '@rw/core/contract/tasks'
import * as C from '@rw/core/contract/projectProposals'
import { frontMatter, proposalState, stamp } from '@rw/core'
import { hashOf, isBackupCopy, localDate, writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { bibKeys } from './libraryBib.js'
import { langFileCache } from './readCache.js'
import { datedId } from './taskId.js'
import { createTask, readTask, scanTasks, taskExists, type NewTask } from './tasks.js'
import { readRuns } from './taskRuns.js'
import { assertRealInside, ConflictError, WorkbenchError, type Workbench } from './workbench.js'

export const PROPOSALS_DIR = 'proposals'
const dirOf = (wb: Workbench) => path.join(wb.root, PROPOSALS_DIR)
const bad = (ko: string, en: string, status = 400) => new WorkbenchError(status, t(ko, en))
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {})

type Kept = Omit<C.Proposal, 'state'>
const Stored = C.Proposal.omit({ state: true })

function parse(id: string, file: string, text: string): Kept {
  const front = frontMatter(text)
  if (!front) throw bad('머리말(---)이 없습니다', 'No front matter (---)', 422)
  let y: Record<string, unknown>
  try { y = rec(YAML.parse(front.yaml, { schema: 'core' })) } catch (e) { throw bad(`YAML 오류: ${String(e).split('\n')[0]}`, `YAML error: ${String(e).split('\n')[0]}`, 422) }
  const got = Stored.safeParse({
    id, file, hash: hashOf(text), what: y.what, evidence: y.evidence, expect: y.expect, firstCheck: y['first-check'], done: y.done,
    ...(y.again !== undefined && { again: y.again }), from: y.from, agent: y.agent, ...(y.model !== undefined && { model: y.model }), created: y.created,
    verdicts: y.verdicts ?? [], answers: y.answers ?? [],
  })
  if (got.success) return got.data
  const at = got.error.issues[0]
  throw bad(`칸을 읽지 못했습니다: ${at?.path.join('.')} (${at?.message})`, `Could not read a field: ${at?.path.join('.')} (${at?.message})`, 422)
}

/** 읽지 못한 까닭도 함께 기억한다 */
const scanned = langFileCache((text, p): { ok: Kept } | { error: string } => {
  try { return { ok: parse(path.basename(p, '.md'), path.posix.join(path.basename(path.dirname(path.dirname(p))), PROPOSALS_DIR, path.basename(p)), text) } } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
}, { settle: true, max: 2000 })

const withState = (p: Kept): C.Proposal => ({ ...structuredClone(p), state: proposalState(p, localDate()) })

/** 제안 모두 (새것부터)와 읽지 못한 파일 */
export function scanProposals(wb: Workbench): Pick<C.ProposalList, 'proposals' | 'broken'> {
  const dir = dirOf(wb), out: Pick<C.ProposalList, 'proposals' | 'broken'> = { proposals: [], broken: [] }
  const rel = (n: string) => path.posix.join(path.basename(wb.root), PROPOSALS_DIR, n)
  let names: string[]
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.md') && !n.startsWith('.')) } catch (e) {
    if (!(e instanceof Error && 'code' in e && e.code === 'ENOENT')) out.broken.push({ file: path.posix.join(path.basename(wb.root), PROPOSALS_DIR), message: t('폴더를 읽지 못했습니다.', 'Could not read the folder.') })
    return out
  }
  for (const n of names) {
    const fail = (message: string) => out.broken.push({ file: rel(n), message })
    if (isBackupCopy(n)) { fail(t('백업 동기화가 남긴 GitHub 쪽 사본입니다. 원본과 견주어 합친 뒤 이 파일을 지우세요.', 'A GitHub-side copy left by backup sync. Compare it with the original, merge, then delete this file.')); continue }
    if (!C.PROPOSAL_ID.test(n.slice(0, -3))) { fail(t('파일 이름은 YYYY-MM-DD-영문이름.md로 적으세요.', 'Name the file YYYY-MM-DD-name.md (name in English letters).')); continue }
    try {
      const p = path.join(dir, n)
      if (!fs.lstatSync(p).isFile()) { fail(t('일반 파일이 아닙니다. 링크·폴더는 읽지 않습니다.', 'Not a regular file. Links and folders are not read.')); continue }
      const got = scanned(p)
      if ('ok' in got) out.proposals.push(withState(got.ok)); else fail(got.error)
    } catch (e) { fail(t(`파일을 읽지 못했습니다: ${String(e)}`, `Could not read the file: ${String(e)}`)) }
  }
  out.proposals.sort((a, b) => b.created.localeCompare(a.created) || b.id.localeCompare(a.id))
  return out
}

export function readProposal(wb: Workbench, id: string): C.Proposal {
  if (!C.PROPOSAL_ID.test(id)) throw bad(`제안 id가 아님: ${id}`, `Not a proposal id: ${id}`)
  const p = path.join(dirOf(wb), `${id}.md`)
  if (!fs.lstatSync(p, { throwIfNoEntry: false })?.isFile()) throw bad(`제안이 없음: ${id}`, `No such proposal: ${id}`, 404)
  return withState(parse(id, path.posix.join(path.basename(wb.root), PROPOSALS_DIR, `${id}.md`), fs.readFileSync(p, 'utf8')))
}

/** 라이브러리에서 근거의 자리를 찾는 법 (라이브러리가 없으면 없음) */
export interface ProposalPlaces { library?: string | undefined; concept?: ((name: string) => boolean) | undefined }

/** 그 자리가 정말 있나. 없으면 까닭 한 줄. 적은 말이 맞는지는 거르는 대화가 열어 본다 */
function missingPlace(wb: Workbench, e: C.ProposalEvidence, io: ProposalPlaces): string | undefined {
  const [ref = '', part] = [e.ref.replace(/#.*$/s, '').trim(), /#(.+)$/s.exec(e.ref)?.[1]?.trim()]
  if (e.kind === 'file') {
    if (!ref || path.isAbsolute(ref)) return t(`저장소 안의 경로가 아닙니다: ${e.ref}`, `Not a path inside the repository: ${e.ref}`)
    try { assertRealInside(wb.repo, path.resolve(wb.repo, ref), 'x'); return undefined } catch { return t(`저장소에 없는 파일입니다: ${ref}`, `No such file in the repository: ${ref}`) }
  }
  if (e.kind === 'task') {
    if (!taskExists(wb, ref)) return t(`없는 작업입니다: ${ref}`, `No such task: ${ref}`)
    if (!part) return undefined
    const has = CLAIM_ID.test(part) ? readTask(wb, ref).v2?.claims.some((c) => c.id === part) : readRuns(wb, ref).runs.some((r) => r.id === part)
    return has ? undefined : t(`작업 ${ref}에 ${part}가 없습니다`, `Task ${ref} has no ${part}`)
  }
  // 라이브러리가 없어 찾지 못하는 개념노트도 받지 않는다 (C1)
  if (e.kind === 'concept') return io.concept?.(ref) ? undefined : t(`라이브러리에 없는 개념노트입니다: ${ref}`, `No such concept note in the library: ${ref}`)
  // DOI · arXiv · 주소는 앱이 열어 보지 않는다
  if (/^(?:https?:\/\/|doi:|arxiv:|10\.\d{4,}\/)\S+$/i.test(e.ref)) return undefined
  const bib = io.library && path.join(io.library, 'references.bib')
  const keys = bib && fs.existsSync(bib) ? bibKeys(fs.readFileSync(bib, 'utf8')) : []
  return keys.includes(ref) ? undefined : t(`references.bib에 없는 문헌입니다: ${e.ref}. 라이브러리에 없는 문헌은 DOI나 주소로 적습니다`, `Not a key in references.bib: ${e.ref}. For a paper outside the library give its DOI or address`)
}

const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s.,·]+/g, ' ').trim()

/** 제안하기. by = 앱이 적는 나온 곳 */
export function addProposal(wb: Workbench, body: C.ProposalBody, by: { agent: string; model?: string | undefined; task?: string | undefined }, io: ProposalPlaces, now = new Date()): C.Proposal {
  const { chat, slug, again, ...given } = body
  const missing = body.evidence.flatMap((e) => missingPlace(wb, e, io) ?? [])
  if (missing.length) throw bad(`근거의 자리를 열 수 없어 받지 않았습니다. ${missing.join(' · ')}`, `Not accepted: a place of evidence cannot be opened. ${missing.join(' · ')}`)
  const had = scanProposals(wb).proposals
  if (again && !had.some((p) => p.id === again.id)) throw bad(`again: 없는 제안입니다: ${again.id}`, `again: no such proposal: ${again.id}`)
  const same = again ? undefined : had.find((p) => plain(p.what) === plain(body.what))
  if (same) throw bad(`같은 제안이 이미 있습니다: ${same.id}. 달라진 것이 있으면 again에 적어 다시 냅니다`, `The same proposal exists: ${same.id}. If something changed, send it with again`, 409)
  const what = given.what.replace(/\s+/g, ' ')
  const id = datedId(what, localDate(now), slug, 'proposal', (x) => fs.lstatSync(path.join(dirOf(wb), `${x}.md`), { throwIfNoEntry: false }) !== undefined)
  const front = {
    what, evidence: given.evidence, expect: given.expect, 'first-check': given.firstCheck, done: given.done, ...(again && { again }),
    from: { chat, ...(by.task && { task: by.task }) }, agent: by.agent, ...(by.model && { model: by.model }), created: stamp('space', now),
  }
  writeAtomic(path.join(dirOf(wb), `${id}.md`), `---\n${YAML.stringify(front, { lineWidth: 0 })}---\n`)
  return readProposal(wb, id)
}

/** 머리말의 목록 칸 하나에 덧붙인 글 (모르는 칸 · 주석 · 본문은 그대로) */
function appended(wb: Workbench, p: C.Proposal, key: 'verdicts' | 'answers', item: Record<string, unknown>): { file: string; text: string } {
  const file = path.join(dirOf(wb), `${p.id}.md`), text = fs.readFileSync(file, 'utf8'), front = frontMatter(text)
  if (hashOf(text) !== p.hash || !front) throw new ConflictError(t('그새 파일이 바뀌었습니다. 다시 읽은 뒤 고치세요', 'The file changed in the meantime. Read it again, then edit'), hashOf(text))
  const doc = YAML.parseDocument(front.yaml)
  if (doc.has(key)) doc.addIn([key], item); else doc.set(key, doc.createNode([item]))
  return { file, text: `---\n${doc.toString({ lineWidth: 0 })}---\n${front.body}` }
}

/**
 * 거르기의 판정. 부르는 곳이 앱이 연 거르는 대화인지 먼저 본다(routes/projectProposals.ts).
 * 하나라도 틀리면 아무것도 적지 않는다. 제안한 대화는 자기 제안을 거르지 못하고, 사용자가 답한 제안은 다시 판정하지 않는다
 */
export function screenProposals(wb: Workbench, body: C.ProposalScreenBody, now = new Date()): number {
  const seen = new Set<string>()
  const writes = body.items.map(({ id, ...v }) => {
    const p = readProposal(wb, id)
    if (seen.has(id)) throw bad(`${id}: 한 번에 판정 하나만 적습니다`, `${id}: give one verdict per proposal`)
    seen.add(id)
    if (p.from.chat === body.chat) throw bad(`${id}: 제안한 대화는 자기 제안을 거르지 못합니다`, `${id}: the conversation that proposed it cannot screen it`, 403)
    if (p.answers.length) throw bad(`${id}: 사용자가 이미 답했습니다`, `${id}: the user already answered it`, 409)
    if (v.verdict === 'drop' && v.criterion === undefined) throw bad(`${id}: 거르려면 어긋난 기준의 번호(criterion)를 적습니다`, `${id}: drop needs criterion, the number of the criterion it fails`)
    if (v.verdict === 'merge' && (!v.into || v.into === id || !(taskExists(wb, v.into) || fs.existsSync(path.join(dirOf(wb), `${v.into}.md`))))) throw bad(`${id}: 합칠 제안이나 작업의 id(into)를 적습니다`, `${id}: merge needs into, the id of another proposal or a task`)
    return appended(wb, p, 'verdicts', { verdict: v.verdict, reasons: v.reasons, ...(v.verdict === 'drop' && { criterion: v.criterion }), ...(v.verdict === 'merge' && { into: v.into }), at: stamp('space', now), chat: body.chat })
  })
  for (const w of writes) writeAtomic(w.file, w.text)
  return writes.length
}

/** 사용자의 답. 부르는 곳이 에이전트의 요청을 먼저 거절한다 */
export function answerProposal(wb: Workbench, id: string, body: C.ProposalAnswerBody, now = new Date()): C.Proposal {
  const p = readProposal(wb, id)
  if (p.hash !== body.baseHash) throw new ConflictError(t('그새 제안이 바뀌었습니다. 다시 읽은 뒤 답하세요', 'The proposal changed in the meantime. Read it again, then answer'), p.hash)
  if (p.state === 'task') throw bad('이미 작업으로 만든 제안입니다', 'This proposal is already a task', 409)
  if (body.answer === 'later' && body.until <= localDate(now)) throw bad('내일이나 그 뒤의 날을 고르세요', 'Pick tomorrow or a later day')
  const { file, text } = appended(wb, p, 'answers', {
    answer: body.answer, at: stamp('space', now), ...(body.answer === 'later' && { until: body.until }), ...(body.answer === 'no' && body.reason && { reason: body.reason }),
  })
  writeAtomic(file, text)
  return readProposal(wb, id)
}

/**
 * 작업으로 만들기 (C4): 작업은 하나만 만들고 대화는 열지 않는다. 작업은 참고 자료로 제안의 파일을, 제안은 답으로 작업의 id를 가리킨다.
 * 이미 만든 작업이 있으면 그 작업을 돌려준다. 작업만 남고 답을 적지 못한 때에도 참고 자료로 찾아 잇는다. 부르는 곳이 에이전트의 요청을 먼저 거절한다
 */
export function taskFromProposal(wb: Workbench, { id, baseHash }: NonNullable<NewTask['proposal']>, input: NewTask, now = new Date()): Task {
  if (input.start || input.record) throw bad('제안에서 만드는 작업은 대화를 열지 않습니다', 'A task made from a proposal does not open a conversation')
  const p = readProposal(wb, id)
  const linked = p.answers.at(-1)?.task
  if (p.state === 'task' && linked && taskExists(wb, linked)) return readTask(wb, linked)
  if (p.hash !== baseHash) throw new ConflictError(t('그새 제안이 바뀌었습니다. 다시 읽은 뒤 답하세요', 'The proposal changed in the meantime. Read it again, then answer'), p.hash)
  const made = scanTasks(wb).tasks.find((x) => x.references[0] === p.file)
    ?? createTask(wb, { ...input, references: [p.file, ...(input.references ?? []).filter((r) => r.trim() !== p.file)] }, now)
  const { file, text } = appended(wb, p, 'answers', { answer: 'task', at: stamp('space', now), task: made.id })
  writeAtomic(file, text)
  return made
}

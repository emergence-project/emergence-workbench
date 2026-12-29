/**
 * 에이전트가 글로만 답하는 일 (명세 133 PR 5): 말로 맡긴 고침(words) · 직접 고친 잠긴 글의 여파(impact) · 승인하기 전의 견줌(compare) · 완료의 확인(done, PR 2c · appDocsDone.ts).
 * 대화가 고친 글을 도구로 내는 길은 없다. 그래서 「읽기만」으로 연 앱 고치기 대화에 물어 마지막 글을 읽는다. 「읽기만」은 지금의 판정(agentPolicy.ts)이
 * 이미 파일 고치기를 거절하므로 허락 판정은 바뀌지 않는다. 고친 글은 바뀌는 덩어리만 받아(SEARCH/REPLACE) 앱이 넣는다: 다른 줄은 바이트까지 그대로다.
 * 낸 글은 이 컴퓨터에만 둔다. 사용자가 「승인」을 누르기 전에는 파일도 PR도 생기지 않는다 (appDocsWrite.ts approveWords)
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { applyPatches, compareDoc, comparedSum, DOC_PR, docHunks, docWay, GOAL_CONDITIONS, goalConditions, goalId, goalParts, hasChange, oneLineWords, privateIn, readPatches, sameCompared, specApproval, specCompare, specFrontMatter, withBody, type SpecDoc } from '@rw/core'
import { APP_RID } from '@rw/core/contract/agentChats'
import { AppDocCheck, type AppDocBundle, type AppDocCheckBody, type AppDocs, type AppDocWritten } from '@rw/core/contract/appDocs'
import type { EntrustGoal } from '@rw/core/contract/entrust'
import { z } from 'zod'
import { LIVE } from './agentChatsStored.js'
import type { AppDocsReader, DocNow } from './appDocs.js'
import { bundleMoved, sectionsSum, sha256 } from './appDocsApproval.js'
import { askedOf, doneKey, donePrompt, nextDone, readDone, saidOf } from './appDocsDone.js'
import { bundleOf, bundlePrompt, readSeen, seenOf } from './appDocsBundle.js'
import { goalFailed, goalPrompt, readGoal, type GoalCondition } from './entrustGoal.js'
import { CHECK_LIMITS } from './entrustDone.js'
import { byApp, COMPARED_TITLE, mainText, messageOf, missing, quoted, REVIEWED_TITLE, textAt, type Job } from './appDocsJob.js'
import type { AppDocsWriter, DocChat, DocChats, WriteDeps } from './appDocsWrite.js'
import type { AppWork } from './appWorktree.js'
import { overStep, saidIn, type MarkStep } from './appDocsMarks.js'
import { git, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import type { OneComputer } from './oneComputer.js'
import { WorkbenchError } from './workbench.js'

const Picked = z.object({ id: z.string(), sum: z.string() })
const Row = AppDocCheck.extend({ /** 견준 초안이 있는 곳과 견준 글의 커밋 · 글 */ from: z.string().nullable(), commit: z.string(), text: z.string(), /** 실패한 견줌을 앱이 다시 한 번 수 */ tries: z.number().default(0),
  /** 완료의 확인: 확인한 글과 물은 조건 (appDocsDone.ts) */ key: z.string().default(''), asked: z.object({ review: z.array(Picked), tries: z.array(Picked) }).default({ review: [], tries: [] }),
  /** 계정을 읽지 못해 열지 않은 확인: 읽게 되면 한 번 더 본다 (tries 0 = 읽기를 기다림, 1 = 이제 다시 볼 차례) */ unread: z.boolean().default(false) })
type Row = z.infer<typeof Row>
const Store = z.object({ rows: z.array(Row) })
/** 답의 끝: 이 줄이 없으면 답이 잘렸거나 끝나지 않았다 (대화 기록은 한 글을 8천 자까지 적는다) */
const END = 'END OF ANSWER'
const KEEP = 40
/** 견주는 대화를 저절로 한 번에 하나만 연다 */
const AUTO_AT_ONCE = 1
/** 실패한 견줌을 앱이 다시 하는 수와 그 사이의 쉼. 그 뒤에는 사용자가 누를 때만 한다 */
const RETRIES = 2, PAUSE = 10 * 60_000
/** 다른 컴퓨터가 올린 견줌의 PR이 있으면 이만큼 뒤에 다시 본다: 합치면 main이 바뀌어 바로 안다. 이만큼 열려 있으면 막힌 PR로 본다 (mustWait) */
const OTHERS = 60 * 60_000

const RULES = (last: string) => `Work read-only: do not change any file, do not open a pull request, and do not ask the user anything. Answer in one final message in the user's language, at most 6000 characters, and end it with the line "${END}"${last}.`
const wordsPrompt = (p: string, said: string) => `The user wants to change the document ${p} of this repository. What the user said, between the lines:
-----
${said}
-----
Read the document, the files that point to it and .agents/decisions.md. Then answer with the change as text: the app applies it after the user approves it.
${RULES('')}
If the user asks a question, answer it after the line "ANSWER:", before the line "IMPACT:". When there are only questions and nothing should change, write no change block.
For each place that changes, write exactly this form (first the path line, then the block). The SEARCH part is copied exactly from the file, is as short as possible and occurs once in the file. Include other documents (.md) only when they would become wrong. Do not touch the front matter approval or the 승인 section.
FILE: <path>
<<<<<<< SEARCH
exact old lines
=======
new lines
>>>>>>> REPLACE
After the blocks write the line "IMPACT:" and then, in short plain sentences, what this change affects: the documents changed along with it and the decisions it conflicts with. Write that there is none when there is none.`
const impactPrompt = (p: string, diff: string) => `The user is editing the locked document ${p} of this repository and has not saved it. The change:
${diff}
Read the document, the files that point to it and .agents/decisions.md. Tell the user what this change affects: other documents that must change with it, and decisions it conflicts with. Write the line "IMPACT:" and then short plain sentences. Write that there is none when there is none.
${RULES('')}`
const comparePrompt = (p: string, commit: string) => `Check the spec ${p} before the user approves it (text at commit ${commit || 'of the draft'}). The user reads only 「승인할 내용」 and approves only that: the sections 1 to 6 (목표, 배경, 변경, 정할 것, 위험, 확인할 것). In a spec in the older form it is the section 「내가 읽을 것」. You did not write this spec.
Read the whole spec. Compare 「승인할 내용」 with the rest of the text: is anything the user must know missing from it or different from it (what changes, decisions, risks, high-risk or protected files, what the user must check, a condition in 완료 조건 that asks for more or less than it says, an exclusion in 하지 않을 것 that the user would not expect)?
${RULES(' after the result line')}
The result line is exactly one of these: "RESULT: 맞음" when nothing is missing or different, or "RESULT: 빠짐 — <what is missing or different, one short sentence>".`

// ---------- 견준 결과를 적고 전하기 (appDocsWrite.ts가 부른다) ----------
/** 견준 결과를 적은 글. 같은 결과가 이미 적혀 있으면 null: 날짜만 다른 줄을 다시 적거나 전하지 않는다 */
export function compareStep(text: string, commit: string, result: string, day: string) {
  const said = oneLineWords(result).slice(0, 300).trim(), sum = comparedSum(text), had = specCompare(text)
  if (had?.commit === commit && had.sum === sum && had.text === said) return null
  return { text: compareDoc(text, `견줌: ${day} · ${commit} · 글 \`${sum}\` · ${said}`), step: {
    did: 'compare' as const, line: `${day} 견준 결과: ${quoted(result).slice(0, 300)}`, permit: `${day} 승인하기 전에 견준 결과만 앱이 적음`,
    // 대화가 늦게 읽으면 그 줄이 이미 있을 수 있다. 견줌 줄은 글에 하나다
    tell: t('글에 같은 견줌 줄이 이미 있으면 넣지 말고, 다른 견줌 줄이 있으면 이 줄로 바꿔 주세요.', 'If the doc already has the same 견줌 line, do not add it again. If it has a different 견줌 line, replace that line with this one.'),
  } }
}
/**
 * 앱이 견주거나 확인한 결과를 올리기 직전에 GitHub를 다시 본다: 다른 컴퓨터가 같은 글로 한 같은 일의 PR이 열려 있으면 true. 버리지 않고 들고 기다린다.
 * 그 PR이 합쳐지면 main의 글이 달라져 rewrite가 견주고, 닫히면 이 컴퓨터의 것을 올린다. 연 지 OTHERS가 지나도 열려 있으면 막힌 PR로 보고 올린다: 푸시나 댓글로 바뀌어도 기다림이 늘지 않는다.
 * 옛 글에서 갈라진 PR은 같은 일이 아니다: 그 뒤에 바뀐 글의 새 결과를 막지 않는다
 */
export async function mustWait(work: AppWork, dir: string, j: Job, now: number): Promise<boolean> {
  if (!byApp(j)) return false
  // 작업 폴더를 만드는 사이 합쳐졌을 수 있다
  await git(dir, ['fetch', 'origin', 'main'])
  const main = await mainText(dir, j.path), title = j.did.includes('compare') ? COMPARED_TITLE : REVIEWED_TITLE
  for (const p of await work.openPrs?.() ?? []) {
    if (p.branch === j.branch || !p.files.includes(j.path) || !p.title.startsWith(DOC_PR) || !p.title.trimEnd().endsWith(title) || now - Date.parse(p.created) >= OTHERS) continue
    await git(dir, ['fetch', 'origin', `refs/heads/${p.branch}`])
    const base = await git(dir, ['merge-base', 'refs/remotes/origin/main', 'FETCH_HEAD'], { timeout: GIT_TIMEOUT.read }), text = await textAt(dir, base, j.path)
    if (text !== null && (text === j.files[j.path]!.before || text === main)) return byApp(j)
  }
  return false
}
/** 지금 글을 견준 줄이 있다 */
const isCompared = (text: string) => specCompare(text)?.sum === comparedSum(text)
/** 견준 결과를 지금 글에 적는 일. seen = 견준 글. 그사이 다른 컴퓨터의 결과가 들어왔으면 이쪽만 「빠짐」일 때만 바꿔 적는다 */
export function comparedStep(text: string, seen: string, commit: string, result: string, day: string) {
  if (!sameCompared(seen, text)) throw missing()
  if (!isCompared(seen) && isCompared(text) && (!specCompare(text)?.ok || result.startsWith('맞음'))) return null
  return compareStep(text, commit, result, day)
}
type CompareStep = NonNullable<ReturnType<typeof compareStep>>['step']
/**
 * main에 다른 컴퓨터의 「맞음」이 먼저 들어가 적지 못한 앱의 결과(j)를 그 위에 적는 일. 이 컴퓨터의 결과가 더 나쁠 때만이고, 아니면 null이다: 치워도 된다.
 * gone = 나쁜 결과인데 적을 글이 없다 (완료해 옮겼다): 사용자에게 알릴 말. main을 받지 못하면 던진다
 */
async function rival(j: Job, d: Pick<WriteDeps, 'docs' | 'refresh'>, day: string): Promise<{ gone: string } | { cur: DocNow; text: string; step: CompareStep | MarkStep } | null> {
  const f = j.files[j.path]
  if (!f || j.from !== null || !byApp(j)) return null
  await d.refresh?.()
  const cur = await d.docs.now(j.path), had = j.did.includes('compare') ? specCompare(f.after) : null, ours = saidIn(f.before, f.after)
  if (had) {
    const next = cur && !had.ok && isCompared(cur.text) && specCompare(cur.text)?.ok && sameCompared(f.after, cur.text) ? compareStep(cur.text, had.commit, had.text, day) : null
    return next && { cur: cur!, ...next }
  }
  if (!cur || cur.doc?.spec?.archived) return ours.some((o) => o.bad) ? { gone: t(`이 컴퓨터의 확인은 달랐지만 명세가 이미 끝나 적지 못했습니다. ${j.lines.join(' ')}`, `The check on this computer differs, but the spec is already finished. ${j.lines.join(' ')}`) } : null
  const next = overStep(cur, ours, day)
  return next && { cur, ...next }
}
/** 얹지 못해 「바뀜」이 된 앱의 일(j)을 다시 적는다. true = 앞의 일은 치워도 된다 */
export async function rewrite(j: Job, d: Pick<WriteDeps, 'docs' | 'refresh'>, day: string, put: (cur: DocNow, text: string, step: CompareStep | MarkStep) => Promise<unknown>, block: (j: Job, why: string) => void): Promise<boolean> {
  const r = await rival(j, d, day)
  if (r && 'gone' in r) { block(j, r.gone); return false }
  if (r) await put(r.cur, r.text, r.step)
  return true
}
/** 이 일의 고침이 대화의 글이나 main에 이미 있다 */
export async function isIn(j: Job, docs: Pick<AppDocsReader, 'now'>): Promise<boolean> {
  for (const from of new Set([j.from ?? undefined, undefined])) {
    const has = await Promise.all(Object.entries(j.files).map(async ([p, f]) => { const raw = (await docs.now(p, from))?.raw; return raw !== undefined && hasChange(f.before, f.after, raw) }))
    if (has.every(Boolean)) return true
  }
  return false
}
/** 대화에 전한 말: 그 대화가 글에 넣었으면 끝난 일이고, 넣지 않은 채 끝났거나 대화가 없어졌으면 사용자에게 돌려준다. 말없이 버리지 않는다 */
export async function told(j: Job, store: { jobs: Job[] }, d: Pick<WriteDeps, 'docs' | 'chats' | 'refresh'>, save: () => void): Promise<void> {
  const read = () => Promise.all(Object.entries(j.files).map(async ([p, f]) => {
    const raw = (await d.docs.now(p, j.from ?? undefined) ?? (j.from ? await d.docs.now(p) : null))?.raw ?? null
    return { put: raw !== null && hasChange(f.before, f.after, raw), moved: raw !== f.before }
  }))
  // 읽는 사이 사용자가 이 일에 더하거나 다른 곳이 치웠으면 아래의 판단은 앞의 일에 대한 것이다: 건드리지 않고 다음에 다시 본다
  const mark = () => JSON.stringify([j.state, j.chat, j.files, j.notes, j.did, j.lines]), was = mark(), same = () => store.jobs.includes(j) && mark() === was
  let seen = await read(), chat: DocChat | null = null
  try { chat = d.chats?.()?.get(j.chat ?? '') ?? null } catch { /* 지운 대화 */ }
  // 합친 대화의 글은 main을 받아야 보인다. 받지 못하면 다음에 본다
  if ((!chat || chat.merged) && !seen.every((x) => x.put)) { try { await d.refresh?.() } catch { return } seen = await read() }
  if (!same()) return
  if (seen.every((x) => x.put)) { store.jobs = store.jobs.filter((x) => x !== j); return save() }
  // 앱이 전한 줄은 대화가 차례를 마쳤으면 글이 그대로여도 끝난 것이다. 다시 전하는 수와 쉼은 compareNext가 정한다
  const left = seen.some((x) => x.moved) || (byApp(j) && !!j.from && chat?.state === 'idle')
  const over = !chat || !!chat.merged || (!j.notes.length && !LIVE.has(chat.state) && left && (j.from !== null || !(await d.docs.prsOn(j.path)).length))
  if (!over || !same()) return
  // 멈춘 대화(앱이 다시 켜짐 · 오류 · 사용자가 멈춤)는 앞에 전한 말을 이어 갈 때 읽는다. 앱이 적는 줄을 여기서 치우면 같은 말을 또 보낸다 (12/26)
  if (byApp(j) && j.from && chat && !chat.merged && chat.state !== 'idle') return
  j.state = 'changed'; j.notes = []; j.error = t('전한 대화가 이 글에 넣지 않았습니다', 'The conversation did not put it in this doc')
  save()
}

export interface CheckDeps {
  docs: Pick<AppDocsReader, 'now' | 'list' | 'prsOn' | 'stamp'>
  writer: Pick<AppDocsWriter, 'compared' | 'reviewed' | 'approveWords' | 'bundled'>
  configDir: string
  chats: () => DocChats | undefined
  /**
   * 앱이 저절로 여는 견줌과 완료의 확인의 계정과 한도 (agentEntrust.ts doneCheck). 판정은 이어서 할 계정의 것이다 (nextAccounts.ts whyOwn): 모르는 계정은 돈이 드는 쪽이다.
   * paid = 돈이 들 수 있는 이유 (asking = 새로 읽는 중이라 풀릴 수 있다), rest = 한도에 걸려 멈췄나: wait = 풀리면 앱이 이어 간다, why = 더 잇지 않는 이유
   */
  accounts: () => { paid(): { why: string; asking?: true } | undefined; rest(chat: string): 'wait' | { why: string } | undefined } | undefined
  changed?: () => void
  now?: () => Date
  /** 저절로 여는 확인과 견줌을 한 컴퓨터만 (oneComputer.ts). 없으면 이 컴퓨터만 쓰는 것으로 본다 */
  claims?: OneComputer
}

/** 맡음의 키: 글마다 하나. 글의 내용은 넣지 않는다: main을 받은 때가 달라 두 컴퓨터가 본 내용이 다를 수 있다 */
const claimKey = (kind: 'done' | 'compare', p: string) => `앱 문서 ${kind === 'done' ? '완료 확인' : '승인 전 견줌'} ${p}`
/** 그 일의 맡음. 대화의 초안은 그 대화가 있는 컴퓨터만 보므로 맡지 않는다 */
const claimOf = (r: Pick<Row, 'kind' | 'path' | 'from'>): string | null => (r.kind === 'done' || (r.kind === 'compare' && r.from === null) ? claimKey(r.kind, r.path) : null)

export function appDocsChecker(d: CheckDeps) {
  const file = path.join(d.configDir, 'app-docs-checks.json'), now = d.now ?? (() => new Date())
  let store: z.infer<typeof Store>
  try { store = Store.parse(JSON.parse(fs.readFileSync(file, 'utf8'))) } catch { store = { rows: [] } }
  const save = () => {
    // 도는 일은 지우지 않는다. 실패한 완료의 확인을 지우면 같은 글에 대화를 또 연다
    const old = store.rows.filter((r) => r.state !== 'running' && !(r.kind === 'done' && r.state === 'failed')).slice(0, -KEEP)
    store.rows = store.rows.filter((r) => !old.includes(r))
    fs.mkdirSync(d.configDir, { recursive: true })
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(store), { mode: 0o600 })
    fs.renameSync(`${file}.tmp`, file)
    d.changed?.()
  }
  const wire = ({ from: _f, commit: _c, text: _t, tries: _n, key: _k, asked: _a, unread: _u, ...r }: Row): AppDocCheck => r
  const rowOf = (o: Pick<Row, 'kind' | 'path'> & Partial<Row>): Row => ({ id: crypto.randomUUID(), state: 'running', chat: null, at: now().toISOString(), words: null, hash: null, files: [], impact: null, error: null, from: null, commit: '', text: '', tries: 0, key: '', asked: { review: [], tries: [] }, unread: false, ...o })
  /** by = 처음 연 쪽 (대화의 「연 곳」): 사용자가 눌렀나, 앱이 저절로 열었나. typed = 첫 말을 사용자가 직접 보낸 지시로 다룬다 (by와 따로다) */
  const ask = (o: Pick<Row, 'kind' | 'path'> & Partial<Row>, prompt: string, title: string, by: 'user' | 'app', typed = false): Row => {
    const chats = d.chats()
    if (!chats) throw new WorkbenchError(404, t('에이전트 대화를 쓸 수 없습니다', 'Agent conversations are not available'))
    const r = rowOf(o)
    r.chat = chats.create({ rid: APP_RID, text: prompt, title: title.slice(0, 120), write: 'read' }, { ...(typed && { typed }), openedBy: by === 'user' ? { kind: 'user' } : { kind: 'app', spec: o.path } }).id
    store.rows.push(r)
    save()
    return r
  }
  /** 저절로 열기 전에 보는 계정: 돈이 들 수 있으면 그 이유. 새로 읽는 중이면 PAUSE까지 'wait'이고, 그래도 모르면 돈이 드는 쪽으로 본다 */
  const paidNow = (since: { at?: number }) => {
    const no = d.accounts()?.paid(), at = now().getTime()
    if (!no?.asking) { delete since.at; return no }
    return at - (since.at ??= at) < PAUSE ? 'wait' as const : no
  }
  /** 저절로 열기 전에 맡는다. null = 이 컴퓨터가 연다, 때 = 열지 않고 그때 다시 본다. skip = 기다리지 않고 다음 글을 본다 */
  const notMine = async (key: string | null): Promise<{ skip: boolean; offline: boolean; at: number } | null> => {
    const who = key && d.claims ? await d.claims.take(key) : 'mine', at = now().getTime()
    return who === 'mine' ? null : { skip: who !== 'wait', offline: who === 'offline', at: who === 'wait' ? at : at + (who === 'other' ? OTHERS : PAUSE) }
  }
  /** 이 컴퓨터가 해내지 못한 일의 맡음: 다음 차례에 풀어 다른 컴퓨터가 이어받게 한다 */
  const freed = new Set<string>()
  const letOthers = (r: Pick<Row, 'kind' | 'path' | 'from'>) => { const key = claimOf(r); if (key) freed.add(key) }
  async function keepClaims(): Promise<void> {
    if (!d.claims) return
    for (const key of freed) { freed.delete(key); await d.claims.release(key) }
    for (const r of store.rows) { const key = r.state === 'running' ? claimOf(r) : null; if (key) await d.claims.keep(key) }
  }
  const refused = (why: string) => t(`돈이 들 수 있어 확인하는 대화를 열지 않음: ${why}`, `The check was not opened, because it could cost money: ${why}`).slice(0, 1000)
  const need = async (p: string): Promise<DocNow> => {
    const cur = await d.docs.now(p)
    if (!cur) throw new WorkbenchError(404, t('앱 문서에 없는 글입니다', 'Not in the app documents'))
    if (docWay(p, { tab: cur.tab, chars: cur.text.length, spec: cur.doc?.spec ?? null }).way === 'read') throw new WorkbenchError(403, t('읽기만 하는 글입니다', 'This doc is read-only'))
    return cur
  }

  const compareAsk = (r: Pick<Row, 'path' | 'from' | 'commit' | 'text' | 'tries'>, by: 'user' | 'app'): Row => {
    const { path: p, from, commit, text, tries } = r, name = path.posix.basename(p, '.md')
    return ask({ kind: 'compare', path: p, from, commit, text, tries }, comparePrompt(from ? `${p} (draft; read this text)\n-----\n${text}\n-----\n` : p, commit), t(`승인 전 견줌: ${name}`, `Check before approval: ${name}`), by)
  }
  /** 견준 결과를 글에 적는다. 견주는 사이 글이 바뀌었으면 적지 않는다: 새 글로 다시 견준다. 적지 못하면 실패로 남겨 다른 명세가 이어진다 */
  async function record(r: Row): Promise<void> {
    try {
      const cur = await d.docs.now(r.path, r.from ?? undefined)
      if (cur && sameCompared(r.text, cur.text) && !specApproval(cur.text).approved) await d.writer.compared(r.path, r.from ?? undefined, r.commit, r.text, r.impact ?? '')
    } catch (e) { return fail(r, t(`견준 결과를 글에 적지 못했습니다: ${e instanceof Error ? e.message : String(e)}`, `The result could not be written in the doc: ${e instanceof Error ? e.message : String(e)}`)) }
    // 다시 적기 전의 쉼은 견주기 시작한 때가 아니라 적은 때부터 센다
    r.state = 'done'; r.error = null; r.at = now().toISOString()
    save()
  }
  /** 실패한 견줌을 다시: 답을 받았으면 적기만 다시 하고, 아니면 새 대화에 묻는다 */
  async function again(r: Row, tries: number, by: 'user' | 'app'): Promise<Row> {
    if (r.impact !== null) { r.tries = tries; r.at = now().toISOString(); await record(r); return r }
    const next = compareAsk({ ...r, tries }, by)
    store.rows = store.rows.filter((x) => x !== r); save()
    return next
  }
  const compareRow = (p: string, text: string) => store.rows.filter((r) => r.kind === 'compare' && r.path === p && sameCompared(r.text, text)).at(-1)
  /** 사용자가 견줌을 다시 시켰다 */
  async function compareNow(p: string, from: string | undefined): Promise<AppDocCheck> {
    const cur = await d.docs.now(p, from), s = cur?.doc?.spec
    if (!cur?.commit || s?.kind !== 'spec' || !s.asks || s.gaps.length) throw new WorkbenchError(409, t('견줄 수 있는 글이 아닙니다', 'This doc cannot be compared now'))
    const r = compareRow(p, cur.text)
    if (r?.state === 'running') return wire(r)
    if (r?.state === 'failed') return wire(await again(r, 0, 'user'))
    const next = compareAsk({ path: p, from: from ?? null, commit: cur.commit, text: cur.text, tries: 0 }, 'user')
    store.rows = store.rows.filter((x) => x !== r); save()
    return wire(next)
  }

  /** 다른 컴퓨터의 앱이 그 글의 결과를 적는 PR을 열어 두었나 */
  const othersPr = async (p: string, title: string) => (await d.docs.prsOn(p)).some((x) => x.title.endsWith(title))

  // ---------- 완료의 확인 ----------
  const doneRows = () => store.rows.filter((r) => r.kind === 'done')
  const lookAgain = (r: Row) => r.state === 'failed' && r.unread && r.tries > 0
  /** 읽지 못하던 계정을 읽었나: 돈이 들지 않으면 다시 볼 차례로 두고, 돈이 들면 그 이유로 바꾼다. 아직 모르면 그대로 기다린다 (새로 읽기의 간격은 계정 쪽이 정한다) */
  function readAgain(): void {
    const rows = doneRows().filter((r) => r.unread && r.state === 'failed' && !r.tries), port = rows.length ? d.accounts() : undefined, no = port?.paid()
    if (!port || no?.asking) return
    for (const r of rows) { if (no) { r.unread = false; r.error = refused(no.why) } else r.tries = 1 }
    save()
  }
  /** 앞의 글을 확인하다 실패한 줄은 이제 쓰이지 않는다 */
  const onlyDone = (r: Row) => { store.rows = store.rows.filter((x) => x === r || x.kind !== 'done' || x.path !== r.path || x.state === 'running'); save() }
  const doneAsk = (p: string, spec: SpecDoc, commit: string, typed: boolean): Row => {
    const asked = askedOf(spec), name = path.posix.basename(p, '.md')
    const r = ask({ kind: 'done', path: p, commit, asked, key: doneKey(spec, asked) }, donePrompt(spec, asked, commit, RULES), asked.review.length ? t(`완료 확인: ${name}`, `Completion check: ${name}`) : t(`해 볼 방법: ${name}`, `How to try: ${name}`), typed ? 'user' : 'app', typed)
    onlyDone(r)
    return r
  }
  /** 돈이 들 수 있어 열지 않은 확인: 대화 없이 이유만 남긴다. 실패한 확인처럼 저절로 다시 열지 않고, 사용자가 「다시 확인」을 누르면 연다. 계정을 읽지 못한 것이면 같은 글에 한 번만 더 본다 */
  const doneRefuse = (p: string, spec: SpecDoc, why: string, asking: boolean) => {
    const asked = askedOf(spec), key = doneKey(spec, asked), again = doneRows().some((x) => x.path === p && x.key === key && lookAgain(x))
    const r = rowOf({ kind: 'done', path: p, state: 'failed', asked, key, unread: asking && !again, error: refused(why) })
    store.rows.push(r); onlyDone(r); letOthers(r)
  }
  /** 확인한 결과를 글에 적는다. 그사이 조건이나 근거가 바뀌었으면 적지 않는다: 새 글로 다시 확인한다 */
  async function recordDone(r: Row): Promise<void> {
    try {
      const said = readDone(r.impact ?? '', r.asked), cur = await d.docs.now(r.path), same = (cur: DocNow | null) => !!cur?.doc?.spec && (!r.asked.review.length || doneKey(cur.doc.spec, askedOf(cur.doc.spec)) === r.key)
      // 앱의 기록을 읽지 못한 동안에는 적지 않는다: 도는 확인은 다음에 다시 본다
      if (cur?.doc?.spec?.unread) return
      // 그사이 다른 컴퓨터의 결과가 들어와 글이 달라졌어도, 이 컴퓨터만 찾은 어긋남은 적는다 (appDocsMarks.ts overStep)
      if (said && cur) await d.writer.reviewed(r.path, same, said.results, said.tries, saidOf(r.key, said))
    } catch (e) { return fail(r, t(`확인한 결과를 글에 적지 못했습니다: ${e instanceof Error ? e.message : String(e)}`, `The result could not be written in the doc: ${e instanceof Error ? e.message : String(e)}`)) }
    r.state = 'done'; r.error = null
    save()
  }
  /** 사용자가 다시 시켰거나, 해 볼 방법의 초안을 청했다. 사용자가 직접 시킨 일은 돈으로 막지 않는다: 앱 고치기 대화의 계정은 사용자가 골랐다 */
  async function doneNow(p: string): Promise<AppDocCheck> {
    const cur = await d.docs.now(p), spec = cur?.doc?.spec
    if (!cur || !spec) throw new WorkbenchError(404, t('앱 문서에 없는 글입니다', 'Not in the app documents'))
    const had = doneRows().filter((r) => r.path === p).at(-1), asked = askedOf(spec)
    if (had?.state === 'running') return wire(had)
    if (!asked.review.length && !asked.tries.length) throw new WorkbenchError(409, t('지금 확인할 조건이 없습니다', 'No condition needs a check now'))
    // 답은 받았는데 적지 못한 것이면 적기만 다시 한다
    if (had?.state === 'failed' && had.impact !== null && had.key === doneKey(spec, asked)) { await recordDone(had); return wire(had) }
    return wire(doneAsk(p, spec, cur.commit, true))
  }
  /** 확인을 열 계정의 추가 사용량을 새로 읽기 시작한 때 */
  const reading: { at?: number } = {}
  /** 근거가 다 붙은 명세 하나의 확인을 연다. 돈이 들 수 있는 계정이면 열지 않고 이유를 남긴다. 모르면 PAUSE까지 새로 읽고, 그래도 모르면 돈이 드는 쪽으로 본다 */
  async function doneNext(list: AppDocs): Promise<number> {
    const { open, wait, lost } = nextDone(list, doneRows().filter((r) => !lookAgain(r))), later = now().getTime() + OTHERS
    let wake = wait ? later : Infinity
    for (const r of doneRows().filter((x) => lost.includes(x.id))) fail(r, t('확인한 결과가 글에 남지 않았습니다', 'The result of the check did not stay in the doc'))
    if (doneRows().filter((r) => r.state === 'running').length >= AUTO_AT_ONCE) return wake
    for (const x of open) {
      // 다른 컴퓨터의 앱이 확인한 결과를 이미 올렸다
      if (await othersPr(x.path, REVIEWED_TITLE)) { wake = later; continue }
      const no = paidNow(reading)
      if (no === 'wait') return now().getTime()
      if (no) { doneRefuse(x.path, x.spec, no.why, !!no.asking); continue }
      const held = await notMine(claimKey('done', x.path))
      if (held?.skip && !held.offline) { wake = Math.min(wake, held.at); continue }
      if (held) return held.at
      doneAsk(x.path, x.spec, list.commit ?? '', false)
      break
    }
    delete reading.at
    return wake
  }

  // ---------- 묶어서 승인하기 (명세 143) ----------
  const noBundle = () => new WorkbenchError(404, t('묶어서 승인할 목표가 아닙니다', 'This is not a goal that can be approved together with its specs'))
  /** 사용자가 「묶어서 승인하기」를 눌렀다: 이 글들을 쓰지 않은 에이전트가 본다. 같은 글을 이미 보았거나 보는 중이면 그것을 쓴다 */
  async function bundleNow(p: string): Promise<AppDocCheck> {
    const b = await bundleOf(d.docs, p)
    if (!b) throw noBundle()
    if (b.view.why.length) throw new WorkbenchError(409, b.view.why.join(' · '))
    const had = store.rows.filter((r) => r.kind === 'bundle' && r.path === p && r.hash === b.key).at(-1)
    if (had && had.state !== 'failed') return wire(had)
    const ended = (await d.docs.list()).docs.filter((x) => x.spec?.kind === 'goal' && x.spec.archived).map((x) => x.path)
    const r = ask({ kind: 'bundle', path: p, hash: b.key, commit: b.goal.commit }, bundlePrompt(b, ended, RULES), t(`묶어서 승인하기 전에 봄: ${path.posix.basename(p, '.md')}`, `Check before approving together: ${path.posix.basename(p, '.md')}`), 'user')
    store.rows = store.rows.filter((x) => x === r || x.kind !== 'bundle' || x.path !== p || x.state === 'running'); save()
    return wire(r)
  }
  async function bundleView(p: string): Promise<AppDocBundle> {
    const b = await bundleOf(d.docs, p)
    if (!b) throw noBundle()
    return { ...b.view, seen: seenOf(store.rows, p, b.key) }
  }

  /** 목표의 조건을 다른 에이전트가 본 것 (명세 143 PR 3). 맡긴 명세의 이번 실행(run)에서 아직 보지 않았으면 대화를 연다. 못 읽은 답은 한 번만 다시 묻는다. 조건이 없는 목표면 null */
  async function goalNow(p: string, run: string, live: () => boolean = () => true): Promise<EntrustGoal | null> {
    await collect()
    const cur = await d.docs.now(p)
    if (cur?.doc?.spec?.kind !== 'goal') return null
    const conditions: GoalCondition[] = goalConditions(goalParts(specFrontMatter(cur.text).body).parts[GOAL_CONDITIONS]).list, key = `${run} ${sectionsSum(cur.text)}`
    if (!conditions.length) return null
    const mine = store.rows.filter((r) => r.kind === 'goal' && r.path === p && r.key === key), r = mine.at(-1), base = { path: p, title: cur.doc.spec.title, chat: r?.chat ?? null }
    const said = r?.state === 'done' ? readGoal(r.impact ?? '', conditions) : null
    if (said) return { ...base, state: 'done', why: null, ...said }
    const wait = (chat: string | null): EntrustGoal => ({ ...goalFailed({ ...base, chat }, conditions, ''), state: 'wait', why: null })
    if (r?.state === 'running') return wait(r.chat)
    if (mine.length > 1) return goalFailed(base, conditions, r!.error ?? t('조건마다의 결과를 읽지 못했습니다', 'The result of each condition could not be read'))
    const no = paidNow(readingGoal)
    if (no === 'wait') return wait(base.chat)
    if (no) return goalFailed(base, conditions, refused(no.why))
    const { docs, commit } = await d.docs.list()
    const specs = docs.flatMap((x) => (x.spec?.kind === 'spec' && x.spec.goal === goalId(p) && x.spec.meets.length ? [{ path: x.path, meets: x.spec.meets, prs: x.spec.prs }] : []))
    if (!live()) return wait(null)
    const next = ask({ kind: 'goal', path: p, key, commit: commit ?? '' }, goalPrompt({ goal: p, commit: commit ?? '', conditions, specs }, RULES), t(`목표의 조건 확인: ${path.posix.basename(p, '.md')}`, `Check of the goal: ${path.posix.basename(p, '.md')}`), 'app')
    return wait(next.chat)
  }
  const readingGoal: { at?: number } = {}

  async function start(b: AppDocCheckBody): Promise<AppDocCheck> {
    if (b.kind === 'compare') return compareNow(b.path, b.from)
    if (b.kind === 'done') return doneNow(b.path)
    if (b.kind === 'bundle') return bundleNow(b.path)
    const cur = await need(b.path), name = path.posix.basename(b.path, '.md')
    if (b.kind === 'words') {
      const bad = privateIn(b.words)
      if (bad) throw new WorkbenchError(400, t(`공개 저장소에 올리지 않는 글이 있습니다: ${bad}`, `Some text must not go to the public repository: ${bad}`))
      return wire(ask({ kind: 'words', path: b.path, words: b.words, text: cur.text }, wordsPrompt(b.path, b.words), t(`고칠 글 만들기: ${name}`, `Draft a change: ${name}`), 'user'))
    }
    if (sha256(cur.text) !== b.hash) throw new WorkbenchError(409, t('그새 글이 바뀌었습니다. 저장하면 바뀐 글을 보입니다', 'The doc changed meanwhile. Saving shows the new text'))
    const next = withBody(cur.text, b.body), diff = docHunks(cur.text, next).map((h) => [`@@ line ${h.at + 1}`, ...h.del.map((l) => `- ${l}`), ...h.add.map((l) => `+ ${l}`)].join('\n')).join('\n')
    return wire(ask({ kind: 'impact', path: b.path, hash: sha256(next), text: cur.text }, impactPrompt(b.path, diff.slice(0, 40_000)), t(`여파 물어보기: ${name}`, `Ask about the impact: ${name}`), 'user'))
  }

  /** 끝난 대화의 마지막 글. 아직 도는 중이면 undefined */
  function answerOf(r: Row): string | null | undefined {
    let chat: ReturnType<DocChats['get']>
    try { const c = d.chats()?.get(r.chat ?? ''); if (!c) return undefined; chat = c } catch { return null }
    if (LIVE.has(chat.state)) return undefined
    const texts = chat.items.flatMap((x) => (x.kind === 'text' ? [x.text] : []))
    // 나눠 말했을 수 있다: 마지막 사용자 말 뒤의 글을 모두 잇는다
    return texts.length ? texts.join('\n') : chat.state === 'idle' ? undefined : null
  }
  const fail = (r: Row, why: string) => { r.state = 'failed'; r.error = why.slice(0, 1000); if (r.kind === 'compare' || r.kind === 'done') r.at = now().toISOString(); save(); if (r.kind === 'done' || r.tries >= RETRIES) letOthers(r) }

  async function read(r: Row): Promise<void> {
    const late = r.kind === 'goal' && now().getTime() - Date.parse(r.at) >= CHECK_LIMITS.check
    // 한도에 걸려 끊긴 확인은 실패가 아니다: 풀리면 앱이 이어 가고(agentNextChats.ts, 되풀이 한도도 거기 있다), 이은 뒤의 답을 읽는다
    const rest = (r.kind === 'done' || r.kind === 'goal') && r.chat ? d.accounts()?.rest(r.chat) : undefined
    if (rest === 'wait') { if (r.kind === 'goal') r.at = now().toISOString(); return }
    if (rest) return fail(r, rest.why)
    const said = answerOf(r)
    // 목표의 조건을 보는 대화는 맡긴 명세를 붙잡는다: 끝나지 않으면 그만 기다린다. 앱이 꺼진 사이 끝난 답은 읽고, 한도가 풀리기를 기다린 시간은 세지 않는다
    if (said === undefined && late) return fail(r, t('확인이 2시간 안에 끝나지 않음', 'The check did not finish within 2 hours'))
    if (said === undefined) return
    if (said === null) return fail(r, t('에이전트가 답을 마치지 못했습니다', 'The agent did not finish its answer'))
    const at = said.lastIndexOf(END)
    if (at < 0) return fail(r, r.kind === 'done' ? t('에이전트의 답이 끝까지 오지 않았습니다', 'The answer did not arrive in full') : t('에이전트의 답이 끝까지 오지 않았습니다. 바꿀 것을 나누어 말해 보세요', 'The answer did not arrive in full. Try to ask for smaller changes'))
    const answer = said.slice(0, at)
    if (r.kind === 'done') {
      if (!readDone(answer, r.asked)) return fail(r, t('조건마다의 결과를 읽지 못했습니다', 'The result of each condition could not be read'))
      r.impact = answer.trim()
      return recordDone(r)
    }
    if (r.kind === 'goal') { r.impact = answer.trim(); r.state = 'done'; return save() }
    if (r.kind === 'bundle' && !readSeen(answer)) return fail(r, t('본 결과를 읽지 못했습니다', 'The result of the check could not be read'))
    if (r.kind === 'bundle') { r.impact = answer.trim(); r.state = 'done'; return save() }
    if (r.kind === 'compare') {
      const m = [...answer.matchAll(/^[ \t*`]*RESULT:[ \t]*(맞음|빠짐)(.*)$/gm)].at(-1)
      if (!m) return fail(r, t('견준 결과를 읽지 못했습니다', 'The result of the check could not be read'))
      r.impact = `${m[1]}${m[2]!.replace(/[*`"]+\s*$/, '')}`.trim()
      return record(r)
    }
    // 질문에 한 답은 여파 앞에 둔다. 답이 있으면 바꿀 곳이 없어도 끝난 일이다 (명세 177)
    const told = r.kind === 'words' ? /^[ \t*#]*ANSWER:[ \t*]*([\s\S]*?)(?=^FILE: |^[ \t*#]*IMPACT:|(?![\s\S]))/m.exec(answer)?.[1]?.trim() ?? '' : ''
    const impact = answer.split(/^[ \t*#]*IMPACT:[ \t*]*/m).slice(1).join('\n').trim()
    r.impact = [told, impact].filter(Boolean).join('\n\n') || t('적지 않음', 'Not stated')
    if (r.kind === 'words') {
      const patches = readPatches(answer)
      if (!patches.length && told) { r.state = 'done'; return save() }
      if (!patches.length) return fail(r, impact || t('바꿀 곳을 내지 않았습니다', 'The agent proposed no change'))
      const files: Row['files'] = []
      for (const p of [...new Set([r.path, ...patches.map((x) => x.path)])]) {
        const list = patches.filter((x) => x.path === p)
        if (!list.length) return fail(r, t('고치려던 글에는 바꿀 곳을 내지 않았습니다', 'The agent proposed no change for this doc'))
        // 함께 고치는 글도 앱 문서에 있고 고칠 수 있는 글이어야 한다
        const cur = await need(p).catch((e: Error) => e)
        if (cur instanceof Error) return fail(r, `${p}: ${cur.message}`)
        if (p === r.path && cur.text !== r.text) return fail(r, t('만드는 사이 글이 바뀌었습니다. 다시 맡기세요', 'The doc changed meanwhile. Ask again'))
        try { files.push({ path: p, before: cur.text, after: applyPatches(cur.text, list) }) } catch (e) { return fail(r, t(`바꿀 곳을 글에서 찾지 못했습니다 (${p}): ${messageOf(e)}`, `The place to change was not found (${p}): ${messageOf(e)}`)) }
      }
      r.files = files
    }
    r.state = 'done'
    save()
  }

  const readingCompare: { at?: number } = {}
  /** 돈이 들 수 있어 저절로 열지 않은 견줌: 대화 없이 이유만 남긴다. 실패한 견줌처럼 쉬었다 RETRIES까지만 다시 보고, 사용자가 누르면 연다 */
  const compareRefuse = (o: Pick<Row, 'path' | 'from' | 'commit' | 'text' | 'tries'>, why: string, had?: Row) => {
    store.rows = [...store.rows.filter((x) => x !== had), rowOf({ kind: 'compare', path: o.path, from: o.from, commit: o.commit, text: o.text, tries: o.tries, state: 'failed', error: refused(why) })]
    save(); letOthers({ kind: 'compare', path: o.path, from: o.from })
  }
  /** 승인을 청한 명세 가운데 견주지 않았거나 견준 뒤 바뀐 것. 같은 글을 두 번 견주지 않는다. 바뀐 것이 없어도 다시 볼 때를 준다 (없으면 Infinity) */
  async function compareNext(list: AppDocs): Promise<number> {
    let wake = Infinity, off: Awaited<ReturnType<typeof notMine>> = null
    // 개인 저장소에 닿지 않으면 맡아야 하는 것만 건너뛴다: 대화의 초안은 이어서 견준다. 한 차례에 한 번만 물어본다
    const claim = async (key: string | null) => { if (key && off) return off; const h = await notMine(key); if (h?.offline) off = h; return h }
    if (store.rows.filter((r) => r.kind === 'compare' && r.state === 'running').length >= AUTO_AT_ONCE) return wake
    // 초안은 앱 안 대화의 것만: 결과를 적을 곳이 그 대화의 글이다
    const rows = [...list.docs.map((x) => ({ path: x.path, spec: x.spec, from: undefined })), ...list.drafts.flatMap((x) => { const s = x.sources.find((y) => y.kind === 'chat'); return s && x.trusted ? [{ path: x.path, spec: x.spec, from: s.id }] : [] })]
    for (const x of rows) {
      if (!x.spec || x.spec.kind !== 'spec' || !x.spec.asks || x.spec.gaps.length || (x.spec.compare && !x.spec.compare.stale)) continue
      const cur = await d.docs.now(x.path, x.from)
      // 목록의 초안은 PR에 올린 글이 먼저다: 대화의 작업 폴더에는 아직 올리지 않은 견줌 줄이 있을 수 있다
      if (!cur?.commit || specCompare(cur.text)?.sum === comparedSum(cur.text)) continue
      const had = compareRow(x.path, cur.text)
      if (had) {
        // 답이 있는데 맞는 견줌 줄이 글에 없다: 적는 중이 아니면 그 일이 치워진 것이라 적기만 다시 한다
        const lost = had.state === 'done' && had.impact !== null
        if (lost && list.writes.some((w) => w.path === x.path && w.from === x.from && w.did.includes('compare') && w.state !== 'merged' && w.state !== 'changed')) { wake = Math.min(wake, now().getTime() + PAUSE); continue }
        if ((had.state !== 'failed' && !lost) || had.tries >= RETRIES) continue
        const at = Date.parse(had.at) + PAUSE
        if (now().getTime() < at) { wake = Math.min(wake, at); continue }
        // 답을 이미 받아 적기만 하는 것은 대화를 열지 않는다
        const no = had.impact === null ? paidNow(readingCompare) : undefined
        if (no === 'wait') return now().getTime()
        if (no) { compareRefuse({ ...had, tries: had.tries + 1 }, no.why, had); wake = Math.min(wake, now().getTime() + PAUSE); continue }
        const held = had.impact === null ? await claim(claimOf(had)) : null
        if (held?.skip) { wake = Math.min(wake, held.at); continue }
        if (held) return held.at
        await again(had, had.tries + 1, 'app')
        return wake
      }
      // 다른 컴퓨터의 앱이 견준 결과를 이미 올렸다
      if (await othersPr(x.path, COMPARED_TITLE)) { wake = Math.min(wake, now().getTime() + OTHERS); continue }
      const o = { path: x.path, from: x.from ?? null, commit: cur.commit, text: cur.text, tries: 0 }, no = paidNow(readingCompare)
      if (no === 'wait') return now().getTime()
      if (no) { compareRefuse(o, no.why); wake = Math.min(wake, now().getTime() + PAUSE); continue }
      const held = await claim(x.from ? null : claimKey('compare', x.path))
      if (held?.skip) { wake = Math.min(wake, held.at); continue }
      if (held) return held.at
      compareAsk(o, 'app')
      return wake
    }
    // 거절한 뒤에는 새로 읽기를 처음부터 기다린다
    delete readingCompare.at
    return wake
  }
  let looked = '', wakeAt = Infinity
  /** 글이나 견줌이 바뀌었거나 다시 볼 때가 됐을 때만 목록을 만든다: 할 일이 없는 앱은 GitHub를 부르지 않는다 */
  async function openIfChanged(): Promise<void> {
    const key = JSON.stringify([await d.docs.stamp(), ...store.rows.filter((r) => r.kind === 'compare' || r.kind === 'done').map((r) => [r.id, r.state, r.tries])])
    if (key === looked && now().getTime() < wakeAt) return
    const list = await d.docs.list()
    // 기록을 읽지 못했으면 아무 대화도 열지 않고 다음에 다시 본다
    if (list.docs.some((x) => x.spec?.unread)) return
    // 하나가 실패해도 다른 하나는 이어지고, 실패한 것은 쉬었다 다시 본다
    const soon = (e: unknown) => { console.warn(`앱 문서: 확인하는 대화를 열지 못했습니다: ${e instanceof Error ? e.message : String(e)}`); return now().getTime() + PAUSE }
    wakeAt = Math.min(await compareNext(list).catch(soon), await doneNext(list).catch(soon)); looked = key
  }
  let running: Promise<void> | undefined
  const collect = () => (running ??= (async () => { for (const r of store.rows.filter((x) => x.state === 'running')) await read(r).catch((e: unknown) => console.warn(`앱 문서: 에이전트의 답을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`)) })().finally(() => { running = undefined }))
  return {
    start, collect,
    tick: async () => { await collect(); readAgain(); await keepClaims(); await openIfChanged() },
    rows: () => store.rows.map(wire),
    /** 사용자가 결과를 승인했다 */
    async approve(id: string) {
      const r = store.rows.find((x) => x.id === id && x.kind === 'words' && x.state === 'done')
      if (!r) throw new WorkbenchError(404, t('승인할 고친 글을 찾지 못했습니다', 'The proposed text was not found'))
      const out = await d.writer.approveWords(r.words ?? '', r.files)
      if (out.write) { store.rows = store.rows.filter((x) => x !== r); save() }
      return out
    },
    bundle: bundleView,
    goal: goalNow,
    /** 사용자가 묶어서 승인했다. 화면에서 본 것(key)이 지금 글과 같고 다른 에이전트가 다 보았을 때만 듣는다 */
    async approveBundle(p: string, key: string): Promise<AppDocWritten> {
      const b = await bundleOf(d.docs, p)
      if (!b) throw noBundle()
      if (b.key !== key) throw bundleMoved()
      if (b.view.why.length) throw new WorkbenchError(409, b.view.why.join(' · '))
      if (seenOf(store.rows, p, key).state !== 'done') throw new WorkbenchError(409, t('다른 에이전트가 아직 다 보지 않았습니다', 'Another agent has not finished checking yet'))
      return d.writer.bundled([b.goal.path, ...b.specs.map((s) => s.path)], key)
    },
    drop(id: string) { store.rows = store.rows.filter((x) => x.id !== id || x.kind === 'compare' || x.kind === 'done'); save() },
  }
}

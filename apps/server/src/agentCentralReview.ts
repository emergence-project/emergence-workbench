/**
 * 중앙의 검토 역할 (11/23 사용자 "매번 대화를 검토하면서 충돌/모순이나 잘못된 결정은 없는지 검토하는 역할", "매번 검토를 새 에이전트로 두면 토큰 소모가 클테니,
 * 중앙 대화가 필요하다고 생각하거나, 사용자 요청을 할 때"). 가벼운 검토는 중앙이 깨어날 때 스스로 한다 (centralBrief.ts). 여기는 앱이 하는 몫:
 *
 * - 겹침 (토큰 없음): 열린 앱 고치기 대화(일하는 중이거나 PR이 있고 아직 합치지 않은 것)가 같은 파일을 바꾸면 중앙의 요약 앞에 한 줄.
 * - 의도 장부: 사용자의 말 그대로 · 날짜 · 출처 대화. 더하기만 하고 지우지 않는다. 바뀐 결정은 옛 항목에 「대체됨」. 중앙 메모처럼 개인 저장소(있으면)에 둔다.
 * - 깊은 검토 (chat_review): 새 에이전트(도구 없는 한 번 묻기 둘)가 PR의 바뀐 코드와 의도 장부만 본다. 하위 대화의 보고 · 중앙의 결론은 넘기지 않는다.
 *   찾기 → 확인 두 단계, 확인된 것만 중앙을 깨운다. 없으면 조용히 끝난다.
 * - 보류: 깊은 검토 중인 PR만. 검토가 끝나거나 중앙이 풀면 풀린다.
 *   보류 중에는 피드백 PR 저절로 합치기(tickFeedback)와 app_merge가 합치지 않는다.
 * - 다시 켜짐 (12/28 피드백): 도는 검토는 대화 파일(Stored.review)에도 적는다. 앱이 다시 켜지면 보류를 바로 잇고 검토를 처음부터 다시 돌린다.
 *   잇달아 끊기거나 다시 시작하지 못하면 실패로 중앙을 깨운다. 전에는 말없이 사라져 중앙이 깨끗한 검토로 읽을 수 있었다.
 */
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { localDate } from '@rw/core'
import { z } from 'zod'
import { APP_RID, CentralDecision, type AppMerged, type CentralDecisionBody, type CentralDecisions, type CentralHold, type CentralOpenBody, type CentralReviewBody, type CentralReviewStarted } from '@rw/core/contract/agentChats'
import { APP_CHECKS, APP_SUBMIT, LIVE, promptOf, type AgentChatsDeps, type Stored } from './agentChats.js'
import { RESTART_RESUMES } from './agentChatsStored.js'
import { appFile } from './agentPaths.js'
import { branchFilesOf } from './branchFiles.js'
import { mergedContext, openContext, openFiles, openOverlaps, overlapMessage, recentMerged, type MergedPr } from './centralOpen.js'
import { FeedbackChats } from './agentFeedbackTick.js'
import { writeAtomic } from './fsutil.js'
import type { CentralMemoDeps } from './agentTidy.js'
import { takenRecord } from './appTake.js'
import type { FileDiff } from './appWorktree.js'
import { highRiskFiles, type Cleared, type MergeRisk } from './highRisk.js'
import type { AgentRunner } from './agentRun.js'
import { t } from './i18n.js'
import { prLanded } from './protectedList.js'
import { makersOf, noteMaker, noteSub, withReviewer } from './reviewerModel.js'
import { clearedBySpec, codeBlock, codeParts, DIFF_MAX, findingsOf, shownCode, specBlock, unseenBlock, verdictAsk, type CodePart, type HeadDiff, type MergeFacts, type ReviewMark } from './specMerge.js'
import { WorkbenchError } from './workbench.js'

/** 의도 장부 파일 (중앙 메모 옆). 없으면 빈 장부 */
export type LedgerDeps = Omit<CentralMemoDeps, 'decisions'>

/**
 * 끝낸 말 목록 파일 (11/30 「끝냄」): 장부 파일 옆 `<이름>-ended.json`, `{ "enders": [끝낸 말의 번호] }`.
 * 장부는 개인 저장소로 다른 컴퓨터(옛 버전의 앱일 수 있다)와 함께 쓰므로 장부 파일의 모양은 바꾸지 않는다: 끝난 항목은 옛 칸 superseded(by = 끝낸 말)로 적고,
 * 그 말이 「대체」가 아니라 「끝냄」이라는 것만 이 파일에 둔다. 옛 버전은 끝난 항목을 대체된 것으로, 끝낸 말을 보통 결정으로 읽는다(파일은 그대로 읽고 쓴다)
 */
export const endedFile = (d: Pick<LedgerDeps, 'file'>) => d.file.replace(/(\.json)?$/, '-ended.json')
const Enders = z.object({ enders: z.array(z.number().int()) })
/** 장부 파일에 적는 모양 (옛 버전이 읽는 칸만) */
const LedgerFileItem = CentralDecision.omit({ ended: true, ends: true })

function readEnders(d: LedgerDeps): Set<number> {
  try {
    const v = Enders.safeParse(JSON.parse(fs.readFileSync(endedFile(d), 'utf8')))
    return new Set(v.success ? v.data.enders : [])
  } catch { return new Set() }
}

/** 장부: 파일의 항목에 끝냄을 얹어 본다 (끝낸 말은 ends, 끝난 항목은 superseded 대신 ended) */
export function readLedger(d?: LedgerDeps): CentralDecision[] {
  if (!d) return []
  let items: CentralDecision[] = []
  try {
    const v = z.object({ items: z.array(LedgerFileItem) }).safeParse(JSON.parse(fs.readFileSync(d.file, 'utf8')))
    items = v.success ? v.data.items : []
  } catch { return [] }
  const enders = readEnders(d)
  if (!enders.size) return items
  return items.map((x) => {
    if (x.superseded && enders.has(x.superseded.by)) { const { superseded, ...rest } = x; return { ...rest, ended: superseded } }
    if (enders.has(x.n)) { const by = items.find((y) => y.superseded?.by === x.n); return by ? { ...x, ends: by.n } : x }
    return x
  })
}

/** 지금 기준인 항목: 대체되거나 끝나지 않았고, 다른 항목을 끝낸 말도 아닌 것 */
export const inForce = (x: CentralDecision) => !x.superseded && !x.ended && x.ends === undefined

/**
 * 장부에 더한다. replaces = 이 말로 대체되는 옛 항목 번호, ends = 이 말로 끝나는 옛 항목 번호 (11/30 「끝냄」: 새 규칙 없이 더는 기준이 아님).
 * 어느 쪽이든 지우지 않고 옛 항목에 「대체됨」 · 「끝남」만 단다. 끝냄은 끝낸 말 목록 파일에 먼저 적고(endedFile) 장부 파일은 옛 모양 그대로 쓴다
 */
export function addLedger(d: LedgerDeps, b: CentralDecisionBody, today = localDate()): CentralDecision[] {
  const items = readLedger(d)
  const n = items.reduce((m, x) => Math.max(m, x.n), 0) + 1
  const target = b.replaces ?? b.ends
  const old = target === undefined ? undefined : items.find((x) => x.n === target)
  if (target !== undefined && !old) throw new WorkbenchError(404, t(`장부에 ${target}번 항목이 없습니다`, `No ledger entry ${target}`))
  if (old?.superseded) throw new WorkbenchError(409, t(`${old.n}번은 이미 대체되었습니다 (${old.superseded.by}번)`, `Entry ${old.n} was already replaced (by ${old.superseded.by})`))
  if (old?.ended) throw new WorkbenchError(409, t(`${old.n}번은 이미 끝났습니다 (${old.ended.by}번)`, `Entry ${old.n} already ended (by ${old.ended.by})`))
  if (old?.ends !== undefined) throw new WorkbenchError(409, t(`${old.n}번은 다른 항목을 끝낸 말이라 대체하거나 끝낼 수 없습니다`, `Entry ${old.n} only ended another entry; it cannot be replaced or ended`))
  if (old && b.ends !== undefined) old.ended = { date: today, by: n }
  else if (old) old.superseded = { date: today, by: n }
  items.push({ n, words: b.words.trim(), date: b.date ?? today, source: b.source.trim(), ...(b.ends !== undefined && { ends: b.ends }) })
  fs.mkdirSync(path.dirname(d.file), { recursive: true })
  if (b.ends !== undefined) writeAtomic(endedFile(d), `${JSON.stringify({ enders: [...readEnders(d), n] }, null, 2)}\n`)
  const file = items.map(({ ended, ends: _ends, ...x }) => (ended ? { ...x, superseded: ended } : x))
  writeAtomic(d.file, `${JSON.stringify({ items: file }, null, 2)}\n`)
  void d.publish?.().catch(() => undefined)
  return items
}

/** 에이전트에게 주는 장부 (지금 기준인 것만: 대체됨 · 끝남과 끝낸 말은 뺀다). 비었으면 빈 글 */
export function ledgerText(items: CentralDecision[]): string {
  const live = items.filter(inForce)
  return live.length ? ['[Intent ledger: the user\'s own words, oldest first. Check reports and changes against these]', ...live.map((x) => `${x.n}. (${x.date} · ${x.source}) "${x.words}"`)].join('\n') : ''
}

/** 같은 파일을 바꾸는 열린 앱 고치기 대화 (같은 앱끼리). 「겹침: 「A」 id · 「B」 id — 파일들」 줄들 */
export function overlapsOf(chats: Iterable<Stored>): string[] {
  const by = new Map<string, Map<string, Stored[]>>()
  for (const c of chats) {
    if (c.rid !== APP_RID || c.archived || c.merged || !(LIVE.has(c.state) || c.pr)) continue
    const app = by.get(c.scope.app ?? '') ?? new Map<string, Stored[]>()
    by.set(c.scope.app ?? '', app)
    for (const f of new Set(branchFilesOf(c))) app.set(f, [...(app.get(f) ?? []), c])
  }
  const lines = new Map<string, string[]>()
  for (const files of by.values()) {
    for (const [f, cs] of files) {
      if (cs.length < 2) continue
      const who = cs.map((c) => `「${c.title}」 ${c.id}${c.pr ? ` (PR #${c.pr.number})` : ''}`).join(' · ')
      lines.set(who, [...(lines.get(who) ?? []), f])
    }
  }
  return [...lines].map(([who, fs]) => `겹침: ${who} — ${fs.join(', ')}`)
}

/** 깊은 검토 1단계: 찾기 */
export function findPrompt(diff: string, ledger: string, o: { focus?: string | undefined; key: string; spec?: string | undefined; unseen: readonly string[] }): string {
  return [
    'You review one pull request of the Emergence Workbench app. You see only its changed code, the user\'s intent ledger (the user\'s own words) and, if there is one, the approved work spec. You are not told why the author made the changes; judge the code itself.',
    'Find: bugs (wrong behavior, crashes, lost data, broken permissions), rule violations (tests missing or weakened for changed behavior, changes outside what the change is about, a ledger rule broken), and drift from the user\'s intent in the ledger.',
    'Write one line per finding, in Korean: "버그 · 심각 · file:line · what is wrong and why" (버그, 규칙 or 의도, then 심각 or 보통). Only findings you can point to in this code. No style, no guesses. If there is nothing, write "없음".',
    verdictAsk(o.key),
    ...(o.focus ? [`Look especially at: ${o.focus}`] : []),
    ledger || '[Intent ledger: empty]',
    ...specBlock(o.spec), ...unseenBlock(o.unseen, o.key),codeBlock(diff, o.key),
  ].join('\n\n')
}

/** 깊은 검토 2단계: 확인 (찾은 것을 코드에 다시 대어 본다) */
export function confirmPrompt(diff: string, ledger: string, found: string[], o: { key: string; spec?: string | undefined; unseen: readonly string[] }): string {
  return [
    'Another reviewer listed the candidate findings below for one pull request of the Emergence Workbench app. Check each against the changed code and the user\'s intent ledger yourself.',
    'Keep a line only if the code clearly shows it. Drop anything that is a guess, a matter of style, already handled elsewhere in the shown code, or not visible in this change. Write the kept lines unchanged, one per line, or "없음".',
    verdictAsk(o.key),
    '[Candidates]', found.join('\n'),
    ledger || '[Intent ledger: empty]',
    ...specBlock(o.spec), ...unseenBlock(o.unseen, o.key),codeBlock(diff, o.key),
  ].join('\n\n')
}

const localParts = (files: FileDiff[]): CodePart[] => files.map((f) => ({ file: f.file, text: `--- ${f.file} (+${f.added} -${f.removed})\n${f.patch}\n\n`, cut: !!f.cut }))

/** 지적이 없어도 깨끗하다고 볼 수 없는 까닭 (12/27). unread = 정한 꼴이 아니라 판정을 읽지 못한 답들, dropped = 찾기가 심각이라 했는데 확인이 그대로 남기지 않은 줄 */
export interface ReviewDoubt { unread: string[]; dropped: string[] }
const SEVERE_LINE = /^\S+\s*·\s*심각\s*·/
/**
 * 확인이 뺀 심각 줄. 겹친 줄도 하나씩 센다: 두 답의 판정을 읽었으면 줄어든 심각의 수보다 적게 나오지 않는다.
 * 꼴이 다른 심각 줄이나 줄 없이 적힌 수는 여기 오지 않는다: findingsOf(specMerge.ts)가 수와 줄이 맞지 않는 답을 모름(null)으로 돌려주어 unread가 그 답을 알린다
 */
export function droppedSevere(first: readonly string[], kept: readonly string[]): string[] {
  const left = [...kept]
  return first.filter((l) => { const i = left.indexOf(l); if (i >= 0) left.splice(i, 1); return i < 0 && SEVERE_LINE.test(l) })
}
/** 읽지 못한 답에서 옮기는 글자 수 (답마다) */
const ANSWER_HEAD = 1500
/** 검토자의 답의 앞부분을 데이터로: 줄바꿈도 글자로 적은 따옴표 안의 한 줄 */
export const answerHead = (s: string): string => JSON.stringify(s.length > ANSWER_HEAD ? `${s.slice(0, ANSWER_HEAD)}…` : s).replace(/[\u2028\u2029]/g, ' ')

/** 검토 하나: hold = 보류 까닭(보류 중이면), blocked = 보류 때문에 합치기를 거절했음, focus = 특히 볼 곳, cuts = 앱이 다시 켜져 끊긴 횟수 */
export type Review = { hold?: string | undefined; blocked?: boolean; focus?: string; cuts?: number }

export class ReviewChats extends FeedbackChats {
  /** 도는 검토. 대화 파일의 review와 같은 것 (saveReview) */
  private reviews = new Map<string, Review>()
  /** 대화마다 마지막으로 끝난 깊은 검토 (12/26, specMerge.ts). 여기에만 둔다: 파일에 적으면 에이전트가 흉내 낼 수 있다. 앱을 다시 켜면 사라져 묻는다 */
  private marks = new Map<string, ReviewMark>()
  constructor(deps: AgentChatsDeps, private readonly ledgerDeps?: LedgerDeps) {
    super(deps)
    // 끊긴 검토의 보류는 켜자마자 잇는다: 검토를 다시 돌리기(resumeRestarted) 전에 저절로 합쳐지지 않게
    // 보관한 대화도 같다: 다시 돌리고 결과를 알린다. 합친 것만 지운다
    for (const c of this.chats.values()) if (c.review) { if (c.merged) this.endReview(c); else this.reviews.set(c.id, c.review) }
  }

  /** 도는 검토를 대화 파일에 적는다. 맡긴 명세의 검토는 entrust.ts가 다시 켜진 뒤를 스스로 정하므로 적지 않는다 */
  private saveReview(c: Stored, r: Review): void { if (!this.unitReview(c.id)) { c.review = r; this.write(c) } }
  /** 검토가 끝났다: 메모리와 파일에서 지운다 */
  private endReview(c: Stored): void {
    this.reviews.delete(c.id)
    if (!c.review) return
    delete c.review
    if (this.chats.get(c.id) === c) this.write(c) // 그새 지운 대화의 파일을 되살리지 않는다
  }
  /** 결과 없이 그만둔다. 앱이 닫히는 중이면 파일에 남긴다: 닫히느라 실패한 것일 수 있어 다시 켜진 뒤 다시 돌린다. 지웠으면 true */
  private dropReview(c: Stored): boolean { if (this.closing) return false; this.endReview(c); return true }
  /** 맡긴 명세가 부른 검토인가 (agentEntrust.ts) */
  protected unitReview(_id: string): boolean { return false }

  /** 앱이 다시 켜질 때: 끊긴 검토를 같은 보류 · 볼 곳으로 처음부터 다시 돌린다. 잇달아 끊겼거나 시작하지 못하면 중앙에 실패로 알린다 */
  override resumeRestarted(): number {
    const n = super.resumeRestarted()
    for (const [id, r] of [...this.reviews]) {
      const c = this.chats.get(id)
      if (!c || c.review !== r) continue
      const cuts = (r.cuts ?? 0) + 1
      this.reviews.delete(id) // startReview가 기다림 없이 바로 다시 적는다: 보류에 틈이 없다
      const again = cuts > RESTART_RESUMES ? Promise.reject(new Error(t(`앱이 다시 켜져 검토가 ${cuts}번 끊겼습니다`, `The app restarted and cut this review ${cuts} times`))) : this.startReview({ id, ...(r.focus && { focus: r.focus }) }, { ...r, cuts })
      again.catch((e: unknown) => { if (this.closing) return; this.endReview(c); /* startReview가 이미 지웠을 수도 있다 */ this.reviewed(c, [], e instanceof Error ? e.message : String(e)) })
    }
    return n
  }

  /** 에이전트를 여는 때마다 만든 모델을 적는다: 모델을 바꾸면 새로 열려 여기로 다시 온다 */
  protected override run(...a: Parameters<FeedbackChats['run']>): Promise<void> { noteMaker(a[0]); return super.run(...a) }
  protected override runnerFor(c: Stored): AgentRunner {
    const run = super.runnerFor(c)
    return async function* (input) { for await (const e of run(input)) { noteSub(c, e); yield e } }
  }

  decisions(): CentralDecisions { return { items: readLedger(this.ledgerDeps), where: this.ledgerDeps?.where ?? 'local' } }
  addDecision(b: CentralDecisionBody): CentralDecisions {
    if (!this.ledgerDeps) throw new WorkbenchError(404, t('이 컴퓨터에는 의도 장부가 없습니다', 'There is no intent ledger on this computer'))
    return { items: addLedger(this.ledgerDeps, b), where: this.ledgerDeps.where }
  }

  /** 중앙에게 줄 장부 (지금 기준인 것) */
  protected ledger(): string { return ledgerText(readLedger(this.ledgerDeps)) }

  /** 앱 저장소: 열기 전 겹침의 git 기록 · 첫 지시의 소개 절을 읽는 곳 (시험은 바꾼다) */
  appRepo = appFile('')

  /**
   * 중앙이 앱 고치기를 열기 전 (centralOpen.ts, 11/30): 고칠 파일이 열린 대화와 겹치면 409로 중앙이 먼저 묻게 한다. overlapOk면 연다.
   * 3일 안에 합친 PR(merged)과의 겹침은 막지 않는다 (12/27 사용자 결정): 답과 첫 지시에 알린다
   */
  protected checkOpen(b: CentralOpenBody, merged: MergedPr[]): void {
    const files = b.role === 'app' && !b.overlapOk ? openFiles(b) : []
    const open = files.length ? openOverlaps(this.chats.values(), files, b.app) : []
    if (open.length) throw new WorkbenchError(409, overlapMessage(open, merged))
  }

  /** 고칠 파일을 3일 안에 바꾼 합친 PR (이 앱 고치기만, 다른 앱의 기록은 보지 않는다). 읽지 못하면 빈 목록 */
  protected async mergedFor(b: CentralOpenBody): Promise<MergedPr[]> { return b.role === 'app' && !b.app ? recentMerged(this.appRepo, openFiles(b)) : [] }

  /** 앱 고치기 하위 대화의 첫 지시 (11/30): 맡길 일에 합친 PR(12/27) · 그 파일의 소개 절 요약 · 관련 의도 장부를 붙인다. 붙일 것이 없으면 undefined (보통 지시) */
  protected firstPrompt(b: CentralOpenBody, merged: MergedPr[]): string | undefined {
    if (b.role !== 'app' || b.app) return undefined
    const ctx = [mergedContext(merged), openContext(this.appRepo, openFiles(b), readLedger(this.ledgerDeps).filter(inForce))].filter(Boolean).join('\n\n')
    return ctx ? `${promptOf(b.task, undefined, { files: true })}\n\n${ctx}` : undefined
  }

  /** 중앙의 요약 앞에 붙는 줄: 겹침 · 돌고 있는 깊은 검토. 없으면 빈 글 */
  protected reviewLine(): string {
    const over = overlapsOf(this.chats.values())
    const runs = [...this.reviews].map(([id, r]) => { const c = this.chats.get(id); return c ? `「${c.title}」 ${id}${r.hold ? ' (보류)' : ''}` : id })
    return [
      ...(over.length ? ['\n[Open app conversations change the same files: check they do not undo or contradict each other before merging]', ...over] : []),
      ...(runs.length ? [`\n[Deep review running: ${runs.join(' · ')}]`] : []),
    ].join('\n')
  }

  /** 보류 중이면 그 까닭: 피드백 PR 저절로 합치기(tickFeedback)가 건너뛴다 */
  protected override held(id: string): string | undefined { return this.reviews.get(id)?.hold }

  /** app_merge 앞에서: 보류 중이면 409. 거절한 것을 적어 두고, 검토가 깨끗이 끝나면 중앙에게 알린다 (다시 합치게) */
  protected refuseHeld(id: string): void {
    const r = this.reviews.get(id)
    if (!r?.hold) return
    r.blocked = true; this.saveReview(this.must(id), r)
    throw new WorkbenchError(409, t(`중앙이 이 PR을 깊은 검토 동안 보류했습니다 (${r.hold}). 합치지 말고 차례를 끝내세요: 검토가 끝나면 중앙이 알려 줍니다`, `The central conversation holds this pull request during a deep review (${r.hold}). Do not merge; end your turn: the central conversation tells you when the review ends`))
  }

  /**
   * 앱 고치기 대화: 자기 PR을 squash로 합친다 (에이전트의 app_merge, 11/19 "중앙은 깃 편집 권한").
   * 마지막 커밋의 CI가 모두 통과했고 main과 부딪히지 않을 때만. 피드백 대화의 PR은 합치기 설정(tickFeedback)을 따른다(고위험 PR은 빼고: 여기로 온다).
   * 하위 대화든 사용자가 연 대화든 같다. 허락 판정은 judge가 이미 했다
   */
  async appMerge(id: string): Promise<AppMerged> {
    const c = this.must(id)
    const w = this.workOf(c)
    if (!w) throw new WorkbenchError(400, t('앱 고치기 대화가 아닙니다', 'Not an app conversation'))
    if (!c.worktree || !c.branch) throw new WorkbenchError(409, t('작업 폴더를 아직 만들지 않았습니다', 'The work folder is not ready yet'))
    // 피드백 대화의 PR은 앱이 합친다. 고위험 PR만은 앱이 저절로 합치지 않으므로(tickFeedback) 사용자가 허락 카드에서 허락한 app_merge로 합친다 (12/1)
    if (c.feedback && !(await w.risk?.(c.worktree, c.branch))) throw new WorkbenchError(409, t('피드백 대화의 PR은 합치기 설정대로 앱이 합칩니다', 'Feedback pull requests are merged by the app per the merge setting'))
    if (c.merged) throw new WorkbenchError(409, t('이 대화의 PR은 이미 합쳤습니다', 'This conversation\'s pull request is already merged'))
    this.refuseHeld(c.id)
    if (!c.pr) throw new WorkbenchError(409, t(`PR이 아직 없습니다. 먼저 ${APP_SUBMIT}로 올려 주세요`, `No pull request yet. Call ${APP_SUBMIT} first`))
    const ck = await w.checks(c.worktree, c.branch)
    if (!ck.done) throw new WorkbenchError(409, t(`CI가 아직 끝나지 않았습니다. ${APP_CHECKS}(wait)로 기다린 뒤 다시 부르세요`, `CI has not finished. Wait with ${APP_CHECKS} (wait) and call again`))
    if (!ck.ok) throw new WorkbenchError(409, t(`CI가 실패해 합치지 않습니다. ${APP_CHECKS}로 기록을 읽고 고쳐 다시 올려 주세요`, `CI failed, so it was not merged. Read the log with ${APP_CHECKS}, fix and submit again`))
    if (w.conflicted && (await w.conflicted(c.worktree, c.branch))) {
      throw new WorkbenchError(409, t('PR이 main과 부딪혀 합치지 못했습니다. `app_sync`로 main을 병합해 충돌을 풀고 커밋한 뒤, 확인하고 다시 올려 주세요.', 'The PR conflicts with main, so it was not merged. Call `app_sync` to merge main, resolve and commit the conflicts, check and submit again.'))
    }
    // 고위험 PR은 사용자가 허락한 끝 커밋(riskOk, agentChatsRun.ts)일 때만 합쳐진다: 관문은 merge 안에 있다 (highRisk.ts mergeGuard)
    const m = await w.merge(c.worktree, c.branch, { still: () => this.refuseHeld(c.id), ...(c.riskOk !== undefined && { riskOk: c.riskOk }) })
    prLanded(c, m.sha)
    const { noCard } = c
    delete c.riskOk; delete c.noCard; this.marks.delete(c.id)
    // 합쳤어도 도는 앱은 다시 시작한 뒤에야 바뀐다 (11/29): 다른 앱을 고친 대화에는 그 말을 붙이지 않는다
    c.items.push({ kind: 'text', at: new Date().toISOString(), text: c.scope.app ? t(`PR을 합쳤습니다(#${m.number}).`, `Merged PR #${m.number}.`)
      : t(`PR을 합쳤습니다(#${m.number}). 아직 도는 앱에는 없습니다: 앱이 새 버전을 받아 쓰지 않는 틈에 다시 시작합니다.`, `Merged PR #${m.number}. It is not in the running app yet: the app picks up the new version and restarts when idle.`) })
    if (noCard) c.items.push({ kind: 'text', at: new Date().toISOString(), text: t('고위험 PR이지만 카드로 묻지 않았습니다: 앱에서 승인한 명세의 일이고, 다른 모델이 끝 커밋을 전부 검토해 심각한 문제가 없었고, 검사가 통과했습니다.', 'This high-risk pull request was merged without a card: it is work from a spec approved in the app, a different model reviewed all of the last commit and found nothing severe, and the checks passed.') })
    this.touch(c)
    return m
  }

  /** 보류를 걸거나 푼다 (pr_hold): 깊은 검토 중인 대화에만 */
  hold(id: string, on: boolean, reason?: string): CentralHold {
    const c = this.must(id)
    const r = this.reviews.get(c.id)
    if (!r) throw new WorkbenchError(409, t('깊은 검토 중인 대화만 보류할 수 있습니다. 먼저 chat_review를 부르세요', 'Only a conversation under deep review can be held. Call chat_review first'))
    r.hold = on ? (reason?.trim() || t('깊은 검토 중', 'under deep review')) : undefined
    this.saveReview(c, r)
    return { id: c.id, held: !!r.hold }
  }

  /** 이 앱의 고위험 PR만: 다른 앱과 피드백 대화에는 맡은 명세가 없다 */
  private factsFor(c: Stored): MergeFacts | undefined { return c.scope.app || c.feedback ? undefined : this.deps.mergeFacts }

  /** 이 PR이 맡은 명세: 앱이 적은 기록에서만 읽는다. 그 기록의 브랜치와 PR이 지금의 것일 때만이고, 읽지 못하면 없는 것으로 본다 */
  private specOf(c: Stored, pr: number): string | undefined {
    try {
      const r = c.worktree ? takenRecord(c.worktree) : undefined
      return r?.branch === c.branch && r?.pr === pr && !r.theirs && (!c.entrust || c.entrust.spec === r.link?.spec) ? r.link?.spec : undefined
    } catch { return undefined }
  }

  /** 고위험 PR을 카드 없이 합쳐도 되나 (specMerge.ts) */
  protected override async specMerge(c: Stored, risk: MergeRisk): Promise<Cleared | undefined> {
    const facts = this.factsFor(c)
    return facts && clearedBySpec(risk, { spec: this.specOf(c, risk.number), mark: this.marks.get(c.id), facts })
  }

  /** 깊은 검토를 시작한다 (chat_review). 바로 돌아오고, 확인된 것이 있을 때만 reviewed가 중앙을 깨운다. again = 앱이 다시 켜져 끊긴 검토를 다시 돌림 */
  async startReview(b: CentralReviewBody, again?: Review): Promise<CentralReviewStarted> {
    const c = this.must(b.id)
    const w = this.workOf(c)
    if (!w || c.rid !== APP_RID) throw new WorkbenchError(400, t('앱 고치기 대화가 아닙니다', 'Not an app conversation'))
    if (!c.worktree) throw new WorkbenchError(409, t('작업 폴더를 아직 만들지 않았습니다', 'The work folder is not ready yet'))
    if (c.merged) throw new WorkbenchError(409, t('이미 합친 PR입니다', 'This pull request is already merged'))
    if (this.reviews.has(c.id)) throw new WorkbenchError(409, t('이 대화는 이미 깊은 검토 중입니다', 'A deep review of this conversation is already running'))
    const ask = this.deps.runner.side
    if (!ask || !w.diff) throw new WorkbenchError(404, t('이 컴퓨터에서는 깊은 검토를 쓸 수 없습니다', 'Deep review is not available on this computer'))
    // 바뀐 코드를 읽기(await) 전에 적어 둔다 (11/26): 전에는 그 사이에 한 번 더 부르면 둘 다 시작해, 먼저 끝난 쪽이 표시를 지워 보류가 일찍 풀렸다
    const r: Review = again ?? { ...(b.hold && { hold: t('깊은 검토 중', 'under deep review') }), ...(b.focus && { focus: b.focus }) }
    this.reviews.set(c.id, r); this.saveReview(c, r)
    this.marks.delete(c.id)
    let local: CodePart[] = []
    // PR이 있으면 그 끝 커밋의 바뀐 코드 전부를 앱 저장소에서 읽는다. 읽지 못하면 작업 폴더의 것을 보고, 합치기의 근거로 남기지 않는다.
    // 피드백 대화의 PR도 전부 읽지만(12/27), 근거로 남기지 않는 것은 같다: facts가 없다
    const facts = this.factsFor(c), reads = c.scope.app ? undefined : this.deps.mergeFacts
    const whole: HeadDiff | undefined = c.pr && (await reads?.diff(c.pr.number).catch(() => undefined))
    const file = facts && whole && c.pr && this.specOf(c, c.pr.number), spec = file ? await facts.approved(file).catch(() => null) : undefined
    const files = whole?.files ?? await w.diff(c.worktree, DIFF_MAX).then((x) => { local = localParts(x); return x }).catch((e: unknown) => { this.dropReview(c); throw e })
    if (!files.length) { this.dropReview(c); throw new WorkbenchError(409, t('바뀐 코드가 없습니다', 'No changed code')) }
    const { text: diff, unseen } = shownCode(whole ? codeParts(whole.text) : local)
    const ledger = this.ledger(), cwd = c.worktree, models = await this.models(), pr = c.pr?.number
    // 이어받은 브랜치에는 다른 이가 만든 커밋이 있다: 만든 모델을 모른다
    const made = makersOf(c), mine = (() => { try { return !takenRecord(cwd)?.taken } catch { return false } })()
    // 만든 모델과 다른 모델이 본다 (reviewerModel.ts). 드물게 돌리니 노력은 높게 (11/23)
    void withReviewer(ask, { cwd, effort: 'high', made: { ...made, sure: made.sure && mine }, models }, async (one) => {
      const key = randomBytes(8).toString('hex'), o = { key, spec: spec?.text, unseen }, firstSaid = await one(findPrompt(diff, ledger, { ...o, focus: b.focus })), first = findingsOf(firstSaid, key)
      const lost = first.severe === null ? [firstSaid] : []
      if (!first.found.length) return { ...first, doubt: { unread: lost, dropped: [] } }
      const secondSaid = await one(confirmPrompt(diff, ledger, first.found, o)), { found, severe } = findingsOf(secondSaid, key)
      // 첫 단계의 심각은 확인 단계가 빼도 남는다: 합쳐도 되는지는 사용자가 카드에서 본다. 중앙도 그 줄을 받는다 (12/27)
      const doubt: ReviewDoubt = { unread: severe === null ? [...lost, secondSaid] : lost, dropped: droppedSevere(first.found, found) }
      return { found, severe: first.severe === null || severe === null ? null : Math.max(first.severe, severe), doubt }
    })
      .then(({ found, severe, doubt, used, by }) => {
        if (this.closing && doubt.unread.length) return // 앱이 닫히며 잘린 답일 수 있다: 파일에 남겨 다시 켜진 뒤 다시 돌린다
        // 볼 곳을 정해 준 검토(focus)는 전부 본 것으로 세지 않는다
        if (facts && whole && pr !== undefined && !b.focus) this.marks.set(c.id, { pr, head: whole.head, files: whole.files, whole: whole.whole, spec: spec?.sum, severe, used, by })
        // 고위험 PR 알림의 글만 이것을 본다 (12/28, agentCentralWake.ts). 카드 없이 합치는 근거는 위의 marks뿐이다. 판정을 읽지 못한 검토와 볼 곳을 정해 준 검토(focus)는 적지 않고, 앞서 적은 것도 그대로 둔다
        if (whole && pr !== undefined && !b.focus && severe !== null) { c.reviewed = { pr, head: whole.head, ...(unseen.length && { part: true as const }) }; if (this.chats.get(c.id) === c) this.write(c) }
        if (by === 'same') { c.items.push({ kind: 'text', at: new Date().toISOString(), text: t(`깊은 검토: 다른 모델을 쓸 수 없어 만든 모델과 같은 모델이 봤습니다 (${used}).`, `Deep review: no other model was available, so the same model that made the change reviewed it (${used}).`) }); this.touch(c) }
        // 명세의 고위험 PR은 깨끗해도 알린다: 카드 없이 합칠 수 있으니 그 대화가 app_merge를 부르게 (맡긴 명세는 agentEntrust.ts가 스스로 본다)
        const next = severe !== null && !c.entrust && this.marks.has(c.id) && pr !== undefined && !!this.specOf(c, pr) && highRiskFiles(whole?.files ?? []).length > 0
        // 못 본 것 · 읽지 못한 판정 · 확인 단계가 뺀 심각이 있으면 찾은 것이 없어도 알린다: 중앙은 조용하면 깨끗하다고 읽는다
        this.endReview(c); if (found.length || unseen.length || doubt.unread.length || doubt.dropped.length || r.blocked || next) this.reviewed(c, found, undefined, unseen, doubt)
      })
      .catch((e: Error) => { if (this.dropReview(c)) this.reviewed(c, [], e.message) })
    return { id: c.id, files: files.length, held: !!r.hold }
  }

  /** 깊은 검토가 끝났다: 확인된 것이 있거나, 검토자가 전부 보지 못한 파일(unseen)이 있거나, 깨끗하다고 볼 수 없거나(doubt), 보류 때문에 합치기를 거절했거나, 검토가 실패했을 때만 (중앙이 깨운다) */
  protected reviewed(_c: Stored, _found: string[], _error?: string, _unseen?: readonly string[], _doubt?: ReviewDoubt): void { /* 중앙 대화가 덮어쓴다 */ }
}

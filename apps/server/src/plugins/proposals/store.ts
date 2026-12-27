// 에이전트 제안의 파일 (12/2 사용자 결정, docs/feedback/README.md 9절). 피드백 폴더 안 세 폴더에 덧붙이기만 한다:
// reports/ (보고 원문, 앱 서버가 에이전트의 보고를 받아 씀) · screening/ (검수 판정, 검수 대화가 앱 도구로) · report-answers/ (사용자의 답, 앱).
// 형식과 상태 계산은 core plugins/proposals/reports.ts. 받기 전의 보고는 피드백 목록 · 레일 수 · 피드백 파일 묶기에 들지 않는다
// (모두 feedback/ 바로 아래 날짜 파일만 읽는다). 받으면 원문 날짜 파일에 항목 하나를 쓴다(남긴 이: 에이전트 제안 <id>)
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  ANSWER_DIR, answerBlock, levelOf, parseReportFile, RAISE_MAX, REPORT_DIR, REPORT_ID, reportBlock, reportFeedbackText, reportIdOf,
  replayReports, sameOpenReport, SCREEN_DIR, screenBlock, screeningsOf, stampOf,
} from '@rw/core/plugins/proposals'
import { type Report, type ReportAnswerBody, type ReportBody, type ReportSaved, type ScreenItem } from '@rw/core/contract/proposals'
import { writeAtomic } from '../../fsutil.js'
import { appendFeedback, listAllFeedback } from '../../feedback.js'
import { copyMockups } from '../../feedbackMockups.js'
import { git } from '../../git.js'
import { t } from '../../i18n.js'
import { locate } from '../../pathsync.js'
import { WorkbenchError } from '../../workbench.js'

const FILE_RE = /^\d{4}-\d{2}-\d{2}\.md$/
const nonce = () => crypto.randomBytes(3).toString('hex')

function readDir(dir: string): ReturnType<typeof parseReportFile> {
  let names: string[]
  try { names = fs.readdirSync(dir).filter((f) => FILE_RE.test(f)).sort() } catch { return [] }
  const out: ReturnType<typeof parseReportFile> = []
  for (const f of names) {
    try { out.push(...parseReportFile(fs.readFileSync(path.join(dir, f), 'utf8'), out.length)) } catch { /* 읽지 못한 파일은 건너뛴다 */ }
  }
  return out
}

/** 피드백 폴더의 모든 보고 (새것부터) */
export function listReports(fbDir: string): Report[] {
  return replayReports(readDir(path.join(fbDir, REPORT_DIR)), readDir(path.join(fbDir, SCREEN_DIR)), readDir(path.join(fbDir, ANSWER_DIR)))
}

/** 판정을 남긴 검수 대화들 (모든 컴퓨터의 것) */
export const listScreenings = (fbDir: string): ReturnType<typeof screeningsOf> => screeningsOf(readDir(path.join(fbDir, SCREEN_DIR)))

/** 날짜 파일 끝에 항목 하나를 덧붙인다 (파일은 지우지 않는다: 한쪽이 지운 파일에 다른 쪽이 덧붙이면 항목 단위로 합치지 못한다) */
function append(dir: string, date: string, block: string): void {
  const file = path.join(dir, `${date}.md`)
  fs.mkdirSync(dir, { recursive: true })
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  writeAtomic(file, `${before.trim() ? `${before.replace(/\n*$/, '\n')}\n` : ''}${block.replace(/\n*$/, '\n')}`)
}

/**
 * 보고 하나 (feedback_report). 보고 수에는 한도가 없다(12/25 사용자 결정). 같은 대화의 글자까지 같은 열린 보고는 다시 쓰지 않고 그 보고를 알린다.
 * worktree = 보고한 대화의 작업 폴더 (그림 · 시안을 mockups/에서 옮긴다). model = 보고한 대화의 모델 (앱이 붙인다, 12/2 피드백 「피드백 제출」)
 */
export function addReport(fbDir: string, b: ReportBody, now = new Date(), worktree?: string, model?: string): ReportSaved {
  const same = sameOpenReport(listReports(fbDir), b)
  if (same) return { id: same.id, same: true }
  const when = stampOf(now)
  if (b.pictures?.length && !worktree) throw new WorkbenchError(409, t('작업 폴더가 없는 대화라 그림 · 시안을 붙일 수 없습니다. 앱 고치기 대화에서 보내거나 근거에 그림 경로만 적으세요', 'This conversation has no work folder to take pictures from. Send it from an app conversation, or give only the picture path in the evidence'))
  const pictures = b.pictures?.length ? copyMockups(worktree!, fbDir, b.pictures, now) : undefined
  const id = reportIdOf(when, nonce())
  append(path.join(fbDir, REPORT_DIR), when.date, reportBlock(id, when, { ...b, ...(pictures && { pictures }), ...(model && { model }) }))
  return { id }
}

/**
 * 판정을 받아 줄지 보는 데 쓰는 것 (부르는 쪽이 대화 · 피드백에서 채운다, 12/2 피드백 「검수 대화」).
 * told(at) = 사용자가 이 검수 대화에 at 뒤로 글을 썼나 (검수가 틀렸다고 지적한 뒤에만 자기 판정을 다시 한다).
 * closed(key) = 반영이 끝난(닫힌) 피드백 키인가 (닫힌 피드백에는 합치지 않는다: 합치면 사용자에게 다시 오지 않는다).
 * byUser = 사용자가 「지금 검수」로 연 검수인가 (판정에 적어, 다른 컴퓨터도 저절로 여는 횟수에 세지 않게 한다)
 */
export interface ScreenCheck { told?: (at: string) => boolean; closed?: (key: string) => boolean; byUser?: boolean }

/**
 * 다시 판정할 수 있는 보고인가: 이 검수 대화가 내린 판정이고, 사용자가 받기 · 거절 · 복원하지 않았고, 그 판정 뒤에 사용자가 이 대화에 글을 썼다.
 * 맞으면 null, 아니면 까닭
 */
function redoBlock(r: Report, chat: string, check: ScreenCheck): string | null {
  if (!r.screen || r.screen.chat !== chat) return t(`검수 대기가 아닙니다 (${r.state}). 다른 검수 대화의 판정은 다시 하지 않습니다`, `not waiting for screening (${r.state}). A verdict of another screening conversation is not judged again`)
  if (r.state === '받음' || r.rejected || r.restored) return t(`사용자가 이미 받기 · 거절 · 복원한 보고라 다시 판정하지 않습니다 (${r.state})`, `the user already accepted, rejected or restored it (${r.state}); not judged again`)
  if (!check.told?.(r.screen.at)) return t(`이 대화가 이미 판정했습니다 (${r.screen.verdict}). 사용자가 이 대화에서 그 판정이 틀렸다고 한 뒤에만 다시 판정합니다`, `this conversation already judged it (${r.screen.verdict}). Judge it again only after the user says in this conversation that the verdict was wrong`)
  return null
}

/**
 * 검수 판정 (feedback_screen, 검수 대화만). 하나라도 맞지 않으면 아무것도 쓰지 않는다.
 * 검수 대기(검수 전 · 보류)가 아닌 보고는, 이 대화의 판정을 사용자가 이 대화에서 틀렸다고 한 뒤에만 다시 판정한다(redoBlock, 12/2 피드백 「검수 대화」)
 */
export function screenReports(fbDir: string, chat: string, items: ScreenItem[], now = new Date(), check: ScreenCheck = {}): { saved: number; raised: number } {
  const all = listReports(fbDir)
  const problems: string[] = []
  const seen = new Set<string>()
  /** 다시 판정하는 보고 */
  const redo = new Set<string>()
  for (const s of items) {
    const r = all.find((x) => x.id === s.id)
    if (seen.has(s.id)) problems.push(t(`${s.id}: 같은 보고를 두 번 판정했습니다`, `${s.id}: judged twice`))
    seen.add(s.id)
    if (!r) { problems.push(t(`${s.id}: 그런 보고가 없습니다`, `${s.id}: no such report`)); continue }
    if (r.chat === chat) problems.push(t(`${s.id}: 이 대화가 보낸 보고는 이 대화가 판정하지 않습니다`, `${s.id}: a conversation does not judge its own report`))
    if (r.state !== '대기') {
      const why = redoBlock(r, chat, check)
      if (why) problems.push(`${s.id}: ${why}`)
      else redo.add(s.id)
    }
    if (s.verdict === '거름' && !s.criterion) problems.push(t(`${s.id}: 거름에는 걸린 기준 번호(criterion 1–5)가 필요합니다`, `${s.id}: drop needs the criterion number (1–5)`))
    if (s.verdict === '합침' && !s.into) problems.push(t(`${s.id}: 합침에는 합칠 곳(into: 보고 id 또는 피드백 키)이 필요합니다`, `${s.id}: merge needs into (a report id or feedback key)`))
    if (s.verdict === '합침' && s.into && check.closed?.(s.into.trim())) problems.push(t(`${s.id}: ${s.into.trim()}은 반영이 끝난 피드백이라 합치지 않습니다(합치면 사용자에게 다시 오지 않습니다). 같은 문제가 남아 있으면 올리고 까닭에 그 키를 적으세요`, `${s.id}: ${s.into.trim()} is a feedback item already done; do not merge into it (the user would never see this again). If the problem is still there, raise it and name that key in the reasons`))
  }
  // 올림은 검수 한 번(한 검수 대화)에 다섯까지: 사용자에게 가는 양을 묶는다 (다시 판정하는 보고의 앞 올림은 빼고 센다)
  const raisedBefore = all.filter((r) => r.screen?.chat === chat && r.screen.verdict === '올림' && !seen.has(r.id)).length
  const raised = items.filter((s) => s.verdict === '올림').length
  if (raisedBefore + raised > RAISE_MAX) problems.push(t(`올림은 검수 한 번에 ${RAISE_MAX}건까지입니다 (이미 ${raisedBefore}건). 중요한 것만 올리고 나머지는 보류하거나 거르세요`, `At most ${RAISE_MAX} raised per screening (already ${raisedBefore}). Raise only the important ones; hold or drop the rest`))
  if (problems.length) throw new WorkbenchError(400, problems.join('\n'))
  const when = stampOf(now)
  const dir = path.join(fbDir, SCREEN_DIR)
  const verdictOf = (id: string) => (redo.has(id) ? all.find((x) => x.id === id)?.screen?.verdict : undefined)
  append(dir, when.date, items.map((s) => screenBlock(when, nonce(), chat, s, verdictOf(s.id), check.byUser)).join('\n\n'))
  return { saved: items.length, raised }
}

/** 이 보고를 받아 만든 피드백 항목의 키 (둘 이상이면 가장 먼저 만든 것) */
const feedbackOf = (fbDir: string, id: string): string | undefined => listAllFeedback(fbDir).filter((e) => e.report === id).at(-1)?.key

/**
 * GitHub에서 마지막으로 가져온 답 파일에 이 보고의 「받음」이 있나 (12/27). 받아 온 것을 이 컴퓨터의 사본에 합치지 못했을 때만 본다:
 * 그때 이 컴퓨터의 파일만 보면 다른 컴퓨터에서 이미 받은 보고가 아직 열린 것으로 보인다. key = 그때 만든 피드백
 */
export async function acceptedUpstream(fbDir: string, id: string): Promise<{ key?: string } | null> {
  if (!REPORT_ID.test(id)) return null
  try {
    const { top, rel } = await locate(fbDir)
    // 찾지 못하면 git grep이 1로 끝나 아래 catch로 간다
    const found = await git(top, ['grep', '-h', '-A', '1', '-F', '-e', `· 받음 · ${id} ·`, '@{upstream}', '--', `${rel ? `${rel}/` : ''}${ANSWER_DIR}`])
    const key = /^- 피드백: (.+)$/m.exec(found)?.[1]
    return { ...(key && { key }) }
  } catch { return null }
}

/** 사용자의 답 (화면). 받음이면 피드백 원문에 항목 하나를 쓰고 그 키를 적는다. 이 보고로 만든 항목이 이미 있으면 새로 쓰지 않고 그 항목을 잇는다 (12/27) */
export function answerReport(fbDir: string, id: string, b: ReportAnswerBody, now = new Date(), version?: string): Report {
  if (!REPORT_ID.test(id)) throw new WorkbenchError(404, t('그런 보고가 없습니다', 'No such report'))
  const r = listReports(fbDir).find((x) => x.id === id)
  if (!r) throw new WorkbenchError(404, t('그런 보고가 없습니다. 다른 컴퓨터에서 아직 받지 않았을 수 있습니다', 'No such report. It may not have arrived from another computer yet'))
  const can: Record<ReportAnswerBody['answer'], readonly Report['state'][]> = { 받음: ['대기', '올림'], 거절: ['대기', '올림'], 되살림: ['거름'], 의견: ['대기', '올림', '받음', '거름'] }
  if (!can[b.answer].includes(r.state)) throw new WorkbenchError(409, t(`${r.state} 상태의 보고에는 ${b.answer}을 할 수 없습니다`, `Cannot ${b.answer} a report that is ${r.state}`))
  if (b.answer === '되살림' && r.rejected) throw new WorkbenchError(409, t('사용자가 거절한 보고는 되살리지 않습니다', 'A report you rejected is not restored'))
  if (b.answer === '의견' && !b.note?.trim()) throw new WorkbenchError(400, t('의견 글이 필요합니다', 'The note is required'))
  const when = stampOf(now)
  let key: string | undefined
  if (b.answer === '받음') key = feedbackOf(fbDir, id)
  if (b.answer === '받음' && !key) {
    const e = appendFeedback(fbDir, { kind: levelOf(r).type, target: r.target ?? '(부위 없음)', text: reportFeedbackText(r), ...(version && { version }) }, now, { report: r.id })
    key = `${e.date} ${e.time} ${e.target}${e.n > 1 ? ` #${e.n}` : ''}`
  }
  append(path.join(fbDir, ANSWER_DIR), when.date, answerBlock(when, nonce(), id, b.answer, { ...(b.note?.trim() && { note: b.note }), ...(key && { key }) }))
  return listReports(fbDir).find((x) => x.id === id)!
}

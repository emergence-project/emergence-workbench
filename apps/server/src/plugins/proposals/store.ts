// 에이전트 제안의 파일 (12/2 사용자 결정, docs/feedback/README.md 9절). 피드백 폴더 안 세 폴더에 덧붙이기만 한다:
// reports/ (보고 원문, 앱 서버가 에이전트의 보고를 받아 씀) · screening/ (검수 판정, 검수 대화가 앱 도구로) · report-answers/ (사용자의 답, 앱).
// 형식과 상태 계산은 core plugins/proposals/reports.ts. 받기 전의 보고는 피드백 목록 · 레일 수 · 관리자에게 보내기 · 묶기에 들지 않는다
// (모두 feedback/ 바로 아래 날짜 파일만 읽는다). 받으면 원문 날짜 파일에 항목 하나를 쓴다(남긴 이: 에이전트 제안 <id>)
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  ANSWER_DIR, answerBlock, CENTRAL_REPORTS_PER_DAY, levelOf, parseReportFile, RAISE_MAX, REPORT_DIR, REPORT_ID, reportBlock, reportFeedbackText, reportIdOf, reportsOf,
  REPORTS_PER_CHAT, replayReports, SCREEN_DIR, screenBlock, stampOf,
} from '@rw/core/plugins/proposals'
import { CENTRAL_REPORTER, type Report, type ReportAnswerBody, type ReportBody, type ReportSaved, type ScreenItem } from '@rw/core/contract/proposals'
import { writeAtomic } from '../../fsutil.js'
import { appendFeedback } from '../../feedback.js'
import { copyMockups } from '../../feedbackMockups.js'
import { t } from '../../i18n.js'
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

/** 날짜 파일 끝에 항목 하나를 덧붙인다 (파일은 지우지 않는다: 한쪽이 지운 파일에 다른 쪽이 덧붙이면 항목 단위로 합치지 못한다) */
function append(dir: string, date: string, block: string): void {
  const file = path.join(dir, `${date}.md`)
  fs.mkdirSync(dir, { recursive: true })
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  writeAtomic(file, `${before.trim() ? `${before.replace(/\n*$/, '\n')}\n` : ''}${block.replace(/\n*$/, '\n')}`)
}

/**
 * 보고 하나 (feedback_report). 한 대화 2건까지, 중앙 대화(chat = central)는 하루 5건까지(12/2 피드백 「중앙 대화」).
 * worktree = 보고한 대화의 작업 폴더 (그림 · 시안을 mockups/에서 옮긴다). model = 보고한 대화의 모델 (앱이 붙인다, 12/2 피드백 「피드백 제출」)
 */
export function addReport(fbDir: string, b: ReportBody, now = new Date(), worktree?: string, model?: string): ReportSaved {
  const central = b.chat === CENTRAL_REPORTER
  const when = stampOf(now)
  const max = central ? CENTRAL_REPORTS_PER_DAY : REPORTS_PER_CHAT
  const sent = reportsOf(listReports(fbDir), b.chat, central ? when.date : undefined)
  if (sent >= max) throw new WorkbenchError(409, central
    ? t(`중앙 대화는 오늘 보고를 이미 ${max}건 보냈습니다. 내일 다시 보내거나, 급하면 사용자에게 바로 말하세요`, `The central conversation already sent ${max} reports today. Send more tomorrow, or tell the user directly if it is urgent`)
    : t(`이 대화는 보고를 이미 ${max}건 보냈습니다. 더 보내지 말고 하던 일을 계속하세요`, `This conversation already sent ${max} reports. Do not send more; carry on with your work`))
  if (b.pictures?.length && !worktree) throw new WorkbenchError(409, t('작업 폴더가 없는 대화라 그림 · 시안을 붙일 수 없습니다. 앱 고치기 대화에서 보내거나 근거에 그림 경로만 적으세요', 'This conversation has no work folder to take pictures from. Send it from an app conversation, or give only the picture path in the evidence'))
  const pictures = b.pictures?.length ? copyMockups(worktree!, fbDir, b.pictures, now) : undefined
  const id = reportIdOf(when, nonce())
  append(path.join(fbDir, REPORT_DIR), when.date, reportBlock(id, when, { ...b, ...(pictures && { pictures }), ...(model && { model }) }))
  return { id, left: max - sent - 1, per: central ? 'day' : 'chat' }
}

/** 검수 판정 (feedback_screen, 검수 대화만). 하나라도 맞지 않으면 아무것도 쓰지 않는다 */
export function screenReports(fbDir: string, chat: string, items: ScreenItem[], now = new Date()): { saved: number; raised: number } {
  const all = listReports(fbDir)
  const problems: string[] = []
  const seen = new Set<string>()
  for (const s of items) {
    const r = all.find((x) => x.id === s.id)
    if (seen.has(s.id)) problems.push(t(`${s.id}: 같은 보고를 두 번 판정했습니다`, `${s.id}: judged twice`))
    seen.add(s.id)
    if (!r) { problems.push(t(`${s.id}: 그런 보고가 없습니다`, `${s.id}: no such report`)); continue }
    if (r.chat === chat) problems.push(t(`${s.id}: 이 대화가 보낸 보고는 이 대화가 판정하지 않습니다`, `${s.id}: a conversation does not judge its own report`))
    if (r.state !== '대기') problems.push(t(`${s.id}: 검수 대기가 아닙니다 (${r.state})`, `${s.id}: not waiting for screening (${r.state})`))
    if (s.verdict === '거름' && !s.criterion) problems.push(t(`${s.id}: 거름에는 걸린 기준 번호(criterion 1–5)가 필요합니다`, `${s.id}: drop needs the criterion number (1–5)`))
    if (s.verdict === '합침' && !s.into) problems.push(t(`${s.id}: 합침에는 합칠 곳(into: 보고 id 또는 피드백 키)이 필요합니다`, `${s.id}: merge needs into (a report id or feedback key)`))
  }
  // 올림은 검수 한 번(한 검수 대화)에 다섯까지: 사용자에게 가는 양을 묶는다
  const before = all.filter((r) => r.screen?.chat === chat && r.screen.verdict === '올림').length
  const raised = items.filter((s) => s.verdict === '올림').length
  if (before + raised > RAISE_MAX) problems.push(t(`올림은 검수 한 번에 ${RAISE_MAX}건까지입니다 (이미 ${before}건). 중요한 것만 올리고 나머지는 보류하거나 거르세요`, `At most ${RAISE_MAX} raised per screening (already ${before}). Raise only the important ones; hold or drop the rest`))
  if (problems.length) throw new WorkbenchError(400, problems.join('\n'))
  const when = stampOf(now)
  const dir = path.join(fbDir, SCREEN_DIR)
  append(dir, when.date, items.map((s) => screenBlock(when, nonce(), chat, s)).join('\n\n'))
  return { saved: items.length, raised }
}

/** 사용자의 답 (화면). 받음이면 피드백 원문에 항목 하나를 쓰고 그 키를 적는다 */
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
  if (b.answer === '받음') {
    const e = appendFeedback(fbDir, { kind: levelOf(r).type, target: r.target ?? '(부위 없음)', text: reportFeedbackText(r), ...(version && { version }) }, now, { report: r.id })
    key = `${e.date} ${e.time} ${e.target}${e.n > 1 ? ` #${e.n}` : ''}`
  }
  append(path.join(fbDir, ANSWER_DIR), when.date, answerBlock(when, nonce(), id, b.answer, { ...(b.note?.trim() && { note: b.note }), ...(key && { key }) }))
  return listReports(fbDir).find((x) => x.id === id)!
}

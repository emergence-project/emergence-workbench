export { answerMockups } from './feedbackMockups.js'
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { localDate, localTime, writeAtomic } from './fsutil.js'
import { importedDayFiles } from './feedbackBundle.js'
import { CENTRAL_LINE, CHAT_LINE, dayBlocks, META_LABELS, reportLine } from './feedbackDay.js'
import { t } from './i18n.js'
import { fileCache } from './readCache.js'
import { readMockups, readReplies, readRevisions } from './feedbackMockups.js'
import { appWithStateError, carrySpec, droppedMarks, freshAppMarks, hasSpec, newVersionAt, readReportEdit, readSpec, specToWrite, type SpecIn } from './feedbackSpec.js'
import { unconfirmedAnswerError } from './feedbackGate.js'
import { sameReport } from './feedbackSameReport.js'
import { agentTurns, asksUser, stamp as coreStamp, withCentralAsk } from '@rw/core'
import { FEEDBACK_KINDS, FEEDBACK_STATES, FEEDBACK_VERDICTS, FeedbackStatus as FeedbackStatusShape, type FeedbackComment, type FeedbackEntry, type FeedbackItem as FeedbackListItem, type FeedbackKind, type FeedbackMiss, type FeedbackPickableKind, type FeedbackReview, type FeedbackState, type FeedbackStatus, type FeedbackVerdict, type FeedbackVerdictEntry } from '@rw/core/contract/feedback'
export { publishFeedback, unpublishedFeedback, changedEntries, PublishError, feedbackAccount, adoptLocalFeedback } from './feedbackPublish.js'

/**
 * 앱에 대한 사용자 피드백 (피드백 모드에서 화면 부위를 눌러 남긴 코멘트).
 * 개인 저장소 사본의 feedback/YYYY-MM-DD.md에 덧붙인다 (personalRepo.ts). Claude가 이 파일을 읽고 어느 부위인지 바로 안다.
 *
 *   ## 17:45 · 디자인 · 블록 › 속성 표 › 다른 시도
 *   - 화면: #/r/alpha/b/iso
 *   - 가리킨 글자: 강한 부가법칙으로 직접 증명
 *   - 창: 1440×900 · 라이트
 *   - 앱 버전: 1f48fb4
 *
 *   칩이 너무 작다
 *
 * 중앙 대화가 사용자의 말로 남긴 항목(MCP feedback_add, 11/30)은 정보 줄 끝에 `- 남긴 이: 중앙 대화`가 붙는다 (by: central).
 * 12/1부터 그 항목은 사용자가 중앙 대화의 카드에서 「올리기」를 누른 때에만 적힌다 (agentFeedbackCard.ts, 확인도 함께).
 * 이 줄은 서버만 적는다(appendFeedback의 by): 사용자 · 에이전트의 글 속 같은 꼴의 줄은 아래 escapeFeedbackText가 글로 남긴다
 */
/** 피드백 모드는 등록 전에 수정 · 질문 · 제안을 고른다 (10/9: 질문을 요청으로 읽는 일을 막으려고). 처리할 때 status.yaml의 kind에 종류를 적을 수 있다. 디자인 · 버그 · 기능은 이전 기록, 미분류는 10/9 전 기록과 소개의 피드백 */
export { FEEDBACK_KINDS, FEEDBACK_MISSES, FEEDBACK_STATES, FEEDBACK_VERDICTS } from '@rw/core/contract/feedback'
export type { FeedbackKind, FeedbackState, FeedbackVerdict, FeedbackEntry, FeedbackStatus, FeedbackRevision, FeedbackReply, FeedbackVerdictEntry, FeedbackReview, FeedbackComment, MergedFeedback, FeedbackItem as FeedbackListItem, FeedbackPublished as PublishResult } from '@rw/core/contract/feedback'

export interface FeedbackInput {
  kind: FeedbackKind
  /** 화면 부위 이름 (예: 블록 › 속성 표 › 다른 시도) */
  target: string
  text: string
  route?: string
  snippet?: string
  /** 열린 노트: "프로젝트 › 노트 이름 (경로)". 어느 노트를 두고 한 말인지 에이전트가 바로 안다 (10/8 11:42) */
  note?: string
  viewport?: string
  theme?: string
  /** 피드백을 남길 때 돌고 있던 앱의 커밋 (서버가 채운다). 어느 화면 버전을 두고 한 말인지 git에서 찾을 수 있게 */
  version?: string
  /** 코멘트를 남길 때의 화면 그림 (data:image/jpeg|png;base64,…). 저장하면 feedback/pictures/에 파일로 남고 항목에는 경로만 적는다 */
  image?: string
}

const IMAGE = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/
/** 피드백 글 · 코멘트 하나의 가장 긴 길이. 넘으면 입구(routes/feedback.ts)가 거절한다: 4,000자에서 말없이 잘라, 소개에서 여러 곳을 모아 보낸 글의 끝이 사라졌다 (12/26) */
export const FEEDBACK_TEXT_MAX = 20_000
const MAX_PICTURE = 4 * 1024 * 1024

// 머리 줄 · 정보 줄을 읽는 규칙은 feedbackDay.ts 한 곳 (읽기 · 고치기 · 피드백 파일 묶기가 같은 규칙을 쓴다)
export { CENTRAL_LINE } from './feedbackDay.js'
const oneLine = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max)
/**
 * 글 안의 줄이 항목 머리(`## HH:MM · `)나 정보 줄(`- 화면: ` 등)로 시작하면 파일에 적을 때 그 줄 앞에 `\`를 하나 붙이고, 읽을 때 하나 뗀다
 * (11/30 검토: 글 속 그런 줄이 새 항목이나 정보 칸으로 읽혀, 남긴 적 없는 항목 · 유형이 생길 수 있었다. docs/feedback/README.md 3절).
 * 이미 `\`로 시작하는 같은 꼴의 줄에도 하나 더 붙여 읽으면 그대로 돌아온다
 */
const LOOKS_LIKE_FILE = `(## \\d{2}:\\d{2} · |- (?:${META_LABELS.join('|')}): )`
const TO_ESCAPE = new RegExp(`^(\\\\*${LOOKS_LIKE_FILE})`)
const TO_UNESCAPE = new RegExp(`^\\\\(\\\\*${LOOKS_LIKE_FILE})`)
export const escapeFeedbackText = (text: string) => text.split('\n').map((l) => l.replace(TO_ESCAPE, '\\$1')).join('\n')
export const unescapeFeedbackText = (text: string) => text.split('\n').map((l) => l.replace(TO_UNESCAPE, '$1')).join('\n')

/**
 * by = central이면 중앙 대화가 남긴 항목 (서버의 중앙 대화 길만 준다. 요청 몸의 칸으로는 받지 않는다).
 * by = { report }면 사용자가 받은 에이전트 제안 (12/2, plugins/proposals/store.ts만 준다): 남긴 이는 에이전트
 */
export function appendFeedback(dir: string, input: FeedbackInput, now = new Date(), by?: 'central' | 'chat' | { report: string }): FeedbackEntry & { n: number } {
  const entry: FeedbackEntry = {
    kind: input.kind,
    target: oneLine(input.target, 200) || '(부위 없음)',
    text: input.text.replace(/\r\n/g, '\n').trim().slice(0, FEEDBACK_TEXT_MAX),
    route: input.route ? oneLine(input.route, 300) : undefined,
    snippet: input.snippet ? oneLine(input.snippet, 120) : undefined,
    note: typeof input.note === 'string' && input.note.trim() ? oneLine(input.note, 300) : undefined,
    viewport: input.viewport ? oneLine(input.viewport, 40) : undefined,
    theme: input.theme ? oneLine(input.theme, 20) : undefined,
    version: input.version ? oneLine(input.version, 40) : undefined,
    date: localDate(now),
    time: localTime(now),
    ...((by === 'central' || by === 'chat') && { by }),
    ...(typeof by === 'object' && { by: 'agent' as const, report: by.report }),
  }
  const file = path.join(dir, `${entry.date}.md`)
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : `# 피드백 ${entry.date}\n`
  // 같은 분·같은 부위로 이미 남긴 것이 있으면 몇 번째인지 (고치기·지우기에 씀)
  const n = parseFeedback(before, entry.date).filter((e) => e.time === entry.time && e.target === entry.target).length + 1
  const img = input.image ? IMAGE.exec(input.image) : null
  if (img) {
    const data = Buffer.from(img[2]!, 'base64')
    if (data.length > 0 && data.length <= MAX_PICTURE) {
      const base = `${entry.date}-${entry.time.replace(':', '')}`
      let name = `${base}.${img[1] === 'png' ? 'png' : 'jpg'}`
      for (let i = 2; fs.existsSync(path.join(dir, 'pictures', name)); i++) name = `${base}-${i}.${img[1] === 'png' ? 'png' : 'jpg'}`
      fs.mkdirSync(path.join(dir, 'pictures'), { recursive: true })
      fs.writeFileSync(path.join(dir, 'pictures', name), data)
      entry.picture = `pictures/${name}`
    }
  }
  const meta = [
    entry.route && `- 화면: ${entry.route}`,
    entry.note && `- 노트: ${entry.note}`,
    entry.snippet && `- 가리킨 글자: ${entry.snippet}`,
    (entry.viewport || entry.theme) && `- 창: ${[entry.viewport, entry.theme].filter(Boolean).join(' · ')}`,
    entry.version && `- 앱 버전: ${entry.version}`,
    entry.picture && `- 그림: ${entry.picture}`,
    entry.by === 'central' && CENTRAL_LINE,
    entry.by === 'chat' && CHAT_LINE,
    entry.by === 'agent' && entry.report && reportLine(entry.report),
  ].filter(Boolean)
  const block = [`## ${entry.time} · ${entry.kind} · ${entry.target}`, ...meta, '', escapeFeedbackText(entry.text), ''].join('\n')
  writeAtomic(file, `${before.endsWith('\n') ? before : `${before}\n`}\n${block}`)
  return { ...entry, n }
}

/** 오늘(또는 지정한 날짜) 남긴 피드백. 최근 것부터 */
export function listFeedback(dir: string, date = localDate()): FeedbackEntry[] {
  const file = path.join(dir, `${date}.md`)
  return fs.existsSync(file) ? parseFeedback(fs.readFileSync(file, 'utf8'), date).reverse() : []
}

/** 날짜 파일 하나를 읽는다. 적힌 순서대로 */
export function parseFeedback(md: string, date: string): FeedbackEntry[] {
  return dayBlocks(md).map((b) => {
    const cur: FeedbackEntry = { date, time: b.time, kind: b.kind, target: b.target, text: unescapeFeedbackText(b.body.join('\n')).trim() }
    for (const { label, value } of b.meta) {
      if (label === '화면') cur.route = value
      else if (label === '노트') cur.note = value
      else if (label === '가리킨 글자') cur.snippet = value
      else if (label === '앱 버전') cur.version = value
      else if (label === '그림') cur.picture = value
      else if (label === '창') cur.viewport = value
    }
    if (b.central) cur.by = b.chat ? 'chat' : 'central'
    else if (b.report) { cur.by = 'agent'; cur.report = b.report }
    return cur
  })
}

/**
 * 피드백 처리 기록: feedback/status.yaml. 코딩 에이전트가 고치거나 답할 때 적는다.
 * 맥은 날짜 파일 끝에 계속 덧붙이므로, 처리 기록을 날짜 파일 안에 쓰면 앱 업데이트의 rebase에서 부딪힐 수 있다. 그래서 따로 둔다.
 *
 *   "2026-10-01 15:45 홈 › 제목":
 *     state: 반영        # 유형별 답 (10/9): 수정 → 반영 | 거절 | 확인 필요, 질문 → 답변, 제안 → 동의 | 나중에 | 거절. 보류 · 승인은 이전 기록
 *     commit: 1bd6963
 *     cause: 홈 머리줄이 제목·부제로 두 줄을 차지했다
 *     note: 제목·부제를 빼고 날짜를 머리줄로
 *   "2026-10-01 19:37 왼쪽 띠 › 설정":
 *     state: 반영
 *     merged_into: "2026-10-02 23:10 왼쪽 띠 › 설정"   # 같은 지적을 최신 항목으로 합침
 *
 * 같은 날 같은 키(같은 분·같은 부위)가 또 나오면 뒤의 것은 키 끝에 " #2"를 붙인다.
 */

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)

export const STATUS_FILE = 'status.yaml'
/** 처리 기록 confirmed의 꼴: 시간대 표기 없는 YYYY-MM-DDTHH:MM (초는 있어도 된다) */
export const CONFIRMED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/
/**
 * 사용자의 결정을 묻는 답 (10/9): 수정의 확인 필요, 제안의 동의, 물음(ask)이 붙은 보류 · 답변.
 * 이 답에는 진행 · 중단으로 답하고, 결과를 알린 답(반영 · 답변 · 거절 · 나중에)에는 승인 · 반려로 답한다.
 */
export const feedbackAsks = (st: FeedbackStatus | undefined): boolean => asksUser({ status: st })

/**
 * 사용자의 확인: 반영·답변한 처리를 사용자가 승인하거나 반려한다 (10/4 08:37 피드백 3, 10/4 14:40 "승인/반려로 만들자").
 * feedback/reviews.yaml에 맥 앱만 쓴다 (status.yaml은 Claude만 쓰니 서로 부딪히지 않는다). 키는 status.yaml과 같다.
 *
 *   "2026-10-04 13:52 사이드바 › 프로젝트 목차 › 목차":
 *     verdict: 승인      # 승인 | 반려 | 진행 | 중단 | 논의
 *     at: 2026-10-04T14:50:00+09:00
 *     note: 반려 이유 (있으면)
 *     history:          # 그 전의 승인·반려, 오래된 것부터 (10/4 18:11 "반려한 지적을 댓글처럼"). 위의 셋이 늘 최신
 *       - { verdict: 반려, at: 2026-10-04T13:10, note: ... }
 *
 *     comments:         # 코멘트 (10/8): 묻거나 덧붙인 말. 승인·반려는 그대로이고, Claude가 status.yaml replies에 답할 때까지 대기
 *       - { at: 2026-10-04T15:10, note: 왜 진한 회색이야? }
 *
 * 글을 고치면 그 글에 edited: <고친 시각>이 붙는다(승인·반려·코멘트 모두).
 * 반려한 항목은 Claude가 다시 처리하고 status.yaml에 rework: <그 at>을 적을 때까지 대기로 보인다.
 *
 * 결정을 묻는 답(10/9, feedbackAsks)에는 승인 · 반려 대신 진행 · 중단. 중단은 그대로 끝(승인처럼 완료). 진행(결과 답에도, 11/8) · 논의(11/8, 고치지 않고 시안 · 물음으로)는
 * 반려처럼 Claude가 다시 처리(rework)할 때까지 대기.
 */
export const REVIEW_FILE = 'reviews.yaml'

const verdictEntry = (v: unknown): FeedbackVerdictEntry | null => {
  const r = v as { verdict?: unknown; at?: unknown; note?: unknown; edited?: unknown; approved?: unknown } | null
  if (!r || typeof r !== 'object' || !FEEDBACK_VERDICTS.includes(r.verdict as FeedbackVerdict) || r.at == null) return null
  return { verdict: r.verdict as FeedbackVerdict, at: String(r.at), ...(typeof r.note === 'string' && r.note.trim() && { note: r.note }), ...(r.edited != null && { edited: String(r.edited) }), ...(Array.isArray(r.approved) && r.approved.length && { approved: r.approved.map(String) }) }
}
const commentEntry = (v: unknown): FeedbackComment | null => {
  const r = v as { at?: unknown; note?: unknown; edited?: unknown; edit?: unknown } | null
  if (!r || typeof r !== 'object' || r.at == null || typeof r.note !== 'string' || !r.note.trim()) return null
  const edit = readReportEdit(r.edit)
  return { at: String(r.at), note: r.note, ...(r.edited != null && { edited: String(r.edited) }), ...(edit && { edit }) }
}

const firstLine = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n')[0]!
/**
 * 읽은 YAML 값. 화면마다 부르는 목록이 바뀌지 않은 파일을 다시 풀지 않게 기억한다 (12/26: 항목 700개에서 목록 한 번에 0.15초, 그동안 서버가 멈췄다).
 * 값은 여럿이 함께 쓰니 고치지 않는다: 아래의 read…가 항목마다 새 객체를 만든다. 막 바뀐 파일은 기억하지 않는다(settle)
 */
const yamlFile = fileCache((text): { raw?: unknown; error?: string } => {
  try { return { raw: YAML.parse(text) } } catch (e) { return { error: firstLine(e) } }
}, { settle: true })
const dayFile = fileCache((text, file) => parseFeedback(text, path.basename(file, '.md')), { settle: true })

function readReviewFile(dir: string): Record<string, unknown> {
  const file = path.join(dir, REVIEW_FILE)
  if (!fs.existsSync(file)) return {}
  try { const { raw } = yamlFile(file); return raw && typeof raw === 'object' ? raw as Record<string, unknown> : {} } catch { return {} }
}

/** 항목마다 코멘트 (시각순) */
export function readFeedbackComments(dir: string): Map<string, FeedbackComment[]> {
  const out = new Map<string, FeedbackComment[]>()
  for (const [key, v] of Object.entries(readReviewFile(dir))) {
    const c = (v as { comments?: unknown } | null)?.comments
    const list = Array.isArray(c) ? c.map(commentEntry).filter((x): x is FeedbackComment => !!x) : []
    if (list.length) out.set(key, list)
  }
  return out
}

/** reviews.yaml · status.yaml을 YAML 문서로 열어 고친 뒤 쓴다. 다른 항목과 다른 칸은 그대로 둔다 */
export function editYamlFile<T>(dir: string, name: string, edit: (doc: YAML.Document) => T): T {
  const file = path.join(dir, name)
  const doc = fs.existsSync(file) ? YAML.parseDocument(fs.readFileSync(file, 'utf8')) : new YAML.Document({})
  if (doc.errors.length) throw new Error(t(`${name}을 읽지 못했습니다: ${doc.errors[0]!.message.split('\n')[0]}`, `Could not read ${name}: ${doc.errors[0]!.message.split('\n')[0]}`))
  if (!doc.contents) doc.contents = doc.createNode({}) as never
  const r = edit(doc)
  fs.mkdirSync(dir, { recursive: true })
  writeAtomic(file, doc.toString({ lineWidth: 0 }))
  return r
}
const editReviewFile = <T>(dir: string, edit: (doc: YAML.Document) => T): T => editYamlFile(dir, REVIEW_FILE, edit)

const stamp = (now: Date) => coreStamp('t', now)

/** 코멘트를 하나 더한다 (승인·반려는 그대로). edit = 사용자가 보고서를 고친 값 (12/2 PR1b, feedbackSpec.ts) */
export function addFeedbackComment(dir: string, key: string, note: string, now = new Date(), edit?: FeedbackComment['edit']): FeedbackComment {
  const comment: FeedbackComment = { at: stamp(now), note: note.trim(), ...(edit && { edit }) }
  // 있던 코멘트는 파일의 노드 그대로 두고 덧붙이기만 한다 (12/2 검토): 읽은 값으로 다시 쓰면 이 버전이 모르는 칸(다른 컴퓨터의 새 버전이 더한 edit 칸 등)이 지워진다
  return editReviewFile(dir, (doc) => {
    const list = doc.getIn([key, 'comments'], true)
    if (YAML.isSeq(list)) list.add(doc.createNode(comment))
    else doc.setIn([key, 'comments'], doc.createNode([comment]))
    return comment
  })
}

/**
 * 내가 쓴 글(승인·반려의 note, 코멘트)을 고친다: at으로 찾고 edited를 붙인다. 찾지 못하면 false.
 * 처리 뒤에 고친 반려 · 코멘트는 다시 Claude 차례가 된다 (feedbackBuckets).
 */
export function editFeedbackNote(dir: string, key: string, at: string, note: string, now = new Date()): boolean {
  const text = note.trim()
  if (!text) return false
  const raw = readReviewFile(dir)[key] as { at?: unknown; history?: unknown; comments?: unknown } | undefined
  if (!raw || typeof raw !== 'object') return false
  const path_ = (): (string | number)[] | null => {
    if (raw.at != null && String(raw.at) === at && verdictEntry(raw)) return [key]
    const h = Array.isArray(raw.history) ? raw.history.findIndex((x) => x && String((x as { at?: unknown }).at) === at) : -1
    if (h >= 0) return [key, 'history', h]
    const c = Array.isArray(raw.comments) ? raw.comments.findIndex((x) => x && String((x as { at?: unknown }).at) === at) : -1
    if (c >= 0) return [key, 'comments', c]
    return null
  }
  const where = path_()
  if (!where) return false
  editReviewFile(dir, (doc) => {
    doc.setIn([...where, 'note'], text)
    doc.setIn([...where, 'edited'], stamp(now))
  })
  return true
}

export function readFeedbackReviews(dir: string): Map<string, FeedbackReview> {
  const out = new Map<string, FeedbackReview>()
  for (const [key, v] of Object.entries(readReviewFile(dir))) {
    const latest = verdictEntry(v)
    if (!latest) continue
    const h = (v as { history?: unknown }).history
    const history = Array.isArray(h) ? h.map(verdictEntry).filter((x): x is FeedbackVerdictEntry => !!x) : []
    out.set(key, { ...latest, ...(history.length && { history }) })
  }
  return out
}

/**
 * 승인·반려를 적는다(verdict). 그 전의 것은 history 끝에 옮겨 남긴다.
 * approved = 일부 반영에서 승인한 조건 (이 칸이 있으면 항목을 닫지 않는다, 12/26).
 * null이면 마지막 것만 취소한다: history가 있으면 그 마지막이 다시 최신이 되고, 없으면 항목을 지운다.
 * YAML로 읽고 써서 다른 항목은 그대로 둔다.
 */
export function setFeedbackReview(dir: string, key: string, verdict: FeedbackVerdict | null, note?: string, now = new Date(), approved?: string[]): FeedbackReview | null {
  const before = readFeedbackReviews(dir).get(key)
  // 코멘트는 승인·반려를 바꾸거나 되돌려도 그대로 남긴다: 파일의 코멘트 노드를 그대로 옮겨 단다 (읽은 값으로 다시 쓰면 모르는 칸이 지워진다, 12/2 검토)
  const write = (review: FeedbackReview | null) => editReviewFile(dir, (doc) => {
    const comments = doc.getIn([key, 'comments'], true)
    const keep = YAML.isSeq(comments) && comments.items.length > 0
    if (review || keep) {
      doc.set(key, doc.createNode({ ...review }))
      if (keep) doc.setIn([key, 'comments'], comments)
    } else doc.delete(key)
    return review
  })
  if (verdict === null) {
    const history = [...(before?.history ?? [])]
    const prev = history.pop()
    return write(prev ? { ...prev, ...(history.length && { history }) } : null)
  }
  const history = before ? [...(before.history ?? []), { verdict: before.verdict, at: before.at, ...(before.note && { note: before.note }), ...(before.edited && { edited: before.edited }), ...(before.approved && { approved: before.approved }) }] : []
  return write({ verdict, at: stamp(now), ...(note?.trim() && { note: note.trim() }), ...(approved?.length && { approved }), ...(history.length && { history }) })
}
export const feedbackKey = (e: { date: string; time: string; target: string; source?: string }) => `${e.source ? `${e.source} ` : ''}${e.date} ${e.time} ${e.target}`
/** 채팅 미리보기 댓글을 옮겨 적은 날짜 파일이 있는 하위 폴더 */
export const PREVIEW_DIR = 'preview'

/** 기다리는 PR(waits_pr)과 끝난 기다림(waited_pr, 명세 145). 꼴이 틀린 값은 없는 것으로 본다 */
function readWait(st: { waits_pr?: unknown; waited_pr?: unknown }): Pick<FeedbackStatus, 'waits_pr' | 'waited_pr'> {
  const n = FeedbackStatusShape.shape.waits_pr.safeParse(st.waits_pr)
  const over = FeedbackStatusShape.shape.waited_pr.safeParse(st.waited_pr)
  return { ...(n.success && n.data && { waits_pr: n.data }), ...(over.success && over.data && { waited_pr: over.data }) }
}

/** status.yaml을 읽지 못하면 그 이유. 읽히면 null (피드백 화면이 경고로 보여 준다 — 깨진 파일을 조용히 무시하지 않게) */
export function feedbackStatusError(dir: string): string | null {
  const file = path.join(dir, STATUS_FILE)
  if (!fs.existsSync(file)) return null
  try { return yamlFile(file).error ?? null } catch (e) { return firstLine(e) }
}

export function readFeedbackStatus(dir: string): Map<string, FeedbackStatus> {
  const file = path.join(dir, STATUS_FILE)
  const out = new Map<string, FeedbackStatus>()
  if (!fs.existsSync(file)) return out
  let raw: unknown
  try { raw = yamlFile(file).raw } catch { return out }
  if (!raw || typeof raw !== 'object') return out
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    const st = v as { state?: unknown; commit?: unknown; note?: unknown; theme?: unknown; clean?: unknown; understood?: unknown; cause?: unknown; merged_into?: unknown; area?: unknown; kind?: unknown; rework?: unknown; confirmed?: unknown; ask?: unknown; revised?: unknown; handled_at?: unknown; by?: unknown; version?: unknown; pictures?: unknown; mockups?: unknown; replies?: unknown; waits_pr?: unknown; waited_pr?: unknown } | null
    if (!st || !FEEDBACK_STATES.includes(st.state as FeedbackState)) continue
    out.set(key, {
      state: st.state as FeedbackState,
      ...(st.commit != null && { commit: String(st.commit) }),
      ...(typeof st.note === 'string' && { note: st.note }),
      ...(typeof st.theme === 'string' && { theme: st.theme }),
      ...(typeof st.clean === 'string' && { clean: st.clean }),
      ...(typeof st.understood === 'string' && { understood: st.understood }),
      ...(typeof st.cause === 'string' && { cause: st.cause }),
      ...(typeof st.merged_into === 'string' && { merged_into: st.merged_into }),
      ...readWait(st),
      ...(typeof st.area === 'string' && { area: st.area }),
      ...(FEEDBACK_KINDS.includes(st.kind as FeedbackKind) && { kind: st.kind as FeedbackKind }),
      ...(st.rework != null && { rework: String(st.rework) }),
      // 대화에서 사용자와 함께 끝낸 시각 (12/1): 시각 꼴만 읽는다 (true 같은 값으로는 닫히지 않게)
      ...(st.confirmed != null && CONFIRMED_AT.test(String(st.confirmed)) && { confirmed: String(st.confirmed) }),
      ...(typeof st.ask === 'string' && st.ask.trim() && { ask: st.ask }),
      ...(readRevisions(st.revised) && { revised: readRevisions(st.revised) }),
      ...(st.handled_at != null && { handled_at: String(st.handled_at) }),
      ...(str(st.by) && { by: st.by as string }),
      ...(st.version != null && { version: String(st.version) }),
      // 전후 그림은 feedback/ 기준 경로. 폴더를 빼고 파일 이름만 적었어도 pictures/ 안에서 찾는다 (10/10 15:07)
      ...(Array.isArray(st.pictures) && st.pictures.every((x) => typeof x === 'string') && st.pictures.length && { pictures: (st.pictures as string[]).map((x) => (x.includes('/') ? x : `pictures/${x}`)) }),
      ...(readMockups(st.mockups) && { mockups: readMockups(st.mockups) }),
      ...(readReplies(st.replies) && { replies: readReplies(st.replies) }),
      // 작업 명세 칸 (12/2 PR1b): 완료 조건 · 건드릴 영역 · 위치 · 검증
      ...readSpec(st),
    })
  }
  return out
}

/**
 * 모든 날짜의 피드백과 처리 기록. 최근 것부터. n은 같은 날 같은 키(분·부위) 중 몇 번째인지 (고치기·지우기에 씀).
 * 처리 기록에 merged_into가 있고 그 대표 항목이 있으면, 목록에서 빼고 대표 항목의 merged에 붙인다.
 * 같은 에이전트 제안(보고 id)을 두 번 받아 생긴 항목도 적힌 것 없이 처음 항목에 붙인다(sameReport, 12/27)
 */
export function listAllFeedback(dir: string): FeedbackListItem[] {
  if (!fs.existsSync(dir)) return []
  const status = readFeedbackStatus(dir)
  const reviews = readFeedbackReviews(dir)
  const comments = readFeedbackComments(dir)
  const dated = (d: string) => fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)) : []
  const files: { file: string; source?: string; sender?: string }[] = [
    ...dated(dir).map((f) => ({ file: path.join(dir, f), source: undefined })),
    ...dated(path.join(dir, PREVIEW_DIR)).map((f) => ({ file: path.join(dir, PREVIEW_DIR, f), source: '미리보기' })), ...importedDayFiles(dir),
  ]
  const all = files.flatMap(({ file, source, sender }) => {
    // 같은 분에 같은 부위로 남긴 코멘트가 또 있으면 뒤의 것부터 " #2", " #3"
    const seen = new Map<string, number>()
    return dayFile(file).map((p) => {
      const e: FeedbackEntry = source ? { ...p, source, ...(sender && sender !== source && { sender }) } : p
      const base = feedbackKey(e)
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      const key = n > 1 ? `${base} #${n}` : base
      const st = status.get(key)
      const rv = reviews.get(key)
      const cm = comments.get(key)
      // 중앙 대화가 남긴 글은 처리 기록이 없으면 앱의 확인 물음을 붙인다 (사용자 차례로 시작, @rw/core withCentralAsk)
      return { key, item: withCentralAsk({ ...e, n, key, ...(st && { status: st }), ...(rv && { review: rv }), ...(cm && { comments: cm }) } as FeedbackListItem) }
    })
  })
  // 맥 피드백과 미리보기 댓글을 섞어 최근 것부터 (같은 시각이면 파일에 적힌 뒤의 것이 먼저)
  all.reverse().sort((a, b) => `${b.item.date} ${b.item.time}`.localeCompare(`${a.item.date} ${a.item.time}`))
  const byKey = new Map(all.map((x) => [x.key, x.item]))
  const again = sameReport(all.map((x) => x.item))
  const out: FeedbackListItem[] = []
  for (const { item } of all) {
    const first = again.get(item)
    const into = first ? first.status?.merged_into ?? first.key : item.status?.merged_into
    const rep = into ? byKey.get(into) ?? first : undefined
    if (!rep || rep === item) { out.push(item); continue }
    const { date, time, kind, target, text, n, picture, source } = item
    rep.merged = [...(rep.merged ?? []), { date, time, kind, target, text, n, ...(picture && { picture }), ...(source && { source }) }]
  }
  return out
}

/** 에이전트 대화가 적는 처리 기록 하나 (앱 MCP feedback_answer, docs/feedback/agent.md 3–6절). 명세 칸(SpecIn)은 state 없이 보내면 지금 판을 고친다 */
export interface FeedbackAnswer extends SpecIn {
  state?: FeedbackState
  note?: string
  understood?: string
  cause?: string
  clean?: string
  ask?: string
  /** 수정 요청을 다시 처리할 때 그 전 처리가 돌려받은 까닭과 교훈 (revised에 적는다) */
  miss?: FeedbackMiss
  lesson?: string
  /** PR 번호 "#n" */
  commit?: string
  /** feedback/ 기준 [전, 후]. 남길 때 그림이 없던 항목은 [후] 한 장 (12/28) */
  pictures?: string[]
  /** 붙인 시안 (feedback/ 기준, feedbackMockups.ts). state가 없으면 지금 처리에 더한다 */
  mockups?: string[]
  replies?: { to: string; note: string; mockups?: string[] }[]
  /** 남은 일이 기다리는 다른 PR (명세 145). 열려 있는지는 부르는 쪽이 먼저 본다 (feedbackWaits.ts) */
  waits_pr?: number
  /**
   * 명세만 보낼 때 새 app(✓) 표시를 받아도 되는가: 부르는 쪽이 그 처리의 PR이 지금 도는 앱에 들어 있음을 확인했을 때만 true (agentFeedbackTick.ts).
   * 아니면 새 app 표시는 거절한다. state와 함께 온 app은 언제나 거절한다(새 처리는 아직 앱에 들어 있을 수 없다)
   */
  appChecked?: boolean
}

/**
 * 처리 기록(status.yaml) 한 항목을 앱이 대신 적는다: 에이전트는 이 파일을 직접 고치지 않는다 (10/21 "앱 안 대화 + CI가 시험").
 * - state가 있으면 처리를 새로 적는다. 수정 요청 · 진행 · 논의로 다시 처리하는 것이면 그 전 처리를 revised에 { at: 그 답의 at, … }로 옮기고 rework를 적는다.
 * - replies는 코멘트에 단 답으로 더한다 (처리는 그대로).
 * handled_at · replies.at은 이 컴퓨터의 시간대로 시간대 표기 없이 (규약 6절). 다른 항목과 칸은 그대로 둔다.
 */
export function writeFeedbackAnswer(dir: string, key: string, a: FeedbackAnswer, by = 'claude', now = new Date()): { state?: FeedbackState; replies: number; dropped?: number } {
  const item = listAllFeedback(dir).find((e) => e.key === key)
  if (!item) throw new Error(t(`그 피드백을 찾지 못했습니다: ${key}`, `That feedback was not found: ${key}`))
  // 중앙 대화가 남긴 글은 사용자가 진행으로 확인하기 전에 처리하지 않는다 (11/30, 규약 6절 0). 사용자가 청한 논의에 묻는 답으로 답하는 것만 된다 (feedbackGate.ts)
  const held = unconfirmedAnswerError(item, a, now.getTime())
  if (held) throw new Error(held)
  const at = stamp(now)
  return editYamlFile(dir, STATUS_FILE, (doc) => {
    const raw = ((doc.toJS() ?? {}) as Record<string, Record<string, unknown> | undefined>)[key]
    let dropped = 0
    if (a.state) {
      const appBad = appWithStateError(a)
      if (appBad) throw new Error(appBad)
      const back = item.review && agentTurns(item, now.getTime()).some((x) => x === 'rework' || x === 'proceed' || x === 'discuss') ? item.review.at : undefined // 논의도 다시 처리: 안 옮기면 앞 처리가 덮여 사라진다 (11/20)
      const revised = Array.isArray(raw?.revised) ? [...(raw!.revised as unknown[])] : []
      // 지난 처리가 있으면 새 처리는 언제나 새 판이다 (12/2 검토): 지금 판을 revised로 옮긴다. at = 다시 처리(반려 · 진행 · 논의)면 그 답의 시각,
      // 아니면 그 새 판을 부른 마지막 사용자 글(고친 보고서 · 코멘트 · 판정)의 시각, 없으면 지난 처리 시각. rework는 다시 처리에만 적는다
      if (raw?.state) {
        const used = [...(raw.rework != null ? [String(raw.rework)] : []), ...revised.flatMap((r) => (r && typeof r === 'object' && 'at' in r && r.at != null ? [String(r.at)] : []))]
        const moved = back ?? newVersionAt(item, raw.handled_at != null ? String(raw.handled_at) : undefined, at, used)
        const keep = (k: string) => (raw[k] != null && raw[k] !== '' ? { [k]: String(raw[k]) } : {})
        revised.push({ at: moved, ...keep('understood'), ...keep('cause'), ...keep('note'), ...keep('commit'), ...keep('handled_at'), ...keep('by'), ...(Array.isArray(raw.pictures) && { pictures: raw.pictures }), ...(Array.isArray(raw.mockups) && { mockups: raw.mockups }), ...readSpec(raw), ...(a.miss && { miss: a.miss }), ...(a.lesson && { lesson: a.lesson }) })
      }
      // 명세 칸: 보낸 칸이 앞서고, 보내지 않은 칸은 그 전 판에서 잇는다 (이어받는 완료 조건은 통과 표시를 떼고 글만)
      const spec = carrySpec(raw ?? undefined, specToWrite(a, now))
      dropped = droppedMarks(raw ? readSpec(raw).done_when : undefined, spec.done_when)
      const next: Record<string, unknown> = {
        state: a.state,
        ...(raw?.theme != null && { theme: raw.theme }),
        ...(raw?.area != null && { area: raw.area }),
        ...((a.clean ?? raw?.clean) != null && { clean: a.clean ?? raw!.clean }),
        ...(a.understood && { understood: a.understood }),
        ...(a.cause && { cause: a.cause }),
        note: a.note,
        ...(a.ask && { ask: a.ask }),
        ...(a.commit && { commit: a.commit }),
        ...(a.waits_pr && { waits_pr: a.waits_pr }),
        handled_at: at,
        by,
        ...((back ?? raw?.rework) != null && { rework: back ?? raw!.rework }),
        ...(a.pictures?.length && { pictures: a.pictures }),
        ...(a.mockups?.length && { mockups: a.mockups }),
        ...spec,
        ...(revised.length && { revised }),
        ...(Array.isArray(raw?.replies) && { replies: raw!.replies }),
        ...(raw?.merged_into != null && { merged_into: raw.merged_into }),
      }
      doc.set(key, doc.createNode(next))
    } else {
      if (a.mockups?.length && !raw?.state) throw new Error(t('시안을 붙일 처리가 아직 없습니다. state와 함께 보내세요', 'There is no handling to attach mockups to yet. Send them with a state'))
      if (hasSpec(a) && !raw?.state) throw new Error(t('명세(완료 조건 · 건드릴 영역 · 위치 · 검증)를 붙일 처리가 아직 없습니다. state와 함께 보내세요', 'There is no handling to attach spec fields (done condition done_when, areas scope, location target, verification verify) to yet. Send them with a state'))
      if (!a.appChecked && freshAppMarks(item.status?.done_when, a.done_when)) throw new Error(t('완료 조건의 app(✓)은 앱이 그 처리의 PR이 지금 도는 앱에 들어 있음을 확인할 수 있을 때만 받습니다 (PR을 합친 뒤 앱이 업데이트되면). 있던 ✓는 그 시각 그대로 보내면 됩니다', 'A done-when app (✓) is taken only when the app can check that the PR of this handling is in the running app (after the PR is merged and the app updated). Send an existing ✓ with its time unchanged'))
      if (a.pictures?.length && !raw?.state) throw new Error(t('고친 뒤 그림을 붙일 처리가 아직 없습니다. state와 함께 보내세요', 'There is no handling to attach the after picture to yet. Send it with a state'))
      // 고친 뒤 그림만 (12/28): 지금 판의 그림을 바꾼다. 전에는 버리면서 답은 붙였다고 했다
      if (a.pictures?.length) doc.setIn([key, 'pictures'], doc.createNode(a.pictures))
      if (a.mockups?.length) doc.setIn([key, 'mockups'], doc.createNode([...(Array.isArray(raw!.mockups) ? raw!.mockups : []), ...a.mockups]))
      // 명세 칸만: 지금 판을 고친다 (판 번호 · 처리 시각은 그대로. 예: PR이 앱에 들어가 앱에서 확인한 완료 조건에 app을 단다)
      for (const [k, v] of Object.entries(specToWrite(a, now))) doc.setIn([key, k], doc.createNode(v))
    }
    const replies = a.replies ?? []
    if (replies.length) {
      const before = (doc.toJS() as Record<string, { replies?: unknown[] }>)[key]?.replies ?? []
      if (!doc.has(key)) doc.set(key, doc.createNode({}))
      doc.setIn([key, 'replies'], doc.createNode([...before, ...replies.map((r) => ({ at, to: r.to, note: r.note, by, ...(r.mockups?.length && { mockups: r.mockups }) }))]))
    }
    return { ...(a.state && { state: a.state }), ...(dropped && { dropped }), replies: replies.length }
  })
}

/**
 * 기다리던 PR이 합쳐지거나 닫혔다 (명세 145): 기다림을 지우고 waited_pr을 적어 에이전트 차례로 돌린다. 처리의 다른 칸은 그대로 둔다.
 * 지금 파일이 그 PR을 기다리고 있을 때만 적는다 (읽는 사이 새 처리를 적었으면 false).
 * ended = PR이 끝난 때. 알아챈 때를 적으면 두 컴퓨터가 저마다 다른 값을 적어 status.yaml이 부딪힌다 (12/27).
 * 처리를 적는 사이 PR이 끝났으면 처리한 때를 적는다: 처리보다 앞선 때는 이미 이어서 처리한 것으로 읽힌다 (feedback-buckets.ts waitOver)
 */
export function endFeedbackWait(dir: string, key: string, number: number, state: 'merged' | 'closed', ended = new Date()): boolean {
  const st = readFeedbackStatus(dir).get(key)
  if (st?.waits_pr !== number) return false
  const at = stamp(ended), handled = st.handled_at ?? ''
  return editYamlFile(dir, STATUS_FILE, (doc) => {
    doc.deleteIn([key, 'waits_pr'])
    doc.setIn([key, 'waited_pr'], doc.createNode({ number, state, at: handled > at ? handled : at }))
    return true
  })
}

/**
 * 남긴 피드백 하나의 글을 고치거나(text) 지운다(text === null). 화면 정보는 그대로 두고, 머리줄은 kind를 줄 때만 유형을 바꾼다.
 * 찾는 기준: 날짜 파일, 시각, 부위, 같은 키 중 몇 번째(n). 처리 기록(status.yaml)은 날짜 · 시각 · 부위로 이어져 있어 유형을 바꿔도 그대로다.
 */
export function editFeedback(dir: string, at: { date: string; time: string; target: string; n?: number }, text: string | null, kind?: FeedbackPickableKind): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(at.date)) return false
  const file = path.join(dir, `${at.date}.md`)
  if (!fs.existsSync(file)) return false
  const md = fs.readFileSync(file, 'utf8')
  const lines = md.split('\n')
  const block = dayBlocks(md).filter((b) => b.time === at.time && b.target === at.target)[(at.n ?? 1) - 1]
  if (!block) return false
  const { start, end } = block
  if (text === null) {
    // 앞의 빈 줄까지 함께 지운다
    const from = start > 0 && lines[start - 1] === '' ? start - 1 : start
    lines.splice(from, end - from)
  } else {
    // 등록 때 쓴 정보 줄(appendFeedback의 meta)은 모두 건너뛴다. 하나라도 빠지면 그 아래 줄이 본문으로 읽혀 지워진다 (읽기와 같은 규칙, feedbackDay.ts)
    const body = block.metaEnd
    const clean = text.replace(/\r\n/g, '\n').trim().slice(0, FEEDBACK_TEXT_MAX)
    if (!clean) return false
    lines.splice(body, end - body, '', ...escapeFeedbackText(clean).split('\n'), '')
    if (kind) lines[start] = `## ${at.time} · ${kind} · ${at.target}`
  }
  writeAtomic(file, lines.join('\n'))
  return true
}

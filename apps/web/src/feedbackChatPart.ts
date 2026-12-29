// 피드백 항목 옆에 붙이는 맡은 대화에서 그 항목 몫만 고르기 (11/23 "피드백 옆에 대화"). 화면은 FeedbackChat.tsx
import type { ChatItem } from './api/agentChats'

/** 앱이 맡기며 보낸 지시문 (서버 agentPrompts.ts의 feedbackPrompt · feedbackAgainPrompt): 한 문장, 빈 줄, `- key: <날짜>` 줄로 시작한다 */
const isFeedbackPrompt = (text: string): boolean => /^[^\n]+\n\n- key: \d{4}-\d\d-\d\d /.test(text)

/**
 * 앱이 맡은 대화에 보내는 알림 (서버 agentFeedbackTick.ts · prClashChats.ts · feedbackWaits.ts): CI 실패 기록 · main과 부딪힘 · 합치기 요청. 지시문처럼 auto 없는 user 줄로 오지만 사용자의 말이 아니다.
 * 머리말이 서버의 글과 맞는지는 feedbackChatPart.test.ts가 서버 파일을 읽어 견준다
 */
const APP_NOTICE = [/^CI가 실패했습니다 \(\d+\/\d+\)\./, /^CI failed \(\d+\/\d+\)\./, /^PR이 main과 부딪혀 합치지 못했습니다\./, /^The PR conflicts with main, so it was not merged\./, /^main이 바뀌어 PR #\d+이 main과 부딪힙니다\./, /^Main has changed and PR #\d+ now conflicts with it\./, /^다른 피드백이 PR #\d+이 합쳐지기를 기다리고 있습니다\./, /^Another feedback item is waiting for PR #\d+ to merge\./]

/** 사용자가 직접 한 말인가: 앱이 적은 줄(auto) · 앱이 보낸 지시문 · 앱이 보낸 알림이 아니다 */
const saidByUser = (it: ChatItem): boolean =>
  it.kind === 'user' && !it.auto && !it.resumed && !it.nudge && !isFeedbackPrompt(it.text) && !APP_NOTICE.some((re) => re.test(it.text))

const ANSWER = 'feedback_answer'

/** feedback_answer 단계 줄(summary = "key · 상태", agentPolicy describeStep)이 기록한 항목 */
function answeredKey(it: ChatItem, keys: readonly string[]): string | undefined {
  if (it.kind !== 'step' || it.tool !== ANSWER) return undefined
  return keys.find((k) => it.summary === k || it.summary.startsWith(`${k} · `))
}

function mentions(it: ChatItem, key: string): boolean {
  return (it.kind === 'text' || it.kind === 'user') && it.text.includes(key)
}

/**
 * 맡은 대화의 항목 가운데 피드백 key의 몫.
 * 맡길 때의 첫 지시(긴 안내문)는 빼고 본다: 머리 줄의 「맡김」 시각이 그 자리다.
 * 묶음이 아니면 나머지 전부. 묶음(bundle 둘 이상)이면 feedback_answer 기록이 끊는 마디로 나눠,
 * 그 마디를 끝낸 기록의 key가 임자다 (기록 여럿이 잇달아 오면 같은 마디를 함께 가진다).
 * 아직 기록이 없는 마지막 마디는, 이 항목이 아직 기록 전이거나 그 마디가 이 key를 말하면 이 항목 몫이다.
 * 어느 기록에도 key가 없으면(key를 적기 전의 대화) 나눌 수 없어 전부 보인다.
 * 앱이 이어 맡기며 보낸 지시문도 뺀다 (12/23): 사용자의 말이 아니고, 그 답(진행 · 코멘트)은 주고받은 글에 이미 있다.
 */
export function feedbackChatPart(items: readonly ChatItem[], key: string, bundle?: readonly string[]): { items: ChatItem[]; whole: boolean } {
  const part = partOf(items, key, bundle)
  return { ...part, items: part.items.filter((it) => !(it.kind === 'user' && isFeedbackPrompt(it.text))) }
}

/**
 * 보고서를 쓴 뒤에 이어진 대화의 마지막 에이전트 글 (12/23 피드백: 보고서가 대화보다 뒤처지면 지금 상황을 모른다).
 * 마지막 feedback_answer 뒤에 사용자가 말했고 에이전트가 답했을 때만. 기록을 쓴 그 차례의 맺음말은 뒤처진 것이 아니다.
 * 앱이 보낸 지시문과 알림(CI 실패 · 충돌)은 사용자의 말로 세지 않는다 (saidByUser)
 */
export function sinceReport(items: readonly ChatItem[], key: string): { at: string; text: string } | undefined {
  let answered = items.length - 1
  while (answered >= 0 && !answeredKey(items[answered]!, [key])) answered--
  if (answered < 0) return undefined
  const rest = items.slice(answered + 1)
  const said = rest.findIndex(saidByUser)
  if (said < 0) return undefined
  for (let i = rest.length - 1; i > said; i--) {
    const it = rest[i]!
    if (it.kind === 'text' && !it.sub && it.text.trim()) return { at: it.at, text: it.text }
  }
  return undefined
}

function partOf(items: readonly ChatItem[], key: string, bundle?: readonly string[]): { items: ChatItem[]; whole: boolean } {
  const body = items[0]?.kind === 'user' ? items.slice(1) : items.slice()
  const keys = bundle ?? []
  if (keys.length < 2) return { items: body, whole: true }
  const chunks: { items: ChatItem[]; owners: Set<string> }[] = []
  let cur: ChatItem[] = []
  let owners = new Set<string>()
  for (const it of body) {
    const k = answeredKey(it, keys)
    // 기록 뒤에 단계 아닌 것이 오면 마디가 닫힌다
    if (owners.size && it.kind !== 'step') { chunks.push({ items: cur, owners }); cur = []; owners = new Set() }
    cur.push(it)
    if (k) owners.add(k)
  }
  if (cur.length) chunks.push({ items: cur, owners })
  if (!chunks.some((c) => c.owners.size)) return { items: body, whole: true }
  const answered = chunks.some((c) => c.owners.has(key))
  const out: ChatItem[] = []
  for (const c of chunks) {
    const mine = c.owners.size ? c.owners.has(key) : !answered || c.items.some((it) => mentions(it, key))
    if (mine) out.push(...c.items)
  }
  return { items: out, whole: false }
}

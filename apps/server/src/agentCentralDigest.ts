/**
 * 중앙에게 넘기는 하위 대화 요약 글 (agentCentral.ts에서 떼어 냄, 11/20). 상태 없는 순수 함수만 둔다:
 * 보고 절 찾기(kidReport) · 보고 부탁 차례(nudgedLast) · 마지막 글(lastReport) · 주 대화의 검토에 줄 보고(reportsSince) · 한 줄 표지(kidSig) · 요약(digestOf) · 자르기(cut · tail).
 */
import { REPORT_HEAD } from '@rw/core'
import { APP_RID, type CentralKid, type Chat, type ChatItem } from '@rw/core/contract/agentChats'

/** 중앙에게 넘기는 하위 대화 한 줄의 마지막 글 길이 */
export const REPORT_CHARS = 300
/** 하위 대화가 차례 끝에 남기는 보고(「## 보고」 절)의 길이 상한. 깨우기 · chat_list에 이 안에서 자르지 않고 싣는다 (11/19) */
export const KID_REPORT_MAX = 2000

/**
 * 하위 대화가 차례 끝에 남긴 보고 (agentPrompts.ts reportBrief의 「## 보고」 절, 11/19 사용자 "하위대화가 요약해서 보고").
 * 마지막 사용자 말 뒤의 에이전트 글 가운데 가장 늦은 것. 마지막 글만 보면 앱이 덧붙인 글(합침 알림 등)에 가려서 거슬러 찾는다
 */
export function kidReport(items: ChatItem[]): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user') return undefined
    if (it.kind !== 'text' || it.sub) continue
    const lines = it.text.split('\n')
    let h = -1
    lines.forEach((l, j) => { if (REPORT_HEAD.test(l)) h = j })
    const s = h < 0 ? '' : lines.slice(h + 1).join('\n').trim()
    if (s) return cut(s, KID_REPORT_MAX)
  }
  return undefined
}

/**
 * 이번 차례가 앱이 보고를 다시 부탁한 차례인가 (11/30 사용자 피드백): 마지막 사용자 말이 보고 부탁(nudge 표시, 파일에 남는다)이면.
 * 앱이 다시 켜져 멈춘 차례를 이은 말(resumed)은 건너뛰고 그 앞을 본다: 부탁한 차례를 이은 것도 부탁한 차례다
 */
export function nudgedLast(items: ChatItem[]): boolean {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user' && !it.resumed) return !!it.nudge
  }
  return false
}

export const stateWord: Record<string, string> = { running: 'working', waiting: 'waiting for the user', queued: 'queued', idle: 'done with its turn', stopped: 'stopped', error: 'failed' }

/** 대화의 마지막 에이전트 글 (한 줄로 줄임). 보고 절이 없을 때 대신 쓴다 */
export function lastReport(items: ChatItem[], n = REPORT_CHARS): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'text' && !it.sub && it.text.trim()) return oneLine(it.text, n)
  }
  return undefined
}

/** 주 대화의 검토에 줄 보고의 길이: 하나의 한도와 모두의 한도 (명세 168 C11) */
const REVIEW_REPORT = 1500, REVIEW_REPORTS = 10_000
/**
 * 주 대화가 연 하위 대화마다 마지막 보고 (명세 168 C11): since(앞 검토를 시작한 때) 뒤에 온 것만, 최근 것 먼저.
 * 보고 절이 있으면 그 절을, 없으면 마지막 글을 쓴다. 일하는 중인 대화의 글은 보고가 아니라 뺀다(끝나면 다음 검토에 든다).
 * 그래서 온 때는 글을 쓴 때가 아니라 그 차례가 끝난 때다: 앞 검토가 글과 차례의 끝 사이에 시작했으면 그 보고는 아직 아무 검토도 읽지 않았다.
 * 많으면 보고마다 짧게 잘라 모두 싣는다: 뺀 보고는 다음 검토에도 오지 않는다
 */
export function reportsSince(kids: readonly Pick<Chat, 'title' | 'items' | 'state'>[], since = ''): { title: string; text: string }[] {
  const got = kids.flatMap((k) => {
    if (k.state === 'running' || k.state === 'waiting' || k.state === 'queued') return []
    const own = kidReport(k.items), said = [...k.items].reverse().find((it) => it.kind === 'text' && !it.sub && (own ? it.text.split('\n').some((l) => REPORT_HEAD.test(l)) : !!it.text.trim()))
    const text = own ?? lastReport(k.items, REVIEW_REPORT)
    const at = said && (k.items.slice(k.items.indexOf(said)).find((it) => it.kind === 'result' || it.kind === 'error') ?? said).at
    return at && text && at > since ? [{ title: k.title, text, at }] : []
  }).sort((a, b) => b.at.localeCompare(a.at)), max = Math.min(REVIEW_REPORT, Math.floor(REVIEW_REPORTS / Math.max(1, got.length)))
  return got.map(({ title, text }) => ({ title, text: cut(text, max) }))
}

export function oneLine(s: string, n: number): string {
  return cut(s.replace(/\s+/g, ' ').trim(), n)
}

/** 하위 대화 한 줄의 표지: 상태 · 기다림 · PR · 보고가 같으면 같다 (digestOf가 바뀐 것만 자세히 싣는다) */
export const kidSig = (k: CentralKid) => JSON.stringify([k.state, k.wait, k.ask?.id, k.pr?.number, k.merged, k.report, k.noReport])

/**
 * 중앙에게 넘기는 하위 대화 요약 (보관한 것은 빼고). held = 자리를 기다리는 앱 고치기 수.
 * seen(대화 id → 지난 차례에 넘긴 kidSig)을 주면 그 뒤 바뀐 대화만 자세히(PR · 보고), 나머지는 id · 제목 · 상태 한 줄 (토큰 아끼기, 11/20)
 */
export function digestOf(kids: CentralKid[], held = 0, seen?: ReadonlyMap<string, string>): string {
  const open = kids.filter((k) => !k.archived)
  const wait = held ? `\n[Held app tasks waiting for free memory or CPU:${held}; the app opens them]` : ''
  if (!open.length) return `[Sub-conversations: none open]${wait}`
  const same = seen ? open.filter((k) => seen.get(k.id) === kidSig(k)).length : 0
  return [same ? '[Sub-conversations; "unchanged" = same as your last turn]' : '[Sub-conversations]', ...open.map((k) => {
    if (seen?.get(k.id) === kidSig(k)) return `- ${k.id} · "${k.title}" · ${stateWord[k.state] ?? k.state} · unchanged`
    const pr = k.pr ? ` · PR #${k.pr.number}${k.merged ? ' merged' : ''}` : ''
    // 계획 · 시안 카드는 사용자만 답한다 (11/30): 중앙은 chat_answer를 부르지 않고 사용자에게 알린다
    const user = k.wait === 'plan' || k.wait === 'mockup'
    const w = k.wait ? `waiting for ${k.wait === 'plan' ? 'plan approval' : k.wait === 'mockup' ? 'the user\'s mockup choice' : 'permission'}${k.ask ? ` (ask ${k.ask.id}${user ? ', the user answers it: tell them ("지금 확인할 것")' : k.ask.critical ? ', critical: leave to the user' : ''})` : ''}` : stateWord[k.state] ?? k.state
    return `- ${k.id} · ${k.rid === APP_RID ? (k.app ? `app:${k.app}` : 'app') : k.rid} · "${k.title}" · ${w}${pr}${k.noReport ? ' · report missing (the app asked once; none came)' : ''}${k.report ? ` · ${k.reported ? 'report' : 'last'}: ${oneLine(k.report, REPORT_CHARS)}` : ''}`
  })].join('\n') + wait
}

export function cut(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}…` : s
}

export function tail(s: string, n: number): string {
  return s.length > n ? `…${s.slice(-n)}` : s
}

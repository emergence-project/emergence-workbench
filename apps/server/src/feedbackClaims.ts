import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { writeAtomic } from './fsutil.js'
import type { FeedbackListItem } from './feedback.js'

/**
 * 피드백 맡기기를 한 컴퓨터만 (10/22 "두 맥 동기화와 충돌 대비"): 앱 고치기 대화는 컴퓨터마다 따로라,
 * 두 맥에서 "바로 맡기기"를 켜면 같은 피드백을 두 에이전트가 맡았다. 맡기 전에 개인 저장소의 feedback/handoff.yaml에
 * 이 컴퓨터를 적어 올리고, 올린 뒤에도 이 컴퓨터가 남아 있을 때만 맡는다. 두 컴퓨터가 함께 적으면 합칠 때
 * 먼저 올린 쪽이 남는다(feedbackMerge.ts). GitHub에 올리기는 한 번에 한 쪽만 되므로 둘 다 맡는 일이 없다.
 *
 *   <피드백 키>: { machine: <컴퓨터 이름>, at: <ISO 시각, 시간대 포함>, until: <풀리는 시각>, chat: true }
 *
 * until은 읽는 쪽(에이전트 · 사람)이 계산 없이 보라고 적는다. 적을 때 풀린 줄은 지워 파일에는 살아 있는 맡음만 남는다.
 *
 * 사용자의 말 (12/27): 「피드백으로 대화를 열때, 검수를 할 때, 한 컴퓨터가 맡으면 다른 컴퓨터의 에이전트는 맡으면 안되.」
 * 맡음을 언제까지 지킬지는 그 말에서 에이전트가 고른 것이다 (사용자가 정한 것이 아니다):
 * - chat: true = 앱의 대화가 맡았다. 답을 적은 뒤의 새 코멘트도 그 대화가 이어 받게, 풀릴 때까지(마지막으로 적은 때부터 최대 세 시간) 지킨다.
 * - chat이 없으면 답을 적고 끝나는 쪽(클라우드 · 앱 밖 에이전트)이거나 서버가 돕는 맥에 맡긴 것이다. 답을 적기 전에는 지키고,
 *   답을 적은 뒤에 사용자가 다시 손대면 새 차례라 보지 않는다(claimSince).
 * 맡은 쪽이 끝내지 못하고 사라져도 항목이 묶이지 않게 맡음은 CLAIM_TTL_MS 뒤 풀린다(11/9 사용자 "맡은 스레드를 잃어버리면").
 * 대화가 일하는 동안에는 keepClaims가 늘린다. 피드백 화면에 맡음과 풀리는 때가 보이고 「맡음 풀기」로 바로 풀 수 있다.
 */
/**
 * 피드백 하나에서 새 차례를 만든 마지막 일(남김 · 답 · 코멘트 · 고친 글, 기다리던 PR이 끝남)의 시각 (이 컴퓨터 시간대). 맡은 일을 두 번 맡지 않게.
 * 기다리던 PR이 끝난 시각은 앱이 적고 바로 그 대화를 깨우므로 1분 앞으로 센다: 같은 분에 맡은 것을 아직 맡지 않은 것으로 보면, 앱을 다시 켰을 때 두 번 깨운다 (명세 145)
 */
export function lastTouched(e: Pick<FeedbackListItem, 'date' | 'time' | 'review' | 'comments'> & { status?: Pick<NonNullable<FeedbackListItem['status']>, 'waited_pr'> }): number {
  const at = [`${e.date}T${e.time}`, e.review?.at, e.review?.edited, ...(e.comments ?? []).flatMap((c) => [c.at, c.edited])]
  const over = e.status?.waited_pr && new Date(e.status.waited_pr.at).getTime() - 60_000
  return Math.max(...[...at.filter((x): x is string => !!x).map((x) => new Date(x).getTime()), over ?? NaN].filter((n) => !Number.isNaN(n)))
}

/**
 * chat이 없는 맡음을 이 시각부터 적은 것만 본다. 에이전트가 답을 적었고 그 뒤에 사용자가 다시 손댔으면 그 답까지는 끝난 일이다.
 * 답을 적지 않았으면 0: 일하는 중에 온 코멘트가 맡음을 풀지 않는다. 답의 시각은 분 단위이고 적기 직전에 다시 맡으므로(규약 0절) 그 1분은 답 앞으로 센다
 */
export function claimSince(e: Parameters<typeof lastTouched>[0] & { status?: Pick<NonNullable<FeedbackListItem['status']>, 'handled_at' | 'replies'> }): number {
  const done = [e.status?.handled_at, ...(e.status?.replies ?? []).map((r) => r.at)].map((x) => (x ? new Date(x).getTime() : NaN)).filter((n) => !Number.isNaN(n))
  return done.length ? Math.min(lastTouched(e), Math.max(...done) + 60_000) : 0
}

export const HANDOFF_FILE = 'handoff.yaml'
/** 맡음이 저절로 풀리기까지 (한 번 처리는 보통 한 시간 안, PR CI를 기다려도 세 시간이면 넉넉하다. 더 걸리면 keepClaims가 늘린다) */
export const CLAIM_TTL_MS = 3 * 60 * 60 * 1000

export interface Claim { machine: string; at: string; until?: string; chat?: boolean }

/** 아직 풀리지 않은 맡음인가. 앱의 대화가 맡은 것(chat)이 아니면 since(claimSince) 뒤에 적은 것만 */
export function isLiveClaim(c: unknown, since: number, now = Date.now()): c is Claim {
  if (!c || typeof c !== 'object' || !('machine' in c) || typeof c.machine !== 'string' || !('at' in c)) return false
  const at = Date.parse(String(c.at))
  return Number.isFinite(at) && (at >= since || ('chat' in c && c.chat === true)) && now - at < CLAIM_TTL_MS
}

export function readClaims(dir: string): Record<string, Claim> {
  try {
    const doc = YAML.parse(fs.readFileSync(path.join(dir, HANDOFF_FILE), 'utf8')) as unknown
    return doc && typeof doc === 'object' && !Array.isArray(doc) ? doc as Record<string, Claim> : {}
  } catch { return {} }
}

/** 다른 컴퓨터가 맡고 있으면 그 컴퓨터 이름 (since = claimSince) */
export function claimedElsewhere(dir: string, key: string, machine: string, since: number): string | null {
  const c = readClaims(dir)[key]
  return isLiveClaim(c, since) && c.machine !== machine ? c.machine : null
}

/** 맡음을 지운다. machine을 주면 그 이름이 맡은 것만. 지운 수 */
export function releaseClaims(dir: string, keys: string[] | null, machine?: string): number {
  const file = path.join(dir, HANDOFF_FILE)
  if (!fs.existsSync(file)) return 0
  const doc = YAML.parseDocument(fs.readFileSync(file, 'utf8'))
  const claims = readClaims(dir)
  let n = 0
  for (const [k, c] of Object.entries(claims)) {
    if ((keys && !keys.includes(k)) || (machine && c?.machine !== machine)) continue
    doc.delete(k); n++
  }
  if (n) writeAtomic(file, doc.toString({ lineWidth: 0 }))
  return n
}

/** chat = 이 컴퓨터의 앱 대화가 맡는다 */
export function writeClaim(dir: string, key: string, machine: string, now = new Date(), chat = false): void {
  const file = path.join(dir, HANDOFF_FILE)
  const doc = fs.existsSync(file) ? YAML.parseDocument(fs.readFileSync(file, 'utf8')) : new YAML.Document({})
  for (const [k, c] of Object.entries(readClaims(dir))) if (!isLiveClaim(c, 0, now.getTime())) doc.delete(k)
  doc.set(key, { machine, at: now.toISOString(), until: new Date(now.getTime() + CLAIM_TTL_MS).toISOString(), ...(chat && { chat }) })
  writeAtomic(file, doc.toString({ lineWidth: 0 }))
}

export interface ClaimDeps {
  dir: string
  machine: string
  /** GitHub의 새 내용을 받는다 (개인 저장소 받기) */
  pull(): Promise<{ ok: boolean }>
  /** 피드백 폴더를 올린다. 올리지 못하면 던진다 */
  publish(): Promise<unknown>
}

/**
 * 이 컴퓨터가 그 피드백을 맡는다. 받고 → 다른 컴퓨터가 맡고 있으면 false → 적고 올린 뒤 → 이 컴퓨터가 남았으면 true.
 * 받기나 올리기가 안 되면 false (다음 차례에 다시 해 본다). chat = 이 컴퓨터의 앱 대화가 맡는다
 */
export async function claimFeedback(d: ClaimDeps, key: string, since: number, chat = false): Promise<boolean> {
  if (!(await d.pull()).ok) return false
  if (claimedElsewhere(d.dir, key, d.machine, since)) return false
  writeClaim(d.dir, key, d.machine, new Date(), chat)
  try { await d.publish() } catch { return false }
  return readClaims(d.dir)[key]?.machine === d.machine
}

/**
 * 일하는 대화의 맡음을 늘린다 (1분마다, agentFeedbackTick.ts): 이 컴퓨터가 맡았고 풀리기까지 반이 지난 것만. 늘린 수.
 * 받은 뒤 다시 본다: 잠들었던 사이 다른 컴퓨터가 맡았거나 사용자가 푼 것은 되찾지 않는다. 받지 못해도 적어 올려 본다(올릴 때 GitHub의 것이 남는다, feedbackMerge.ts):
 * 올리지 못한 키는 unsent에 두고 다음 차례에 다시 올린다. 파일을 되돌리지 않는다: 커밋하지 않은 고침이 남으면 그 뒤의 받기가 모두 막힌다
 */
export async function keepClaims(d: ClaimDeps, keys: string[], unsent: Set<string>, now = Date.now()): Promise<number> {
  const old = (c: Claim) => now - Date.parse(c.at) > CLAIM_TTL_MS / 2
  const due = () => {
    const claims = readClaims(d.dir)
    return keys.flatMap((key) => { const c = claims[key]; return c?.machine === d.machine && (unsent.has(key) || old(c)) ? [{ key, c }] : [] })
  }
  if (!due().length) return 0
  await d.pull().catch(() => undefined)
  const mine = due()
  if (!mine.length) return 0
  // 앞 차례에 적고 올리지 못한 것은 다시 적지 않고 올리기만 한다 (GitHub에 닿지 않는 동안 1분마다 커밋이 쌓이지 않게)
  for (const { key, c } of mine) if (old(c)) { writeClaim(d.dir, key, d.machine, new Date(now), c.chat); unsent.add(key) }
  await d.publish()
  for (const { key } of mine) unsent.delete(key)
  const kept = readClaims(d.dir)
  return mine.filter(({ key }) => kept[key]?.machine === d.machine).length
}

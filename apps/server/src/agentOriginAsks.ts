// 대화가 쓴 기록에 사용자가 단 글과 그 글을 읽은 차례 (12/28, recordOrigin.ts가 보낸다).
// 기록마다 그 글을 읽은 차례의 답만 적는다. 아직 읽지 않은 글은 남기고, 답 없이 끝났거나 어느 답인지 가릴 수 없으면 까닭을 적는다.
// 기록 글은 일하는 대화에 섞지 않고 제 차례를 갖게 줄 세운다 (apart: agentChats.ts send · agentPrompts.ts turnOf). 그래서 가릴 수 없는 때는
// 답하는 동안 대화에 따로 한 말까지 읽었거나, 에이전트가 스스로 이어 가던 차례에 읽었을 때뿐이다
import { MAX_TEXT, now, type AgentChatsDeps, type Session, type Stored } from './agentChatsStored.js'
import { t } from './i18n.js'

/** prompt = 대화에 넘긴 글 그대로(읽었는지 찾는 열쇠), seen = 보낼 때 그 기록에 있던 에이전트 답의 수(그 뒤에 늘면 에이전트가 스스로 적은 것) */
export interface OriginAsk { rid: string; target: string; id: string; prompt: string; seen: number }
/** 답을 적지 못한 까닭: 멈춤 · 오류 · 글 없이 끝남 · 다른 글과 섞임 · 대화에서 뺌 */
export type Unsaid = 'stopped' | 'error' | 'empty' | 'mixed' | 'removed'
/** 무엇이 끝났나: 차례(idle · stopped · error), 기다리던 글을 뺌(removed), 차례가 끝난 뒤에 남은 것을 치움(lost: 앱이 꺼져 끊긴 차례 · 넘기거나 지운 대화) */
export type AskEnd = 'idle' | 'stopped' | 'error' | 'removed' | 'lost'

/** 에이전트가 스스로 연 차례(뒤에서 돌던 명령이 끝남 등)의 표시: 이 차례에는 넘긴 글이 없어도 제 할 말이 있다 */
export const SELF_TURN = '\0self'

const same = (a: OriginAsk, b: OriginAsk) => a.rid === b.rid && a.target === b.target && a.id === b.id
/** 다음 차례를 기다리거나 자리를 기다리는 차례에 실려 있다 */
const queued = (c: Stored, prompt: string) => (c.pending ?? []).some((p) => p.prompt.includes(prompt)) || !!c.turn?.prompt.includes(prompt)

/** 목록 줄의 originAsks: 답을 기다리는 기록. waiting = 아직 읽지 않고 줄 서 있다 */
export const asksRow = (c: Stored) => c.originAsks?.map((a) => ({ rid: a.rid, target: a.target, id: a.id, ...(queued(c, a.prompt) && { waiting: true as const }) }))

/** 이번 차례에 읽은 글을 꺼낸다. 넘겼지만 아직 읽지 않은 것은 다음 차례의 몫으로 남긴다. 권한 안내가 앞에 붙은 글도 같은 글이다 (pushNoted) */
function takeRead(s: Session): string[] {
  const read = s.given ?? [], left: string[] = []
  for (const w of [...(s.unread?.() ?? []), ...s.inbox.peek()].reverse()) {
    const i = read.map((g) => w.prompt === g || w.prompt.endsWith(`\n\n${g}`)).lastIndexOf(true)
    if (i >= 0) left.unshift(...read.splice(i, 1))
  }
  s.given = left
  return read
}

export function recordFailed(c: Stored, e: unknown): void {
  c.items.push({ kind: 'error', at: now(), text: t(`답을 기록에 적지 못했습니다: ${(e as Error).message}`, `Could not write the answer to the record: ${(e as Error).message}`).slice(0, MAX_TEXT) })
}

/** 아직 읽지 않은 기록 글은 그대로 두고, 나머지는 답이나 까닭을 적고 지운다. 차례가 끝날 때마다 부른다 (읽은 글을 차례마다 새로 센다) */
export function settleAsks(c: Stored, s: Session | undefined, end: AskEnd, answer: AgentChatsDeps['originAnswer']): void {
  const over = end !== 'removed' && end !== 'lost' // 차례가 끝났다. 아니면 도는 차례가 읽은 글은 건드리지 않는다
  const read = over && s ? takeRead(s) : [], said = s?.said?.trim()
  if (over && s) delete s.said
  if (!c.originAsks) return
  const given = s?.given ?? [], keep: OriginAsk[] = [], done: OriginAsk[] = []
  for (const a of c.originAsks) (queued(c, a.prompt) || given.some((g) => g.includes(a.prompt)) ? keep : done).push(a)
  if (keep.length) c.originAsks = keep; else delete c.originAsks
  // 한 기록의 글 여럿이 함께 끝났으면 한 번만 적는다
  for (const a of done.filter((x, i) => !done.slice(i + 1).some((y) => same(x, y)))) {
    const mine = done.filter((x) => same(x, a))
    const alone = read.every((p) => mine.some((x) => x.prompt.trim() === p.trim()))
    const why: Unsaid | undefined = end === 'lost' ? 'stopped' : end !== 'idle' ? end : !read.some((p) => p.includes(a.prompt)) ? 'stopped' : !said ? 'empty' : alone ? undefined : 'mixed'
    try {
      const count = answer?.({ rid: a.rid, target: a.target, id: a.id }, c.agent, Math.min(...mine.map((x) => x.seen)), why ? { why } : { text: said! })
      // 같은 기록의 다음 글이 기다리면, 방금 적은 답을 그 글의 답으로 세지 않게 한다
      if (count !== undefined) for (const k of keep) if (same(k, a)) k.seen = count
    } catch (e) { recordFailed(c, e) }
  }
}

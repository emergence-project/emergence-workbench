/**
 * 다른 에이전트의 검토 (11/9 "Claude가 쓰고 Codex가 검토", 11/23 "여러 에이전트에게 동시 검토, 각각 독립 검토"):
 * 검토자(일한 에이전트를 뺀 Claude · Codex · Gemini · 더한 에이전트, 명세 168)에게 같은 글을 따로 한 번 묻고 답을 검토 카드에 채운다. agentChats.ts의 review가 부른다.
 * readOnlyAsk는 토론 방의 한 번 묻기(agentRoom.ts)도 쓴다.
 */
import { roomName } from '@rw/core'
import type { Chat, ChatEffort, ChatItem, Reviewer } from '@rw/core/contract/agentChats'
import type { AgentRunner, OneShot, OnModel } from './agentRun.js'
import { clip } from './agentPolicy.js'
import { reportsSince } from './agentCentralDigest.js'
import { reviewPrompt } from './agentPrompts.js'
import { otherRunnerOf, type OtherRunners } from './agentOthers.js'
import { HERE, t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 다른 에이전트에게 한 번 물은 답을 기다리는 때 (방 · 토론 · 검토) */
export const ANSWER_MS = 6 * 60_000

export type Ask = (prompt: string, cwd: string, signal?: AbortSignal) => Promise<string>
type ReviewItem = Extract<ChatItem, { kind: 'review' }>
/** 대화의 agent는 형식이 글이라 글로 받는다 */
export const reviewerName = (a: string): string => roomName(a)

/**
 * 한 번 묻고 답 글만 받는다: ACP 실행기(Codex · Gemini)를 읽기만으로 돌린다.
 * signal = 멈추면 그 프로세스를 닫는다. whole = 온전한 답만 답으로 친다(방 · 토론, 12/29): 쓰다가 거절 · 오류로 끝난 글이나 고른 모델이 아닌 모델의 답은 오류다
 */
export async function readOnlyAsk(run: AgentRunner, prompt: string, cwd: string, pick: { model?: string; effort?: ChatEffort; onModel?: OnModel; signal?: AbortSignal; whole?: boolean } = {}): Promise<string> {
  const ac = new AbortController(), out: string[] = []
  const stop = () => ac.abort()
  if (pick.signal?.aborted) stop()
  pick.signal?.addEventListener('abort', stop, { once: true })
  const stopped = () => { if (ac.signal.aborted) throw new Error(STOPPED()) }
  try {
    stopped()
    for await (const e of run({ prompt, mode: 'edit', model: pick.model ?? 'default', effort: pick.effort ?? 'medium', cwd, extraDirs: [], brief: '', write: 'read', signal: ac.signal, ...(pick.onModel && { onModel: pick.onModel }), canUseTool: async () => ({ allow: false, message: 'Read only: answer in text.' }) })) {
      stopped()
      if (e.type === 'text' && !e.sub) out.push(e.text)
      if (e.type === 'notice' && e.model && pick.whole) { stop(); throw new Error(e.text) }
      if (e.type === 'result' && !e.ok && (pick.whole || (e.error && !out.length))) throw new Error(`${e.error || t('답을 끝내지 못했습니다', 'The answer did not finish')}${out.length ? `\n${t('끊기기 전까지 쓴 글', 'Written before it broke off')}: ${clip(out.join(' ').trim(), 300)}` : ''}`)
    }
    // 멈추면 실행기는 오류 없이 끝난다: 쓰다 만 글을 답으로 치지 않는다
    stopped()
  } finally { pick.signal?.removeEventListener('abort', stop) }
  return out.join('\n\n')
}

const STOPPED = () => t('멈췄습니다', 'Stopped')

/** 한 번 묻기에 시간 한도와 멈춤을 건다 (방 · 토론, 12/29). 실행기가 신호를 듣지 않아도 기다림은 여기서 끝난다 */
export async function boundedAsk(name: string, ms: number, stop: AbortSignal | undefined, ask: (signal: AbortSignal) => Promise<string>): Promise<string> {
  if (stop?.aborted) throw new Error(STOPPED())
  const ac = new AbortController()
  let end!: (e: Error) => void
  const cut = new Promise<never>((_, no) => { end = no })
  const onStop = () => { end(new Error(STOPPED())); ac.abort() }
  const timer = setTimeout(() => { const min = Math.round(ms / 60_000); end(new Error(t(`${name}의 답이 ${min}분 안에 오지 않아 멈췄습니다`, `Stopped: ${name} did not answer within ${min} minutes`))); ac.abort() }, ms)
  timer.unref()
  stop?.addEventListener('abort', onStop, { once: true })
  try { return await Promise.race([ask(ac.signal), cut]) } finally { clearTimeout(timer); stop?.removeEventListener('abort', onStop) }
}

/** 도구 없이 받은 글만 읽는 검토자 (Claude의 곁 질문 실행기): 파일을 열지 못한다. 화면은 카드에 「파일은 열지 않음」을 적는다 */
export const textOnly = (a: Reviewer): boolean => a === 'claude-code'

export interface ReviewDeps extends OtherRunners { review?: (o: OneShot) => Promise<string>; runner: Pick<AgentRunner, 'side'> }

/**
 * 검토자에게 묻는 법: Codex는 읽기 전용 codex exec(review), Claude는 도구 없는 곁 질문을 기본 모델로, 그 밖은 ACP 실행기를 읽기만으로.
 * 쓰다가 거절 · 오류로 끝난 글은 답이 아니다(whole). 쓸 수 없으면 undefined
 */
export function reviewerOf(a: Reviewer, deps: ReviewDeps): Ask | undefined {
  if (a === 'codex') { const ask = deps.review; return ask && ((prompt, cwd, signal) => ask({ prompt, cwd, ...(signal && { signal }) })) }
  if (a === 'claude-code') { const ask = deps.runner.side; return ask && ((prompt, cwd, signal) => ask({ prompt, cwd, model: 'default', ...(signal && { signal }) })) }
  let run: AgentRunner | undefined
  try { run = otherRunnerOf(deps, a) } catch { return undefined } // 설정에서 지운 에이전트
  return run && ((prompt, cwd, signal) => readOnlyAsk(run, prompt, cwd, { whole: true, ...(signal && { signal }) }))
}

type Reviewed = Pick<Chat, 'id' | 'rid' | 'title' | 'items' | 'agent' | 'state' | 'isolated' | 'main' | 'openedBy' | 'updated'>
/**
 * 검토자마다 줄 글. closed = 격리된 대화라 그 폴더에서 띄우지 않고 받은 글만 줄 검토자 (12/29 사용자 결정. Codex는 읽기 전용 격리로 돌아 폴더를 연다).
 * 주 대화면 그 대화가 연 하위 대화(all에서 찾음)의 보고도 준다 (명세 168 C11). read = 묶어 둔 대화를 풀어 읽는다
 */
export function reviewJobs<T extends { by: Reviewer }>(c: Reviewed, who: readonly T[], all: Iterable<Reviewed>, read: (id: string) => Reviewed): (T & { closed: boolean; prompt: string; edits: number; reports: number })[] {
  const kids = c.main ? [...all].filter((k) => k.rid === c.rid && k.openedBy?.kind === 'chat' && k.openedBy.id === c.id) : []
  return who.map((a) => {
    const closed = !!c.isolated && a.by !== 'codex' && !textOnly(a.by)
    return { ...a, closed, ...reviewPrompt(c, { files: !textOnly(a.by) && !closed, by: a.by, kids: (since) => reportsSince(kids.filter((k) => !since || k.updated > since).map((k) => read(k.id)), since) }) }
  })
}

const names = (by: readonly Reviewer[], sep: string) => by.map(reviewerName).join(sep)

/**
 * 부른 검토자 가운데 맡길 수 있는 것(ask)과 이 폴더에서 띄우지 않는 것(shut). 일한 에이전트(worker)는 뺀다. 아무도 없으면 까닭을 던진다.
 * boxed = 격리에 든 작업 폴더: Gemini와 더한 에이전트는 폴더의 설정에 적힌 프로그램을 띄우므로, 거기서 돌리면 에이전트가 적어 둔 것이 격리 밖에서 돈다.
 * Codex는 읽기 전용 격리로, Claude는 도구 없이 글만 읽으므로 괜찮다
 */
export function reviewersFor(by: readonly Reviewer[], worker: string, deps: ReviewDeps, boxed: boolean): { ask: { by: Reviewer; ask: Ask }[]; shut: Reviewer[] } {
  const others = [...new Set(by)].filter((a) => a !== worker)
  if (!others.length) throw new WorkbenchError(409, t(`이 대화는 ${reviewerName(worker)}가 일했습니다. 다른 에이전트에게 검토를 맡기세요`, `${reviewerName(worker)} did the work here. Choose another agent to review it`))
  const can = others.flatMap((a) => { const ask = reviewerOf(a, deps); return ask ? [{ by: a, ask }] : [] })
  if (!can.length) throw new WorkbenchError(404, t(`${HERE.ko}에서는 ${names(others, ' · ')} 검토를 쓸 수 없습니다`, `${names(others, ', ')} review is not available on ${HERE.en}`))
  const opens = (a: Reviewer) => a === 'codex' || textOnly(a)
  const shut = boxed ? can.map((x) => x.by).filter((a) => !opens(a)) : [], ask = can.filter((x) => !shut.includes(x.by))
  if (!ask.length) throw new WorkbenchError(409, shutWhy(shut))
  return { ask, shut }
}
export const shutWhy = (by: readonly Reviewer[]): string => t(`격리에 든 작업 폴더는 ${names(by, ' · ')}가 검토할 수 없습니다. Codex나 Claude에게 맡기세요`, `${names(by, ', ')} cannot review a boxed working folder. Use Codex or Claude`)

/** 묻고 답(또는 오류)과 걸린 초를 카드에 채운 뒤 done (저장 · 알림). ms 안에 답이 없거나 빈 답이면 오류다 */
export function fillReview(ask: Ask, prompt: string, cwd: string, it: ReviewItem, ms: number, done: () => void): Promise<void> {
  const t0 = Date.now()
  return boundedAsk(reviewerName(it.by), ms, undefined, (signal) => ask(prompt, cwd, signal))
    .then((x) => { if (!x.trim()) throw new Error(t('검토가 비었습니다', 'The review was empty')); it.text = clip(x.trim(), 8000) })
    .catch((e: Error) => { it.error = clip(e.message, 500) })
    .finally(() => { it.seconds = Math.round((Date.now() - t0) / 1000); done() })
}

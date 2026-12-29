/**
 * 다른 에이전트의 검토 (11/9 "Claude가 쓰고 Codex가 검토", 11/23 "여러 에이전트에게 동시 검토, 각각 독립 검토"):
 * 검토자(Codex · Gemini)에게 같은 글을 따로 한 번 묻고 답을 검토 카드에 채운다. agentChats.ts의 review가 부른다.
 * readOnlyAsk는 토론 방의 한 번 묻기(agentRoom.ts)도 쓴다.
 */
import { roomName } from '@rw/core'
import type { ChatEffort, ChatItem, Reviewer } from '@rw/core/contract/agentChats'
import type { AgentRunner, OneShot, OnModel } from './agentRun.js'
import { clip } from './agentPolicy.js'
import { t } from './i18n.js'

export type Ask = (prompt: string, cwd: string) => Promise<string>
export const reviewerName = (a: Reviewer) => roomName(a)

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

/** 검토자에게 묻는 법: Codex는 읽기 전용 codex exec(review), Gemini는 ACP 실행기를 읽기만으로. 쓸 수 없으면 undefined */
export function reviewerOf(a: Reviewer, deps: { review?: (o: OneShot) => Promise<string>; others?: Partial<Record<'codex' | 'gemini', AgentRunner>> }): Ask | undefined {
  if (a === 'codex') { const ask = deps.review; return ask && ((prompt, cwd) => ask({ prompt, cwd })) }
  const run = deps.others?.[a]
  return run && ((prompt, cwd) => readOnlyAsk(run, prompt, cwd))
}

/** 묻고 답(또는 오류)과 걸린 초를 카드에 채운 뒤 done (저장 · 알림) */
export function fillReview(ask: Ask, prompt: string, cwd: string, it: Extract<ChatItem, { kind: 'review' }>, done: () => void): void {
  const t0 = Date.now()
  void ask(prompt, cwd)
    .then((x) => { it.text = clip(x.trim() || t('(검토가 비었습니다)', '(empty review)'), 8000) })
    .catch((e: Error) => { it.error = clip(e.message, 500) })
    .finally(() => { it.seconds = Math.round((Date.now() - t0) / 1000); done() })
}

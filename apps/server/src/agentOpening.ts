/**
 * 세션이 열리기 전에 앱이 꺼진 첫 차례 (12/28 피드백 「대화 목록」): 이어 갈 세션이 없어 멈춘 채로 남았다.
 * 첫 차례의 지시를 세션이 열릴 때까지 파일에 두었다가(Stored.opening), 다시 켜질 때 그대로 다시 줄을 세운다.
 */
import type { ImageIn } from '@rw/core/contract/agentChats'
import { RESTART_RESUMES, type Stored } from './agentChatsStored.js'

/** 차례를 시작할 때: 세션이 아직 없으면 지시를 적어 둔다 */
export function noteOpening(c: Stored, prompt: string, images?: ImageIn[]): void {
  if (!c.sessionId) c.opening = { prompt, ...(images?.length && { images }) }
}

/** 앱이 다시 켜질 때 적어 둔 첫 지시를 꺼낸다. 사용자가 멈춘 차례의 것은 버린다 */
export function takeOpening(c: Stored): Stored['opening'] {
  const first = c.sessionId || c.stoppedBy === 'user' ? undefined : c.opening
  delete c.opening
  return first
}

/** 그 지시로 다시 줄을 세운다. 두 번 다시 시작했거나 보관한 대화면 false. orderly = 앱이 스스로 닫히며 끊음: 횟수에 세지 않는다 */
export function requeueOpening(c: Stored, first: NonNullable<Stored['opening']>, orderly: boolean): boolean {
  if (c.archived || (c.restarts ?? 0) >= RESTART_RESUMES) return false
  if (!orderly) c.restarts = (c.restarts ?? 0) + 1
  c.state = 'queued'; c.claims = []; c.turn = first
  return true
}

/** 다시 시작하지 않는 대화의 첫 지시는 「다음에 보냄」에 남긴다: 다음 지시가 함께 읽는다 */
export function keepOpening(c: Stored, first: NonNullable<Stored['opening']>): void {
  (c.pending ??= []).unshift(first)
  const said = [...c.items].reverse().find((it) => it.kind === 'user' && !it.queued)
  if (said?.kind === 'user') said.queued = true
}

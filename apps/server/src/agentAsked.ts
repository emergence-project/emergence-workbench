/**
 * 앱이 일 하나만 시켜 연 대화 (명세 110): 사용자가 「독립 검산」 · 「증명 검토」나 뜻 점검의 「점검 맡기기」를 누르면 앱이 자료만 담은 첫 말로 새 대화를 열고, 무엇을 시켰는지를 그 대화의 기록(이 컴퓨터)에 적는다.
 * - 보고는 그 대화의 것만, 시킨 대상에만 받는다 (runCheck.ts · proofReview.ts · plugins/verification/meaning.ts).
 * - 쓰기 도구는 보고하는 것만 남긴다: 막는 법은 도구 목록에서 빼기다. 원래 대화와 작업의 결론을 보이는 읽기 도구도 뺀다.
 * - 보고를 마치고 쉬는 대화는 한 번 저절로 보관한다. 도는 중 · 확인 예약이나 백그라운드 일이 남음 · 답을 기다림 · 오류 · 검산 불가는 보관하지 않는다.
 */
import type { ChatAsked } from '@rw/core/contract/agentChats'
import type { ReviewSeen } from '@rw/core/contract/tasks'
import { pendingAlarm } from './agentAlarm.js'
import { AcceptCardChats } from './agentAcceptCard.js'
import { waitCard, type Session, type Stored } from './agentChatsBase.js'

type Of<K extends ChatAsked['kind']> = Extract<ChatAsked, { kind: K }> & { /** 저절로 보관했다: 사용자가 꺼내면 다시 넣지 않는다 */ filed?: true }
/** 대화 기록에만 두는 것: 꺼낸 커밋과 그 사본의 폴더, 열 때 정한 비교 기준 */
export type AskedRun = Of<'run-check'> & { commit: string; dir: string; criterion?: string }
/** 대화 기록에만 두는 것: 열 때 점검한 것의 지문 */
export type AskedMeaning = Of<'meaning'> & { seen: { block: string; lean?: string | undefined; runs?: string | undefined } }
/** 대화 기록에만 두는 것: 건넨 주장 · 조건 · 증명의 해시 */
export type AskedReview = Of<'review'> & { seen: ReviewSeen }
/** 프로젝트 제안을 거르는 대화 (명세 164) */
export type AskedProposals = Of<'proposals'>
export type Asked = AskedRun | AskedMeaning | AskedReview | AskedProposals

export abstract class AskedChats extends AcceptCardChats {
  /** 옮기라고 고른 옛 형식 작업 (명세 113) */
  convertsOf(id: string): readonly string[] | undefined { return this.chats.get(id)?.converts }
  askedOf(id: string): Asked | undefined { return this.chats.get(id)?.asked }

  /** 보고를 받았다. finished = 끝난 결과인가 (검산 불가 · 판단 불가는 사용자가 볼 것이 남아 보관하지 않는다) */
  askedReported(id: string, finished: boolean): void {
    const c = this.must(id)
    if (!c.asked) return
    c.asked = { ...c.asked, reported: finished ? 'done' : 'unable' }
    this.touch(c)
    this.fileAsked(c)
  }

  private fileAsked(c: Stored): void {
    if (c.asked?.reported !== 'done' || c.asked.filed || c.archived || c.state !== 'idle' || !this.settled(c) || c.pending?.length || pendingAlarm(c) || waitCard(c)) return
    c.asked = { ...c.asked, filed: true }
    this.archive(c.id, true)
  }
  protected override turnEnd(c: Stored, s: Session, state: 'idle' | 'stopped' = 'idle'): void { super.turnEnd(c, s, state); this.fileAsked(c) }
  protected override finish(c: Stored, state: 'idle' | 'stopped' | 'error'): void { super.finish(c, state); this.fileAsked(c) }
}

// 일하는 중인 대화를 「끝나면 보관」으로 고르기 (할 일 101, 12/25 사용자 결정): 도는 일이 다 끝나면 앱이 보관함에 넣는다.
import type { Chat } from '@rw/core/contract/agentChats'
import { confirmStarts } from '@rw/core/contract/agentConfirm'
import { pendingAlarm } from './agentAlarm.js'
import { LIVE, rowOf, wireOf, type Stored } from './agentChatsBase.js'
import { ConfirmChats } from './agentConfirmCard.js'
import { pendingWait } from './agentJobs.js'

/** 앱이 확정을 하는 중이거나, 그 결과를 아직 대화에 전하지 않았는가: 보관하면 결과가 대화에 오지 않는다 (agentConfirmCard.ts) */
const confirming = (c: Stored): boolean => c.items.some((x) => x.kind === 'confirm' && confirmStarts(x.answer) && !x.told)
/** 아직 할 일이 남았는가: 도는 차례 · 백그라운드 명령 · 다음에 보낼 말 · 확인 예약 · 저절로 이어 갈 일(한도 · 계정 옮기기, 보관하면 지워진다) · 도는 확정 */
const working = (c: Stored): boolean => LIVE.has(c.state) || !!c.tasks || !!c.pending?.length || !!pendingAlarm(c) || !!pendingWait(c) || !!c.wrap || confirming(c)

export abstract class ArchiveLaterChats extends ConfirmChats {
  /** 고르면(on) 끝난 대화는 바로 보관하고, 일하는 대화는 표시만 해 둔다. 끄면 표시를 지운다 */
  archiveWhenDone(id: string, on: boolean): Chat {
    const c = this.must(id)
    if (on && !working(c)) return this.archive(id, true)
    if (on) c.archiveLater = true; else delete c.archiveLater
    this.touch(c)
    return wireOf(c)
  }

  override archive(id: string, archived: boolean): Chat {
    delete this.must(id).archiveLater
    return super.archive(id, archived)
  }

  /** 사용자가 멈추면 끝난 일이 아니다: 표시를 지운다 */
  override stop(id: string, by?: 'user'): Chat {
    const c = this.must(id)
    if (by === 'user' && c.archiveLater) { delete c.archiveLater; this.touch(c) }
    return super.stop(id, by)
  }

  /** 표시한 대화 가운데 잘 끝난 것을 보관한다. 오류로 멈췄거나 사용자의 답을 기다리면 그 일이 풀려 끝날 때까지 둔다 */
  tickArchiveLater(): void {
    for (const c of [...this.chats.values()]) {
      if (!c.archiveLater || c.archived || c.state !== 'idle' || working(c)) continue
      const { wait, asks } = rowOf(c)
      if (!wait && !asks) this.archive(c.id, true)
    }
  }
}

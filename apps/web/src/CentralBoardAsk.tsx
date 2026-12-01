/**
 * 작업 현황의 내 차례 줄에서 하위 대화의 허락에 바로 답하기 (12/1 사용자 결정, 시안 「허락에 답하는 자리」 안 A + 「이 대화에서 늘」도 함께).
 *
 * 줄 아래에 그 대화의 허락 카드를 그대로 그린다(AgentChatItems.tsx의 AskCard): 보이는 명령 · 선택지 · 「늘」을 주는 조건 · 답이 가는 서버 호출이
 * 그 대화에서 답할 때와 같은 코드다. 새 판정이나 새 길을 만들지 않는다. 「늘」의 범위도 그 하위 대화다(답은 그 대화의 id로 간다).
 * 카드는 줄이 가리키는 물음 id로만 찾는다: 그 사이 답했거나 다른 물음으로 바뀌었으면 그리지 않고, 낡은 답은 서버가 409로 거절한다.
 * 계획 · 시안 카드는 여기서 답하지 않는다(그 대화에서 그림 · 계획을 보고 답한다).
 */
import { useEffect, useRef } from 'react'
import { AskCard, askPending } from './AgentChatItems'
import { useChat } from './AgentChatParts'
import { flash } from './flash'

export function BoardAsk({ chat: id, ask }: { chat: string; ask: string }) {
  const chat = useChat(id).data
  const it = chat?.items.find((x) => askPending(x) && x.id === ask && x.plan === undefined && !x.mockup)
  const box = useRef<HTMLDivElement>(null)
  const shown = it && askPending(it) ? it.id : undefined
  // 허락 카드는 그려질 때 첫 답(네)에 초점을 준다(그 대화에서는 번호 키로 바로 답하려고). 여기는 다른 대화의 허락이라
  // 누르지 않은 키(Enter · 1)로 답이 가지 않게 그 초점을 거둔다. 사용자가 카드를 눌러 초점을 주면 번호 키는 그대로 된다
  useEffect(() => {
    const a = document.activeElement
    if (shown && a instanceof HTMLElement && box.current?.contains(a)) a.blur()
  }, [shown])
  if (!chat || !it || !askPending(it)) return null
  return <div className="cb-ask" ref={box} data-ui="작업 현황 허락 답하기"><AskCard key={it.id} chat={chat} it={it} onError={(m) => flash(m, undefined, { error: true })} dock /></div>
}

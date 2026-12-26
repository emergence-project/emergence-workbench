/** 에이전트 답 말풍선 (12/2 사용자 결정 시안 E 안 A 「테두리 카드」): 끝난 차례의 마지막 도구 뒤 글을 한 말풍선에, 그 아래 한 줄에 늘 보이는 「복사」와 차례 끝. 그 차례에 건넨 작업물은 말풍선 안 카드로 (12/8) */
import type { Chat } from './api'
import { answerText, type Block } from './WorkLog'
import { MemoText } from './memo'
import { Mockups } from './Mockups'
import { ChatOutputs } from './OutputChatCards'
import { HostWho, type hostWhoAt } from './CentralRoom'
import { CopyButton } from './AgentChatParts'
import { resultLine, resultTip } from './AgentChatItems'
import { TurnEdits } from './AgentTurnEdits'

export function AnswerView({ chat, b, who, onChanges }: { chat: Chat; b: Extract<Block, { kind: 'answer' }>; who?: ReturnType<typeof hostWhoAt>; onChanges?(): void }) {
  const text = answerText(b)
  return (
    <li className="ac-answer" data-ui="에이전트 답" data-at={b.item.at} title={new Date(b.item.at).toLocaleString()}>
      {who && <HostWho votes={who} />}
      <div className="ac-bubble"><MemoText text={text} /><Mockups text={text} chat={chat.id} /><ChatOutputs chat={chat} at={b.item} /></div>
      <div className="ac-answer-foot">
        <CopyButton text={text} labeled />
        {b.result && <span className="ac-answer-end" data-ui="차례 끝" title={resultTip(b.result)}>{resultLine(b.result, true)}</span>}
      </div>
      {b.edits && <TurnEdits chatId={chat.id} edits={b.edits} onChanges={onChanges} />}
    </li>
  )
}

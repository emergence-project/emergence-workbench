// 대화 안 작업물 카드 (12/8, 12/2 시안 F 4차 「대화 안 카드」): 그 차례에 이 대화가 output_add로 건넨 작업물을 답 말풍선 안에 작은 정사각 카드로.
// 카드는 작업물 화면과 같은 OutputCard(이 대화가 건넸으므로 건넨 이는 뺀다). 누르면 대화를 옆에 둔 채 연다(chatOpen.tsx, 명세 124). 정보 칸은 열지 않는다: 옆의 대화를 가리지 않게.
// 무엇을 건넸는지는 output.yaml의 판(건넨 대화 · 시각)에서 찾는다: 대화 줄에는 도구 이름만 남아서
import { LIBRARY_RID } from '@rw/core'
import { APP_RID, CENTRAL_RID, type Chat, type ChatItem } from './api'
import { OutputCard } from './OutputsPage'
import { outputPicture, useOpenFromChat } from './chatOpen'
import { useOutputActions } from './outputActions'
import { opensOutside } from './outputOpen'
import { handedIn, useOutputs } from './outputsView'

/** 차례의 시각 범위: 답(at)보다 앞의 마지막 내 지시부터, 뒤의 첫 내 지시 전까지 (뒤에 없으면 끝없이) */
export function turnSpan(items: readonly ChatItem[], at: ChatItem): { from: string; to?: string } {
  const i = items.indexOf(at)
  const isTurn = (x: ChatItem) => x.kind === 'user' && !x.queued
  let from = at.at
  for (let j = i - 1; j >= 0; j--) { const x = items[j]!; if (isTurn(x)) { from = x.at; break } }
  const next = items.slice(i + 1).find(isTurn)
  return { from, ...(next && { to: next.at }) }
}

/** 프로젝트가 아닌 대화(앱 고치기 · 중앙 · 지식)는 작업물을 건네지 않는다 */
const projectChat = (rid: string) => rid !== APP_RID && rid !== CENTRAL_RID && rid !== LIBRARY_RID

export function ChatOutputs({ chat, at }: { chat: Chat; at: ChatItem }) {
  const project = projectChat(chat.rid)
  const open = useOpenFromChat()
  const a = useOutputActions(chat.rid)
  const list = useOutputs(chat.rid, project).data?.outputs
  if (!project || !list) return null
  const span = turnSpan(chat.items, at)
  const mine = handedIn(list, chat.id, span.from, span.to)
  if (!mine.length) return null
  return <div className="ac-outputs" data-ui="대화 작업물">{mine.map((o) => <OutputCard key={o.id} rid={chat.rid} o={o} on={false} who={false} pic={`${o.folder}${o.name}`} onPress={(el) => (opensOutside(o) ? void a.open(o) : open?.(outputPicture(chat.rid, o), el))} />)}</div>
}

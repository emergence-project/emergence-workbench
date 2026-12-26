import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ForeignBar } from './AgentForeign'
import { CENTRAL_RID, type Chat } from './api'

const list = vi.hoisted(() => ({ chats: new Array<object>() }))
vi.mock('./AgentChatParts', async (real) => ({ ...(await real<object>()), useChatList: () => ({ data: list }) }))

// 12/27 피드백 「이어가기가 안되는데 왜 기능이 있는거야?」: 다른 컴퓨터의 중앙에도 이어 하기를 보이고, 누른 뒤에야 거절했다
describe('다른 컴퓨터 대화의 입력란 자리', () => {
  const other = { id: 'other', rid: CENTRAL_RID, machine: 'Macmini', archived: true }
  const draw = (rid: string, chats: object[]) => {
    list.chats = chats
    return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ForeignBar chat={{ ...other, rid } as unknown as Chat} /></QueryClientProvider>)
  }
  const mine = { id: 'mine', rid: CENTRAL_RID, archived: false }

  it('이 컴퓨터에 중앙이 있으면 다른 컴퓨터의 중앙에는 이어 하기 대신 까닭과 「지금 중앙으로」를 보인다', () => {
    const html = draw(CENTRAL_RID, [other, mine])
    expect(html).not.toContain('이 컴퓨터에서 이어 하기')
    expect(html).toContain('중앙은 컴퓨터에 하나라')
    expect(html).toContain('data-ui="지금 중앙으로"')
  })
  it('이 컴퓨터에 중앙이 없거나 보관했으면 이어 하기를 보인다', () => {
    for (const chats of [[other], [other, { ...mine, archived: true }]]) expect(draw(CENTRAL_RID, chats)).toContain('data-ui="이 컴퓨터에서 이어 하기"')
  })
  it('프로젝트 대화에는 중앙이 있어도 이어 하기를 보인다', () => {
    expect(draw('p', [mine])).toContain('data-ui="이 컴퓨터에서 이어 하기"')
  })
})

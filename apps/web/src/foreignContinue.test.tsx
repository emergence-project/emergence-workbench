import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ForeignBar } from './AgentForeign'
import { APP_RID, DEBATE_RID, type Chat } from './api'

const here = vi.hoisted((): { app: boolean; projects?: object[] } => ({ app: true }))
vi.mock('./AgentChatParts', async (real) => ({ ...(await real<object>()), useChatList: () => ({ data: { chats: [], app: here.app } }), useProjects: () => here.projects }))

// 12/27 피드백: 이어 올 수 없는 대화에도 단추를 보이고, 누른 뒤에야 거절했다
describe('이어 할 수 없는 다른 컴퓨터의 대화', () => {
  const draw = (rid: string, kind: string, machine = 'Macmini') => renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}><ForeignBar chat={{ id: 'other', rid, scope: { kind }, machine } as unknown as Chat} /></QueryClientProvider>)
  const button = 'data-ui="이 컴퓨터에서 이어 하기"'

  it('이 컴퓨터에 없는 프로젝트면 단추 대신 까닭을 보인다', () => {
    here.projects = [{ id: 'p' }]
    expect(draw('gone', 'project')).toContain('그 프로젝트가 없어 읽기만 합니다')
    expect(draw('gone', 'project')).not.toContain(button)
    expect(draw('p', 'project')).toContain(button)
  })
  it('앱 저장소가 없으면 앱 고치기 대화에 단추 대신 까닭을 보인다', () => {
    here.projects = []
    here.app = false
    expect(draw(APP_RID, 'app')).toContain('앱 저장소가 없어 읽기만 합니다')
    expect(draw(APP_RID, 'app')).not.toContain(button)
    here.app = true
    expect(draw(APP_RID, 'app')).toContain(button)
  })
  it('프로젝트 목록을 아직 못 읽었거나 프로젝트가 아닌 대화면 없다고 하지 않는다', () => {
    here.projects = undefined
    expect(draw('p', 'project')).toContain(button)
    here.projects = []
    expect(draw(DEBATE_RID, 'project')).toContain(button)
  })
  it('이름은 그 대화를 돌린 컴퓨터의 이름이다', () => {
    for (const name of ['Studio-A', '맥북']) expect(draw('gone', 'project', name)).toContain(`${name}에서 돌린 대화`)
  })
})

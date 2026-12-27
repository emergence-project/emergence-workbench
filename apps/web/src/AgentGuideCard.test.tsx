// 지침 제안 카드의 화면 (명세 126, 앱 문서는 12/27): 앱 고치기 대화의 카드는 앱 문서를 말하고 연다. 서버의 거절은 apps/server/src/appDocsProposal.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_RID, type Chat } from './api'
import { answerGuideCard } from './api/agentGuideCard'
import { GuideCard, GuideCardSpot, type GuideCardItem } from './AgentGuideCard'
import { qk } from './queries'

const shown: { choices: { ui: string; run(): void }[] } = { choices: [] }
vi.mock('./api/agentGuideCard', () => ({ answerGuideCard: vi.fn(async () => ({ id: 'c1' })) }))
vi.mock('./AgentAskFrame', async (orig) => {
  const real = await orig<typeof import('./AgentAskFrame')>()
  return { ...real, Choices: (p: Parameters<typeof real.Choices>[0]) => { shown.choices = p.choices as typeof shown.choices; return real.Choices(p) } }
})

const DOC = '.agents/specs/12-split-list.md'
const card = (file: string, more: Partial<GuideCardItem> = {}, locked = false) => ({
  kind: 'guide', at: '2026-12-27T00:00:00', id: 'g1', guide: { file, hash: 'h', locked, why: '숫자로 적습니다', edits: [{ old: '빨리', new: '1초 안에' }], parts: [{ old: '목록이 빨리 열린다.', new: '목록이 1초 안에 열린다.' }] }, ...more,
}) as GuideCardItem
const chat = (rid: string) => ({ id: 'c1', rid, items: [] }) as unknown as Chat
const draw = (rid: string, it: GuideCardItem, client = new QueryClient()) => renderToStaticMarkup(<QueryClientProvider client={client}><GuideCard chat={chat(rid)} it={it} onError={() => {}} dock /></QueryClientProvider>)
/** 「승인」이나 「거절」을 누른 뒤 새로 읽는 것들 */
const reads = async (rid: string, file: string, ui: string) => {
  const client = new QueryClient(), again = vi.spyOn(client, 'invalidateQueries')
  draw(rid, card(file), client)
  shown.choices.find((c) => c.ui === ui)!.run()
  await vi.waitFor(() => expect(client.getQueryData(qk.agentChat('c1'))).toEqual({ id: 'c1' }))
  return again.mock.calls.map(([o]) => o?.queryKey)
}
beforeEach(() => { vi.mocked(answerGuideCard).mockClear() })

describe('지침 제안 카드', () => {
  it('앱 고치기 대화의 카드는 앱 문서를 바꿀지 묻고, 바뀐 줄을 보이고, 그 앱 문서를 연다', () => {
    const html = draw(APP_RID, card(DOC, {}, true))
    for (const x of ['앱 문서를 바꿀까요?', '바뀔 글', '잠긴 글', '숫자로 적습니다', '목록이 빨리 열린다.', '목록이 1초 안에 열린다.', `href="#/docs/doc/${encodeURIComponent(DOC)}"`]) expect(html).toContain(x)
    for (const x of ['지침을 바꿀까요?', '바뀔 지침</', '잠긴 지침']) expect(html).not.toContain(x)
    expect(renderToStaticMarkup(<GuideCardSpot rid={APP_RID} it={card(DOC)} />)).toContain(`앱 문서를 바꿀까요? · ${DOC}`)
  })
  it('프로젝트 대화의 카드는 전처럼 지침을 말하고 그 저장소의 파일을 연다', () => {
    const html = draw('p', card('AGENTS.md'))
    expect(html).toContain('지침을 바꿀까요?'); expect(html).not.toContain('앱 문서'); expect(html).not.toContain('#/docs/')
  })
  it('답한 카드: 앱 문서는 글에서 진행을 보라고 하고, 지침은 넣었다고 한다. 단추는 없다', () => {
    const html = draw(APP_RID, card(DOC, { answer: 'applied' }))
    expect(html).toContain('승인함 · 진행은 글에서 보기'); expect(html).toContain('#/docs/doc/'); expect(html).not.toContain('<button')
    expect(draw('p', card('AGENTS.md', { answer: 'applied' }))).toContain('지침에 넣음')
    expect(draw(APP_RID, card(DOC, { answer: 'stale' }))).toContain('그새 파일이 바뀌어 넣지 않음')
    expect(draw(APP_RID, card(DOC, { answer: 'rejected' }))).toContain('거절함')
  })
  it('승인하면 앱 문서를 새로 읽고, 거절하면 읽지 않는다. 프로젝트 대화는 그 지침을 읽는다', async () => {
    expect(await reads(APP_RID, DOC, '지침 제안 승인')).toEqual([qk.appDocs])
    expect(answerGuideCard).toHaveBeenLastCalledWith('c1', 'g1', 'approve')
    expect(await reads(APP_RID, DOC, '지침 제안 거절')).toEqual([])
    expect(answerGuideCard).toHaveBeenLastCalledWith('c1', 'g1', 'reject')
    expect(await reads('p', 'AGENTS.md', '지침 제안 승인')).toEqual([qk.guide('p', 'AGENTS.md')])
  })
})

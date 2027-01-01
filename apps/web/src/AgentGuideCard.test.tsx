// 지침 제안 카드의 화면 (명세 126, 앱 문서는 12/27): 앱 고치기 대화의 카드는 앱 문서를 말하고 연다. 서버의 거절은 apps/server/src/appDocsProposal.test.ts
import { LIBRARY_RID } from '@rw/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_RID, type Chat } from './api'
import { answerGuideCard } from './api/agentGuideCard'
import { GuideCard, GuideCardSpot, type GuideCardItem } from './AgentGuideCard'
import { askScope } from './AgentAskFrame'
import { guideCardsBefore } from './guideCardCarry'
import { forgetKept, hasKept, keep } from './keptEdit'
import { qk } from './queries'
import { subjectsChanged } from './SubjectPicker'

const shown: { choices: { ui: string; run(): void }[] } = { choices: [] }
vi.mock('./api/agentGuideCard', () => ({ answerGuideCard: vi.fn(async () => ({ id: 'c1' })) }))
vi.mock('./SubjectPicker', () => ({ subjectsChanged: vi.fn() }))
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
    for (const x of ['앱 문서를 바꿀까요?', '<b>12-split-list.md</b>', '.agents/specs/</span>', '잠긴 글', '숫자로 적습니다', '목록이 빨리 열린다.', '목록이 1초 안에 열린다.', `href="#/docs/doc/${encodeURIComponent(DOC)}"`]) expect(html).toContain(x)
    for (const x of ['지침을 바꿀까요?', '바뀔 지침</', '잠긴 지침']) expect(html).not.toContain(x)
    expect(renderToStaticMarkup(<GuideCardSpot rid={APP_RID} it={card(DOC)} />)).toContain(`앱 문서를 바꿀까요? · ${DOC}`)
  })
  it('프로젝트 대화의 카드는 전처럼 지침을 말하고 그 저장소의 파일을 연다', () => {
    const html = draw('p', card('AGENTS.md'))
    expect(html).toContain('지침을 바꿀까요?'); expect(html).not.toContain('앱 문서'); expect(html).not.toContain('#/docs/')
  })
  it('앱 지침의 카드는 그 글의 이름을 보이고, 빠지는 안전 규칙을 「승인」 앞에 보인다 (명세 157)', async () => {
    const it0 = card('app:library')
    const html = draw(LIBRARY_RID, { ...it0, guide: { ...it0.guide, safety: ['**Stop and ask** about'], over: true } })
    for (const x of ['<b>라이브러리 대화 지침</b>', '#/docs/guides/library', '승인하면 내 글이 되어', '전에 저장해 둔 내 글은', '안전 규칙 1줄이', 'Stop and ask about']) expect(html).toContain(x)
    expect(html).not.toContain('app:library')
    expect(html.indexOf('안전 규칙 1줄이')).toBeLessThan(html.indexOf('지침 제안 승인'))
    expect(draw('p', card('app:research'))).not.toContain('안전 규칙')
    expect(await reads('p', 'app:research', '지침 제안 승인')).toEqual([qk.myGuides, qk.agentEnvironments])
  })
  it('라이브러리의 첫 분류는 파일의 글 대신 이름을 단계대로 보인다 (명세 171)', async () => {
    const yaml = 'economy:\n  name: "경제사"\neconomy/trade:\n  name: "무역"\n'
    const guide = { file: 'subjects.yaml', hash: 'h', fresh: 'library' as const, edits: [{ old: '', new: yaml }], parts: [{ old: '', new: yaml.trimEnd() }] }
    const html = draw(LIBRARY_RID, card('subjects.yaml', { guide }))
    for (const x of ['이 분류로 시작할까요?', '<b>라이브러리 분류</b>', '새 파일', '>경제사<', '>  무역<']) expect(html).toContain(x)
    expect(html).not.toContain('name:')
    expect(draw(LIBRARY_RID, card('subjects.yaml', { guide, answer: 'applied' }))).toContain('href="#/library"')
    expect(draw(LIBRARY_RID, card('README.md'))).toContain('개념노트 규칙을 바꿀까요?')
    expect(await reads(LIBRARY_RID, 'subjects.yaml', '지침 제안 승인')).toEqual([qk.library])
    expect(subjectsChanged).toHaveBeenCalledOnce()
  })
  it('답한 카드: 앱 문서는 글에서 진행을 보라고 하고, 지침은 넣었다고 한다. 단추는 없다', () => {
    const html = draw(APP_RID, card(DOC, { answer: 'applied' }))
    expect(html).toContain('승인함 · 진행은 글에서 보기'); expect(html).toContain('#/docs/doc/'); expect(html).not.toContain('<button')
    expect(draw('p', card('AGENTS.md', { answer: 'applied' }))).toContain('지침에 넣음')
    expect(draw(APP_RID, card(DOC, { answer: 'stale' }))).toContain('그새 파일이 바뀌어 넣지 않음')
    expect(draw(APP_RID, card(DOC, { answer: 'rejected' }))).toContain('거절함')
    expect(draw(APP_RID, card(DOC, { answer: 'withdrawn' }))).toContain('새 카드로 바뀜')
  })
  it('새 카드가 대신하면 옛 카드에서 고치던 글과 의견을 이어받는다 (피드백 12/29 17:35)', () => {
    const at = (id: string, news: string[], answer?: GuideCardItem['answer'], file = DOC): GuideCardItem => ({ ...card(file, { id, ...(answer && { answer }) }), guide: { file, hash: id, edits: [], parts: news.map((x) => ({ old: '', new: x })) } })
    const old = at('g1', ['가', '나'], 'withdrawn'), next = at('g2', ['새 줄', '가', '나 바뀜'])
    keep(askScope('c1', 'g1'), 'texts', null, ['가 고침', '나 고침'])
    keep(askScope('c1', 'g1'), 'opinion', '', '왜요?')
    const show = (it0: GuideCardItem, items: GuideCardItem[]) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><GuideCard chat={chat(APP_RID)} it={it0} before={guideCardsBefore(items, it0)} onError={() => {}} dock /></QueryClientProvider>)
    const html = show(next, [old, next])
    // 제안이 그대로인 줄은 입력란에, 달라진 줄에서 고치던 글은 의견 칸에
    for (const x of ['>새 줄</textarea>', '>가 고침</textarea>', '>나 바뀜</textarea>', '왜요?', '앞 카드에서 고치던 글:\n나 고침']) expect(html).toContain(x)
    expect(hasKept(askScope('c1', 'g1'))).toBe(false)
    // 다시 그려도 한 번만 옮긴다
    expect(show(next, [old, next])).toBe(html)
    forgetKept(askScope('c1', 'g2'))
    // 답한 카드 너머와 다른 글의 카드에서는 이어받지 않는다
    const last = at('g5', ['가'])
    expect(guideCardsBefore([old, at('g3', ['가'], 'rejected'), at('g4', ['가'], 'withdrawn', 'AGENTS.md'), at('g6', ['가'], 'withdrawn'), last], last).map((x) => x.id)).toEqual(['g6'])
  })
  it('승인하면 앱 문서를 새로 읽고, 거절하면 읽지 않는다. 프로젝트 대화는 그 지침을 읽는다', async () => {
    expect(await reads(APP_RID, DOC, '지침 제안 승인')).toEqual([qk.appDocs])
    expect(answerGuideCard).toHaveBeenLastCalledWith('c1', 'g1', 'approve', {})
    expect(await reads(APP_RID, DOC, '지침 제안 거절')).toEqual([])
    expect(answerGuideCard).toHaveBeenLastCalledWith('c1', 'g1', 'reject', {})
    expect(await reads('p', 'AGENTS.md', '지침 제안 승인')).toEqual([qk.guide('p', 'AGENTS.md')])
  })

  const NEW = 'workbench/decisions/2026-12-28-figure-format.md'
  const fresh = (more: Partial<GuideCardItem> = {}) => card(NEW, { guide: { file: NEW, hash: 'h', fresh: 'decision', edits: [{ old: '', new: '# 그림은 PDF로' }], parts: [{ old: '', new: '# 그림은 PDF로' }], replaces: { file: 'workbench/decisions/2026-01-02-png.md', title: '그림은 PNG로', hash: 'o' } }, ...more })
  it('새 결정: 파일은 아직 없어 링크가 아니고, 대체될 옛 결정을 보인다. 만든 뒤에는 연다 (12/28)', () => {
    const html = draw('p', fresh())
    for (const x of ['새 결정을 남길까요?', '새 파일', '<b>2026-12-28-figure-format.md</b>', '그림은 PNG로', '# 그림은 PDF로']) expect(html).toContain(x)
    expect(html).not.toContain(encodeURIComponent(NEW)); expect(html).not.toContain('−')
    expect(draw('p', fresh({ answer: 'stale' }))).not.toContain(encodeURIComponent(NEW))
    const done = draw('p', fresh({ answer: 'applied', texts: ['# 고침'] }))
    expect(done).toContain('고쳐서 결정을 남김'); expect(done).toContain(encodeURIComponent(NEW))
    expect(draw('p', fresh({ answer: 'said', note: '왜?' }))).toContain('의견을 보냄')
  })
  it('단추: 처음에는 수정 · 의견 쓰기 · 거절 · 승인이고, 글 상자에 이름이나 되돌리기가 없다 (12/28)', () => {
    const html = draw('p', fresh())
    expect(shown.choices.map((c) => c.ui)).toEqual(['지침 제안 승인', '지침 제안 거절', '제안한 글 수정', '의견 쓰기'])
    for (const x of ['들어갈 글', '고치는 중', '처음 글로', '<textarea']) expect(html).not.toContain(x)
  })
})

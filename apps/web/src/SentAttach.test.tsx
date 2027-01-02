// 보낸 지시의 첨부를 누르기 (27/1/1 피드백): 피드백의 그림 창에서 단 댓글의 칩도 눌리고, 고른 영역을 크게 본 뒤 처음 그림들로 돌아간다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { feedbackPictureOf } from './api'
import { SentAttach, SentImage } from './appFiles'
import { backTo } from './PictureChat'
import { RepoPathContext } from './repoPaths'

const ref = 'pictures/2027-01-01-1119-mockup-a.png'
/** 피드백을 맡은 대화에 보낸 뒤 서버가 적어 둔 경로: 그 대화가 읽는 사본 (agentChatsFeedback.test.ts가 이 꼴을 지킨다) */
const copied = '/tmp/rw/68690d0880/dc61f31bcdbe626c/2027-01-01-1119-mockup-a.png'
const show = (rid: string, crop?: string, at = ref) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <RepoPathContext.Provider value={{ rid }}><SentAttach chat="c1" a={{ kind: 'file', ref: at, label: 'a ①', ...(crop && { crop }) }} /></RepoPathContext.Provider>
  </QueryClientProvider>)

describe('보낸 지시의 첨부', () => {
  it('피드백 그림의 칩은 앱 수정 대화에서 눌리는 단추다. 연구 대화에서는 저장소의 파일이라 그대로 둔다', () => {
    expect(show('_app:c1')).toMatch(/^<button[^>]*memo-path/)
    expect(show('_app:c1', undefined, copied)).toMatch(/^<button[^>]*memo-path/)
    expect(show('demo')).not.toContain('<button')
  })
  it('고른 영역의 그림이 있으면 그 그림도 누른다', () => {
    expect(show('_app:c1', 'upload:0123456789abcdef/crop.jpg').match(/<button/g)).toHaveLength(2)
  })
  it('붙인 그림은 파일이 남아 있으면 누르는 그림과 이름으로, 없으면 이름만 보인다 (명세 186 PR 5)', () => {
    const html = (pic?: string, name?: string) => renderToStaticMarkup(<SentImage chat="c1" pic={pic} name={name} n={2} />)
    const kept = html('upload:0123456789abcdef/picture.png', '격자.png')
    expect(kept).toContain('src="/api/agent-chats/files/crop?ref=upload%3A0123456789abcdef%2Fpicture.png&amp;chat=c1"')
    expect(kept).toContain('data-ui="붙인 그림"')
    expect(kept).toContain('그림 · 격자.png')
    expect(html(undefined, '격자.png')).not.toContain('<button')
    expect(html()).toContain('그림 · 2')
  })
  it('날짜와 시각으로 시작하는 그림만 피드백의 그림이다', () => {
    for (const p of [ref, copied, `/home/u/feedback/${ref}`]) expect(feedbackPictureOf(p), p).toBe(ref)
    for (const p of ['pictures/logo.png', 'docs/pictures/2027-01-01-1119-a.png', 'pictures/2027-01-01-1119-a.html', 'pictures/2027-01-01-1119/../a.png', '/work/docs/2027-01-01-1119-a.png', '/tmp/dc61f31bcdbe626c/a.png']) expect(feedbackPictureOf(p), p).toBeUndefined()
  })
})

describe('창 안에서 그림 바꾸기', () => {
  const pic = (src: string) => ({ src, label: src, alt: src }), first = [pic('a'), { ...pic('b'), html: 'b.html' }]
  it('처음 연 그림이면 그 그림들로 돌아가고, 아니면 연 것만 보인다', () => {
    expect(backTo(first, [pic('b')], 0)).toEqual({ pictures: first, start: 1 })
    expect(backTo(first, [pic('crop')], 0)).toEqual({ pictures: [pic('crop')], start: 0 })
    expect(backTo(first, [pic('b'), pic('c')], 1)).toEqual({ pictures: [pic('b'), pic('c')], start: 1 })
  })
})

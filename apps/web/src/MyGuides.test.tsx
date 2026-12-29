// 앱 지침을 내 글로 바꾸는 줄 (명세 157): 늘 보이는 것은 「내 글」과 「수정」뿐이고, 되돌리기는 ⋯ 안이다. 띠는 내 글을 쓰는 글만 본다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { MyGuideView } from '@rw/core/contract/settings'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DefaultsPane, Editor, MyGuideBanner, MyGuideIntro, MyGuideRow, MyGuidesMenu, plainTags } from './MyGuides'

const g = (mine: Partial<NonNullable<MyGuideView['mine']>> | null, id: MyGuideView['id'] = 'library'): MyGuideView => ({
  id, source: 'x.md', app: '# A\n\n- APP', appHash: '0'.repeat(16), file: '~/x', hash: 'h',
  mine: mine && { use: 'mine', using: 'mine', problem: null, changed: false, body: 'MINE', updated: '2026-12-29', unpublished: false, ...mine },
})
const say = () => undefined
const draw = (el: React.ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>)

describe('앱 지침을 내 글로', () => {
  it('바꾸지 않은 글에는 수정만, 바꾼 글에는 「내 글」과 ⋯가 더 있다. 되돌리기는 줄에 보이지 않는다', () => {
    const plain = draw(<MyGuideRow g={g(null)} onSaved={say} />), mine = draw(<MyGuideRow g={g({})} onSaved={say} />)
    expect(plain).toContain('data-ui="지침 수정"'); expect(plain).not.toContain('글 메뉴'); expect(plain).not.toContain('>내 글<')
    expect(mine).toContain('글 메뉴'); expect(mine).toContain('>내 글<'); expect(mine).not.toContain('되돌리기')
  })
  it('프로젝트와 라이브러리의 글은 이름이 다르다', () => {
    expect(draw(<MyGuideRow g={g(null, 'research')} onSaved={say} />)).toContain('프로젝트 대화 지침')
    expect(draw(<MyGuideRow g={g(null)} onSaved={say} />)).toContain('라이브러리 대화 지침')
  })
  it('띠는 내 글을 쓰고 기본 설정이 바뀐 글에만 나온다', () => {
    expect(draw(<MyGuideBanner guides={[g(null), g({}), g({ use: 'app', using: 'app', changed: true })]} onSaved={say} />)).toBe('')
    expect(draw(<MyGuideBanner guides={[g({ changed: true })]} onSaved={say} />)).toContain('라이브러리 대화 지침')
  })
  it('기본 지침은 글을 바꾸기 전에도 바로 볼 수 있다', () => {
    expect(draw(<MyGuideIntro guides={[g(null)]} />)).toContain('data-ui="기본 설정 보기"')
    expect(draw(<MyGuideIntro guides={[]} />)).toBe('')
    // 오른쪽 칸은 내 글이 아니라 앱의 글을 보인다
    const side = draw(<DefaultsPane guides={[g({})]} onDrag={say} onClose={() => undefined} />)
    expect(side).toContain('기본 설정 · 라이브러리 대화 지침'); expect(side).toContain('APP'); expect(side).not.toContain('MINE')
    // 새 모양을 만들지 않고 앱의 분할 보기(탭 · 경계선 · 두 패널 단추)를 쓴다
    for (const part of ['ws-divider', 'ws-tab on', '두 칸 켜고 끄기']) expect(side).toContain(part)
  })
  it('모두 되돌리기는 내 글이 있을 때만 있다', () => {
    expect(draw(<MyGuidesMenu guides={[g(null), g({ use: 'app', using: 'app' })]} onSaved={say} />)).toBe('')
    expect(draw(<MyGuidesMenu guides={[g({})]} onSaved={say} />)).toContain('내 글 전체 메뉴')
  })
  it('내 글을 읽지 못하면 까닭을 적는다', () => {
    expect(draw(<MyGuideRow g={g({ using: 'app', problem: 'unreadable' })} onSaved={say} />)).toContain('내 글의 문제')
  })
  it('「수정」은 되돌린 뒤에도 남겨 둔 내 글에서 시작한다: 앱의 글로 시작해 저장하면 남겨 둔 글을 말없이 덮는다', () => {
    const edit = (x: MyGuideView) => /<textarea[^>]*>([\s\S]*?)<\/textarea>/.exec(draw(<Editor g={x} onSaved={say} onClose={() => undefined} />))?.[1]?.trim()
    expect(edit(g({ use: 'app', using: 'app' }))).toBe('MINE')
    expect(edit(g({}))).toBe('MINE')
    // 남긴 글이 없으면 앱의 글이다
    for (const none of [g(null), g({ using: 'app', problem: 'empty', body: '' })]) expect(edit(none)).toBe('# A\n\n- APP')
  })
  it('꺾쇠 이름은 글자로 남긴다', () => expect(plainTags('사용자는 <대상>을 a < b')).toBe('사용자는 &lt;대상>을 a < b'))
})

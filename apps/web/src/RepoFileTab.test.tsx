// 파일 미리 보기의 마크다운 그림 (12/15 피드백 21:41): 주소는 그 글의 폴더를 기준으로, 저장소 파일 길(file/raw)로만
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RepoFileBody } from './RepoFileTab'

const draw = (text: string) => renderToStaticMarkup(<RepoFileBody rid="r1" data={{ asked: 'docs/report/note.md', path: 'docs/report/note.md', status: 'here', kind: 'markdown', text }} />)
const raw = (path: string) => `src="/api/researches/r1/file/raw?path=${encodeURIComponent(path)}"`

describe('파일 미리 보기의 웹 쪽', () => {
  const page = (status: 'here' | 'deleted') => renderToStaticMarkup(<RepoFileBody rid="r1" data={{ asked: 'a/b.html', path: 'a/b.html', status, kind: 'html' }} />)
  it('가둔 주소를 allow-scripts 하나만 푼 틀로 연다. 지운 파일은 안내만', () => {
    expect(page('here')).toContain('src="/api/researches/r1/file/raw?view=frame&amp;path=a%2Fb.html" sandbox="allow-scripts"')
    expect(page('here')).not.toContain('앱에서 보이지 않습니다')
    expect(page('deleted')).not.toContain('<iframe')
  })
})

describe('파일 미리 보기의 그림', () => {
  it('상대 경로 그림과 ![[그림]]을 그 글의 폴더에서 찾는다', () => {
    expect(draw('![a](figs/a.png)')).toContain(raw('docs/report/figs/a.png'))
    expect(draw('글 ![a](../b.png) 글')).toContain(raw('docs/b.png'))
    expect(draw('![[figs/a.png|200]]')).toContain(raw('docs/report/figs/a.png'))
  })
  it('저장소 밖을 가리키는 그림은 주소 없이 이름만, 웹 그림은 그대로', () => {
    for (const text of ['![a](../../../x.png)', '![[../../../x.png]]']) {
      expect(draw(text)).not.toContain('<img')
      expect(draw(text)).toContain('../../../x.png')
    }
    expect(draw('![a](https://example.com/a.png)')).toContain('src="https://example.com/a.png"')
  })
})

// 수정 검토의 바뀐 문단이 그 노트의 그림을 그 자리에서 보인다 (12/26 피드백 「왜 그림이 바로바로 안보이는 버그가 있지?」)
import { describe, expect, it } from 'vitest'
import type { EditTarget } from './api'
import { editAsset, editRender } from './editRender'
import { renderNote } from './noteRender'
import { renderObsidian } from './ObsidianMarkdown'

const note: EditTarget = { kind: 'note', rid: 'p', file: 'workbench/notes/a/note.md' }
const at = (name: string) => `/api/researches/p/manuscript/asset?file=${encodeURIComponent('workbench/notes/a/note.md')}&amp;name=${encodeURIComponent(name)}`

describe('바뀐 문단의 그림', () => {
  it('노트 옆의 그림을 그 노트의 주소로 그리고 설명을 아래에 단다', () => {
    const html = renderObsidian('![사슬 그림](figures/a%20b.png)', editRender(note, {}))
    expect(html).toContain(`src="${at('figures/a b.png')}"`)
    expect(html).toContain('<figcaption>사슬 그림</figcaption>')
  })
  it('개념노트의 그림은 라이브러리의 주소로', () => {
    expect(renderObsidian('글 ![x](a.png)', editRender({ kind: 'concept', id: 'c' }, {}))).toContain('src="/api/concepts/asset?name=a.png"')
  })
  it('웹 주소의 그림은 그대로 둔다', () => {
    expect(renderObsidian('![x](https://example.com/a.png)', editRender(note, {}))).toContain('src="https://example.com/a.png"')
  })
  it('PDF 그림은 깨진 그림 대신 파일 이름으로', () => {
    const html = renderObsidian('![x](a.pdf)', editRender(note, {}))
    expect(html).toContain('<span class="md-fig-missing">a.pdf</span>')
    expect(html).not.toContain('<img')
  })
  it('제안 카드도 같은 주소로 그린다', () => {
    expect(renderNote('![설명](a.png)', {}, editAsset(note))).toContain(`src="${at('a.png')}"`)
    expect(renderNote('![설명](a.pdf)', {}, editAsset(note))).toContain('<span class="md-fig-missing">a.pdf</span>')
  })
})

import { describe, expect, it } from 'vitest'
import type { OutputRow } from './api'
import { filePicture, opensInTab, outputPicture, picturesNear } from './chatOpen'

const plot = { id: 'plot', folder: 'workbench/outputs/plot/', name: 'plot.svg' } as OutputRow
/** 대화 줄 하나: 안의 카드 · 링크가 data-pic을 단다 */
const row = (...pics: { pic: string; picRid?: string; picGone?: string }[]) => {
  const li = { querySelectorAll: () => pics.map((dataset) => ({ dataset })) }
  return { closest: () => li } as unknown as HTMLElement
}

describe('대화에서 여는 규칙 (명세 124)', () => {
  it('그 프로젝트의 사이드바만 가운데 탭, 에이전트 화면 · 다른 프로젝트 · 프로젝트 밖 · 폰은 크게 보기', () => {
    expect(opensInTab('a', 'a', false)).toBe(true)
    expect(opensInTab('a', null, false)).toBe(false)
    expect(opensInTab('a', 'b', false)).toBe(false)
    expect(opensInTab('a', 'a', true)).toBe(false)
    expect(opensInTab(undefined, null, false)).toBe(false)
  })

  it('그림과 PDF는 그림으로, 글 · 표와 지운 파일은 파일 본문으로', () => {
    expect(filePicture('a', 'x/p.PNG')).not.toHaveProperty('file')
    expect(filePicture('a', 'x/p.pdf')).toMatchObject({ pdf: true })
    expect(filePicture('a', 'x/n.md')).toMatchObject({ file: true, alt: 'n.md', path: 'x/n.md' })
    expect(filePicture('a', 'x/p.png', true)).toMatchObject({ file: true })
  })

  it('같은 답의 것을 차례대로 모으고, 같은 작업물의 카드 · 경로 · 링크는 하나로 센다', () => {
    const el = row({ pic: 'x/n.md', picRid: 'a' }, { pic: 'workbench/outputs/plot/plot.svg', picRid: 'a' }, { pic: 'workbench/outputs/plot/plot.svg', picRid: 'a' }, { pic: 'mockups/m.png' })
    const near = picturesNear(el, outputPicture('a', plot), (rid) => (rid === 'a' ? [plot] : undefined))
    expect(near.pictures.map((p) => p.src)).toEqual([filePicture('a', 'x/n.md').src, 'output:a/plot'])
    expect(near.start).toBe(1)
    expect(picturesNear(el, filePicture('a', plot.folder + plot.name), () => [plot]).start).toBe(1)
  })

  it('줄에 표시가 없어도 누른 것은 연다', () => {
    expect(picturesNear(row(), filePicture('a', 'x/n.md'), () => undefined)).toMatchObject({ start: 0, pictures: [{ path: 'x/n.md' }] })
  })
})

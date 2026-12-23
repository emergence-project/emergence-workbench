import { beforeEach, describe, expect, it, vi } from 'vitest'
import { filePicture } from './chatOpen'

const go = vi.hoisted(() => vi.fn())
vi.mock('./router', async (orig) => ({ ...(await orig<typeof import('./router')>()), go }))

const { openRef } = await import('./RefsField')

describe('참고 자료 칩의 「열기」', () => {
  beforeEach(() => go.mockClear())
  const el = {} as HTMLElement
  it('대화 안에서는 노트 · 파일을 대화를 옆에 둔 채 연다 (글 속 경로와 같은 길)', () => {
    const open = vi.fn()
    for (const path of ['scripts/five_color.py', 'workbench/notes/five/note.md']) {
      openRef(path, 'r', { open, el })
      expect(open).toHaveBeenLastCalledWith(filePicture('r', path), el)
    }
    expect(go).not.toHaveBeenCalled()
  })
  it('대화 밖에서는 파일 탭으로 연다', () => {
    openRef('scripts/five_color.py', 'r')
    expect(go).toHaveBeenCalledWith({ page: 'file', rid: 'r', path: 'scripts/five_color.py' })
  })
  it('문헌은 대화 안에서도 문헌 화면으로 가고, 아는 꼴이 아닌 글은 아무것도 열지 않는다', () => {
    const open = vi.fn()
    openRef('[@heawood1890]', 'r', { open, el })
    expect(go).toHaveBeenCalledWith({ page: 'shelf', open: 'heawood1890' })
    openRef('어제 회의', 'r', { open, el })
    expect(open).not.toHaveBeenCalled()
    expect(go).toHaveBeenCalledTimes(1)
  })
})

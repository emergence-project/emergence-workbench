import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AutosaveGroup } from './autosave'
import { leaveEdits, PictureGallery } from './PictureGallery'
import { ringOf } from './GalleryPicker'
import type { PillComment } from './parts/PillBar'

const pic = (name: string) => ({ src: `/p/${name}.png`, label: name, alt: `${name} 그림` })

describe('저장하지 않은 수정을 두고 떠나기 (12/27)', () => {
  const editor = (answer: boolean) => { const g = new AutosaveGroup(); let pending = true; g.register({ get pending() { return pending }, flush: async () => { if (answer) pending = false; return answer } }); return g }
  it('수정이 없으면 바로, 버리기로 답하면 답한 뒤에, 취소하면 떠나지 않는다', async () => {
    const go = vi.fn()
    leaveEdits(new AutosaveGroup(), go)
    expect(go).toHaveBeenCalledTimes(1)
    const discard = editor(true)
    leaveEdits(discard, go)
    expect(go).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(go).toHaveBeenCalledTimes(2))
    const stay = editor(false)
    leaveEdits(stay, go)
    await stay.prepareClose()
    expect(go).toHaveBeenCalledTimes(2)
  })
})

describe('그림 크게 보기', () => {
  // 그림 수가 줄면(시안을 뺌 · 처리가 바뀜) 보던 자리가 목록 밖이 된다: 전에는 아무것도 그리지 않아 창이 사라진 채 열려 있었다 (← → · Esc만 먹음)
  it('보던 자리가 그림 수를 넘으면 마지막 그림을 보인다', () => {
    const html = renderToStaticMarkup(<PictureGallery pictures={[pic('가'), pic('나')]} start={5} onClose={() => {}} />)
    expect(html).toContain('/p/나.png')
    expect(html).toContain('2/2')
  })
  it('자리 안이면 그 그림을 그대로 보인다', () => {
    const html = renderToStaticMarkup(<PictureGallery pictures={[pic('가'), pic('나')]} start={0} onClose={() => {}} />)
    expect(html).toContain('/p/가.png')
    expect(html).toContain('1/2')
  })
  it('대화 칸이 있으면 위 줄이 둘: 판단 단추는 그림 쪽, 접기 · 닫기는 대화 쪽 (12/23)', () => {
    const html = renderToStaticMarkup(<PictureGallery pictures={[pic('가')]} start={0} onClose={() => {}} tools={() => <i>판단</i>} foot={() => <p>글</p>} fold={{ count: 1 }} />)
    const [picture, talk] = html.split('gallery-head-side')
    expect(picture).toContain('판단')
    expect(picture).not.toContain('gallery-fold')
    expect(talk).toContain('대화')
    expect(talk).toContain('gallery-fold')
    expect(html.match(/aria-label="닫기"/g)).toHaveLength(1)
    expect(renderToStaticMarkup(<PictureGallery pictures={[pic('가')]} start={0} onClose={() => {}} />)).not.toContain('gallery-head-side')
  })
  it('시안이 있으면 탭 대신 제목과 몇 번째인지. 앞 판은 세지 않고, 넘길 때도 건너뛴다 (1/1)', () => {
    const mock = (name: string, old?: true) => ({ ...pic(name), pick: { title: `안 ${name}`, file: name, ...(old && { old }) } })
    const pictures = [{ ...pic('후'), tab: '후' }, mock('가'), mock('가옛', true), mock('나')]
    const html = renderToStaticMarkup(<PictureGallery pictures={pictures} start={1} onClose={() => {}} />)
    expect(html).toContain('안 가')
    expect(html).toContain('2/3')
    expect(html).not.toContain('gallery-tabs')
    expect(ringOf(pictures, 1)).toEqual([0, 1, 3])
    expect(ringOf(pictures, 2)).toEqual([2])
    // 전 · 후만이면 버튼 묶음 그대로
    expect(renderToStaticMarkup(<PictureGallery pictures={[{ ...pic('전'), tab: '전' }, { ...pic('후'), tab: '후' }]} start={0} onClose={() => {}} />)).toContain('gallery-tabs')
  })
  it('막대: 확대/축소는 늘, 댓글은 받는 곳이 있을 때만 (노트 그림 · 앱 문제 보고 · 지난 처리에는 없다)', () => {
    const show = (comment?: PillComment) => renderToStaticMarkup(<PictureGallery pictures={[pic('가')]} start={0} onClose={() => {}} comment={comment} />)
    expect(show()).toContain('data-ui="확대"')
    expect(show()).not.toContain('data-ui="댓글"')
    expect(show({ on: false, count: 0, tip: '', onToggle: () => {} })).toContain('data-ui="댓글"')
  })
})

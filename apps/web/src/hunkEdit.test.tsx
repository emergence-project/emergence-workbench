import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { diffBlocks, splitBlocks, withContext, withSections } from '../../server/src/agentEditsDiff'
import type { EditTarget } from './api'
import { draftAt, dropHunkDraft, hunkKeys, leftDrafts, settleHunkDrafts, useHunkDraft, useOpenEdits, writeHunkDraft } from './hunkEdit'
import { LeftDrafts } from './LeftDrafts'
import { anyUnsent } from './unsent'

const target: EditTarget = { kind: 'note', rid: 'p', file: 'workbench/notes/n/note.md' }
/** 서버가 만드는 변경사항 그대로: 기준판과 지금 글에서 */
const review = (base: string, cur: string, key = 'note:p:n') => {
  const a = splitBlocks(base), b = splitBlocks(cur)
  return { key, title: 'N', target, hunks: withContext(withSections(diffBlocks(a, b), a, b), b) }
}
const all = () => true
/** 새 목록에서 글마다 붙은 글과, 남은 글 */
const state = (rv: ReturnType<typeof review>) => {
  settleHunkDrafts(rv.key, rv.hunks)
  return { on: rv.hunks.map((h) => draftAt(rv, h, 'edit')?.text ?? null), left: leftDrafts(all, [rv.key]).map((d) => d.text) }
}

beforeEach(() => { for (const d of leftDrafts(all, [])) dropHunkDraft(d.id) })

describe('수정 검토에서 적던 글', () => {
  const three = '앞\n\n하나\n\n둘\n\n셋\n\n뒤\n'
  it('잇단 새 문단 셋에서 둘째에 적고 첫째를 승인해도 글은 둘째에 있다', () => {
    const rv = review('앞\n\n뒤\n', three)
    writeHunkDraft(rv, rv.hunks[1]!, 'edit', '둘을 고침')
    expect(state(review('앞\n\n하나\n\n뒤\n', three))).toEqual({ on: ['둘을 고침', null], left: [] })
    // 셋째까지 승인해도 그대로
    expect(state(review('앞\n\n하나\n\n셋\n\n뒤\n', three))).toEqual({ on: ['둘을 고침'], left: [] })
  })
  it('전 글이 같은 두 문단: 첫째를 승인하면 둘째의 글은 둘째에, 첫째의 글은 남은 글로', () => {
    const cur = '가\n\n고침 1\n\n나\n\n고침 2\n', rv = review('가\n\n같음\n\n나\n\n같음\n', cur)
    writeHunkDraft(rv, rv.hunks[0]!, 'edit', '첫째에 적음')
    writeHunkDraft(rv, rv.hunks[1]!, 'edit', '둘째에 적음')
    expect(state(review('가\n\n고침 1\n\n나\n\n같음\n', cur))).toEqual({ on: ['둘째에 적음'], left: ['첫째에 적음'] })
  })
  it('전 · 후가 똑같은 두 문단은 수가 바뀌면 붙이지 않고, 뒤에 수가 돌아와도 다시 붙지 않는다', () => {
    const cur = '가\n\n고침\n\n나\n\n고침\n', base = '가\n\n같음\n\n나\n\n같음\n', rv = review(base, cur)
    writeHunkDraft(rv, rv.hunks[1]!, 'edit', '둘째에 적음')
    expect(state(review(base, cur))).toEqual({ on: [null, '둘째에 적음'], left: [] })
    expect(state(review('가\n\n고침\n\n나\n\n같음\n', cur))).toEqual({ on: [null], left: ['둘째에 적음'] })
    expect(state(review(base, cur))).toEqual({ on: [null, null], left: ['둘째에 적음'] })
  })
  it('적는 사이 에이전트가 다시 바꾸면 전 글이 하나뿐인 문단은 잇고(moved), 새 문단은 남은 글로 둔다', () => {
    const rv = review('가\n\n나\n', '가 고침\n\n나\n\n새 글\n')
    writeHunkDraft(rv, rv.hunks[0]!, 'edit', '가에 적음')
    writeHunkDraft(rv, rv.hunks[1]!, 'edit', '새 글에 적음')
    const next = review('가\n\n나\n', '가 또 고침\n\n나\n\n다른 새 글\n')
    expect(state(next)).toEqual({ on: ['가에 적음', null], left: ['새 글에 적음'] })
    const Show = () => <p>{String(useHunkDraft(next, next.hunks[0]!, 'edit').moved)}</p>
    expect(renderToStaticMarkup(<Show />)).toBe('<p>true</p>')
    // 본문에서 고치기(12/27): 「수정」이 열린 제안과, 그 문단이 바뀌었는지
    const Open = () => <p>{JSON.stringify([...useOpenEdits(next.hunks.map((h) => ({ id: h.id, at: { rv: next, h } })))])}</p>
    expect(renderToStaticMarkup(<Open />)).toBe(`<p>${JSON.stringify([[next.hunks[0]!.id, true]]).replaceAll('"', '&quot;')}</p>`)
  })
  it('저장한 뒤 목록이 먼저 바뀌어도 그 글을 지운다', () => {
    const rv = review('가\n\n나\n', '가 고침\n\n나\n')
    writeHunkDraft(rv, rv.hunks[0]!, 'edit', '적음')
    let close = () => {}
    const Row = () => { close = useHunkDraft(rv, rv.hunks[0]!, 'edit').close; return null }
    renderToStaticMarkup(<Row />)
    settleHunkDrafts(rv.key, [])
    close()
    expect(leftDrafts(all, [])).toEqual([])
    expect(anyUnsent()).toBe(false)
  })
  it('다른 길로 검토가 끝난 노트의 글은 화면에 보이고, 버리면 새로 고침을 더 미루지 않는다. 열기만 한 수정은 세지 않는다', () => {
    const rv = review('가\n\n나\n', '가 고침\n\n나 고침\n')
    writeHunkDraft(rv, rv.hunks[0]!, 'edit', rv.hunks[0]!.current)
    expect(anyUnsent()).toBe(false)
    writeHunkDraft(rv, rv.hunks[1]!, 'ask', '왜요?')
    expect(anyUnsent()).toBe(true)
    expect(renderToStaticMarkup(<LeftDrafts match={all} open={[rv.key]} />)).toBe('')
    const html = renderToStaticMarkup(<LeftDrafts match={all} open={[]} />)
    expect(html).toContain('적던 글이 남아 있습니다')
    expect(html).toContain('왜요?')
    dropHunkDraft(leftDrafts(all, [])[0]!.id)
    expect(anyUnsent()).toBe(false)
  })
  it('줄의 이름은 겹치지 않는다', () => {
    const rv = review('가\n\n같음\n\n나\n\n같음\n', '가\n\n고침\n\n나\n\n고침\n')
    expect(new Set(hunkKeys(rv.hunks)).size).toBe(2)
  })
})

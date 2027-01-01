import { describe, expect, it } from 'vitest'
import { appAddressOf } from './note-links.js'
import { studyNote, studyOfPlace, studyOutput, studyOutputUrl, studyPlaceOf } from './study.js'

describe('장에 이은 작업물의 주소 (명세 181 PR 3)', () => {
  it('만든 주소에서 프로젝트와 작업물을 되찾는다', () => {
    for (const [rid, id] of [['planar', '2026-11-28-graphs'], ['한글 이름', '2026-12-01-그림 하나']] as const) expect(studyOutput(studyOutputUrl(rid, id))).toEqual({ rid, id })
  })
  it('공부 주제가 가진 작업물은 공부 안의 주소다 (2027-01-01)', () => {
    const rid = studyPlaceOf('graph-theory'), url = studyOutputUrl(rid, '2026-12-20-그림 하나')
    expect(url.startsWith('#/library/study/graph-theory/file/')).toBe(true)
    expect(studyOutput(url)).toEqual({ rid, id: '2026-12-20-그림 하나' })
    expect(studyOfPlace(rid)).toBe('graph-theory')
    for (const other of ['planar', '_library', '_study:']) expect(studyOfPlace(other)).toBeUndefined()
  })
  it('다른 주소와 깨진 주소는 작업물이 아니다', () => {
    for (const url of [undefined, '', 'https://example.org/', 'https://example.org/#/r/a/outputs/b', '#/r/a/outputs', '#/r/a/notes/b', '#/r/a/outputs/b/c', '#/r/a/outputs/%E0%A4%A']) expect(studyOutput(url)).toBeNull()
  })
})

describe('읽을 것에 더한 노트의 주소 (명세 175 PR 3)', () => {
  it('만든 주소에서 개념노트와 프로젝트의 노트를 되찾는다', () => {
    for (const at of [{ kind: 'concept', id: 'concepts/Kempe chain (1)' }, { kind: 'note', rid: 'planar', file: 'workbench/notes/증명 메모/note.md' }] as const) expect(studyNote(appAddressOf(at))).toEqual(at)
  })
  it('작업물 · 작업 · 웹 주소는 노트가 아니다', () => {
    for (const url of [undefined, '', studyOutputUrl('planar', 'x'), '#/r/planar/k/t1', '#/library/study/book', 'https://example.org/#/library/t/a']) expect(studyNote(url)).toBeNull()
  })
})

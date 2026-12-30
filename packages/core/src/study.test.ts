import { describe, expect, it } from 'vitest'
import { studyOutput, studyOutputUrl } from './study.js'

describe('장에 이은 작업물의 주소 (명세 181 PR 3)', () => {
  it('만든 주소에서 프로젝트와 작업물을 되찾는다', () => {
    for (const [rid, id] of [['planar', '2026-11-28-graphs'], ['한글 이름', '2026-12-01-그림 하나']] as const) expect(studyOutput(studyOutputUrl(rid, id))).toEqual({ rid, id })
  })
  it('다른 주소와 깨진 주소는 작업물이 아니다', () => {
    for (const url of [undefined, '', 'https://example.org/', 'https://example.org/#/r/a/outputs/b', '#/r/a/outputs', '#/r/a/notes/b', '#/r/a/outputs/b/c', '#/r/a/outputs/%E0%A4%A']) expect(studyOutput(url)).toBeNull()
  })
})

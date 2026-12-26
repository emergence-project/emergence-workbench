import { describe, expect, it } from 'vitest'
import { href, parseRoute } from './router'
import { placeOf, readableHash, screenLine } from './screenView'

describe('지금 화면 한 줄 (11/19)', () => {
  it('창 제목의 위치를 앞에서부터 읽는다', () => {
    expect(placeOf('노트 ‹ 프로젝트 — Emergence Workbench')).toEqual(['프로젝트', '노트'])
    expect(placeOf('Emergence Workbench')).toEqual([])
  })

  it('화면 이름 · 프로젝트 · 파일과 주소를 한 줄로', () => {
    expect(screenLine('#/r/r1/w/notes.md', 'notes ‹ 프로젝트 — Emergence Workbench'))
      .toBe('프로젝트 › notes · project r1 · notes.md (#/r/r1/w/notes.md)')
    expect(screenLine('', 'Emergence Workbench')).toMatch(/\(#\/\)$/)
  })

  it('긴 한글 주소도 잘리지 않고, 다시 읽으면 같은 곳이다 (12/26)', () => {
    const key = `2026-12-25 19:01 ${'연구 › 프로젝트 고치기 › 설명 '.repeat(4)}50% a/b`
    const hash = href({ page: 'feedback', key })
    expect(hash.length).toBeGreaterThan(400)
    expect(parseRoute(readableHash(hash))).toEqual({ page: 'feedback', key })
    const line = screenLine(hash, `${'긴 이름 '.repeat(100)} — Emergence Workbench`)
    expect(line).toHaveLength(400)
    expect(line.endsWith(` (${readableHash(hash)})`)).toBe(true)
    expect(readableHash('#/x/%E0%A4%A')).toBe('#/x/%E0%A4%A')
  })
})

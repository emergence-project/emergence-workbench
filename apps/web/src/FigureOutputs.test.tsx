// 라이브러리 › 작업물 › 프로젝트별 (12/9): 작업물 카드의 태그 · 메뉴, 찾기
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FigureOutput } from './api'
import { FigureOutputCard, figureOutputMenu, matchFigureOutput, stemOfFile } from './FigureOutputs'

const out = (extra: Partial<FigureOutput> = {}): FigureOutput => ({
  rid: 'p', project: '예제 프로젝트', id: '2026-12-01-wheel', file: '바퀴 그림.svg', ext: 'svg', kind: 'svg', v: 2, size: 10, updated: '2026-12-01T10:00', preview: 'image', ...extra,
})

describe('라이브러리의 작업물 카드', () => {
  it('가져오지 않은 것은 「공용으로 가져오기」, 가져온 것은 새 판이 있을 때만 「공용 그림 바꾸기」', () => {
    expect(figureOutputMenu(out()).map((m) => [m.ui, !!m.disabled])).toEqual([['공용으로 가져오기', false], ['프로젝트에서 열기', false]])
    expect(figureOutputMenu(out({ pulled: { id: 'library/바퀴 그림.svg', v: 2 } }))[0]).toMatchObject({ ui: '공용 그림 바꾸기', disabled: true })
    expect(figureOutputMenu(out({ pulled: { id: 'library/바퀴 그림.svg', v: 1 }, newer: true }))[0]).toMatchObject({ ui: '공용 그림 바꾸기' })
    expect(figureOutputMenu(out({ pulled: { id: 'library/바퀴 그림.svg', v: 1 }, newer: true }))[0]!.disabled).toBeFalsy()
  })

  it('하단줄에 형식 · 프로젝트, 가져옴 · 새 버전 있음 태그를 보이고 상태는 보이지 않는다', () => {
    const plain = renderToStaticMarkup(<FigureOutputCard o={out()} />)
    expect(plain).toContain('예제 프로젝트')
    expect(plain).not.toMatch(/가져옴|새 버전 있음|기다림|확인함/)
    expect(renderToStaticMarkup(<FigureOutputCard o={out({ pulled: { id: 'library/a.svg', v: 2 } })} />)).toContain('가져옴')
    expect(renderToStaticMarkup(<FigureOutputCard o={out({ pulled: { id: 'library/a.svg', v: 1 }, newer: true })} />)).toContain('새 버전 있음')
  })

  it('찾기는 파일 이름과 설명, 이름 기본값은 확장자를 뗀 파일 이름', () => {
    expect(matchFigureOutput(out({ description: '차수 다섯 꼭짓점' }), '바퀴 꼭짓점')).toBe(true)
    expect(matchFigureOutput(out(), '지도')).toBe(false)
    expect(stemOfFile('바퀴 그림.svg')).toBe('바퀴 그림')
    expect(stemOfFile('.svg')).toBe('.svg')
  })
})

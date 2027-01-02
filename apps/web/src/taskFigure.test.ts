// 상단 위젯의 연구 그림 (명세 180): 보고서에 있는 표만 쓰고, 없는 값은 만들지 않는다
import { describe, expect, it } from 'vitest'
import { barsOf, firstParagraph, plainLine, tablesIn } from './taskFigure'

const table = (...rows: string[]) => ['| 시도 | 값 |', '|---|---:|', ...rows].join('\n')
describe('보고서의 표', () => {
  it('수가 든 표만 고르고 바로 위 제목을 이름으로 쓴다. 코드 블록 안은 보지 않는다', () => {
    const text = `### 길이\n\n글\n\n${table('| #2 둘째 | 3.1초 |', '| A10 | 1,200초 |')}\n\n### 말뿐\n\n${table('| 가 | 나 |')}\n\n\`\`\`\n${table('| 가 | 1 |', '| 나 | 2 |')}\n\`\`\``
    const got = tablesIn(text)
    expect(got.map((x) => x.title)).toEqual(['길이'])
    expect(barsOf(got[0]!)).toEqual({ name: '값', unit: '초', rows: [{ label: '#2 둘째', text: '3.1초', value: 3.1, attempt: 'A2' }, { label: 'A10', text: '1,200초', value: 1200, attempt: 'A10' }] })
  })
  it('단위가 섞이거나 음수 · 빈 칸 · 수식이 있거나 수 열이 둘이면 막대로 그리지 않는다', () => {
    const bars = (t: string) => { const x = tablesIn(t)[0]; return x ? barsOf(x) : undefined }
    for (const rows of [['| 가 | 1ms |', '| 나 | 2초 |'], ['| 가 | -1 |', '| 나 | 2 |'], ['| 가 | 1 |', '| 나 | 모름 |'], ['| $x$ | 1 |', '| 나 | 2 |'], ['| 가 | 1 |'], ['| 가 | 0 |', '| 나 | 0 |']]) expect(bars(table(...rows))).toBeNull()
    expect(bars('| a | b | c |\n|--|--|--|\n| 가 | 1 | 2 |\n| 나 | 1 | 2 |')).toBeNull()
  })
  it('첫 문단: 제목 · 표 · 주석 · 코드는 건너뛴다', () => {
    expect(firstParagraph('<!-- x -->\n### 목표\n\n첫 줄\n이어진 줄\n\n둘째')).toBe('첫 줄 이어진 줄')
    expect(firstParagraph(`${table('| 가 | 1 |')}\n\n글`)).toBe('글')
    expect(firstParagraph('- 하나\n- 둘')).toBe('하나')
    expect(firstParagraph('')).toBe('')
    expect(plainLine('목표: **값**을 [[노트|이름]]에서 잰다')).toBe('값을 이름에서 잰다')
  })
})

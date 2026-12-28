// 나중에 다시 볼 명세 (명세 142 C3)
import { describe, expect, it } from 'vitest'
import { buildDevStatus, readTodo } from './dev-status.mjs'
import { readSpecDoc } from './spec-doc.mjs'
import { revisitOf } from './spec-revisit.mjs'

const file = '.agents/specs/200-later.md', today = '2026-12-28', merged = new Set([1234])
const kept = (when: string, more = '', status = '작성 중') => `---\nstatus: ${status}\narea: 가\ngoal: 없음\nsummary: "가"\n---\n# 200 나중 일\n\n**하려는 것.** 가.\n\n**이유.** 나.\n\n**다시 볼 때.** ${when}\n${more}`
const due = (when: string) => revisitOf(kept(when), { file, today, merged })?.due

describe('다시 볼 때', () => {
  it('날짜는 그 날부터, PR은 합쳐진 뒤부터 때가 된 것이다', () => {
    expect([due('2026-12-28'), due('2026-01-02 쯤'), due('2026-12-29')]).toEqual([true, true, false])
    expect([due('#1234 합친 뒤'), due('PR #1234 뒤'), due('`#1234` 합친 뒤'), due('#12345 합친 뒤'), due('#99 합친 뒤')]).toEqual([true, true, true, false, false])
  })
  it('말로만 적은 때와 없는 날짜는 앱이 판단하지 않는다', () => {
    expect([due('불편해지면'), due('불편해지면. 늦어도 2026-01-01'), due('2026-13-40'), due('2026-01-011')]).toEqual([false, false, false, false])
  })
  it('칸을 더했거나, 작성 중이 아니거나, 그 줄이 보이지 않으면 나중에 볼 명세가 아니다', () => {
    const o = { file, today, merged }
    expect(revisitOf(kept('2026-01-01'), o)).toEqual({ when: '2026-01-01', due: true })
    expect(revisitOf(kept('2026-01-01', '\n## 1. 목표\n\n가.\n'), o)).toBeNull()
    expect(revisitOf(kept('2026-01-01', '', '승인 기다림'), o)).toBeNull()
    expect(revisitOf(kept('2026-01-01').replace('**다시 볼 때.**', '<!-- **다시 볼 때.**') + '-->', o)).toBeNull()
    for (const f of ['.agents/specs/README.md', '.agents/specs/archive/200-later.md', '.agents/goals/200-later.md']) expect(revisitOf(kept('2026-01-01'), { ...o, file: f })).toBeNull()
  })
})

describe('개발 현황의 다시 볼 명세', () => {
  const status = (text: string) => {
    const s = buildDevStatus({ specs: [{ spec: readSpecDoc(text, { file }), revisit: revisitOf(text, { file, today, merged }) }], prs: [], merged: [], todo: readTodo(''), at: `${today}T03:00:00Z` })
    return s.sections.flatMap((x) => x.groups.filter((g) => g.rows.length).map((g) => [x.id, g.id, g.rows[0]!.sub.ko]))
  }
  it('때가 된 것은 사용자 차례에, 나머지는 기다리는 일에만 있다. 칸을 더하면 쓰는 명세가 된다', () => {
    expect(status(kept('2026-12-28'))).toEqual([['turn', 'revisit', '다시 볼 때: 2026-12-28']])
    expect(status(kept('2027-01-15'))).toEqual([['waiting', 'kept', '다시 볼 때: 2027-01-15']])
    expect(status(kept('불편해지면'))).toEqual([['waiting', 'kept', '다시 볼 때: 불편해지면']])
    expect(status(kept('2026-12-28', '\n## 1. 목표\n\n가.\n')).map(([, g]) => g)).toEqual(['writing'])
  })
})

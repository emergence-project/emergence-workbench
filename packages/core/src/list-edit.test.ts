import { describe, expect, it } from 'vitest'
import { bulletOnSpace, bulletsToMarkdown, listKey, markdownToBullets, pastedBullets } from './list-edit.js'

/** "|"를 커서 자리로 쓴다 */
const at = (s: string) => ({ value: s.replace('|', ''), pos: s.indexOf('|') })
const show = (r: { value: string; start: number } | null) => (r ? r.value.slice(0, r.start) + '|' + r.value.slice(r.start) : null)
const enter = (s: string) => { const a = at(s); return show(listKey(a.value, a.pos, a.pos, 'Enter')) }
const tab = (s: string, shift = false) => { const a = at(s); return show(listKey(a.value, a.pos, a.pos, 'Tab', shift)) }

describe('입력칸 목록 쓰기', () => {
  it('Enter는 같은 기호로 다음 항목을 잇고, 번호는 하나 늘린다', () => {
    expect(enter('- 첫째|')).toBe('- 첫째\n- |')
    expect(enter('* a|')).toBe('* a\n* |')
    expect(enter('  - 안쪽|')).toBe('  - 안쪽\n  - |')
    expect(enter('1. 하나|')).toBe('1. 하나\n2. |')
    expect(enter('- 가운데|에서')).toBe('- 가운데\n- |에서')
  })
  it('빈 항목에서 Enter면 한 단계 내어쓰고, 맨 바깥이면 목록을 끝낸다', () => {
    expect(enter('- a\n  - |')).toBe('- a\n- |')
    expect(enter('- a\n- |')).toBe('- a\n|')
  })
  it('목록이 아닌 줄은 건드리지 않는다', () => {
    expect(enter('그냥 글|')).toBeNull()
    expect(tab('그냥 글|')).toBeNull()
    expect(enter('-붙은 글|')).toBeNull()
  })
  it('Tab은 두 칸 들여쓰고 Shift+Tab은 내어쓴다', () => {
    expect(tab('- a\n- b|')).toBe('- a\n  - b|')
    expect(tab('- a\n  - b|', true)).toBe('- a\n- b|')
    expect(tab('- b|', true)).toBe('- b|')
  })
  it('여러 줄을 고르고 Tab하면 고른 목록 줄을 함께 들여쓴다', () => {
    const v = '- a\n- b\n글'
    const r = listKey(v, 0, v.length, 'Tab')!
    expect(r.value).toBe('  - a\n  - b\n글')
  })
})

describe('대화 입력란의 글머리 (11/30 피드백 「- 를 치면 글머리 목록」)', () => {
  it('줄 맨 앞(들여쓰기 뒤)의 - · * 다음 빈칸이면 • 로 바꾸고 커서는 그 뒤', () => {
    expect(bulletOnSpace('-', 1, 1)).toEqual({ value: '• ', start: 2, end: 2 })
    expect(bulletOnSpace('글\n  *', 5, 5)).toEqual({ value: '글\n  • ', start: 6, end: 6 })
  })
  it('줄 가운데의 - · 뒤에 글이 있는 줄 · 고른 글은 그대로', () => {
    expect(bulletOnSpace('a -', 3, 3)).toBeNull()
    expect(bulletOnSpace('-x', 1, 1)).toBeNull()
    expect(bulletOnSpace('--', 2, 2)).toBeNull()
    expect(bulletOnSpace('-', 0, 1)).toBeNull()
  })
  it('• 줄에서 Enter는 다음 • 를 잇고, 빈 • 에서 Enter는 목록을 끝낸다', () => {
    expect(listKey('• a', 3, 3, 'Enter')!.value).toBe('• a\n• ')
    expect(listKey('• a\n• ', 6, 6, 'Enter')!.value).toBe('• a\n')
  })
  it('보낼 때 • 를 마크다운 - 로 (들여쓰기 그대로, 글 가운데 • 는 그대로)', () => {
    expect(bulletsToMarkdown('• a\n  • b\n가 • 나')).toBe('- a\n  - b\n가 • 나')
  })
  it('입력란에 넣을 때 마크다운 - 를 • 로 (* · 번호 · 글 가운데 - 는 그대로, 되돌리면 같은 글)', () => {
    const md = '머리\n- a\n  - b\n* c\n1. d\n가 - 나\n-2는 음수'
    expect(markdownToBullets(md)).toBe('머리\n• a\n  • b\n* c\n1. d\n가 - 나\n-2는 음수')
    expect(bulletsToMarkdown(markdownToBullets(md))).toBe(md)
  })
  it('붙여 넣는 목록도 • 로. 줄 가운데에 붙인 첫 줄은 그대로 두어, 저장하면 붙인 글과 같다', () => {
    const md = '- a\n  - b\n가 - 나'
    for (const before of ['', '머리\n', '머리\n  ']) {
      expect(pastedBullets(before, md)).toBe('• a\n  • b\n가 - 나')
      expect(bulletsToMarkdown(before + pastedBullets(before, md))).toBe(before + md)
    }
    expect(pastedBullets('머리 ', md)).toBe('- a\n  • b\n가 - 나')
    expect(pastedBullets('머리 ', '- a')).toBe('- a')
    expect(bulletsToMarkdown(`머리 ${pastedBullets('머리 ', md)}`)).toBe(`머리 ${md}`)
  })
})

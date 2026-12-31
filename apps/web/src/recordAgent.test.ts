import { describe, expect, it } from 'vitest'
import { calledAgent } from '@rw/core'
import { chooseAgent, chooseKind, firstLineTitle, hasSaid, leadAgent, readSaid, takeCall, writeBody, type Said } from './recordAgent'

const memo = (text: string): Said => ({ text, kind: '메모' })

describe('the agent called in a record', () => {
  it('reads the leading call as a pill and keeps the rest', () => {
    expect(leadAgent('@codex 표로 보여줘')).toEqual({ agent: 'codex', rest: '표로 보여줘' })
    expect(leadAgent('@Claude')).toEqual({ agent: 'claude-code', rest: '' })
    expect(leadAgent('@codexfoo 하나')).toBeNull()
    expect(leadAgent('글 @codex 하나')).toBeNull()
  })
  it('turns a finished @name into the pill wherever it was typed, and the kind into a question', () => {
    expect(writeBody(memo(''), '@code')).toEqual(memo('@code'))
    expect(writeBody(memo('@code'), '@codex')).toEqual({ text: '@codex ', kind: '질문', at: 0 })
    expect(writeBody(memo('표로 @gemin'), '표로 @gemini 보여줘')).toEqual({ text: '@gemini 표로 보여줘', kind: '질문', at: 3 })
    expect(takeCall('mail@codex 하나')).toBeNull()
  })
  it('keeps the called agent while typing and swaps it when another one is called', () => {
    const asked: Said = { text: '@codex 표로', kind: '질문' }
    // 알약이 된 뒤 이어 친 띄어쓰기는 글 앞에 남지 않는다
    expect(writeBody({ text: '@codex ', kind: '질문' }, ' ')).toEqual({ text: '@codex ', kind: '질문' })
    expect(writeBody(asked, '표로 보여줘')).toEqual({ text: '@codex 표로 보여줘', kind: '질문' })
    expect(writeBody(asked, '표로 @claude')).toMatchObject({ text: '@claude 표로 ', kind: '질문' })
  })
  it('adds the last agent for a question and drops the call for a memo or a to-do', () => {
    expect(chooseKind(memo('왜?'), '질문', 'gemini')).toEqual({ text: '@gemini 왜?', kind: '질문' })
    expect(chooseKind({ text: '@codex 왜?', kind: '질문' }, '메모', 'codex')).toEqual(memo('왜?'))
    const todo = chooseKind({ text: '@codex 왜?', kind: '질문' }, '할 일', 'codex')
    expect(todo).toEqual({ text: '왜?', kind: '할 일' })
    expect(calledAgent(todo.text)).toBeNull()
    // 칸의 ＋(RecordComposer의 fill)는 「질문 ＋」가 남긴 부르기를 메모로 읽어 고른다: 메모 ＋ · 할 일 ＋에 남지 않는다
    for (const kind of ['메모', '할 일'] as const) expect(chooseKind(memo('@claude '), kind, 'codex')).toEqual({ text: '', kind })
    // 할 일에 글자로 적은 부르기도 메모를 고르면 빠진다: 남으면 메모가 곧바로 질문이 된다
    expect(readSaid(chooseKind({ text: '@claude 물어보기', kind: '할 일' }, '메모', 'codex'))).toEqual({ kind: '메모', agent: null, body: '물어보기' })
  })
  it('leaves a to-do as typed', () => {
    expect(writeBody({ text: '', kind: '할 일' }, '@codex 결과 보기')).toEqual({ text: '@codex 결과 보기', kind: '할 일' })
    expect(readSaid({ text: '@codex 결과 보기', kind: '할 일' })).toEqual({ kind: '할 일', agent: null, body: '@codex 결과 보기' })
  })
  it('keeps a question without an agent a question', () => {
    const d = chooseAgent({ text: '@codex 왜?', kind: '질문' }, null)
    expect(d).toEqual({ text: '왜?', kind: '질문' })
    expect(readSaid(writeBody(d, '왜 그럴까?'))).toEqual({ kind: '질문', agent: null, body: '왜 그럴까?' })
  })
  it('writes text the server reads as the same agent', () => {
    for (const a of ['claude-code', 'codex', 'gemini'] as const) expect(calledAgent(chooseAgent(memo('왜?'), a).text)).toBe(a)
  })
  it('counts a call without words as empty', () => {
    expect(hasSaid({ text: '@codex ', kind: '질문' })).toBe(false)
    expect(hasSaid({ text: '@codex 왜', kind: '질문' })).toBe(true)
  })
})

describe('the first line as a title', () => {
  it('needs a second line', () => {
    expect(firstLineTitle('한 줄뿐')).toBeNull()
    expect(firstLineTitle('제목\n\n본문\n둘째')).toEqual({ title: '제목', rest: '본문\n둘째' })
  })
  it('leaves lists, headings, tables and long first lines as they are', () => {
    for (const s of ['- 하나\n- 둘', '1. 하나\n2. 둘', '# 큰 제목\n글', '| a | b |\n|---|---|', '```\ncode\n```', `${'긴 글 '.repeat(20)}\n둘째`]) expect(firstLineTitle(s)).toBeNull()
  })
})

it.each(['codex', 'gemini', 'x-Antigravity'] as const)('the first question keeps the selected agent %s', agent => {
  const question = chooseKind(memo('Example'), '질문', agent)
  expect(readSaid(question).agent).toBe(agent)
  expect(question.text).toBe(agent === 'x-Antigravity' ? '@x-Antigravity Example' : '@' + agent + ' Example')
})

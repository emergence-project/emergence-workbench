// 질문 카드 (12/13 사용자 「(가) 방법」): AskUserQuestion을 허락 카드 대신 질문 카드로 묻고, 고른 답을 도구 입력의 answers로 돌려준다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AgentChats, type AgentRunner, type RunEvent } from './agentChats.js'
import { answersFit, closedMessage, questionsOf, SKIPPED, toolAnswers } from './agentQuestions.js'

const Q = { questions: [{ question: '어느 방식으로 할까요?', header: '방식', multiSelect: false, options: [{ label: '가', description: '질문 카드' }, { label: '나', description: '막기' }] }] }

describe('질문 읽기', () => {
  it('AskUserQuestion 입력을 카드의 질문으로 읽고, 형식이 다르면 읽지 않는다', () => {
    expect(questionsOf(Q)).toEqual([{ question: '어느 방식으로 할까요?', header: '방식', options: [{ label: '가', description: '질문 카드' }, { label: '나', description: '막기' }] }])
    expect(questionsOf({ questions: [{ ...Q.questions[0], multiSelect: true }] })?.[0]?.multi).toBe(true)
    // 머리 · 설명 · multiSelect는 없어도 된다 (12/13: 없으면 읽지 못해 허락 카드로 갔다)
    expect(questionsOf({ questions: [{ question: '어디?', options: [{ label: '여기' }] }] })).toEqual([{ question: '어디?', options: [{ label: '여기' }] }])
    expect(questionsOf({})).toBeUndefined()
    expect(questionsOf({ questions: [{ question: '', options: [] }] })).toBeUndefined()
    expect(questionsOf({ questions: [{ question: 'x', options: [{ nolabel: 1 }] }] })).toBeUndefined()
  })
  it('건너뛴 질문은 빠져도 되고, 도구에는 건너뛰었다고 적어 돌려준다', () => {
    const two = questionsOf({ questions: [...Q.questions, { question: '어디에?', options: [{ label: '여기' }] }] })!
    expect(answersFit(two, { '어디에?': '여기' })).toBe(true)
    expect(answersFit(two, {})).toBe(false)
    const back = toolAnswers(two, { '어디에?': '여기' })
    expect(back['어디에?']).toBe('여기')
    expect(back['어느 방식으로 할까요?']).toBe(SKIPPED)
  })
  it('답이 없다는 글(건너뜀 · 닫음)은 승인도 선택도 아니고 답이 있어야 하는 일은 하지 말라고 하며, 스스로 정하거나 계속하라고 하지 않는다', () => {
    for (const text of [SKIPPED, closedMessage(), closedMessage('글로 물어 줘')]) {
      expect(text).toContain('No answer')
      expect(text).toContain('not an approval and not a choice')
      expect(text).toContain('Do not do anything that needs this answer')
      expect(text).not.toMatch(/decide|continue/i)
    }
  })
  it('답은 하나 이상, 빈 답과 모르는 질문 없이', () => {
    const qs = questionsOf(Q)!
    expect(answersFit(qs, { '어느 방식으로 할까요?': '가' })).toBe(true)
    expect(answersFit(qs, { '어느 방식으로 할까요?': ' ' })).toBe(false)
    expect(answersFit(qs, { '어느 방식으로 할까요?': '가', 다른: 'x' })).toBe(false)
  })
})

describe('질문 카드', () => {
  const got: Record<string, unknown>[] = []
  const Q3 = { questions: [...Q.questions, { question: '어디에 남길까요?', options: [{ label: '노트' }, { label: '기록' }] }, { question: '옛 결과를 지울까요?', options: [{ label: '네' }, { label: '아니요' }] }] }
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    yield { type: 'session', id: 's1' }
    const d = await input.canUseTool('AskUserQuestion', input.prompt.includes('셋') ? Q3 : Q)
    if (d.allow) got.push(d.input ?? {})
    yield { type: 'text', text: d.allow ? 'answered' : `closed: ${d.message}` }
    yield { type: 'result', ok: true }
  }
  const make = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-question-'))
    return new AgentChats({ dir, runner: fake, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
  }
  const card = (chats: AgentChats, id: string) => chats.get(id).items.find((i) => i.kind === 'ask')

  it('질문 카드로 묻고, 화면에서 고른 답을 도구 입력의 answers로 돌려준다. 중앙(화면이 아님)은 답하지 못한다', async () => {
    const chats = make()
    const c = chats.create({ rid: 'p', text: 'ask' })
    await vi.waitFor(() => expect(card(chats, c.id)).toMatchObject({ kind: 'ask', tool: 'AskUserQuestion', summary: '어느 방식으로 할까요?', questions: [{ header: '방식' }] }))
    const ask = card(chats, c.id) as { id: string }
    expect(() => chats.answer(c.id, ask.id, 'allow', { answers: { '어느 방식으로 할까요?': '가' } })).toThrow(/사용자만/)
    expect(() => chats.answer(c.id, ask.id, 'allow', { pressed: true, answers: {} })).toThrow(/하나 이상/)
    chats.answer(c.id, ask.id, 'allow', { pressed: true, answers: { '어느 방식으로 할까요?': '가' } })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(got.at(-1)).toMatchObject({ questions: Q.questions, answers: { '어느 방식으로 할까요?': '가' } })
    expect(card(chats, c.id)).toMatchObject({ answer: 'allow', picked: { '어느 방식으로 할까요?': '가' } })
  })

  it('일부만 답한 카드: 답한 것은 그대로, 건너뛴 것은 답이 없고 승인이 아니라고 도구에 돌려주고, 카드에는 답한 것만 남는다', async () => {
    const chats = make()
    const c = chats.create({ rid: 'p', text: '셋 물어 줘' })
    await vi.waitFor(() => expect(card(chats, c.id)).toMatchObject({ questions: [{}, {}, {}] }))
    const ask = card(chats, c.id) as { id: string }
    const say = (answers: Record<string, string>) => chats.answer(c.id, ask.id, 'allow', { pressed: true, answers })
    // 빈 답이나 카드에 없는 질문이 섞이면 받지 않고, 카드는 그대로 답을 기다린다
    expect(() => say({ '어디에 남길까요?': '노트', '옛 결과를 지울까요?': ' ' })).toThrow(/하나 이상/)
    expect(() => say({ '어디에 남길까요?': '노트', '없는 질문': '네' })).toThrow(/하나 이상/)
    expect(card(chats, c.id)).not.toHaveProperty('answer')
    say({ '어디에 남길까요?': '노트' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(got.at(-1)).toEqual({ ...Q3, answers: { '어느 방식으로 할까요?': SKIPPED, '어디에 남길까요?': '노트', '옛 결과를 지울까요?': SKIPPED } })
    expect(card(chats, c.id)).toMatchObject({ answer: 'allow' })
    expect((card(chats, c.id) as { picked?: unknown }).picked).toEqual({ '어디에 남길까요?': '노트' })
  })

  it('셋 가운데 한 질문만 건너뛰면 그 질문만 답이 없다고 가고, 나머지 답은 그대로 간다', async () => {
    const chats = make()
    const c = chats.create({ rid: 'p', text: '셋 물어 줘' })
    await vi.waitFor(() => expect(card(chats, c.id)).toBeTruthy())
    chats.answer(c.id, (card(chats, c.id) as { id: string }).id, 'allow', { pressed: true, answers: { '어느 방식으로 할까요?': '나', '어디에 남길까요?': '기록' } })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(got.at(-1)).toEqual({ ...Q3, answers: { '어느 방식으로 할까요?': '나', '어디에 남길까요?': '기록', '옛 결과를 지울까요?': SKIPPED } })
  })

  // 화면은 모두 건너뛰기와 ×를 똑같이 deny로 보낸다 (questionSteps.ts의 close)
  it.each([['질문이 하나인 카드', 'ask'], ['질문이 셋인 카드', '셋 물어 줘']])('모두 건너뛰거나 닫으면 답이 없고 승인이 아니라고 전한다: %s', async (_name, text) => {
    const chats = make()
    const before = got.length
    const c = chats.create({ rid: 'p', text })
    await vi.waitFor(() => expect(card(chats, c.id)).toBeTruthy())
    chats.answer(c.id, (card(chats, c.id) as { id: string }).id, 'deny', { pressed: true })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(chats.get(c.id).items.flatMap((i) => (i.kind === 'text' ? [i.text] : []))).toContain('closed: No answer: the user skipped or closed the questions without answering any. This is not an approval and not a choice of any option. Do not do anything that needs this answer.')
    expect(got.length).toBe(before)
    expect(card(chats, c.id)).toMatchObject({ answer: 'deny' })
    expect(card(chats, c.id)).not.toHaveProperty('picked')
  })

  it('답하지 않고 닫으면 도구를 거절하고 한 말을 넘긴다', async () => {
    const chats = make()
    const c = chats.create({ rid: 'p', text: 'ask' })
    await vi.waitFor(() => expect(card(chats, c.id)).toBeTruthy())
    chats.answer(c.id, (card(chats, c.id) as { id: string }).id, 'deny', { pressed: true, note: '글로 물어 줘' })
    await vi.waitFor(() => expect(chats.get(c.id).items.some((i) => i.kind === 'text' && i.text === `closed: ${closedMessage('글로 물어 줘')}` && i.text.endsWith('The user said: 글로 물어 줘'))).toBe(true))
  })
})

// 질문 카드 (12/13 사용자 「(가) 방법」): AskUserQuestion을 허락 카드 대신 질문 카드로 묻고, 고른 답을 도구 입력의 answers로 돌려준다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AgentChats, type AgentRunner, type RunEvent } from './agentChats.js'
import { answersFit, questionsOf, toolAnswers } from './agentQuestions.js'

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
    expect(back['어느 방식으로 할까요?']).toMatch(/skipped/)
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
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    yield { type: 'session', id: 's1' }
    const d = await input.canUseTool('AskUserQuestion', Q)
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

  it('답하지 않고 닫으면 도구를 거절하고 한 말을 넘긴다', async () => {
    const chats = make()
    const c = chats.create({ rid: 'p', text: 'ask' })
    await vi.waitFor(() => expect(card(chats, c.id)).toBeTruthy())
    chats.answer(c.id, (card(chats, c.id) as { id: string }).id, 'deny', { pressed: true, note: '글로 물어 줘' })
    await vi.waitFor(() => expect(chats.get(c.id).items.some((i) => i.kind === 'text' && i.text.includes('closed: The user closed the questions without picking and said: 글로 물어 줘'))).toBe(true))
  })
})

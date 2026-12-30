import { expect, it } from 'vitest'
import { normalizeAgentSettings } from '@rw/core'
import type { Chat } from './api'
import { answerBatch } from './ReplyQuestions'
import { followUps, lastReply } from './NextActions'

const user = { kind: 'user', text: '조건은?', at: '1' }
const reply = { kind: 'text', text: '실험 시간을 동일하게 유지하세요.' }
const chat = (...items: unknown[]) => ({ id: 'a', state: 'idle', items } as Chat)

it('uses only the latest answered turn and skips queued, pending and partial replies', () => {
  const nextActions = ['실험 순서는 어떻게 정할까요?']
  const response = { ...reply, nextActions }
  const c = chat(user, response)
  expect(followUps(c)?.options).toEqual(nextActions)
  expect(followUps(chat(user, reply))).toBeUndefined()
  expect(followUps(chat(user, response, user, { ...response, sub: true }))).toBeUndefined()
  expect(followUps(chat(user, response, { ...user, queued: true }))).toBeUndefined()
  expect(followUps({ ...c, state: 'running' })).toBeUndefined()
  expect(followUps({ ...c, state: 'error' })).toBeUndefined()
})

it('keeps an opt-out across other settings changes and allows re-enabling', () => {
  const off = normalizeAgentSettings({ nextActions: false })
  expect(normalizeAgentSettings({}, off).nextActions).toBe(false)
  expect(normalizeAgentSettings({ nextActions: true }, off).nextActions).toBeUndefined()
})

it('only shows the latest unanswered questions and gives them priority over suggestions', () => {
  const questions = [{ question: 'What?', options: [{ label: 'A' }] }]
  const item = { ...reply, questions, nextActions: ['More?'] }
  expect(lastReply(chat(user, item))?.questions).toEqual(questions)
  expect(followUps(chat(user, item))).toBeUndefined()
  expect(lastReply(chat(user, item, user))).toBeUndefined()
  expect(lastReply(chat(user, item, user, reply))?.questions).toBeUndefined()
  expect(answerBatch([...questions, { ...questions[0]!, question: 'When?' }], [
    { selected: ['A', 'B'], own: 'custom' },
  ])).toMatch(/1\. What\?\nA, B, custom\n\n2\. When\?\n.+/)
})

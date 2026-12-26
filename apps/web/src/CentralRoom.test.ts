import { expect, test } from 'vitest'
import { answerModel, answerPerm, roomOf } from './CentralRoom'

test('an answer shows the permission it was asked with, read from the answer itself', () => {
  expect(answerPerm({ fold: true })).toBe('read')
  expect(answerPerm({})).toBe('talk')
})

test('an older server sends a room without a log: the screen fills it in', () => {
  const old = JSON.parse('{"host":"claude-code","members":[],"rules":{"hostInvite":true,"defaultPerm":"talk","callMax":2},"asking":[]}')
  expect(roomOf(old)?.log).toEqual({ total: 0, flipped: 0, recent: [] })
  expect(roomOf(undefined)).toBeUndefined()
})

test('an answer shows the reported model; without a report it says so and names the setting apart', () => {
  const list = [{ value: 'default', name: '기본 모델', desc: '' }, ...['high', 'ultra'].map((d) => ({ value: `gpt-6.3-astra[${d}]`, name: `GPT-6.3 Astra (${d})`, desc: '' }))]
  expect(answerModel({ used: { model: 'gpt-6.3-astra', effort: 'high' }, set: { model: 'default' } }, list)).toBe('GPT-6.3 Astra · 노력 높음')
  expect(answerModel({ set: { model: 'default' } }, list)).toBe('모델 확인 불가 · 설정: 기본 모델')
  expect(answerModel({ set: { model: 'gpt-6.3-astra[high]' } }, list)).toBe('모델 확인 불가 · 설정: GPT-6.3 Astra · 노력 높음')
  // 이 기능 전의 답
  expect(answerModel({}, list)).toBe('모델 확인 불가')
})

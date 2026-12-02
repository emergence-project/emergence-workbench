import { expect, test } from 'vitest'
import { addOpenChat, chatTarget, openChats } from './openChats'

test('a project screen attaches to its project; other screens to the last open chat input that is shown', () => {
  // 프로젝트 화면은 지금처럼 그 프로젝트 입력란으로 (입력란이 아직 없어도 패널을 열면 생긴다)
  expect(chatTarget('p1', [])).toBe('p1')
  expect(chatTarget('p1', [{ rid: '_central', shown: true }])).toBe('p1')
  // 프로젝트 밖 화면: 보이는 입력란 중 가장 늦게 열린 것
  expect(chatTarget(undefined, [{ rid: '_central', shown: true }, { rid: '_app', shown: true }])).toBe('_app')
  expect(chatTarget(undefined, [{ rid: '_central', shown: true }, { rid: '_app', shown: false }])).toBe('_central')
  // 열린 입력란이 없으면 흐리다
  expect(chatTarget(undefined, [])).toBeUndefined()
  expect(chatTarget(undefined, [{ rid: '_app', shown: false }])).toBeUndefined()
})

test('an input leaves the list when it closes; one without an element counts as not shown', () => {
  const off1 = addOpenChat('_central', () => null)
  const off2 = addOpenChat('_app', () => null)
  expect(openChats()).toEqual([{ rid: '_central', shown: false }, { rid: '_app', shown: false }])
  off1()
  expect(openChats().map((o) => o.rid)).toEqual(['_app'])
  off2(); off2()
  expect(openChats()).toEqual([])
})

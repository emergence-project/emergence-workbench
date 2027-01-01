import { expect, test } from 'vitest'
import { addOpenChat, chatTarget, openChats, receives } from './openChats'

test('of several inputs of one project, only the last opened one that is shown receives', () => {
  const input = (shown: boolean) => ({ getClientRects: () => (shown ? [{}] : []) }) as unknown as Element
  const first = input(true), last = input(true), hidden = input(false), other = input(true)
  const offs = [['_app', first], ['_app', last], ['_app', hidden], ['_central', other]].map(([rid, el]) => addOpenChat(rid as string, () => el as Element))
  expect([first, last, hidden].map((el) => receives('_app', el))).toEqual([false, true, false])
  expect(receives('_central', other)).toBe(true)
  // 마지막 것을 닫으면 앞의 것이, 보이는 것이 없으면 가장 늦게 열린 것이 받는다
  offs[1]!()
  expect(receives('_app', first)).toBe(true)
  offs[0]!()
  expect(receives('_app', hidden)).toBe(true)
  offs.forEach((off) => off())
})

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

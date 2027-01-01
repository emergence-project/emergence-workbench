// 폰에서 답할 것을 찾는 길 (2027-01-02): 허락 카드가 열린 대화가 맨 앞에 서고, 앱 고치기 대화도 빠지지 않는다
import { describe, expect, it } from 'vitest'
import { waitLine } from '../AgentChatParts'
import { APP_RID, type ChatRow } from '../api'
import { boxesOf } from '../WorkNote'
import { openAsks } from './PhoneAsks'
import { isTalk } from './screen'
import { asksFirst, type TurnItem } from './turns'

const row = (o: Partial<ChatRow>): ChatRow => ({ id: 'c', rid: 'graph', title: 'c', state: 'waiting', wait: 'ask', archived: false, updated: '2027-01-02T09:00:00Z', waiting: { kind: 'ask', text: 'run' }, ...o }) as ChatRow

describe('허락을 기다림', () => {
  it('앱 고치기 대화도 들고, 새것이 먼저다', () => {
    expect(openAsks([row({ id: 'old' }), row({ id: 'app', rid: APP_RID, updated: '2027-01-02T10:00:00Z' })]).map((c) => c.id)).toEqual(['app', 'old'])
  })
  it('보관한 대화와 허락이 아닌 물음은 들지 않는다', () => {
    expect(openAsks([row({ archived: true }), row({ waiting: { kind: 'question', text: '?' } }), row({ waiting: undefined, wait: undefined, state: 'idle' })])).toEqual([])
  })
  it('답할 것에서 허락이 앞에 오고 나머지 차례는 그대로다', () => {
    const notice = (key: string, kind?: string) => ({ kind: 'notice', key, at: '', notice: { key, wait: kind && { waiting: { kind } } } }) as unknown as TurnItem
    expect(asksFirst([notice('a'), notice('b', 'question'), notice('c', 'ask'), notice('d')]).map((x) => x.key)).toEqual(['c', 'a', 'b', 'd'])
  })
})

describe('작업 현황 시트의 묶음', () => {
  it('허락 묶음이 맨 위이고, 이름이 없는 줄은 허락의 수에 들지 않는다', () => {
    const boxes = boxesOf([{ name: '답을 기다림', id: 1 }, { name: '허락을 기다림', id: 2 }, { id: 3 }, { name: '일하는 중', id: 4 }])
    expect(boxes.map((b) => [b.name, b.rows.map((r) => r.id)])).toEqual([['허락을 기다림', [2]], ['답을 기다림', [1, 3]], ['일하는 중', [4]]])
  })
})

describe('한 줄 글', () => {
  const line = (text: string, kind = 'question') => waitLine({ kind, text } as ChatRow['waiting']).replace(/^[^:]+: /, '')
  it('굵게 · 코드 · 링크의 기호를 뺀다. 잘린 글의 닫히지 않은 굵게도', () => {
    expect(line('**결론** 은 `a.ts`와 [노트](x.md)')).toBe('결론 은 a.ts와 노트')
    expect(line('남은 일: **보조정리 3의 판')).toBe('남은 일: 보조정리 3의 판')
  })
  it('허락의 명령은 글자 그대로 둔다', () => { expect(line('ls **/*.ts `pwd`', 'ask')).toBe('ls **/*.ts `pwd`') })
  it('곱하기와 거듭제곱의 별표는 남긴다', () => { expect(line('a * b와 2 ** 3')).toBe('a * b와 2 ** 3') })
})

it('대화 하나를 보는 화면에만 아래 탭이 없다', () => {
  expect(isTalk({ page: 'agent', id: 'c1' })).toBe(true)
  for (const r of [{ page: 'agent' }, { page: 'agent', id: 'chats' }, { page: 'agent', id: 'outputs' }, { page: 'home' }] as const) expect(isTalk(r)).toBe(false)
})

// 폰 홈의 답할 것 (2027-01-02 사용자 승인): 멈춘 대화 먼저, 나머지는 새것부터, 일주일 넘은 것은 지우지 않고 한 줄로
import { describe, expect, it } from 'vitest'
import { href, parseRoute } from '../router'
import { homeTurnText } from './HomeTurn'
import { homeTurns, isOldTurn, stoppedChats, turnSum, turnTime, type TurnItem } from './turns'

const now = Date.parse('2027-01-02T12:00:00')
const chat = (key: string, at: string, o: object = {}) => ({ kind: 'notice', key, at, notice: { key, kind: 'chat', chat: key, place: 'graph', text: key, wait: { title: key, state: '사용자 대기', waiting: { kind: 'question', text: '**2절**을 나눌까요?' } }, ...o } }) as unknown as TurnItem
const record = (key: string, at: string) => ({ kind: 'record', key, at, rid: 'graph', project: '그래프 색칠', rec: { file: { target: 'project' }, entry: { id: at, text: key, kind: '질문' } } }) as unknown as TurnItem
const edits = { kind: 'edits', key: 'edits', at: '', rid: 'graph', project: '그래프 색칠', n: 3 } as TurnItem
const items = [record('옛 질문', 'c-20261201-0900'), edits, record('어제 질문', 'c-20270101-0900'), chat('옛 대화', '2026-12-01T00:00:00Z'), chat('새 대화', '2027-01-02T01:00:00Z')]

describe('홈의 차례', () => {
  it('멈춘 대화는 오래되어도 접지 않고, 나머지는 새것부터, 때를 모르는 것은 그 뒤', () => {
    const { shown, old } = homeTurns(items, now)
    expect(shown.map((x) => x.key)).toEqual(['새 대화', '옛 대화', '어제 질문', 'edits'])
    expect(old.map((x) => x.key)).toEqual(['옛 질문'])
  })
  it('접어도 아무것도 빠지지 않는다', () => {
    const { shown, old } = homeTurns(items, now)
    expect(turnSum([...shown, ...old])).toBe(turnSum(items))
  })
  it('홈 탭은 멈춘 대화만 센다', () => { expect(stoppedChats(items)).toHaveLength(2) })
  it('기록의 id와 작업의 시각을 읽고, 이레째까지는 오래된 것이 아니다', () => {
    expect(turnTime(record('', 'c-20270101-0930-2'))).toBe(Date.parse('2027-01-01T09:30'))
    expect(turnTime(record('', '2026-12-18 10:00'))).toBe(Date.parse('2026-12-18T10:00'))
    expect(isOldTurn(record('', 'c-20261226-1200'), now)).toBe(false)
    expect(isOldTurn(record('', 'c-20261226-1159'), now)).toBe(true)
  })
})

describe('줄의 글', () => {
  const projects = [{ id: 'graph', title: '그래프 색칠' }]
  it('어느 대화인지가 먼저이고, 물음의 기호는 뺀다', () => {
    expect(homeTurnText(chat('2절 다시 쓰기', ''), projects)).toEqual({ title: '2절 다시 쓰기', sub: '그래프 색칠 · 2절을 나눌까요?' })
  })
  it('제목이 프로젝트 이름과 같으면 이름을 두 번 쓰지 않는다', () => {
    expect(homeTurnText(chat('그래프 색칠', ''), projects).sub).toBe('주 대화 · 2절을 나눌까요?')
  })
})

it('「내 차례」의 보기 · 곳 · 펼친 것을 주소로 오간다', () => {
  for (const r of [{ page: 'turns', old: true }, { page: 'turns', confirm: true }, { page: 'turns', place: 'graph', old: true, confirm: true }] as const) expect(parseRoute(href(r))).toEqual(r)
})

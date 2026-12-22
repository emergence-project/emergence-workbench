import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AboutRailCount } from './AboutPage'
import type { ChatRow, FeedbackItem, Task } from './api'
import { needCount, noticesOf } from './NoticeBell'
import { useNoticeCounts } from './noticeCounts'
import { noticeTurns, turnSum, type TurnItem } from './phone/turns'
import { countBadge } from './format'
import { qk } from './queries'

const client = new QueryClient()
client.setQueryData(qk.aboutChecks, { enabled: true, exists: true, sections: {} })
const draw = (node: React.ReactNode) => renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
function Counts() { return useNoticeCounts().filter((n) => (n.n ?? 1) > 0).map((n) => <i key={n.text}>{n.kind}:{n.text}</i>) }

describe('「내 차례」의 셈은 하나 (12/22: 종은 99+, 폰은 16이었다)', () => {
  it('소개의 확인 전인 절은 답할 것이 아니고, 소개 버튼에 옅은 수로 남는다', () => {
    expect(draw(<AboutRailCount />)).toMatch(/class="rail-count pale[^"]*"[^>]*title="소개에서 확인 전인 절 \d+"/)
    expect(draw(<Counts />)).not.toContain('확인 전인')
  })
  it('세 자리 수는 99+로 줄인다 (12/22: 소개 버튼의 195가 띠 끝에서 잘렸다)', () => {
    expect(countBadge(99)).toEqual({ className: 'rail-count', children: '99' })
    expect(countBadge(195, true)).toEqual({ className: 'rail-count pale is-wide', children: '99+' })
  })
  it('폰의 카드가 뜻하는 수를 더하면 종의 수와 같다: 카드가 없는 답할 것도 폰에 온다', () => {
    const now = Date.parse('2026-11-20T12:00:00Z')
    const task = { id: 't', state: 'result' } as unknown as Task
    const asked = { key: 'f', n: 1, date: '2026-11-19', time: '09:00', kind: '수정', target: '홈', text: 'f', status: { state: '확인 필요', ask: '지울까요?', handled_at: '2026-11-19T10:00' } } as FeedbackItem
    const notices = noticesOf({
      records: [{ rid: 'p1', target: 'project', title: 'P', id: 'c-20261119-0900-ab', kind: '질문', by: 'claude', body: '물음' }],
      issues: { tasks: { p1: 1 }, edits: { p1: 2 }, problems: { p1: 3 }, reviews: { p1: 4 } },
      feedback: [asked],
      chats: [{ id: 'c', title: 'c', state: 'waiting', archived: false, updated: '2026-11-20T11:00:00Z' } as ChatRow],
      counts: [{ kind: 'repo', need: true, n: 2, text: '저장소' }, { kind: 'person', need: false, n: 5, text: '추천' }],
    }, now)
    const at = { at: '', rid: 'p1', project: 'P' }
    const own: TurnItem[] = [
      { kind: 'record', key: 'r', ...at, rec: {} as never }, { kind: 'task', key: 't', ...at, task },
      { kind: 'edits', key: 'e', ...at, n: 2 }, { kind: 'flow', key: 'w', ...at, n: 3 }, { kind: 'feedback', key: 'f', at: '', item: asked, turn: 'answer' },
    ]
    const others = noticeTurns(notices)
    expect(others.map((x) => x.key.split(':')[0])).toEqual(expect.arrayContaining(['agent', 'check', 'count']))
    expect(others).toHaveLength(3)
    expect(turnSum([...own, ...others])).toBe(needCount(notices))
    // 확인만은 세지 않는다
    expect(turnSum([{ kind: 'feedback', key: 'x', at: '', item: asked, turn: 'confirm' }])).toBe(0)
  })
})

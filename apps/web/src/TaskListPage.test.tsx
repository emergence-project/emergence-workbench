import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Task } from './api'
import { TaskListView } from './TaskListPage'
import { brokenTask, oldTask, v2Task } from './taskListFixture'

const tasks = [
  brokenTask('broken', 9), v2Task('closed', { top: 'closed', note: 'drop' }, 8),
  v2Task('judge', { top: 'judge', reasons: [{ kind: 'judge', count: 3 }] }, 7, { topic: 't1' }, 'chat-1'), oldTask('old', 'working', 6),
]
const html = (first: React.ComponentProps<typeof TaskListView>['first'] = {}, list: Task[] = tasks, state: 'running' | 'error' | 'idle' = 'running') => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <TaskListView rid="sample" tasks={list} topics={[{ id: 't1', title: '주제 하나' } as never]} chats={[{ id: 'chat-1', state: state as never }]} loaded onAdd={() => undefined} first={first} />
  </QueryClientProvider>)

describe('작업 목록 화면 (명세 108 C3)', () => {
  it('처음은 가로 줄: 머릿줄의 수, 맨 앞 작업 추가, 본문의 첫 문단', () => {
    const h = html()
    expect(h).toContain('작업 4')
    expect(h).toContain('내 차례 1')
    expect(h).toContain('판정 대기 3')
    expect(h.indexOf('data-ui="작업 추가"')).toBeLessThan(h.indexOf('data-ui="작업 카드"'))
    expect(h).toContain('본문 judge')
    expect(h).not.toContain('<table')
  })
  it('가로 줄은 적힌 것만 보인다: 목표 · 주제 · 지금 · 결과 · 다음. 결과가 없으면 「아직 없음」이고 다른 빈 칸은 줄도 없다', () => {
    const full = v2Task('full', { top: 'judge', reasons: [{ kind: 'judge', count: 1 }] }, 7, { topic: 't1', checkpoint: '표를 만드는 중', next: [{ task: '넓히기' }, { task: '뺀 일', dropped: true }, { task: '옮기기' }] })
    full.v2 = { ...full.v2!, sections: { plan: '### 목표\n\n**어디까지** 되나\n\n### 계획\n\n센다', summary: '12개까지 [된다](x.md).\n\n둘째 문단', process: '', issues: '', opinion: '' } }
    const h = html({}, [full])
    for (const x of ['<p>어디까지 되나</p>', '주제 하나', '<dt>지금</dt><dd>표를 만드는 중</dd>', '<dd>12개까지 된다.</dd>', '넓히기<span class="muted"> +1</span>']) expect(h).toContain(x)
    for (const x of ['둘째 문단', '센다']) expect(h).not.toContain(x)
    const bare = html({}, [v2Task('bare', { top: 'agent' }, 1)])
    expect(bare).toContain('아직 없음')
    for (const x of ['<dt>지금</dt>', '<dt>다음</dt>']) expect(bare).not.toContain(x)
  })
  it('「해결 · 닫음 N」 접기 줄은 열린 작업 아래, 손상 작업 위이고 처음에 접혀 있다', () => {
    const h = html(), fold = h.indexOf('data-ui="끝난 작업"')
    expect(h.indexOf('data-ui-item="old"')).toBeLessThan(fold)
    expect(h.indexOf('data-ui-item="broken"')).toBeGreaterThan(fold)
    expect(h).toContain('해결 · 닫음 <span class="n">1</span>')
    expect(h).not.toContain('data-ui-item="closed"')
    expect(html({ filter: 'closed' })).toContain('data-ui-item="closed"')
  })
  it('표 보기도 같은 차례이고 주제는 이름으로 보인다', () => {
    const h = html({ view: 'list' }), fold = h.indexOf('data-ui="끝난 작업"')
    expect(h).toContain('주제 하나')
    expect(h.indexOf('data-ui-item="judge"')).toBeLessThan(h.indexOf('data-ui-item="old"'))
    expect(h.indexOf('data-ui-item="old"')).toBeLessThan(fold)
    expect(h.indexOf('data-ui-item="broken"')).toBeGreaterThan(fold)
  })
  it('형식 태그: 풀지 못하는 파일은 「읽기 전용」, 옛 작업은 「옛 형식」, 형식 2는 없다', () => {
    expect(html({}, [tasks[0]!])).toMatch(/class="[^"]*caution[^"]*"[^>]*>읽기 전용/)
    expect(html({}, [tasks[3]!])).toContain('옛 형식')
    expect(html({}, [tasks[2]!])).not.toMatch(/옛 형식|읽기 전용/)
  })
  it('담당 대화가 일하는 중인지 · 오류인지는 작은 표시로만 (차례로 세지 않는다)', () => {
    expect(html()).toContain('data-ui="일하는 중"')
    const error = html({}, tasks, 'error')
    expect(error).toContain('data-ui="대화 오류"')
    expect(error).toContain('내 차례 1')
    const idle = html({}, tasks, 'idle')
    for (const ui of ['일하는 중', '대화 오류']) expect(idle).not.toContain(`"${ui}"`)
  })
  it('점은 상태 글 앞에 하나뿐이고 상태 글과 고친 때를 다 보인다 (12/22: 주황 점이 제목과 상태에 둘이었다)', () => {
    const judge = [tasks[2]!], confirm = [oldTask('ok', 'result', 5, { endCheck: 'pass' })]
    for (const view of ['cards', 'list'] as const) {
      expect(html({ view }, judge, 'idle').match(/class="g blocked"/g)).toHaveLength(1)
      expect(html({ view }, judge, 'idle')).not.toContain('turn-dot')
      const only = html({ view }, confirm)
      expect(only.match(/turn-dot pale/g)).toHaveLength(1)
      expect(only).not.toContain('class="g ')
    }
    expect(html({}, judge)).toContain('kcard-when')
  })
  it('브리핑 상자와 작업의 종류를 보이지 않고, 목록에서 판정하지 않는다', () => {
    for (const word of ['브리핑', '작업 달력', '승인', '의견 보내기', '명제 증명']) expect(html()).not.toContain(word)
  })
})

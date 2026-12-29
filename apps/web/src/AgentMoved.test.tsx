// 에이전트가 옮긴 노트의 줄 (12/28): 어디 → 어디, 되돌리기, 바뀐 노트 펼치기. 서버는 apps/server/src/agentMoves.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { MovedLine } from '@rw/core/contract/agentMove'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { agentChatsApi, type Chat } from './api'
import { MovedNote, MovedRow } from './AgentMoved'
import { qk } from './queries'

/** 마지막으로 그린 단추들 (이름 → 누르기) */
const pressed = new Map<string, () => void>()
vi.mock('./parts/Button', async (orig) => {
  const real = await orig<typeof import('./parts/Button')>()
  const spy = (p: object) => { const ui: unknown = Reflect.get(p, 'data-ui'), run: unknown = Reflect.get(p, 'onClick'); if (typeof ui === 'string' && typeof run === 'function') pressed.set(ui, () => { run() }) }
  return { ...real, Button: (p: Parameters<typeof real.Button>[0]) => { spy(p); return real.Button(p) }, TextButton: (p: Parameters<typeof real.TextButton>[0]) => { spy(p); return real.TextButton(p) } }
})
const flashed = vi.hoisted(() => vi.fn()) // 알림은 창(window)이 있어야 뜬다
vi.mock('./flash', async (orig) => ({ ...await orig<typeof import('./flash')>(), flash: flashed }))
afterEach(() => { pressed.clear(); vi.restoreAllMocks() })

const UNDO = '옮긴 노트 되돌리기', MORE = '옮기며 바뀐 노트'
const line = (more: Partial<MovedLine> = {}): MovedLine => ({
  kind: 'moved', at: '2026-12-28T00:00:00', id: 'm1', title: '켐피 사슬', undo: 'u',
  from: { rid: '_library', doc: 'concepts/kempe', place: '지식 라이브러리 › 그래프 이론' }, to: { rid: 'p', doc: 'workbench/topics/t/kempe/note.md', place: '네 색 문제 › 배치' },
  links: [{ rid: 'p', doc: 'a', title: '다섯 색 정리' }], breaks: [{ rid: '_library', doc: 'b', title: '문제의 역사', why: 'locked' }], ...more,
})
const row = (it: MovedLine, o: { here?: boolean; busy?: boolean; open?: boolean; onToggle?: () => void } = {}) =>
  renderToStaticMarkup(<MovedRow it={it} here busy={false} open={false} onToggle={() => undefined} onUndo={() => undefined} {...o} />)

it('어디서 어디로 갔는지와 바뀐 노트의 수를 보이고, 누르면 노트와 끊긴 까닭이 펼쳐진다', () => {
  const toggle = vi.fn(), shut = row(line(), { onToggle: toggle })
  for (const x of ['노트 옮김', '켐피 사슬', '지식 라이브러리 › 그래프 이론', '네 색 문제 › 배치', '링크를 고친 노트 1 · 끊긴 링크 1', 'aria-expanded="false"', '되돌리기']) expect(shut).toContain(x)
  expect(shut).not.toContain('다섯 색 정리')
  pressed.get(MORE)!()
  expect(toggle).toHaveBeenCalledTimes(1)
  const wide = row(line(), { open: true })
  for (const x of ['다섯 색 정리', '문제의 역사', '잠긴 노트라 고치지 않음', 'aria-expanded="true"']) expect(wide).toContain(x)
  expect(row(line({ links: [], breaks: [] }))).not.toContain(MORE)
})

it('제목을 바꾼 줄은 자리 대신 옛 제목과 새 제목을 보이고, 되돌리면 옛 제목으로 보인다', () => {
  const at = { rid: 'p', doc: 'workbench/notes/kempe/note.md', place: '네 색 문제 › 주제 없음' }, renamed = (more: Partial<MovedLine> = {}) => row(line({ was: '사슬 논법', from: at, to: at, ...more }))
  for (const x of ['노트 제목 바꿈', '<span>사슬 논법</span>', '<b>켐피 사슬</b>', '링크를 고친 노트 1', '되돌리기']) expect(renamed()).toContain(x)
  expect(renamed()).not.toContain(at.place)
  const undone = renamed({ answer: 'undone' })
  for (const x of ['제목 바꾼 것을 되돌림', '사슬 논법', at.place]) expect(undone).toContain(x)
  expect(undone).not.toContain('켐피 사슬')
})

it('되돌렸거나 되돌릴 수 없으면 단추가 없다', () => {
  const undone = row(line({ answer: 'undone' }))
  expect(undone).toContain('옮긴 것을 되돌림')
  expect(undone).not.toContain('네 색 문제')
  const stale = row(line({ stale: true }))
  expect(stale).toContain('되돌릴 기록이 남아 있지 않음')
  for (const html of [undone, stale, row(line(), { here: false })]) expect(html).not.toContain(UNDO)
  expect(row(line(), { busy: true })).toMatch(/disabled=""[^>]*>되돌리는 중…/)
})

it('「되돌리기」는 그 줄을 되돌려 대화를 새로 보이고, 실패하면 까닭을 알린다', async () => {
  const client = new QueryClient(), chat = { id: 'c1', rid: 'p', items: [] } as unknown as Chat, onError = vi.fn()
  const draw = () => renderToStaticMarkup(<QueryClientProvider client={client}><MovedNote chat={chat} it={line()} onError={onError} /></QueryClientProvider>)
  const next = { ...chat, title: '되돌린 뒤' }
  const sent = vi.spyOn(agentChatsApi, 'undoMoved').mockResolvedValueOnce({ chat: next, skipped: [] }).mockRejectedValueOnce(new Error('그 뒤에 이 노트를 고쳐서 되돌리지 않았습니다'))
  draw()
  pressed.get(UNDO)!()
  await vi.waitFor(() => expect(client.getQueryData(qk.agentChat('c1'))).toEqual(next))
  expect(sent).toHaveBeenCalledWith('c1', 'm1')
  await vi.waitFor(() => expect(flashed).toHaveBeenCalledWith('되돌렸습니다'))
  expect(onError).not.toHaveBeenCalled()
  pressed.get(UNDO)!()
  await vi.waitFor(() => expect(onError).toHaveBeenCalledWith('그 뒤에 이 노트를 고쳐서 되돌리지 않았습니다'))
})

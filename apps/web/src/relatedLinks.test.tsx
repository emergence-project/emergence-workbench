// 대화의 관련 노트 · 노트의 관련 대화 (12/28 사용자 승인 시안 related-notes)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
vi.mock('./NoteHistory', () => ({ useNoteHistory: () => ({ on: false, picked: [] }), setNoteHistory: () => {} }))
const seen = vi.hoisted(() => ({ asked: [] as unknown[][], chats: [] as unknown[], beside: [] as unknown[][], went: [] as unknown[] }))
vi.mock('./AgentChatParts', async (orig) => ({ ...(await orig<object>()), useChatList: (...a: unknown[]) => { seen.asked.push(a); return { data: { chats: seen.chats } } } }))
vi.mock('./agentPanelOpen', async (orig) => ({ ...(await orig<object>()), openChatInSidebar: (...a: unknown[]) => { seen.beside.push(a) } }))
vi.mock('./router', async (orig) => ({ ...(await orig<object>()), go: (r: unknown) => { seen.went.push(r) } }))
import type { Chat, ChatRow, NoteRow } from './api'
import { changedIn, ChatNotes, ChatTasks, chatsOfNote, hasLinks, notesOfChat, openRelatedChat, RelatedChats, useChatsOfNote, type ChatLinks } from './RelatedLinks'

const note = (file: string, title: string) => ({ id: title, file, title }) as unknown as NoteRow
const edit = (file: string, at: string) => ({ kind: 'edit', file, at, parts: [], added: 1, removed: 0 })
const row = (id: string, rid: string, changed: string[], updated: string, state = 'idle') => ({ id, title: id, rid, changed, updated, state }) as unknown as ChatRow
const A = 'workbench/topics/t/one/note.md', B = 'workbench/topics/t/two/note.md'

describe('이어진 것 찾기', () => {
  it('다른 프로젝트의 파일은 앞에 프로젝트가 붙어 있다', () => {
    expect(changedIn({ rid: 'p', changed: [A, `q:${B}`, 'code/a:b.py'] })).toEqual([{ rid: 'p', file: A }, { rid: 'q', file: B }, { rid: 'p', file: 'code/a:b.py' }])
  })
  it('고친 노트만 마지막에 고친 것부터, 코드 파일과 지운 노트는 뺀다', () => {
    const chat = { rid: 'p', changed: [A, 'code/run.py', B, 'workbench/notes/gone/note.md'], items: [edit(B, '2026-12-01T00:00:00Z'), edit(A, '2026-12-02T00:00:00Z'), edit(B, '2026-12-03T00:00:00Z')] } as unknown as Chat
    const found = notesOfChat(chat, () => [note(A, '하나'), note(B, '둘')])
    expect(found.map((x) => [x.note.title, x.at])).toEqual([['둘', '2026-12-03T00:00:00Z'], ['하나', '2026-12-02T00:00:00Z']])
  })
  it('주제를 옮긴 노트도 잇고, 고침 줄이 잘려 때를 모르면 때 없이 보인다', () => {
    const chat = { rid: 'p', changed: ['workbench/notes/one/note.md'], items: [] } as unknown as Chat
    expect(notesOfChat(chat, () => [note(A, '하나')])).toEqual([{ rid: 'p', note: note(A, '하나') }])
  })
  it('노트를 고친 대화는 최근 것부터, 다른 프로젝트의 같은 이름은 잇지 않는다', () => {
    const chats = [row('old', 'p', [A], '2026-12-01'), row('new', 'q', [`p:${A}`], '2026-12-05'), row('other', 'q', [A], '2026-12-06'), row('b', 'p', [B], '2026-12-07')]
    expect(chatsOfNote(chats, 'p', A).map((c) => c.id)).toEqual(['new', 'old'])
  })
  // 서버가 적는 꼴 (agentItems.ts noteConcept): 지식의 대화는 파일만, 중앙은 앞에 라이브러리를 붙인다
  it('개념노트를 고친 대화는 지식의 대화와 중앙 대화 모두 잇는다', () => {
    const file = 'concepts/planar-graph.md'
    const chats = [row('lib', '_library', [file], '2026-12-01'), row('central', '_central', [`_library:${file}`], '2026-12-02'), row('other', 'p', [file], '2026-12-03')]
    expect(chatsOfNote(chats, '_library', file).map((c) => c.id)).toEqual(['central', 'lib'])
  })
})

describe('노트를 고친 대화를 찾고 여는 곳', () => {
  const file = 'concepts/planar-graph.md'
  const found = (rid: string, f: string) => {
    let ids: string[] = []
    const Probe = () => { ids = useChatsOfNote(rid, f).map((c) => c.id); return null }
    renderToStaticMarkup(<Probe />)
    return ids
  }
  it('라이브러리의 노트는 모든 곳의 대화에서, 프로젝트의 노트는 그 프로젝트의 대화에서 찾는다', () => {
    seen.asked = []
    seen.chats = [row('lib', '_library', [file], '2026-12-01'), row('central', '_central', [`_library:${file}`], '2026-12-02'), row('here', 'p', [A], '2026-12-03')]
    expect(found('_library', file)).toEqual(['central', 'lib'])
    expect(found('p', A)).toEqual(['here'])
    expect(seen.asked).toEqual([[undefined, false], ['p', true]])
  })
  // rid = 옆에 있는 대화 칸의 프로젝트. 프로젝트에서 연 개념노트도 그 프로젝트다 (ConceptNoteSide.tsx)
  it('그 칸이 보이는 프로젝트의 대화만 옆에서 열고, 다른 프로젝트 · 중앙 · 지식의 대화는 에이전트 화면에서 연다', () => {
    seen.beside = []; seen.went = []
    openRelatedChat('p', { id: 'mine', rid: 'p' })
    openRelatedChat('_library', { id: 'lib', rid: '_library' })
    expect(seen.beside).toEqual([['p', 'mine'], ['_library', 'lib']])
    expect(seen.went).toEqual([])
    for (const [here, rid] of [['p', 'q'], ['p', '_library'], ['p', '_central'], ['_library', 'p'], ['_library', '_central']] as const) openRelatedChat(here, { id: `${here}>${rid}`, rid })
    expect(seen.beside).toHaveLength(2)
    expect(seen.went).toEqual(['p>q', 'p>_library', 'p>_central', '_library>p', '_library>_central'].map((id) => ({ page: 'agent', id })))
  })
})

describe('링크 보기가 있는 대화', () => {
  it('연구 프로젝트의 대화와 앱을 고치는 대화다 (명세 155)', () => {
    expect(['p', '_app', '_central', '_debate', '_library', undefined].map(hasLinks)).toEqual([true, true, false, false, false, false])
  })
})

describe('목록', () => {
  const draw = (n: React.ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{n}</QueryClientProvider>)
  const chat = { id: 'c', rid: 'p' } as unknown as Chat
  const links = (over: Partial<ChatLinks>): ChatLinks => ({ notes: [], tasks: [], outputs: [], ...over })
  it('노트는 누르는 초록 링크 칩이고, 빈 묶음은 숨는다', () => {
    const html = draw(<ChatNotes chat={chat} links={links({ notes: [{ rid: 'p', note: note(A, '하나') }] })} />)
    expect(html).toMatch(/<button[^>]*data-ui="관련 노트 링크"[^>]*class="doc-chip link-chip lc-research"/)
    expect(html).not.toContain('관련 작업')
  })
  it('작업은 따로, 고친 노트와 건넨 작업물은 한 보기에 이 차례로 나온다', () => {
    const tasks = [{ id: 't1', title: '확인', state: '진행' }] as unknown as ChatLinks['tasks']
    const outputs = [{ id: 'o1', name: '표.csv', updated: '2026-12-28T00:00:00Z' }] as unknown as ChatLinks['outputs']
    const all = links({ tasks, outputs, notes: [{ rid: 'p', note: note(A, '하나') }] })
    const sections = (html: string) => [...html.matchAll(/<section[^>]*data-ui="([^"]+)"/g)].map((m) => m[1])
    expect(sections(draw(<ChatTasks chat={chat} links={all} />))).toEqual(['관련 작업'])
    const html = draw(<ChatNotes chat={chat} links={all} />)
    expect(sections(html)).toEqual(['관련 노트', '관련 작업물'])
    for (const name of ['고친 노트', '건넨 작업물']) expect(html).toContain(name)
  })
  it('다섯을 넘으면 접고, 하나도 없으면 까닭을 알린다', () => {
    const notes = Array.from({ length: 7 }, (_, i) => ({ rid: 'p', note: note(`${i}/note.md`, `n${i}`) }))
    expect(draw(<ChatNotes chat={chat} links={links({ notes })} />)).toContain('2개 더 보기')
    for (const View of [ChatNotes, ChatTasks]) expect(draw(<View chat={chat} links={links({})} />)).toContain('이 대화 링크 없음')
  })
  it('관련 대화는 도는 중이면 상태, 아니면 때를 보인다', () => {
    const html = draw(<RelatedChats rid="p" chats={[row('run', 'p', [A], new Date().toISOString(), 'running'), row('rest', 'p', [A], new Date().toISOString())]} />)
    expect(html).toContain('작업 중')
    expect(html).toContain('방금')
    expect(html).toContain('lc-talk')
  })
})

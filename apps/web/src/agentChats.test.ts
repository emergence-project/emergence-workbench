import { describe, expect, it } from 'vitest'
import { commentMessage } from './AgentChanges'
import { effortsOf, notifyWhy, fitEffort, modelName } from './AgentChats'
import { answerCount, stateName, USER_WAIT } from './AgentChatParts'
import { tokensName } from './agentTokens'
import { answerText, chatLog, procName, procSummary, stepsSummary } from './WorkLog'
import { trustChoices } from '@rw/core'
import { nextTrust, sideQuestion } from './ChatComposer'
import { menuAt } from './parts/CaretMenu'
import { trustOf } from './chatTrust'
import { menuPlace } from './menuPlace'
import { chatIsolated, familyName, familyOf, modelFamilies, pickFamily, readyAgent } from './AgentPick'

describe('열지 않은 주 대화의 상태 이름', () => {
  it('쉴 때만 「열면 기본 점검 시작」, 중앙의 말로 일하거나 물을 때는 그 상태를 보인다 (12/28 피드백)', () => {
    const c = { state: 'idle' as const, unopened: true }
    const rest = stateName(c)
    expect(rest).toContain('기본 점검')
    expect(stateName({ ...c, state: 'running' })).toBe(stateName({ state: 'running' }))
    expect(stateName({ ...c, state: 'error' })).toBe(stateName({ state: 'error' }))
    expect(stateName({ ...c, state: 'waiting' })).toBe(stateName({ state: 'waiting' }))
    expect(stateName({ ...c, asks: true })).toBe(USER_WAIT())
  })
})

describe('에이전트 입력란', () => {
  it('곁 질문은 /곁 · /btw 뒤의 글, 빈 질문 · 다른 명령은 아니다', () => {
    expect(sideQuestion('/곁 이건 뭐야?')).toBe('이건 뭐야?')
    expect(sideQuestion(' /btw what is $6.29?\nreally ')).toBe('what is $6.29?\nreally')
    expect(sideQuestion('/곁 ')).toBeUndefined()
    expect(sideQuestion('/곁질문')).toBeUndefined()
    expect(sideQuestion('/compact')).toBeUndefined()
  })
  it('/ 명령은 맨 앞에서만, @ 붙이기는 낱말 앞 어디서나 연다', () => {
    expect(menuAt('/계', 2)).toEqual({ kind: '/', start: 0, query: '계' })
    expect(menuAt('이것 /계', 5)).toBeNull()
    expect(menuAt('이 노트 @kem', 9)).toEqual({ kind: '@', start: 5, query: 'kem' })
    expect(menuAt('메일 a@b', 6)).toBeNull()
    expect(menuAt('@kem 다음', 9)).toBeNull()
  })
  it('권한: 읽기 전용이면 모드와 상관없이 읽기만', () => {
    expect(trustOf({ write: 'read', mode: 'edit' })).toBe('read')
    expect(trustOf({ write: 'notes', mode: 'plan' })).toBe('plan')
  })
  it('⇧⇥는 권한을 메뉴 차례로 돌린다: 격리된 대화는 맡기기 → 계획 먼저 → 읽기만, 격리가 없으면 묻기도 (명세 138)', () => {
    const boxed = trustChoices({ isolated: true, claude: true }), open = trustChoices({ claude: true }), codex = trustChoices({ isolated: true, claude: false })
    expect(nextTrust('auto', boxed)).toBe('plan')
    expect(nextTrust('plan', boxed)).toBe('read')
    expect(nextTrust('read', boxed)).toBe('auto')
    expect(nextTrust('auto', open)).toBe('ask')
    expect(nextTrust('ask', open)).toBe('plan')
    expect(nextTrust('auto', codex)).toBe('read')
    // 옛 값(편집 자동)으로 도는 대화: 메뉴 끝에 붙어 있고, 다음은 맡기기
    expect(nextTrust('edit', trustChoices({ isolated: true, claude: true, now: 'edit' }))).toBe('auto')
  })
  it('열린 대화의 격리: 세션을 연 적이 있으면 그때 적힌 값, 아직 없으면 새 대화와 같은 판정 (명세 138 PR 3 검토)', () => {
    const on = { isolation: { ready: true, kinds: { central: 'on', project: 'on', sub: 'on', feedback: 'off', screen: 'off', app: 'off', record: 'on' } } } as unknown as Parameters<typeof chatIsolated>[1]
    // 만든 직후 · 이 칸이 생기기 전의 대화: 그 종류의 격리가 켜진 Claude 대화는 셋만 보인다
    expect(chatIsolated({ rid: 'p', agent: 'claude-code' }, on)).toBe(true)
    expect(chatIsolated({ rid: 'p', agent: 'claude-code', record: { id: 'r' } }, on)).toBe(true)
    expect(trustChoices({ isolated: chatIsolated({ rid: 'p', agent: 'claude-code' }, on), claude: true })).toEqual(['auto', 'plan', 'read'])
    // 모르는 쪽은 「묻기」를 보인다: 격리가 꺼진 종류, Codex, 설정을 못 읽음, 서버가 따로 있어 어디서 도는지 모름
    expect(chatIsolated({ rid: '_app', agent: 'claude-code' }, on)).toBeUndefined()
    expect(chatIsolated({ rid: 'p', agent: 'codex' }, on)).toBeUndefined()
    expect(chatIsolated({ rid: 'p', agent: 'claude-code' }, undefined)).toBeUndefined()
    expect(chatIsolated({ rid: 'p', agent: 'claude-code' }, { ...on!, place: { server: 's' } })).toBeUndefined()
    // 세션이 적은 값이 이긴다
    expect(chatIsolated({ rid: 'p', agent: 'claude-code', isolated: false }, on)).toBeUndefined()
    expect(chatIsolated({ rid: '_app', agent: 'claude-code', isolated: true }, on)).toBe(true)
  })
  it('모델 이름: 기본은 실제 모델을 붙이고, 버전마다 따로, 생각 깊이는 그 모델이 받는 것만', () => {
    const list = [
      { value: 'default', name: 'Default (recommended)', desc: '', resolved: 'claude-opus-5-5', efforts: ['low' as const, 'max' as const] },
      { value: 'opus', name: 'Opus 5.5', desc: '', resolved: 'claude-opus-5-5', efforts: ['low' as const, 'max' as const] },
      { value: 'claude-opus-5', name: 'Opus 5', desc: '', resolved: 'claude-opus-5' },
    ]
    expect(modelName('default', list)).toBe('기본 (Opus 5.5)')
    expect(modelName('claude-opus-5', list)).toBe('Opus 5')
    expect(modelName('claude-old-1', list)).toBe('claude-old-1')
    expect(modelName('default', [])).toBe('기본 모델')
    expect(effortsOf('opus', list)).toEqual(['low', 'max'])
    expect(effortsOf('claude-opus-5', list)).toEqual([])
    expect(effortsOf('claude-old-1', list)).toEqual(['low', 'medium', 'high'])
    // 모델을 바꾸면 받지 않는 생각 깊이는 보통으로
    expect(fitEffort('max', ['low', 'medium', 'high'])).toEqual({ effort: 'medium' })
    expect(fitEffort('high', ['low', 'medium', 'high'])).toEqual({})
    expect(fitEffort('max', [])).toEqual({})
  })
  it('알림은 일하던 대화가 내 차례 · 끝남 · 오류가 될 때만', () => {
    expect(notifyWhy('running', { state: 'waiting', wait: 'plan' })).toBe('사용자 대기')
    expect(notifyWhy('running', { state: 'waiting', wait: 'ask', waiting: { kind: 'ask', text: 'git push' } })).toBe('사용자 대기 · 허락: git push')
    expect(notifyWhy('running', { state: 'idle' })).toBe('답을 마쳤습니다')
    expect(notifyWhy('waiting', { state: 'error' })).toBe('오류로 멈췄습니다')
    expect(notifyWhy('waiting', { state: 'running' })).toBeNull()
    expect(notifyWhy('stopped', { state: 'idle' })).toBeNull()
    expect(notifyWhy(undefined, { state: 'idle' })).toBeNull()
  })
  it('클라우드로 옮긴 때는 알리지 않고, 결과가 오면 알린다 (명세 154)', () => {
    const cloud = (state: 'enter' | 'working' | 'ready') => ({ cloud: { kind: 'claude' as const, state, since: '2026-12-27T10:00:00Z' } })
    for (const s of ['enter', 'working'] as const) expect(notifyWhy('queued', { state: 'idle', ...cloud(s) })).toBeNull()
    expect(notifyWhy('running', { state: 'idle', ...cloud('ready') })).toBe('답을 마쳤습니다')
    // 클라우드가 새로 물은 때에만 한 번
    const ask = { state: 'idle' as const, cloud: { ...cloud('working').cloud, news: { ask: '둘 중 무엇?' } }, waiting: { kind: 'question' as const, text: '둘 중 무엇?' } }
    expect(notifyWhy('running', ask, true)).toBe('Claude 클라우드 · 물어볼 것 있음 · 질문: 둘 중 무엇?')
    expect(notifyWhy('running', ask)).toBeNull()
  })
  it('토큰 수는 짧게', () => {
    expect(tokensName(950)).toBe('950')
    expect(tokensName(4_250)).toBe('4.3k')
    expect(tokensName(48_200)).toBe('48k')
    expect(tokensName(1_250_000)).toBe('1.3M')
  })
  it('입력란 메뉴는 패널 · 창 끝에서 잘리지 않게 뒤집고 민다', () => {
    // 입력란 메뉴(PopButton)는 띄움 층에 위로 열고 단추 왼쪽에 맞춘다 (12/14 Popover)
    const view = { width: 1200, height: 700 }
    const opts = { up: true, align: 'start' as const }
    expect(menuPlace({ top: 600, bottom: 626, left: 920, right: 980 }, { width: 200, height: 250 }, view, opts)).toEqual({ left: 920, bottom: 104 })
    // 위가 모자라면(새 대화 입력란) 아래로 뒤집고, 오른쪽 끝을 넘으면 왼쪽으로 민다
    expect(menuPlace({ top: 180, bottom: 206, left: 1050, right: 1110 }, { width: 280, height: 250 }, view, opts)).toEqual({ left: 916, top: 210 })
    // 위아래 다 모자라면 넓은 쪽에 들어갈 높이까지
    expect(menuPlace({ top: 300, bottom: 326, left: 920, right: 980 }, { width: 200, height: 500 }, view, opts)).toEqual({ left: 920, top: 330, maxHeight: 366 })
  })
  it('바뀐 곳 코멘트는 번호 붙은 지시와 고른 글로 보낸다', () => {
    const m = commentMessage([{ file: 'notes/a/note.md', old: 'x', new: 'y', text: '날짜 대신 커밋' }])
    expect(m.text).toContain('1. notes/a/note.md: 날짜 대신 커밋')
    expect(m.attach?.[0]).toMatchObject({ kind: 'selection', ref: 'notes/a/note.md', text: '- x\n+ y' })
  })
  it('도구 묶음은 걸린 시간 · 읽기 · 도구 · 하위 에이전트 · 범위 밖으로 줄인다', () => {
    const at = '2026-10-21T10:00:00Z'
    const items = [
      { kind: 'step' as const, at, tool: 'Read', summary: 'a' },
      { kind: 'step' as const, at, tool: 'Task', summary: '찾기' },
      { kind: 'step' as const, at, tool: 'Grep', summary: 'b', outside: true, sub: true },
      { kind: 'step' as const, at, tool: 'Bash', summary: 'c' },
    ]
    const later = '2026-10-21T10:00:12Z'
    const { blocks, log } = chatLog([...items, { kind: 'todos', at, todos: [] }, { kind: 'text', at: later, text: '끝' }, items[0]!])
    expect(blocks.map((b) => b.kind)).toEqual(['proc', 'one', 'proc'])
    expect(log[0]).toMatchObject({ kind: 'steps', until: later })
    expect(stepsSummary(items, later)).toBe('12초 동안 일함 · 읽기 2번 · 도구 1번 · 하위 에이전트 1 · 범위 밖 1')
  })
  it('생각 · 도구는 작업 로그로 빼고, 이어진 과정은 대화에 「과정 n–m」 한 줄로 남긴다', () => {
    const at = (s: number) => `2026-11-20T10:00:${String(s).padStart(2, '0')}Z`
    const step = (s: number) => ({ kind: 'step' as const, at: at(s), tool: 'Read', summary: `r${s}` })
    const { blocks, log } = chatLog([
      { kind: 'user', at: at(0), text: '해 줘' },
      { kind: 'think', at: at(1), text: '먼저 읽자' },
      step(2), step(3),
      { kind: 'think', at: at(5), text: '고치자' },
      step(6),
      { kind: 'text', at: at(9), text: '끝냈습니다' },
    ])
    expect(log.map((e) => [e.n, e.kind])).toEqual([[1, 'think'], [2, 'steps'], [3, 'think'], [4, 'steps']])
    expect(log[1]).toMatchObject({ until: at(5) })
    expect(log[3]).toMatchObject({ until: at(9) })
    expect(blocks.map((b) => (b.kind === 'proc' ? `${b.from}-${b.to}` : b.kind === 'edits' || b.kind === 'stopped' ? b.kind : b.item.kind))).toEqual(['user', '1-4', 'text'])
    expect(procName(1, 4)).toBe('과정 1–4')
    expect(procSummary(log)).toBe('8초 동안 일함 · 읽기 3번')
  })
  it('끝난 차례: 마지막 도구 뒤 글은 답 말풍선 하나(차례 끝 줄을 품음), 그 앞 글은 과정 안 중간 보고 (12/2 시안 E)', () => {
    const at = (s: number) => `2026-12-02T15:46:${String(s).padStart(2, '0')}Z`
    const step = (s: number) => ({ kind: 'step' as const, at: at(s), tool: 'Bash', summary: `b${s}` })
    const items = [
      { kind: 'user' as const, at: at(0), text: '돌려 줘' },
      step(1),
      { kind: 'text' as const, at: at(2), text: '차수 4까지는 같습니다' },
      step(3),
      { kind: 'text' as const, at: at(4), text: '하위 글', sub: true },
      step(5),
      { kind: 'text' as const, at: at(6), text: '맞습니다.' },
      { kind: 'text' as const, at: at(7), text: '| a | b |\n|---|---|\n| 1 | 2 |' },
      { kind: 'result' as const, at: at(8), ok: true, seconds: 8 },
      { kind: 'user' as const, at: at(9), text: '하나 더' },
      step(10),
      { kind: 'text' as const, at: at(11), text: '도는 중' },
    ]
    const { blocks, log } = chatLog(items)
    expect(blocks.map((b) => b.kind)).toEqual(['one', 'proc', 'answer', 'one', 'proc', 'one'])
    const answer = blocks[2]!
    if (answer.kind !== 'answer') throw new Error('answer')
    expect(answerText(answer)).toBe('맞습니다.\n\n| a | b |\n|---|---|\n| 1 | 2 |')
    expect(answer.result).toMatchObject({ kind: 'result', ok: true })
    expect(blocks[1]).toMatchObject({ kind: 'proc', from: 1, to: 3 })
    expect(log.map((e) => [e.n, e.kind, e.notes?.map((x) => x.text)])).toEqual([[1, 'steps', ['차수 4까지는 같습니다']], [2, 'steps', ['하위 글']], [3, 'steps', undefined], [4, 'steps', undefined]])
    expect(procSummary(log.slice(0, 3))).toBe('5초 동안 일함 · 도구 3번 · 중간 보고 1')
    // 아직 도는 차례의 글은 말풍선 없이 지금처럼
    expect(blocks[5]).toMatchObject({ kind: 'one', item: { kind: 'text', text: '도는 중' } })
  })
  it('앱 고치기 대화: 끝난 차례의 고친 파일은 답 아래 하나로 모으고(같은 파일은 합침), 도는 차례는 줄 그대로 (12/26)', () => {
    const at = '2026-12-26T02:00:00Z'
    const step = { kind: 'step' as const, at, tool: 'Bash', summary: 'b' }
    const edit = (file: string, added: number, via?: 'command') => ({ kind: 'edit' as const, at, file, parts: [], added, removed: 1, ...(via && { via }) })
    const result = { kind: 'result' as const, at, ok: true }
    const user = { kind: 'user' as const, at, text: '고쳐 줘' }
    const items = [user, step, edit('a.ts', 1), step, edit('b.ts', 2), { kind: 'text' as const, at, text: '고쳤습니다' }, edit('a.ts', 4, 'command'), result, user, step, edit('c.ts', 1), result, user, edit('d.ts', 1)]
    const { blocks } = chatLog(items, true)
    expect(blocks.map((b) => (b.kind === 'one' ? b.item.kind : b.kind))).toEqual(['user', 'proc', 'answer', 'user', 'proc', 'result', 'edits', 'user', 'edit'])
    expect(blocks[2]).toMatchObject({ edits: [{ file: 'a.ts', added: 5, removed: 2 }, { file: 'b.ts', added: 2, removed: 1 }] })
    expect(blocks[6]).toEqual({ kind: 'edits', edits: [{ file: 'c.ts', added: 1, removed: 1 }] })
    // 연구 대화: 끝난 차례의 노트는 답 아래 「노트 n」으로 모으고(12/28), 명령으로 고친 파일과 도는 차례만 줄 그대로
    const talk = chatLog(items).blocks
    expect(talk.flatMap((b) => (b.kind === 'one' && b.item.kind === 'edit' ? [b.item.file] : []))).toEqual(['a.ts', 'd.ts'])
    expect(talk.find((b) => b.kind === 'answer')).toMatchObject({ notes: [{ kind: 'note', file: 'a.ts' }, { kind: 'note', file: 'b.ts' }] })
  })
})

describe('새 대화의 에이전트', () => {
  const k = (id: 'claude-code' | 'codex' | 'gemini', installed: boolean, login?: boolean) => ({ id, installed, ...(login !== undefined && { login }) })
  it('고른 것이 없으면 깔리고 로그인한 첫째로, 고른 것이 있거나 목록을 모르면 그대로', () => {
    // 설치 파일로 깐 앱: Claude는 없고 Codex만 ChatGPT로 로그인
    expect(readyAgent('claude-code', [k('claude-code', false), k('codex', true, true), k('gemini', false, false)])).toBe('codex')
    // 로그인을 모르면 깔린 첫째
    expect(readyAgent('claude-code', [k('claude-code', false), k('codex', true, false), k('gemini', true)])).toBe('gemini')
    expect(readyAgent('claude-code', [k('claude-code', false), k('codex', true, false)])).toBe('codex')
    expect(readyAgent('codex', [k('claude-code', true), k('codex', true, false)])).toBeUndefined()
    expect(readyAgent('claude-code', undefined)).toBeUndefined()
    expect(readyAgent('claude-code', [k('claude-code', false), k('codex', false)])).toBeUndefined()
  })
  it('깔렸지만 로그인하지 않았으면 로그인한 것이 확실한 다른 에이전트로 (12/12, 명세 85)', () => {
    // 앱에 딸려 온 Claude는 로그인하지 않았고 Gemini 키만 넣은 컴퓨터
    expect(readyAgent('claude-code', [k('claude-code', true, false), k('codex', false), k('gemini', true, true)])).toBe('gemini')
    // 다른 것도 로그인을 모르거나 안 했으면 그대로
    expect(readyAgent('claude-code', [k('claude-code', true, false), k('codex', true), k('gemini', true, false)])).toBeUndefined()
    // 로그인을 모르면 그대로 (11/8과 같음)
    expect(readyAgent('codex', [k('claude-code', true, true), k('codex', true)])).toBeUndefined()
  })
})

describe('모델과 생각 깊이 나누기 (11/9 11:07)', () => {
  const codex = [
    { value: 'default', name: '기본 모델', desc: '', resolved: 'gpt-6-astra/ultra' },
    { value: 'gpt-6-astra/medium', name: 'GPT-6 Astra (medium)', desc: '' },
    { value: 'gpt-6-astra/ultra', name: 'GPT-6 Astra (ultra)', desc: '', resolved: 'gpt-6-astra/ultra' },
    { value: 'gpt-5-codex/high', name: 'GPT-5 Codex (high)', desc: '' },
  ]
  it('Codex의 모델/깊이 id를 모델로 묶고 깊이를 그 아래에', () => {
    const f = modelFamilies(codex)
    expect(f.map((x) => x.name)).toEqual(['기본 모델', 'GPT-6 Astra', 'GPT-5 Codex'])
    expect(f[1]!.variants.map((v) => v.suffix)).toEqual(['medium', 'ultra'])
  })
  it('기본은 실제로 도는 모델 이름과 깊이', () => {
    expect(familyName('default', codex)).toMatch(/GPT-6 Astra/)
    expect(familyName('default', codex)).not.toMatch(/ultra/)
    expect(familyOf('default', codex).suffix).toBe('ultra')
  })
  it('모델을 바꾸면 지금 깊이를 지키고, 없으면 medium · 첫째', () => {
    const [, astra, gpt5] = modelFamilies(codex)
    expect(pickFamily(astra!, 'ultra')).toBe('gpt-6-astra/ultra')
    expect(pickFamily(astra!, 'low')).toBe('gpt-6-astra/medium')
    expect(pickFamily(gpt5!, 'ultra')).toBe('gpt-5-codex/high')
  })
  it('Claude 모델은 깊이 묶음이 없다', () => {
    const f = modelFamilies([{ value: 'opus', name: 'Opus 5.5', desc: '' }])
    expect(f[0]!.variants).toEqual([])
    expect(pickFamily(f[0]!, 'high')).toBe('opus')
  })
})

describe('사이드바 에이전트 줄의 수 (명세 59)', () => {
  it('이 프로젝트에서 답할 대화만 센다: 허락 · 계획을 기다리거나 에이전트가 물음, 보관한 것과 다른 프로젝트는 빼고', () => {
    const list = [
      { rid: 'p', state: 'waiting' as const, archived: false },
      { rid: 'p', state: 'idle' as const, archived: false, wait: 'plan' as const },
      { rid: 'p', state: 'idle' as const, archived: false, asks: true },
      { rid: 'p', state: 'idle' as const, archived: false },
      { rid: 'p', state: 'waiting' as const, archived: true },
      { rid: 'q', state: 'waiting' as const, archived: false, scope: { also: ['p'] } },
    ]
    expect(answerCount(list, 'p')).toBe(3)
    expect(answerCount(list, 'q')).toBe(1)
    expect(answerCount(undefined, 'p')).toBe(0)
  })
})

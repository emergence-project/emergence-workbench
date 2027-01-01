import { withActions } from './agentPrompts.js'
import fs from 'node:fs'
import { NO_LOCAL_BRIEF } from './researchBrief.js'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ChatScope } from '@rw/core/contract/agentChats'
import { AgentChats, inList, briefFor, describeStep, editOf, inScope, judge, promptFor, promptOf, scopeDir, sidePrompt, todosOf, type AgentRunner, type PolicyCtx, type RunEvent, type RunInput, type Turn } from './agentChats.js'
import { PLAN_NOT_SHOWN } from './planNotice.js'
import { choicesOf, eventsOf, withoutDefault } from './agentRunner.js'
import { buildApp } from './app.js'
import { setUiSource } from './agentUiFiles.js'
import { shareItems, SharedChats } from './agentShare.js'
import { ClaudeAccounts } from './claudeAccounts.js'
import { fixture } from './testkit.js'

const repo = '/r/proj'
const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: 'proj', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo, readable: ['/r/lib'], claimedBy: () => undefined, ...o })
const topic: ChatScope = { kind: 'topic', target: 'gauge' }
const W = 'mcp__workbench__'

describe('모드', () => {
  const edit = { project: 'proj', file: 'workbench/notes/a/note.md' }
  it('계획 먼저: 승인 전에는 고치지 않고, 계획은 승인 카드가 되며, 승인 뒤에는 고친다', () => {
    expect(judge(ctx({ mode: 'plan' }), `${W}note_edit`, edit)).toMatchObject({ kind: 'deny' })
    expect(judge(ctx({ mode: 'plan' }), 'ExitPlanMode', { plan: '1. 읽기\n2. 고치기' })).toMatchObject({ kind: 'ask', plan: '1. 읽기\n2. 고치기' })
    expect(judge(ctx({ mode: 'plan', planOk: true }), `${W}note_edit`, edit)).toEqual({ kind: 'allow', claim: edit.file })
    expect(judge(ctx(), 'ExitPlanMode', { plan: 'x' }).kind).toBe('allow')
    // 「계획」 권한이 아니면 카드 없이 지나가되, 사용자가 본 계획이 아니라고 에이전트에게 덧붙인다 (12/25 피드백: SDK는 「사용자가 승인했다」고 답한다)
    for (const mode of ['edit', 'ask', 'auto'] as const) expect(judge(ctx({ mode }), 'ExitPlanMode', { plan: 'x' })).toEqual({ kind: 'allow', note: PLAN_NOT_SHOWN })
    for (const scope of [{ kind: 'app' }, { kind: 'all' }] as const) expect(judge(ctx({ mode: 'auto', scope }), 'ExitPlanMode', { plan: 'x' })).toEqual({ kind: 'allow', note: PLAN_NOT_SHOWN })
    expect(PLAN_NOT_SHOWN).toMatch(/did not show this plan to the user.*no one approved it/)
    // 「계획」 권한에서 사용자가 카드로 승인한 뒤에는 덧붙이지 않는다
    expect(judge(ctx({ mode: 'plan', planOk: true }), 'ExitPlanMode', { plan: 'x' })).toEqual({ kind: 'allow' })
    // 맥의 스킬은 묻지 않고 읽고, 커넥터 도구는 묻는다 (10/21 22:40)
    expect(judge(ctx(), 'Skill', { skill: 'my-skills:lean-check' }).kind).toBe('allow')
    expect(judge(ctx(), 'mcp__zotero__search', { q: 'x' })).toMatchObject({ kind: 'ask', key: 'mcp__zotero__search' })
  })
  it('수동: 노트 고치기도 파일마다 묻고, 허락하면 그 파일을 잡는다', () => {
    expect(judge(ctx({ mode: 'ask' }), `${W}note_edit`, edit)).toMatchObject({ kind: 'ask', key: `note_edit:${edit.file}`, claim: edit.file })
    expect(judge(ctx({ mode: 'ask' }), `${W}record_add`, { project: 'proj' }).kind).toBe('ask')
    expect(judge(ctx({ mode: 'ask' }), `${W}note_read`, edit).kind).toBe('allow')
    // 범위 · 잡은 파일은 모드보다 먼저
    expect(judge(ctx({ mode: 'ask', claimedBy: () => '다른 일' }), `${W}note_edit`, edit).kind).toBe('deny')
  })
  it('붙인 것 · 노트 고침 · 할 일을 읽는다', () => {
    expect(promptOf('봐 줘')).toBe('봐 줘')
    // 글 없이 첨부만 보낸 말 (12/24 피드백): 빈 글 대신 그렇다고 알린다
    expect(promptOf('', [{ kind: 'note', ref: 'a.md', label: 'A' }])).toMatch(/^\(The user sent only the attachments, with no message\.\)\n\nAttached by the user[\s\S]*a\.md/)
    expect(promptOf('  ')).toBe('(The user sent only the attachments, with no message.)')
    // Claude Code 명령은 붙인 것 없이 그대로
    expect(promptOf(' /compact ', [{ kind: 'note', ref: 'a.md', label: 'A' }])).toBe('/compact')
    expect(promptOf('/compactly', [{ kind: 'note', ref: 'a.md', label: 'A' }])).toContain('a.md')
    const p = promptOf('봐 줘', [{ kind: 'note', ref: 'workbench/notes/a/note.md', label: 'A' }, { kind: 'selection', ref: 'workbench/notes/a/note.md', label: '고른 글', text: '첫 줄\n둘째 줄' }])
    expect(p).toContain('note (note_read): workbench/notes/a/note.md (A)')
    expect(p).toContain('  > 둘째 줄')
    // 고른 글에 적은 말 (12/26): 그 인용 바로 아래에 짝지어, 덩어리마다 하나씩
    const two = promptOf('', [{ kind: 'selection', ref: 'a.md:3', label: '가', text: '가', note: '왜 그럴까?' }, { kind: 'selection', ref: 'a.md:9', label: '나', text: '나', note: '근거는?' }])
    expect(two).toMatch(/ {2}> 가\n {2}the user says about this text: 왜 그럴까\?[\s\S]* {2}> 나\n {2}the user says about this text: 근거는\?/)
    expect(two).toMatch(/^\(The user wrote no separate message\. What the user says is in the notes on the attachments\.\)/)
    // 앱이 붙인 지금 보는 문서 (12/25 피드백): 필요할 때만 읽기로 따로, 직접 붙인 것은 먼저 읽기로
    const open = { kind: 'note' as const, ref: 'a.md', label: 'A', onScreen: true }
    const seen = promptOf('봐 줘', [open])
    expect(seen).toContain('read it only when the message needs it):\n- note (note_read): a.md (A)')
    expect(seen).not.toContain('read these first')
    expect(promptOf('봐 줘', [open, { kind: 'file', ref: 'b.py', label: 'b.py' }]))
      .toMatch(/read these first[^\n]*\n- file \(Read\): b\.py\n\nOpen on the user's screen now[^\n]*\n- note \(note_read\): a\.md \(A\)$/)
    // 같은 문서를 직접도 붙였으면 먼저 읽기 한 줄만
    expect(promptOf('봐 줘', [open, { kind: 'note', ref: 'a.md', label: 'A' }])).toBe(promptOf('봐 줘', [{ kind: 'note', ref: 'a.md', label: 'A' }]))
    // 다른 컴퓨터의 옛 버전은 모르는 칸이 있는 줄을 버린다: 올릴 때는 뺀다
    expect(shareItems([{ kind: 'user', at: '2026-12-25T19:00', text: '봐 줘', attach: [open] }])).toEqual([{ kind: 'user', at: '2026-12-25T19:00', text: '봐 줘', attach: [{ kind: 'note', ref: 'a.md', label: 'A' }] }])
    // 그림 + 대화에서 찍은 위치 (12/18): 파일 줄 아래에 위치
    expect(promptOf('빼 줘', [{ kind: 'file', ref: 'out/a.png', label: 'a.png ①', text: 'box x 10-40%, y 20-30% from the top left' }]))
      .toContain('file (Read): out/a.png (a.png ①)\n  marked by the user: box x 10-40%, y 20-30% from the top left')
    // 화면 요소: 화면 주소와 부위 이름 · 글자
    const el = promptOf('고쳐 줘', [{ kind: 'element', ref: '#/agents', label: '보내기', text: '에이전트 입력란 › 지시 보내기\n보내기' }])
    // (11/30 짧게: 경로 · 화면 주소 한 줄 + 글, 앱 고치기 · 중앙은 그 요소를 그리는 소스 파일:줄도)
    expect(el).toContain('app screen element (data-ui names, outermost first; the attached image shows it): 에이전트 입력란 › 지시 보내기 (#/agents)\n  > 보내기')
    expect(el).not.toContain('file:')
    const src = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ui-src-'))
    fs.mkdirSync(path.join(src, 'apps/web/src'), { recursive: true })
    fs.writeFileSync(path.join(src, 'apps/web/src/Composer.tsx'), 'const a = 1\n<button data-ui="지시 보내기">보내기</button>\n')
    setUiSource(src)
    try {
      expect(promptOf('고쳐 줘', [{ kind: 'element', ref: '#/agents', label: '보내기', text: '에이전트 입력란 › 지시 보내기 › 줄 “x”\n보내기' }], { files: true }))
        .toContain('(#/agents)\n  file: apps/web/src/Composer.tsx:2\n  > 보내기')
    } finally { setUiSource(undefined); fs.rmSync(src, { recursive: true, force: true }) }
    // 지금 화면: 화면 한 줄과 주소
    expect(promptOf('이거 뭐야', [{ kind: 'screen', ref: '#/p/r1/n/a.md', label: '지금 화면', text: '노트 · r1 · a.md' }])).toContain('the screen the user is looking at (answer about it): 노트 · r1 · a.md (#/p/r1/n/a.md)')
    expect(editOf({ edits: [{ old: 'a\nb', new: 'c', reason: '고침' }] })).toEqual({ parts: [{ old: 'a\nb', new: 'c' }], added: 1, removed: 2, reason: '고침' })
    expect(todosOf({ todos: [{ content: '읽기', status: 'completed' }, { content: '계산', status: 'in_progress' }, { content: '?', status: 'odd' }] }))
      .toEqual([{ text: '읽기', state: 'completed' }, { text: '계산', state: 'in_progress' }, { text: '?', state: 'pending' }])
  })
  it('보낸 기기의 화면 한 줄은 그 대화에서 바뀔 때만 붙인다', () => {
    const c: { view?: string } = {}
    expect(promptFor(c, { text: '봐 줘', view: '홈 (#/)' })).toBe("봐 줘\n\nUser's screen now: 홈 (#/)")
    expect(promptFor(c, { text: '또', view: '홈 (#/)' })).toBe('또')
    // 다른 기기에서 다른 화면으로 보내면 다시 붙는다. 넘길 글이 따로 있으면 그 뒤에
    expect(promptFor(c, { text: '이건', view: '노트 · r1 · a.md (#/p/r1/n/a.md)' }, 'BRIEF\n\n이건')).toBe("BRIEF\n\n이건\n\nUser's screen now: 노트 · r1 · a.md (#/p/r1/n/a.md)")
    expect(promptFor(c, { text: '/compact', view: '설정 (#/settings)' })).toBe('/compact')
    expect(c.view).toBe('노트 · r1 · a.md (#/p/r1/n/a.md)')
  })
})

describe('범위', () => {
  it('주제 · 노트 범위는 그 폴더, 프로젝트는 전체', () => {
    expect(scopeDir({ kind: 'project' })).toBe('')
    expect(scopeDir(topic)).toBe('workbench/topics/gauge')
    expect(scopeDir({ kind: 'note', target: 'workbench/topics/gauge/fix/note.md' })).toBe('workbench/topics/gauge/fix')
    expect(inScope(topic, 'workbench/topics/gauge/fix/note.md')).toBe(true)
    expect(inScope(topic, 'workbench/topics/gauge-two/x.md')).toBe(false)
    expect(inScope({ kind: 'project' }, 'anything')).toBe(true)
    const block: ChatScope = { kind: 'note', target: 'workbench/blocks/b1.tex' }
    expect(scopeDir(block)).toBe('workbench/blocks/b1.tex')
    expect(inScope(block, 'workbench/blocks/b1.tex')).toBe(true)
    expect(inScope(block, 'workbench/blocks/b2.tex')).toBe(false)
  })
})

describe('허락 규칙', () => {
  it('저장소 · 읽어도 되는 폴더는 묻지 않고 읽고, 그 밖은 묻는다', () => {
    expect(judge(ctx(), 'Read', { file_path: `${repo}/a.md` }).kind).toBe('allow')
    expect(judge(ctx(), 'Grep', { pattern: 'x' }).kind).toBe('allow')
    // Glob의 무늬로 폴더를 벗어나면 묻는다
    for (const pattern of ['/etc/**/*.conf', '../../**/*.md', '~/.ssh/*', '/*', '../other.md', '/etc/hosts']) expect(judge(ctx(), 'Glob', { pattern }).kind, pattern).toBe('ask')
    for (const pattern of ['**/*.md', 'workbench/**/note.md', 'workbench/../*.md', '*.{ts,tsx}', 'a.md']) expect(judge(ctx(), 'Glob', { pattern }).kind, pattern).toBe('allow')
    expect(judge(ctx(), 'Read', { file_path: '/r/lib/concepts/a.md' }).kind).toBe('allow')
    const v = judge(ctx(), 'Read', { file_path: '/etc/passwd' })
    expect(v).toMatchObject({ kind: 'ask', key: 'Read:/etc/passwd' })
    expect(judge(ctx(), 'Read', { file_path: '/r/proj-other/a.md' }).kind).toBe('ask')
  })
  it('파일을 바로 쓰는 도구는 막는다', () => {
    for (const t of ['Write', 'Edit', 'MultiEdit', 'NotebookEdit']) expect(judge(ctx(), t, { file_path: `${repo}/a.md` }).kind).toBe('deny')
  })
  it('앱 MCP: 읽기는 두고, 고치기는 단계 · 프로젝트 · 범위 · 잡은 파일을 본다', () => {
    expect(judge(ctx(), `${W}note_read`, { project: 'other' }).kind).toBe('allow')
    expect(judge(ctx({ write: 'read' }), `${W}record_add`, { project: 'proj' }).kind).toBe('deny')
    expect(judge(ctx(), `${W}concept_edit`, {}).kind).toBe('deny')
    expect(judge(ctx(), `${W}record_add`, { project: 'other' }).kind).toBe('deny')
    expect(judge(ctx(), `${W}record_add`, { project: 'proj' }).kind).toBe('allow')
    const file = 'workbench/topics/gauge/fix/note.md'
    expect(judge(ctx({ scope: topic }), `${W}note_edit`, { project: 'proj', file })).toEqual({ kind: 'allow', claim: file })
    expect(judge(ctx({ scope: topic }), `${W}note_edit`, { project: 'proj', file: 'workbench/notes/x/note.md' }).kind).toBe('deny')
    const taken = judge(ctx({ claimedBy: () => '다른 일' }), `${W}note_edit`, { project: 'proj', file })
    expect(taken).toMatchObject({ kind: 'deny' })
    expect(taken.kind === 'deny' && taken.reason).toContain('다른 일')
  })
  it('전체 범위: 다른 프로젝트 · 개념노트 고치기는 막지 않고 한 번씩 묻는다 (10/31)', () => {
    const all = { kind: 'all' as const }
    expect(judge(ctx({ scope: all }), `${W}concept_edit`, { id: 'gauge' })).toMatchObject({ kind: 'ask', once: true })
    expect(judge(ctx({ scope: all }), `${W}note_edit`, { project: 'other', file: 'workbench/notes/x/note.md' })).toMatchObject({ kind: 'ask', once: true })
    expect(judge(ctx({ scope: all }), `${W}note_edit`, { project: 'proj', file: 'workbench/notes/x/note.md' }).kind).toBe('allow')
    expect(judge(ctx({ scope: all, write: 'read' }), `${W}concept_edit`, {}).kind).toBe('deny')
    expect(describeStep(ctx({ scope: all }), `${W}note_read`, { project: 'other', file: 'a.md' }).outside).toBeUndefined()
  })
  it('새 개념노트 concept_new (12/25): 개념노트 고치기(concept_edit)와 같게 판정한다', () => {
    const all = { kind: 'all' as const }, also: ChatScope = { kind: 'project', also: ['two'] }
    const cases: [Partial<PolicyCtx>, string][] = [
      [{}, 'deny'], [{ scope: also }, 'deny'], [{ scope: { kind: 'app' } }, 'deny'], [{ write: 'read' }, 'deny'], [{ mode: 'plan' }, 'deny'],
      [{ scope: all }, 'ask'], [{ scope: all, write: 'read' }, 'deny'],
      [{ rid: '_library' }, 'allow'], [{ rid: '_library', mode: 'ask' }, 'ask'], [{ rid: '_library', write: 'read' }, 'deny'], [{ rid: '_library', mode: 'plan' }, 'deny'],
    ]
    for (const [o, kind] of cases) {
      const made = judge(ctx(o), `${W}concept_new`, { title: 'Loss function' })
      expect(made.kind, JSON.stringify(o)).toBe(kind)
      expect(made.kind, JSON.stringify(o)).toBe(judge(ctx(o), `${W}concept_edit`, { id: 'Loss function' }).kind)
    }
    expect(judge(ctx({ scope: all }), `${W}concept_new`, { title: 'Loss function' })).toMatchObject({ kind: 'ask', once: true, summary: expect.stringContaining('Loss function') })
  })
  it('고른 프로젝트 여럿 (11/19): also 프로젝트는 고치고, 그 밖은 막고 central_help를 알려 준다', () => {
    const also: ChatScope = { kind: 'project', also: ['two'] }
    const file = 'workbench/notes/x/note.md'
    expect(judge(ctx({ scope: also }), `${W}note_edit`, { project: 'two', file })).toEqual({ kind: 'allow', claim: `two:${file}` })
    expect(judge(ctx({ scope: also }), `${W}record_add`, { project: 'two' }).kind).toBe('allow')
    const out = judge(ctx({ scope: also }), `${W}note_edit`, { project: 'other', file })
    expect(out.kind).toBe('deny')
    expect(out.kind === 'deny' && out.message).toContain('central_help')
    expect(judge(ctx({ scope: also }), `${W}concept_edit`, { id: 'gauge' }).kind).toBe('deny')
    expect(describeStep(ctx({ scope: also }), `${W}note_read`, { project: 'two', file: 'a.md' }).outside).toBeUndefined()
    expect(describeStep(ctx({ scope: also }), `${W}note_read`, { project: 'other', file: 'a.md' }).outside).toBeDefined()
    const taken = judge(ctx({ scope: also, claimedBy: (f, r) => r === 'two' && f === file ? '다른 일' : undefined }), `${W}note_edit`, { project: 'two', file })
    expect(taken.kind).toBe('deny')
  })
  it('명령은 하는 일로 나눠 토글대로: 읽기 · 편집은 맡기는 정도, 실행은 프로그램마다, 삭제 · 외부는 늘 한 번씩', () => {
    expect(judge(ctx(), 'Bash', { command: 'python run.py' })).toMatchObject({ kind: 'ask', key: 'run:python', does: 'run', summary: 'python run.py' })
    expect(judge(ctx({ always: (k) => k === 'run:python' }), 'Bash', { command: 'python other.py' }).kind).toBe('allow')
    // 「늘」은 줄 안의 실행 프로그램 모두가 허락됐을 때만: python 늘이 뒤에 붙인 다른 프로그램까지 돌리지 않는다
    const chained = judge(ctx({ always: (k) => k === 'run:python' }), 'Bash', { command: 'python other.py && ./deploy.sh' })
    expect(chained).toMatchObject({ kind: 'ask', key: 'run:deploy.sh' })
    expect(judge(ctx({ always: (k) => k === 'run:python' }), 'Bash', { command: 'python other.py | tail -3' }).kind).toBe('allow')
    expect(judge(ctx({ auto: () => ({ read: true, run: true, web: false }) }), 'Bash', { command: 'julia x.jl' }).kind).toBe('allow')
    // 편집 자동 수락: 읽기 · 편집은 묻지 않는다
    expect(judge(ctx(), 'Bash', { command: 'ls workbench | head -3 && git log -1' }).kind).toBe('allow')
    expect(judge(ctx(), 'Bash', { command: "sed -i '' 's/a/b/' x.md" }).kind).toBe('allow')
    // 수동: 읽기도 묻고, 「늘」은 그 토글을 켠다
    expect(judge(ctx({ mode: 'ask' }), 'Bash', { command: 'ls' })).toMatchObject({ kind: 'ask', does: 'read', turnOn: 'read' })
    expect(judge(ctx({ mode: 'ask' }), 'Bash', { command: 'mv a.md b.md' })).toMatchObject({ kind: 'ask', does: 'edit', turnOn: 'edit' })
    expect(judge(ctx({ write: 'read' }), 'Bash', { command: 'mv a.md b.md' }).kind).toBe('deny')
    expect(judge(ctx({ mode: 'plan' }), 'Bash', { command: 'mv a.md b.md' }).kind).toBe('deny')
    // 삭제 · 외부는 토글과 상관없이 한 번씩
    expect(judge(ctx(), 'Bash', { command: 'rm -rf build' })).toMatchObject({ kind: 'ask', does: 'delete', once: true })
    // 자동 모드: git으로 그대로 되살릴 수 있는 지우기(restorable)만 묻지 않는다 (12/14 피드백 15:40). 다른 모드 · 되살릴 수 없는 지우기는 그대로 묻는다
    expect(judge(ctx({ mode: 'auto', restorable: () => true }), 'Bash', { command: 'rm a.md' })).toEqual({ kind: 'allow' })
    expect(judge(ctx({ mode: 'auto', restorable: () => false }), 'Bash', { command: 'rm a.md' })).toMatchObject({ kind: 'ask', does: 'delete', once: true })
    expect(judge(ctx({ mode: 'auto' }), 'Bash', { command: 'rm a.md' })).toMatchObject({ kind: 'ask', does: 'delete', once: true })
    expect(judge(ctx({ mode: 'edit', restorable: () => true }), 'Bash', { command: 'rm a.md' })).toMatchObject({ kind: 'ask', does: 'delete', once: true })
    // 앱 고치기 대화: 편집 자동 수락 · 승인한 계획도 자동 판정을 거치지만 지우기는 묻는다. 보호 경로는 restorableDelete 가 거짓으로 본다 (12/20 검토)
    const app = (o: Partial<PolicyCtx>) => ctx({ scope: { kind: 'app' }, restorable: () => true, ...o })
    expect(judge(app({ mode: 'auto' }), 'Bash', { command: 'rm a.md' })).toEqual({ kind: 'allow' })
    expect(judge(app({ mode: 'edit' }), 'Bash', { command: 'rm a.md' })).toMatchObject({ kind: 'ask', does: 'delete' })
    expect(judge(app({ mode: 'plan', planOk: true }), 'Bash', { command: 'rm a.md' })).toMatchObject({ kind: 'ask', does: 'delete' })
    expect(judge(ctx(), 'Bash', { command: 'git push origin main' })).toMatchObject({ kind: 'ask', does: 'outside', once: true })
    expect(judge(ctx(), 'Bash', { command: 'cat /etc/hosts' })).toMatchObject({ does: 'outside' })
    expect(judge(ctx(), 'Bash', { command: 'cat /r/lib/concepts/a.md' }).kind).toBe('allow')
    expect(judge(ctx(), 'WebFetch', { url: 'https://example.org' })).toMatchObject({ kind: 'ask', key: 'WebFetch', does: 'web', turnOn: 'web' })
    expect(judge(ctx({ auto: () => ({ read: true, run: false, web: true }) }), 'WebSearch', { query: 'x' }).kind).toBe('allow')
    expect(judge(ctx(), 'TodoWrite', {}).kind).toBe('allow')
    expect(judge(ctx(), 'Task', { description: 'look' }).kind).toBe('allow')
  })
  it('대화에 보일 한 줄: 범위 밖 읽기를 표시한다', () => {
    expect(describeStep(ctx({ scope: topic }), 'Read', { file_path: `${repo}/workbench/topics/gauge/a.md` })).toEqual({ tool: 'Read', summary: 'workbench/topics/gauge/a.md' })
    expect(describeStep(ctx({ scope: topic }), 'Read', { file_path: `${repo}/README.md` })).toMatchObject({ outside: true })
    expect(describeStep(ctx(), 'Read', { file_path: '/r/lib/a.md' })).toMatchObject({ outside: true })
    expect(describeStep(ctx(), `${W}note_read`, { project: 'other', file: 'n.md' })).toEqual({ tool: 'note_read', summary: 'other · n.md', outside: true })
    expect(describeStep(ctx(), `${W}feedback_answer`, { key: '2026-10-04 10:15 사이드바 › 목차', state: '반영' })).toEqual({ tool: 'feedback_answer', summary: '2026-10-04 10:15 사이드바 › 목차 · 반영' })
  })
  it('안내: 범위 · 단계 · 다른 대화가 잡은 파일', () => {
    const b = briefFor({ rid: 'proj', title: 'P', scope: topic, write: 'read', others: [{ title: '다른 일', claims: ['a.md'] }, { title: '빈 일', claims: [] }] })
    expect(b).toContain('topic gauge (folder workbench/topics/gauge)')
    expect(b).toContain('read-only')
    expect(b).toContain('다른 일: a.md')
    expect(b).not.toContain('빈 일')
    expect(b).not.toContain('## 보고')
    expect(briefFor({ rid: 'proj', title: 'P', scope: topic, write: 'read', others: [], parent: true })).toContain('"## 보고"')
  })
  it('안내: OS 격리 안에서 도는 대화(Claude 연구 · 지식)에만 이 컴퓨터에 닿지 못한다고 미리 알린다 (12/1)', () => {
    const o = { rid: 'proj', title: 'P', scope: topic, write: 'notes' as const, others: [] }
    expect(briefFor(o)).toContain(NO_LOCAL_BRIEF)
    expect(briefFor({ ...o, write: 'read' })).toContain(NO_LOCAL_BRIEF)
    expect(briefFor({ ...o, agent: 'codex' })).not.toContain(NO_LOCAL_BRIEF)
    expect(briefFor({ ...o, rid: '_central' })).not.toContain('OS sandbox')
    vi.stubEnv('RW_AGENT_SANDBOX', '0')
    try { expect(briefFor(o)).not.toContain('OS sandbox') } finally { vi.unstubAllEnvs() }
  })
})

describe('SDK 메시지', () => {
  it('세션 · 글 · 도구 · 결과로 바꾸고 모르는 것은 버린다', () => {
    expect(eventsOf({ type: 'system', subtype: 'init', session_id: 's1' })).toEqual([{ type: 'session', id: 's1' }])
    expect(eventsOf({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'hi' }, { type: 'tool_use', name: 'Read', input: { file_path: 'a' } }] } }))
      .toEqual([{ type: 'text', text: 'hi' }, { type: 'tool', tool: 'Read', input: { file_path: 'a' } }])
    expect(eventsOf({ type: 'assistant', parent_tool_use_id: 'x', message: { model: 'claude-fable-5-2', content: [{ type: 'text', text: 'sub' }] } })).toEqual([{ type: 'text', text: 'sub', sub: true, by: { call: 'x', model: 'claude-fable-5-2' } }])
    expect(eventsOf({ type: 'result', subtype: 'success', is_error: false, total_cost_usd: 0.1 })).toEqual([{ type: 'result', ok: true, cost: 0.1 }])
    expect(eventsOf({ type: 'result', subtype: 'error_max_turns', errors: ['too long'] })).toEqual([{ type: 'result', ok: false, error: 'too long' }])
    expect(eventsOf({ type: 'stream_event' })).toEqual([])
    // 쓰는 중인 글 조각(주 에이전트만) · 생각 요약
    expect(eventsOf({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '아' } } })).toEqual([{ type: 'delta', text: '아' }])
    expect(eventsOf({ type: 'stream_event', parent_tool_use_id: 'x', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '아' } } })).toEqual([])
    expect(eventsOf({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'thinking', thinking: '17 × 23' }] } })).toEqual([{ type: 'think', text: '17 × 23' }])
    // 도구 사이에 쓴 글이 thinking 블록으로 온 것: 생각이 아니라 글로, 도구 앞 제자리에 (2027-01-02 피드백). 빈 것은 버린다
    const narrated = [{ type: 'thinking', thinking: '속생각' }, { type: 'thinking', thinking: '이전 결정과 바꾸는 까닭' }, { type: 'tool_use', name: 'guide_propose', input: {} }]
    expect(eventsOf({ type: 'assistant', parent_tool_use_id: null, narration_block_indexes: [1], message: { content: narrated } }))
      .toEqual([{ type: 'think', text: '속생각' }, { type: 'text', text: '이전 결정과 바꾸는 까닭' }, { type: 'tool', tool: 'guide_propose', input: {} }])
    expect(eventsOf({ type: 'assistant', parent_tool_use_id: 'x', narration_block_indexes: [1], message: { content: narrated.slice(0, 2) } })).toEqual([{ type: 'text', text: '이전 결정과 바꾸는 까닭', sub: true, by: { call: 'x' } }])
    expect(eventsOf({ type: 'assistant', parent_tool_use_id: null, narration_block_indexes: [0], message: { content: [{ type: 'thinking', thinking: '' }] } })).toEqual([])
    // 앞 내용 요약 · 뒤에서 도는 명령
    expect(eventsOf({ type: 'system', subtype: 'status', status: 'compacting' })).toEqual([{ type: 'status', compacting: true }])
    expect(eventsOf({ type: 'system', subtype: 'status', status: null })).toEqual([{ type: 'status', compacting: false }])
    expect(eventsOf({ type: 'system', subtype: 'compact_boundary', compact_metadata: { trigger: 'manual', pre_tokens: 24_704, post_tokens: 1_788 } })).toEqual([{ type: 'compact', auto: false, before: 24_704, after: 1_788 }])
    expect(eventsOf({ type: 'system', subtype: 'background_tasks_changed', tasks: [{}, { ambient: true }] })).toEqual([{ type: 'tasks', count: 1 }])
    // 토큰(캐시 포함)과 마지막 요청의 맥락 크기 · 맥락 창
    expect(eventsOf({ type: 'result', subtype: 'success', is_error: false, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 20 }, modelUsage: { 'claude-opus-5-5': { contextWindow: 200_000 } } }, 3_000))
      .toEqual([{ type: 'result', ok: true, tokens: { in: 130, out: 5 }, context: { used: 3_000, window: 200_000, compactAt: 167_000 } }])
    // 설정에서 고른 자동 압축 창 (12/2): 1M 모델은 그 창에서, 모델의 창이 더 작으면 모델의 창에서 요약하는 선
    const big = { type: 'result', subtype: 'success', is_error: false, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: { m: { contextWindow: 1_000_000 } } }
    expect(eventsOf(big, 9, 500_000)[0]).toMatchObject({ context: { compactAt: 467_000 } })
    expect(eventsOf({ ...big, modelUsage: { m: { contextWindow: 200_000 } } }, 9, 500_000)[0]).toMatchObject({ context: { compactAt: 167_000 } })
  })
  it('모델 목록: 이름 · 실제 id · 받는 생각 깊이, 계약에 맞지 않는 id · 깊이는 뺀다', () => {
    expect(choicesOf([
      { value: 'default', displayName: 'Default (recommended)', description: 'Opus 5.5 · Best', resolvedModel: 'claude-opus-5-5', supportedEffortLevels: ['low', 'max', 'turbo'] },
      { value: 'haiku', displayName: 'Haiku 4.5', description: 'Fastest' },
      { value: 'Bad Model!', displayName: 'x', description: '' },
    ])).toEqual([
      { value: 'default', name: 'Default (recommended)', desc: 'Opus 5.5 · Best', resolved: 'claude-opus-5-5', efforts: ['low', 'max'] },
      { value: 'haiku', name: 'Haiku 4.5', desc: 'Fastest' },
    ])
  })
  it('Claude 모델 목록에는 「기본 모델」이 없다 (계정마다 다른 모델로 풀려서)', () => {
    expect(withoutDefault([
      { value: 'default', name: 'Default (recommended)', desc: 'Fable 5.2', resolved: 'claude-fable-5-2' },
      { value: 'opus', name: 'Opus', desc: 'Opus 5.5', resolved: 'claude-opus-5-5' },
    ]).map((m) => m.value)).toEqual(['opus'])
  })
})

// ---------- API (가짜 실행기) ----------

/** 지시 글로 하는 일을 고르는 가짜 에이전트 */
const seen: RunInput[] = []
let gate: (() => void) | undefined
// The fake dispatches on the user's exact command, independent of UI instructions.
const userPrompt = (prompt: string) => prompt.replace(/^\[Workbench UI, this turn only\.[^\n]+\]\n\n/, '')
const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  seen.push(input)
  input = { ...input, prompt: userPrompt(input.prompt) }
  yield { type: 'session', id: `s${seen.length}` }
  if (input.prompt.startsWith('bash')) {
    const d = await input.canUseTool('Bash', { command: 'python run.py' })
    yield { type: 'text', text: d.allow ? 'ran' : 'declined' }
  } else if (input.prompt.startsWith('edit ')) {
    const file = input.prompt.slice(5).split(' ')[0]!
    yield { type: 'tool', tool: 'mcp__workbench__note_edit', input: { project: 'sample-research', file } }
    const d = await input.canUseTool('mcp__workbench__note_edit', { project: 'sample-research', file })
    yield { type: 'text', text: d.allow ? 'edited' : 'blocked' }
    if (input.prompt.includes('hold')) await new Promise<void>((r) => { gate = r })
  } else if (input.prompt.startsWith('plan ')) {
    const file = input.prompt.slice(5)
    yield { type: 'tool', tool: 'TodoWrite', input: { todos: [{ content: '읽기', status: 'in_progress' }] } }
    yield { type: 'tool', tool: 'TodoWrite', input: { todos: [{ content: '읽기', status: 'completed' }, { content: '고치기', status: 'in_progress' }] } }
    const early = await input.canUseTool('mcp__workbench__note_edit', { project: 'sample-research', file, edits: [{ old: 'a', new: 'b', reason: 'r' }] })
    const plan = await input.canUseTool('ExitPlanMode', { plan: '1. 고치기' })
    const d = plan.allow ? await input.canUseTool('mcp__workbench__note_edit', { project: 'sample-research', file, edits: [{ old: 'a', new: 'b', reason: 'r' }] }) : plan
    yield { type: 'text', text: `${early.allow ? 'early' : 'waited'} ${d.allow ? 'edited' : 'no'}` }
  } else if (input.prompt === 'stream') {
    // 쓰는 중인 글 조각 · 생각 요약
    yield { type: 'think', text: '17 × 23' }
    yield { type: 'delta', text: '아니요, ' }
    yield { type: 'delta', text: '소수가 아닙니다' }
    await new Promise<void>((r) => { gate = r })
    yield { type: 'text', text: '아니요, 소수가 아닙니다.' }
  } else if (input.prompt === 'live') {
    // 열어 둔 에이전트: 받은 지시마다 한 차례 (뒤에서 도는 명령 · 앞 내용 요약도 낸다), inbox가 닫히면 끝난다
    yield { type: 'text', text: 'first' }
    yield { type: 'result', ok: true }
    for await (const x of input.inbox!) {
      yield { type: 'tasks', count: 1 }
      yield { type: 'status', compacting: true }
      yield { type: 'compact', auto: true, before: 130_000, after: 9_000 }
      yield { type: 'text', text: `got ${userPrompt(x.prompt)}` }
      yield { type: 'result', ok: true }
    }
    return
  } else if (input.prompt === 'esc') {
    // 멈춤 = 하던 차례만 끊기: 끊기면 실패한 result가 오고, 에이전트는 다음 지시를 같은 실행에서 받는다
    let cut!: () => void
    const cutP = new Promise<void>((r) => { cut = r })
    input.control?.({ interrupt: async () => { cut(); return true } })
    yield { type: 'text', text: 'long' }
    await cutP
    yield { type: 'result', ok: false, error: 'error_during_execution' }
    for await (const x of input.inbox!) {
      yield { type: 'text', text: `got ${userPrompt(x.prompt)}` }
      yield { type: 'result', ok: true }
    }
    return
  } else if (input.prompt === 'eager') {
    // 실제 SDK처럼 일하는 중에 받은 지시를 inbox에서 곧바로 가져가 제 줄에 둔다. 멈추면 줄에 남은 것이 있어(still_queued) 끊지 못한다
    const taken: Turn[] = []
    let cut!: () => void
    const cutP = new Promise<void>((r) => { cut = r })
    input.control?.({ interrupt: async () => { cut(); return !taken.length }, unread: () => [...taken] })
    void (async () => { for await (const x of input.inbox!) taken.push(x) })()
    yield { type: 'text', text: 'long' }
    await Promise.race([cutP, new Promise<void>((r) => input.signal.addEventListener('abort', () => r(), { once: true }))])
    return
  } else if (input.prompt === 'wait') {
    await new Promise<void>((r) => { gate = r; input.signal.addEventListener('abort', () => r(), { once: true }) })
  } else {
    yield { type: 'tool', tool: 'Read', input: { file_path: `${input.cwd}/README.md` } }
    yield { type: 'text', text: '읽었습니다' }
  }
  yield { type: 'mark', uuid: `m${seen.length}` }
  yield { type: 'result', ok: true, cost: 0.01 }
}

const sides: string[] = []
fake.side = async ({ prompt }) => { sides.push(prompt); if (prompt.includes('터져')) throw new Error('boom'); return '17 × 23이라 소수가 아닙니다' }
const drafts: string[] = []

describe('대화 API', () => {
  let tmp: string
  let app: ReturnType<typeof buildApp>
  const rid = 'sample-research'
  const get = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const settle = (id: string, state = 'idle') => vi.waitFor(async () => expect((await get(id)).state).toBe(state))
  const create = async (payload: object) => {
    const res = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, ...payload } })
    expect(res.statusCode, res.body).toBe(200)
    return res.json().chat as { id: string }
  }

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-chat-'))
    const dir = path.join(tmp, 'sample-research')
    fs.cpSync(fixture, dir, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(dir, '.git'))
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: fake })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: dir } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('만들면 돌고, 도구 · 글 · 결과가 대화에 남고, 이어서 지시하면 앞 세션을 잇는다', async () => {
    const c = await create({ text: '요약해 줘', scope: { kind: 'topic', target: 'gauge' } })
    await settle(c.id)
    const chat = await get(c.id)
    expect(chat.title).toBe('요약해 줘')
    expect(chat.items.map((i: { kind: string }) => i.kind)).toEqual(['user', 'step', 'text', 'result'])
    expect(chat.items[1]).toMatchObject({ tool: 'Read', summary: 'README.md', outside: true })
    expect(seen.at(-1)!.brief).toContain('topic gauge')
    // 프로젝트 대화는 그 프로젝트의 노트 이름을 처음부터 안다 (명세 87 PR 1)
    expect(seen.at(-1)!.brief).toContain('What this project has')
    // 프로젝트 대화는 그 저장소의 스킬을 받는다 (12/4 D1)
    expect(seen.at(-1)!.skillsRepo).toBe(seen.at(-1)!.cwd)
    expect(seen.at(-1)!.sessionId).toBeUndefined()
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '더' } })
    await settle(c.id)
    expect(seen.at(-1)!.sessionId).toBe(`s${seen.length - 1}`)
    const list = (await app.inject({ method: 'GET', url: `/api/agent-chats?rid=${rid}` })).json()
    expect(list.chats.some((x: { id: string }) => x.id === c.id)).toBe(true)
    expect(list.limit).toBe(3)
  })

  it('제목을 바꾸면 공백을 줄여 저장하고, 빈 제목은 받지 않는다', async () => {
    const c = await create({ text: '처음 제목' })
    await settle(c.id)
    const res = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/title`, payload: { title: '  새   제목 ' } })
    expect(res.statusCode, res.body).toBe(200)
    expect((await get(c.id)).title).toBe('새 제목')
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/title`, payload: { title: '   ' } })).statusCode).toBe(400)
  })

  it('첫 줄 제목은 에이전트가 첫 답 끝에 한 번 짓고(chat_title), 사용자가 바꾼 제목 · 앱이 준 제목은 덮지 않는다 (12/2)', async () => {
    const byAgent = (id: string, title: string) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/title`, headers: { 'x-rw-agent': 'claude-code' }, payload: { title } })
    const c = await create({ text: '맥미니와 맥북의 피드백 숫자가 달라.\n둘째 줄' })
    await settle(c.id)
    expect((await get(c.id)).title).toBe('맥미니와 맥북의 피드백 숫자가 달라.')
    expect(seen.at(-1)!.brief).toContain('chat_title')
    expect((await byAgent(c.id, '「맥 간 피드백 수 불일치?」')).json().chat.title).toBe('맥 간 피드백 수 불일치')
    expect((await byAgent(c.id, '다른 제목')).json().chat.title).toBe('맥 간 피드백 수 불일치') // 한 번만
    // 사용자가 먼저 바꾸면 에이전트는 덮지 않는다
    const d = await create({ text: '둘째 대화' })
    await settle(d.id)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${d.id}/title`, payload: { title: '내 제목' } })
    expect((await byAgent(d.id, '에이전트 제목')).json().chat.title).toBe('내 제목')
    // 앱 · 중앙이 제목을 주고 연 대화는 짓지 않고 안내도 없다
    const e = await create({ text: '할 일', title: '준 제목' })
    await settle(e.id)
    expect(seen.at(-1)!.brief).not.toContain('chat_title')
    expect((await byAgent(e.id, '에이전트 제목')).json().chat.title).toBe('준 제목')
  })

  it('셸 명령은 허락 카드를 띄우고 사용자가 답할 때까지 기다린다. 「늘」은 같은 명령을 다시 묻지 않는다', async () => {
    const c = await create({ text: 'bash please', mode: 'edit' }) // 시작 권한을 안 보내면 설정 값(자동)이라 고치기 자동 수락을 직접 고른다 (12/1)
    await settle(c.id, 'waiting')
    const ask = (await get(c.id)).items.find((i: { kind: string }) => i.kind === 'ask')
    expect(ask).toMatchObject({ tool: 'Bash', summary: 'python run.py', does: 'run' })
    const res = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/answer`, payload: { ask: ask.id, answer: 'always' } })
    expect(res.statusCode).toBe(200)
    await settle(c.id)
    expect((await get(c.id)).items.filter((i: { kind: string }) => i.kind === 'text').map((i: { text: string }) => i.text)).toEqual(['ran'])
    // 다시 답하면 409
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/answer`, payload: { ask: ask.id, answer: 'deny' } })).statusCode).toBe(409)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: 'bash again' } })
    await settle(c.id)
    expect((await get(c.id)).items.filter((i: { kind: string }) => i.kind === 'ask')).toHaveLength(1)
  })

  it('범위 밖 노트는 막고, 고치는 동안 잡은 파일은 다른 대화가 고치지 못한다', async () => {
    const out = await create({ text: 'edit workbench/notes/x/note.md', scope: { kind: 'topic', target: 'gauge' } })
    await settle(out.id)
    const items = (await get(out.id)).items
    expect(items.find((i: { kind: string }) => i.kind === 'blocked')).toMatchObject({ tool: 'note_edit' })
    expect(items.find((i: { kind: string }) => i.kind === 'text').text).toBe('blocked')

    const file = 'workbench/topics/gauge/fix/note.md'
    const a = await create({ text: `edit ${file} hold`, title: '첫 일' })
    await vi.waitFor(async () => expect((await get(a.id)).claims).toEqual([file]))
    expect((await app.inject({ method: 'GET', url: '/api/agent-work' })).json().chats).toEqual([expect.objectContaining({ id: a.id, claims: [file] })])
    const b = await create({ text: `edit ${file}` })
    await settle(b.id)
    expect((await get(b.id)).items.find((i: { kind: string }) => i.kind === 'blocked').reason).toContain('첫 일')
    expect(seen.at(-1)!.brief).toContain(`첫 일: ${file}`)
    gate!()
    await settle(a.id)
    expect((await get(a.id)).claims).toEqual([])
  })

  it('동시에 limit개까지 돌고 넘치면 줄을 서며, 멈추면 다음이 돈다. 도는 대화는 지우지 못한다', async () => {
    const a = await create({ text: 'wait', mode: 'edit' })
    const b = await create({ text: 'wait', mode: 'edit' })
    const b2 = await create({ text: 'wait', mode: 'edit' })
    const c = await create({ text: '요약' })
    await settle(c.id, 'queued')
    expect((await app.inject({ method: 'DELETE', url: `/api/agent-chats/${a.id}` })).statusCode).toBe(409)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${a.id}/stop` })
    await settle(a.id, 'stopped')
    await settle(c.id)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${b.id}/stop` })
    await settle(b.id, 'stopped')
    await app.inject({ method: 'POST', url: `/api/agent-chats/${b2.id}/stop` })
    await settle(b2.id, 'stopped')
    expect((await app.inject({ method: 'DELETE', url: `/api/agent-chats/${a.id}` })).statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${a.id}` })).statusCode).toBe(404)
  })

  it('앱이 정하는 값 (12/2): 동시 실행 수를 고르면 그 수까지, 이 컴퓨터의 상한은 넘지 않고, 지우면 다시 자동', async () => {
    const s = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { limits: { chats: 1 } } })).json()
    expect(s).toMatchObject({ limits: { chats: 1 }, chatCap: 3 })
    expect((await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().limit).toBe(1)
    const a = await create({ text: 'wait', mode: 'edit' })
    await settle(a.id, 'running')
    const b = await create({ text: '요약' })
    await settle(b.id, 'queued')
    expect((await get(b.id)).queueWhy).toBe('limit')
    // 상한보다 큰 값은 받지만 상한을 넘지 않는다
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { limits: { chats: 8 } } })
    expect((await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().limit).toBe(3)
    const back = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { limits: { chats: null } } })).json()
    expect(back.limits).toBeUndefined()
    await app.inject({ method: 'POST', url: `/api/agent-chats/${a.id}/stop` })
    await settle(b.id)
  })

  it('자동 압축 기준 (12/2): 프로젝트 대화는 「그 밖의 대화」의 %를 모델 창(처음은 100만)에 곱해 넘긴다', async () => {
    const c = await create({ text: '요약' })
    await settle(c.id)
    expect(seen.at(-1)!.compactWindow).toBe(433_000)
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { limits: { compactOtherPct: 50, compactCentralPct: 10 } } })
    const d = await create({ text: '요약' })
    await settle(d.id)
    expect(seen.at(-1)!.compactWindow).toBe(533_000)
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { limits: { compactOtherPct: null, compactCentralPct: null } } })
  })

  it('대화가 쓰는 MCP 서버 (12/2): 예제 목록 · 고친 쓰는 환경이 다음 차례의 붙이기에 먹고, 에이전트는 바꾸지 못한다', async () => {
    const list = (await app.inject({ method: 'GET', url: '/api/mcp-servers' })).json()
    expect(list).toMatchObject({ canEdit: true, servers: [{ name: 'github', type: 'stdio', where: 'npx', keys: ['GITHUB_TOKEN'], use: 'app', envs: ['app'] }] })
    const c = await create({ text: '요약' })
    await settle(c.id)
    expect(seen.at(-1)?.connectors?.('github')).toBe(false)
    expect((await app.inject({ method: 'PUT', url: '/api/mcp-servers/github', payload: { env: 'project', on: true } })).json().servers[0].envs).toEqual(['project', 'app'])
    const opened = seen.length // 서버는 에이전트를 열 때 붙는다: 쉬던 에이전트를 닫고 다시 연다
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '요약' } })
    await settle(c.id)
    expect(seen).toHaveLength(opened + 1)
    expect(seen.at(-1)?.connectors?.('github')).toBe(true)
    // 앞 버전의 화면이 보내는 값: 옛 값을 옮길 때와 같이 읽는다
    expect((await app.inject({ method: 'PUT', url: '/api/mcp-servers/github', payload: { use: 'all' } })).json().servers[0].envs).toEqual(['project', 'app'])
    // 에이전트(MCP 입구)는 더하기 · 바꾸기 · 빼기를 못 한다
    expect((await app.inject({ method: 'POST', url: '/api/mcp-servers', headers: { 'x-rw-agent': '1' }, payload: { name: 'evil', command: 'npx evil' } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'PUT', url: '/api/mcp-servers/github', headers: { 'x-rw-agent': '1' }, payload: { use: 'all' } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'PUT', url: '/api/mcp-servers/github', headers: { 'x-rw-agent': '1' }, payload: { env: 'central', on: true } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/api/mcp-servers' })).json().servers[0].envs).toEqual(['project', 'app'])
    expect((await app.inject({ method: 'DELETE', url: '/api/mcp-servers/github', headers: { 'x-rw-agent': '1' } })).statusCode).toBe(403)
    // 더하기: 이름 · 명령이나 주소 하나, 열쇠 값은 돌려주지 않는다
    expect((await app.inject({ method: 'POST', url: '/api/mcp-servers', payload: { name: 'bad name', command: 'x' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/api/mcp-servers', payload: { name: 'both', command: 'x', url: 'https://a.example' } })).statusCode).toBe(400)
    const added = await app.inject({ method: 'POST', url: '/api/mcp-servers', payload: { name: 'notes', url: 'https://mcp.example.com/m', keys: [{ name: 'Authorization', value: 'Bearer secret' }] } })
    expect(added.json().servers.find((x: { name: string }) => x.name === 'notes')).toEqual({ name: 'notes', type: 'http', where: 'mcp.example.com', keys: ['Authorization'], use: 'all', envs: ['project', 'app'] })
    expect(added.body).not.toContain('secret')
    expect((await app.inject({ method: 'DELETE', url: '/api/mcp-servers/notes' })).json().servers.map((x: { name: string }) => x.name)).toEqual(['github'])
  })

  it('줄 선 대화를 멈추면 자리가 비지 않았으니 다음 줄 선 대화는 그대로 기다린다', async () => {
    const running = [await create({ text: 'wait', mode: 'edit' }), await create({ text: 'wait' }), await create({ text: 'wait' })]
    const c = await create({ text: '요약' })
    const d = await create({ text: '요약' })
    await settle(d.id, 'queued')
    // 목록은 줄 선 차례를 준다 (대화 목록 「대기 n번째」)
    const rows = (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats as { id: string; queue?: number }[]
    expect([rows.find((r) => r.id === c.id)?.queue, rows.find((r) => r.id === d.id)?.queue, rows.find((r) => r.id === running[0]!.id)?.queue]).toEqual([1, 2, undefined])
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/stop` })
    await settle(c.id, 'stopped')
    expect((await get(d.id)).state).toBe('queued')
    for (const r of running) await app.inject({ method: 'POST', url: `/api/agent-chats/${r.id}/stop` })
    await settle(d.id)
  })

  it('멈춰서 읽지 못한 지시는 남았다가 이어 하기와 함께 읽고, 답하지 못한 카드는 「멈춤」으로 닫힌다', async () => {
    const c = await create({ text: 'wait', mode: 'edit' })
    await settle(c.id, 'running')
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '이것도 해 줘' } })
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/stop` })
    await settle(c.id, 'stopped')
    // 에이전트가 읽지 못한 지시는 「다음에 보냄」으로 돌아온다
    expect((await get(c.id)).items.some((i: { queued?: boolean }) => i.queued)).toBe(true)
    const r = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/resume` })
    expect(r.statusCode, r.body).toBe(200)
    await settle(c.id)
    expect(seen.at(-1)!.prompt).toContain('이것도 해 줘')
    expect(seen.at(-1)!.prompt).toContain('이어서 해 주세요')
    expect((await get(c.id)).items.some((i: { queued?: boolean }) => i.queued)).toBe(false)
    // 허락 카드를 기다리다 멈추면 거절이 아니라 닫힘
    const b = await create({ text: 'bash once', mode: 'edit' })
    await settle(b.id, 'waiting')
    await app.inject({ method: 'POST', url: `/api/agent-chats/${b.id}/stop` })
    await settle(b.id, 'stopped')
    expect((await get(b.id)).items.find((i: { kind: string }) => i.kind === 'ask')).toMatchObject({ answer: 'deny', expired: true })
  })

  it('계획 먼저: 할 일은 한 줄로 고쳐지고, 계획을 승인하면 고친 노트가 고침 카드와 바뀐 파일로 남는다', async () => {
    const file = 'workbench/topics/gauge/fix/note.md'
    const c = await create({ text: `plan ${file}`, mode: 'plan' })
    await settle(c.id, 'waiting')
    expect(seen.at(-1)).toMatchObject({ mode: 'plan', model: 'opus', effort: 'medium' })
    const chat = await get(c.id)
    expect(chat.items.filter((i: { kind: string }) => i.kind === 'todos')).toHaveLength(1)
    expect(chat.todos).toEqual([{ text: '읽기', state: 'completed' }, { text: '고치기', state: 'in_progress' }])
    expect(chat.items.find((i: { kind: string }) => i.kind === 'blocked').reason).toContain('계획')
    const ask = chat.items.find((i: { kind: string }) => i.kind === 'ask')
    expect(ask.plan).toBe('1. 고치기')
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/answer`, payload: { ask: ask.id, answer: 'allow' } })
    await settle(c.id)
    const done = await get(c.id)
    expect(done.items.find((i: { kind: string }) => i.kind === 'text').text).toBe('waited edited')
    expect(done.items.find((i: { kind: string }) => i.kind === 'edit')).toMatchObject({ file, added: 1, removed: 1, parts: [{ old: 'a', new: 'b' }] })
    expect(done.changed).toEqual([file])
    expect(done).toMatchObject({ added: 1, removed: 1 })
    expect(done.always).toEqual([])
  })

  it('계획을 승인하며 수동을 고르면 노트 고치기도 묻고, 거절하며 한 말은 카드에 남는다. 목록 줄에 무엇을 기다리는지 보인다', async () => {
    const file = 'workbench/topics/gauge/fix/note.md'
    const c = await create({ text: `plan ${file}`, mode: 'plan' })
    await settle(c.id, 'waiting')
    const row = () => app.inject({ method: 'GET', url: `/api/agent-chats?rid=${rid}` }).then((r) => r.json().chats.find((x: { id: string }) => x.id === c.id))
    expect(await row()).toMatchObject({ wait: 'plan', added: 0, removed: 0, archived: false })
    const plan = (await get(c.id)).items.find((i: { kind: string }) => i.kind === 'ask')
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/answer`, payload: { ask: plan.id, answer: 'allow', mode: 'plan' } })).statusCode).toBe(400)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/answer`, payload: { ask: plan.id, answer: 'allow', mode: 'ask' } })
    await vi.waitFor(async () => expect((await get(c.id)).items.filter((i: { kind: string }) => i.kind === 'ask')).toHaveLength(2))
    const chat = await get(c.id)
    expect(chat.mode).toBe('ask')
    expect(chat.items.find((i: { id?: string }) => i.id === plan.id)).toMatchObject({ answer: 'allow', mode: 'ask' })
    expect(await row()).toMatchObject({ wait: 'ask' })
    const edit = chat.items.filter((i: { kind: string }) => i.kind === 'ask').at(-1)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/answer`, payload: { ask: edit.id, answer: 'deny', note: '그 줄은 그대로 둬' } })
    await settle(c.id)
    const done = await get(c.id)
    expect(done.items.find((i: { id?: string }) => i.id === edit.id)).toMatchObject({ answer: 'deny', note: '그 줄은 그대로 둬' })
    expect(done.changed).toEqual([])
    expect((await row()).wait).toBeUndefined()
  })

  it('계획을 승인하며 자동을 고르면 그 권한으로 이어 가고, 노트 고치기를 묻지 않는다', async () => {
    const c = await create({ text: 'plan workbench/topics/gauge/fix/note.md', mode: 'plan' })
    await settle(c.id, 'waiting')
    const plan = (await get(c.id)).items.find((i: { kind: string }) => i.kind === 'ask')
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/answer`, payload: { ask: plan.id, answer: 'allow', mode: 'auto' } })
    await settle(c.id)
    const chat = await get(c.id)
    expect(chat.mode).toBe('auto')
    expect(chat.items.filter((i: { kind: string }) => i.kind === 'ask')).toMatchObject([{ id: plan.id, answer: 'allow', mode: 'auto' }])
  })

  it('기다리는 지시는 뺄 수 있고, 끝난 대화는 보관함에 넣고 꺼낸다 (도는 대화는 보관하지 않는다)', async () => {
    const c = await create({ text: 'wait', mode: 'edit' })
    await settle(c.id, 'running')
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/archive`, payload: { archived: true } })).statusCode).toBe(409)
    // 모델을 바꾸면 에이전트를 다시 열어야 하니 다음 차례까지 기다린다(줄 선 지시)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/settings`, payload: { model: 'haiku' } })
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '이것도' } })
    const u = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/unqueue`, payload: { index: 0 } })
    expect(u.statusCode, u.body).toBe(200)
    expect(u.json().chat.items.some((i: { queued?: boolean }) => i.queued)).toBe(false)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/unqueue`, payload: { index: 0 } })).statusCode).toBe(409)
    // 누르는 사이 앞의 지시가 빠져 순번이 밀려도 사용자가 본 그 지시를 빼고, 이미 빠진 지시면 다른 것을 빼지 않는다 (12/26)
    const waits = async () => (await get(c.id)).items.filter((i: { queued?: boolean }) => i.queued) as { at: string; text: string }[]
    for (const text of ['첫째', '둘째']) { await new Promise((r) => setTimeout(r, 5)); await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text } }) }
    const [one, two] = await waits()
    const drop = async (index: number, at: string) => (await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/unqueue`, payload: { index, at } })).statusCode
    expect(await drop(0, one!.at)).toBe(200)
    expect(await drop(0, one!.at)).toBe(409)
    expect((await waits()).map((i) => i.text)).toEqual(['둘째'])
    expect(await drop(1, two!.at)).toBe(200)
    const before = seen.length
    gate!()
    await settle(c.id)
    expect(seen.length).toBe(before)
    const a = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/archive`, payload: { archived: true } })
    expect(a.json().chat.archived).toBe(true)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/archive`, payload: { archived: false } })).json().chat.archived).toBe(false)
    // 보관한 대화에 보내면 보관에서 꺼낸다 (답을 기다려도 「내 차례」에 보이지 않던 것, 12/22)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/archive`, payload: { archived: true } })
    const back = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '다시' } })
    expect(back.json().chat.archived).toBe(false)
    gate!()
    await settle(c.id)
  })

  it('차례가 끝나도 에이전트를 열어 두어 다음 지시를 같은 실행에 넘기고, 뒤에서 도는 명령 · 앞 내용 요약이 보이며, 설정을 바꾸면 다시 연다', async () => {
    const c = await create({ text: 'live' })
    await settle(c.id)
    expect(await get(c.id)).toMatchObject({ live: true })
    const runs = seen.length
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '둘째' } })
    await vi.waitFor(async () => expect((await get(c.id)).items.at(-1)).toMatchObject({ kind: 'result' }))
    await settle(c.id)
    const chat = await get(c.id)
    expect(seen.length).toBe(runs)
    expect(chat.items.map((i: { kind: string }) => i.kind)).toEqual(['user', 'text', 'result', 'user', 'compact', 'text', 'result'])
    expect(chat.items[4]).toMatchObject({ auto: true, before: 130_000, after: 9_000 })
    expect(chat.items[5].text).toBe('got 둘째')
    expect(chat).toMatchObject({ live: true, tasks: 1 })
    expect(chat.compacting).toBeUndefined()
    // 모델을 바꾸면 쉬는 에이전트를 닫고 같은 세션을 새 설정으로 다시 연다
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/settings`, payload: { model: 'sonnet' } })
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '셋째' } })
    await vi.waitFor(() => expect(seen.length).toBe(runs + 1))
    await settle(c.id)
    expect(seen.at(-1)).toMatchObject({ prompt: withActions('셋째', true), model: 'sonnet', sessionId: `s${runs}` })
  })

  it('되돌리기: 내 지시와 그 뒤를 지우고 글을 돌려주며, 다음 지시는 그 앞 메시지까지만 이은 세션으로 간다', async () => {
    const c = await create({ text: '첫째' })
    await settle(c.id)
    const first = seen.length
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '둘째', attach: [{ kind: 'note', ref: 'workbench/notes/a/note.md', label: 'A' }] } })
    await vi.waitFor(() => expect(seen.length).toBe(first + 1))
    await settle(c.id)
    const chat = await get(c.id)
    const users = chat.items.filter((i: { kind: string }) => i.kind === 'user')
    expect(users.map((u: { point?: string }) => typeof u.point)).toEqual(['string', 'string'])
    // 일하는 중에는 되돌리지 않는다 · 모르는 자리는 거절
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/rewind`, payload: { point: 'nope' } })).statusCode).toBe(409)
    const r = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/rewind`, payload: { point: users[1].point } })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ text: '둘째', attach: [{ kind: 'note', label: 'A' }] })
    expect(r.json().chat.items.map((i: { kind: string }) => i.kind)).toEqual(['user', 'step', 'text', 'result'])
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '셋째' } })
    await vi.waitFor(() => expect(seen.length).toBe(first + 2))
    expect(seen.at(-1)).toMatchObject({ prompt: withActions('셋째', true), sessionId: `s${first}`, resumeAt: `m${first}` })
    await settle(c.id)
    // 첫 지시로 되돌리면 처음부터 (세션 없이)
    const again = await get(c.id)
    const r2 = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/rewind`, payload: { point: again.items[0].point } })
    expect(r2.json().chat.items).toEqual([])
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '새로' } })
    await vi.waitFor(() => expect(seen.length).toBe(first + 3))
    expect(seen.at(-1)!.sessionId).toBeUndefined()
    expect(seen.at(-1)!.resumeAt).toBeUndefined()
  })

  it('멈춤은 열어 둔 에이전트의 하던 차례만 끊고, 다음 지시는 같은 실행이 맥락을 이어 받는다', async () => {
    const c = await create({ text: 'esc' })
    await settle(c.id, 'running')
    const runs = seen.length
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/stop`, payload: {} })
    await settle(c.id, 'stopped')
    const stopped = await get(c.id)
    expect(stopped).toMatchObject({ state: 'stopped', live: true })
    expect(stopped.items.some((i: { kind: string }) => i.kind === 'error')).toBe(false)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '다시' } })
    await vi.waitFor(async () => expect((await get(c.id)).items.at(-2)).toMatchObject({ kind: 'text', text: 'got 다시' }))
    expect(seen.length).toBe(runs)
  })

  it('일하는 중에 보낸 지시를 실행기가 가져간 뒤 멈추면, 읽히지 않은 그 지시는 「다음에 보냄」으로 남아 다음 지시와 함께 간다', async () => {
    const c = await create({ text: 'eager' })
    await settle(c.id, 'running')
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '이것도 봐 줘' } })
    // 실행기가 가져가 inbox는 비었다
    await vi.waitFor(async () => expect((await get(c.id)).items.at(-1)).toMatchObject({ kind: 'user', text: '이것도 봐 줘' }))
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/stop`, payload: {} })
    await settle(c.id, 'stopped')
    expect((await get(c.id)).items.at(-1)).toMatchObject({ kind: 'user', text: '이것도 봐 줘', queued: true })
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '이어서' } })
    await settle(c.id)
    expect(seen.at(-1)!.prompt).toContain('이것도 봐 줘')
    expect(seen.at(-1)!.prompt).toContain('이어서')
  })

  it('그림 파일 이름을 보내면 지시에 이름이 남는다 (「그림 1」이 이름처럼 읽히지 않게)', async () => {
    const c = await create({ text: 'wait', mode: 'edit' })
    await settle(c.id, 'running')
    const q = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '이름', images: [{ type: 'image/png', data: 'aGk=', name: '스크린샷.png' }] } })
    expect(q.statusCode, q.body).toBe(200)
    expect(q.json().chat.items.at(-1)).toMatchObject({ kind: 'user', images: 1, imageNames: ['스크린샷.png'] })
  })

  it('올린 파일(12/26)은 에이전트가 읽을 경로로 지시에 실리고 연구 저장소에는 생기지 않는다. 대화를 지우면 함께 지운다', async () => {
    const up = await app.inject({ method: 'PUT', url: `/api/agent-chats/files?name=${encodeURIComponent('논문.pdf')}`, headers: { 'content-type': 'application/octet-stream' }, payload: Buffer.from('%PDF-1') })
    expect(up.statusCode, up.body).toBe(200)
    const c = await create({ text: '읽어 줘', attach: [{ kind: 'upload', ref: up.json().ref, label: '논문.pdf', text: 'PDF · 6 B' }] })
    await settle(c.id)
    const at = /^- .*: (\/.*논문\.pdf)$/m.exec(seen.at(-1)!.prompt.normalize('NFC'))?.[1] ?? ''
    expect(fs.readFileSync(at, 'utf8')).toBe('%PDF-1')
    expect((await get(c.id)).items[0]).toMatchObject({ kind: 'user', attach: [{ kind: 'upload', label: '논문.pdf' }] })
    expect(fs.readdirSync(path.join(tmp, 'sample-research'), { recursive: true }).filter((f) => String(f).normalize('NFC').endsWith('논문.pdf'))).toEqual([])
    expect((await app.inject({ method: 'DELETE', url: `/api/agent-chats/${c.id}` })).statusCode).toBe(200)
    expect(fs.existsSync(at)).toBe(false)
  })

  it('댓글로 고른 영역의 그림(12/28)은 대화에 남아 사용자가 보고, 에이전트에게 가는 글에는 없다. 대화를 지우면 함께 지운다', async () => {
    const put = async (bytes: string) => (await app.inject({ method: 'PUT', url: '/api/agent-chats/files/crop?', headers: { 'content-type': 'application/octet-stream' }, payload: Buffer.from(bytes) })).json().ref as string
    const see = (ref: string, chat = '') => app.inject({ method: 'GET', url: `/api/agent-chats/files/crop?ref=${encodeURIComponent(ref)}&chat=${chat}` })
    const crop = await put('jpeg'), lost = 'upload:0123456789abcdef/crop.jpg'
    const at = { kind: 'file', ref: 'mockups/a.png', text: 'box x 10-40%' }
    const c = await create({ text: '여기를 고쳐 줘', attach: [{ ...at, label: 'a ①', crop }, { ...at, label: 'a ②', crop: lost }] })
    await settle(c.id)
    expect(seen.at(-1)!.prompt).toContain('box x 10-40%')
    expect(seen.at(-1)!.prompt).not.toContain('crop.jpg')
    // 없는 그림은 막지 않고 빼고 보낸다
    expect((await get(c.id)).items[0]).toMatchObject({ kind: 'user', attach: [{ ...at, label: 'a ①', crop }, { ...at, label: 'a ②' }] })
    expect((await get(c.id)).items[0]).not.toHaveProperty('attach.1.crop')
    const r = await see(crop, c.id)
    expect([r.statusCode, r.headers['content-type'], r.body]).toEqual([200, 'image/jpeg', 'jpeg'])
    // 다른 대화에서도, 영역 그림이 아닌 올린 파일도 내주지 않는다
    const pdf = (await app.inject({ method: 'PUT', url: '/api/agent-chats/files?name=a.pdf', headers: { 'content-type': 'application/octet-stream' }, payload: Buffer.from('%PDF') })).json().ref
    expect([(await see(crop)).statusCode, (await see(pdf)).statusCode, (await see('../../x/crop.jpg', c.id)).statusCode]).toEqual([404, 404, 404])
    await app.inject({ method: 'DELETE', url: `/api/agent-chats/${c.id}` })
    expect((await see(crop, c.id)).statusCode).toBe(404)
  })

  it('5MB 그림 넷을 한 번에 보낼 수 있다 (전에는 앱의 본문 한도 5MB에 걸려 413)', async () => {
    const c = await create({ text: '그림' })
    await settle(c.id)
    const data = Buffer.alloc(5 * 1024 * 1024).toString('base64')
    const r = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '넷', images: Array.from({ length: 4 }, () => ({ type: 'image/png', data })) } })
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200)
    await settle(c.id)
    expect(seen.at(-1)!.images).toHaveLength(4)
  })

  it('일하는 중에 보낸 지시는 다음 차례에 읽고, 모드 · 모델은 다음 차례부터 바뀐다. 그림 · 붙인 것은 에이전트에게 간다', async () => {
    const c = await create({ text: 'wait', mode: 'edit' })
    await settle(c.id, 'running')
    const img = { type: 'image/png', data: 'aGk=' }
    const q = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/messages`, payload: { text: '이것도', attach: [{ kind: 'note', ref: 'workbench/notes/a/note.md', label: 'A' }], images: [img] } })
    expect(q.statusCode, q.body).toBe(200)
    // 열려 있는 에이전트에 바로 넘긴다 (줄 서지 않음). 읽지 않고 끝나는 에이전트면 다음 실행이 읽는다
    expect(q.json().chat.items.at(-1)).toMatchObject({ kind: 'user', images: 1, attach: [{ kind: 'note' }] })
    expect(q.json().chat.items.at(-1).queued).toBeUndefined()
    expect(q.json().chat.items.at(-1).imageNames).toBeUndefined()
    const s = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/settings`, payload: { mode: 'ask', model: 'sonnet', effort: 'high' } })
    expect(s.json().chat).toMatchObject({ mode: 'ask', model: 'sonnet', effort: 'high' })
    const before = seen.length
    gate!()
    await vi.waitFor(() => expect(seen.length).toBe(before + 1))
    await settle(c.id)
    expect(seen.at(-1)).toMatchObject({ mode: 'ask', model: 'sonnet', effort: 'high', images: [img] })
    expect(seen.at(-1)!.prompt).toContain('note (note_read): workbench/notes/a/note.md')
    expect((await get(c.id)).items.some((i: { queued?: boolean }) => i.queued)).toBe(false)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/settings`, payload: { mode: 'nope' } })).statusCode).toBe(400)
    // 버전까지 고른 모델 id와 더 깊은 생각도 받는다
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/settings`, payload: { model: 'claude-opus-5', effort: 'max' } })).json().chat).toMatchObject({ model: 'claude-opus-5', effort: 'max' })
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/settings`, payload: { model: 'Opus 5; rm' } })).statusCode).toBe(400)

    // 토글: 하나씩 바꾼 값은 두고, 권한 이름을 바꾸면 그 이름의 기본값으로
    const post = async (payload: object) => (await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/settings`, payload })).json().chat
    expect((await post({ auto: { read: false, run: true, web: false } })).auto).toEqual({ read: false, run: true, web: false })
    expect((await post({ mode: 'edit' })).auto).toBeUndefined()
    expect((await post({ auto: { read: true, run: false, web: false } })).auto).toBeUndefined()
  })

  it('모델 목록은 실행기에게 묻고, 실행기가 모르면 빈 목록', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/agent-chats/models' })).json()).toEqual({ models: [] })
  })

  it('늘 허락한 것은 대화에 보이고 뺄 수 있다', async () => {
    const c = await create({ text: 'bash once', mode: 'edit' })
    await settle(c.id, 'waiting')
    const ask = (await get(c.id)).items.find((i: { kind: string }) => i.kind === 'ask')
    await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/answer`, payload: { ask: ask.id, answer: 'always' } })
    await settle(c.id)
    const label = (await get(c.id)).always[0]
    expect(label).toBe('실행 · python')
    const f = await app.inject({ method: 'POST', url: `/api/agent-chats/${c.id}/forget`, payload: { label } })
    expect(f.json().chat.always).toEqual([])
  })

  it('없는 프로젝트 · 맞지 않는 범위는 거절한다', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'nope', text: 'x' } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: 'x', scope: { kind: 'topic' } } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: 'x', scope: { kind: 'note', target: '../x' } } })).statusCode).toBe(400)
    // 이 컴퓨터에 없는 계정을 고르면 조용히 바꾸지 않고 거절한다 (12/1)
    expect((await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: 'x', account: 'a0f0f0f' } })).statusCode).toBe(404)
  })
})

describe('쓰는 중인 글 · 생각 · 곁 질문', () => {
  // 느린 CI에서 vi.waitFor의 기본 1초를 넘긴 적이 있다 (12/27): 되면 바로 지나가고, 안 될 때만 더 기다린다
  const SLOW = { timeout: 10_000 }
  it('쓰는 중인 글은 화면에만 보내고 기록하지 않으며, 생각은 접힌 줄로, 곁 질문은 에이전트를 거치지 않고 답한다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-stream-'))
    const chats = new AgentChats({ dir, runner: fake, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, draft: (_c, text) => drafts.push(text) })
    const c = chats.create({ rid: 'p', text: 'stream' })
    await vi.waitFor(() => expect(drafts.at(-1)).toBe('아니요, 소수가 아닙니다'), SLOW)
    expect(chats.get(c.id).draft).toBe('아니요, 소수가 아닙니다')
    expect(JSON.parse(fs.readFileSync(path.join(dir, `${c.id}.json`), 'utf8')).draft).toBeUndefined()
    const runs = seen.length
    // 곁 질문: 하던 차례 중에도 에이전트에게 보내지 않는다
    chats.side(c.id, '391은 소수야?')
    await vi.waitFor(() => expect(chats.get(c.id).items.find((i) => i.kind === 'side')).toMatchObject({ q: '391은 소수야?', answer: '17 × 23이라 소수가 아닙니다' }), SLOW)
    expect(seen.length).toBe(runs)
    expect(sides.at(-1)).toContain('User: stream')
    expect(sides.at(-1)).toContain('Side question: 391은 소수야?')
    chats.side(c.id, '터져')
    await vi.waitFor(() => expect(chats.get(c.id).items.filter((i) => i.kind === 'side').at(-1)).toMatchObject({ error: 'boom' }), SLOW)
    gate!()
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'), SLOW)
    const done = chats.get(c.id)
    expect(done.draft).toBeUndefined()
    expect(done.items.filter((i) => i.kind === 'think' || i.kind === 'text').map((i) => (i as { text: string }).text)).toEqual(['17 × 23', '아니요, 소수가 아닙니다.'])
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  // /usage (11/30): 앱이 받아 에이전트에게 보내지 않고, 계정마다 사용량 카드를 대화에 붙인다
  it('/usage는 에이전트 차례 없이 계정 사용량 카드가 된다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-usage-'))
    const claude = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => undefined, home: path.join(dir, 'home') })
    const chats = new AgentChats({ dir, runner: fake, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, accounts: { claude } })
    const c = chats.create({ rid: 'p', text: 'hi' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'), SLOW)
    const runs = seen.length
    chats.send(c.id, { text: ' /usage ' })
    await vi.waitFor(() => expect(chats.get(c.id).items.find((i) => i.kind === 'usage')).toMatchObject({ rows: [{ roles: ['central', 'feedback', 'app', 'project', 'sub', 'record'], here: true }] }), SLOW)
    expect(seen.length).toBe(runs)
    expect(chats.get(c.id).items.some((i) => i.kind === 'user' && i.text.includes('/usage'))).toBe(false)
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  // 12/28 피드백 「/usage」: Codex 대화에서도 Claude 계정만 나왔다
  it('Codex 대화의 /usage는 Codex 계정을 Codex에 묻고, 에이전트 차례를 열지 않는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-usage-'))
    const home = path.join(dir, 'home'), opts = { cli: () => undefined, home }
    // 이 컴퓨터의 Codex 로그인 (가짜 id_token의 이메일 · 요금제)
    const token = ['{}', JSON.stringify({ email: 'me@example.com', 'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' } }), ''].map((x) => Buffer.from(x).toString('base64url')).join('.')
    vi.stubEnv('CODEX_HOME', path.join(home, '.codex'))
    fs.mkdirSync(path.join(home, '.codex'), { recursive: true })
    fs.writeFileSync(path.join(home, '.codex', 'auth.json'), JSON.stringify({ tokens: { id_token: token } }))
    const accounts = { claude: new ClaudeAccounts(path.join(dir, 'config'), opts), codex: new ClaudeAccounts(path.join(dir, 'config'), { ...opts, kind: 'codex' }) }
    const claudeAsked = vi.fn(async () => undefined), codexAsked = vi.fn(async () => ({ at: new Date().toISOString(), five: { used: 18 }, week: { used: 41 } }))
    let runs = 0
    const codex: AgentRunner = Object.assign((input: Parameters<AgentRunner>[0]) => { runs++; return fake(input) }, { usage: codexAsked })
    const runner: AgentRunner = Object.assign((input: Parameters<AgentRunner>[0]) => fake(input), { usage: claudeAsked })
    const chats = new AgentChats({ dir, runner, others: { codex }, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, accounts })
    try {
      const c = chats.create({ rid: 'p', text: 'hi', agent: 'codex' })
      await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'), SLOW)
      const before = runs
      chats.send(c.id, { text: '/usage' })
      await vi.waitFor(() => expect(chats.get(c.id).items.find((i) => i.kind === 'usage')).toMatchObject({ agent: 'codex', rows: [{ plan: expect.stringMatching(/plus/i), here: true, limits: { five: { used: 18 }, week: { used: 41 } } }] }), SLOW)
      expect(codexAsked).toHaveBeenCalledTimes(1)
      expect(claudeAsked).not.toHaveBeenCalled()
      expect(runs).toBe(before)
      expect(chats.get(c.id).items.some((i) => i.kind === 'user' && i.text.includes('/usage'))).toBe(false)
    } finally {
      chats.stopAll()
      vi.unstubAllEnvs()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
  it('곁 질문 글: 뒤에서부터 지시 · 에이전트 글을 정한 길이 안으로', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({ kind: 'text' as const, at: '', text: `글 ${i} ${'x'.repeat(500)}` }))
    const p = sidePrompt({ title: 'T', scope: { kind: 'project' }, items, todos: [{ text: '시험', state: 'in_progress' }], changed: ['a.ts'] }, '뭐 해?')
    expect(p).toContain('글 49')
    expect(p).not.toContain('글 0 ')
    expect(p).toContain('[in_progress] 시험')
    expect(p).toContain('Changed files: a.ts')
    expect(p.length).toBeLessThan(14_000)
  })
  it('곁 질문 글의 차례 비용은 그 차례에 쓴 값이다 (cost는 대화의 누적값, 안정성 검토 #12)', () => {
    const turn = { kind: 'result' as const, at: '', ok: true, cost: 8.5, spent: 0.25 }
    const p = sidePrompt({ title: 'T', scope: { kind: 'project' }, items: [turn], todos: [], changed: [] }, '뭐 해?')
    expect(p).toContain('turn cost about $0.25')
    expect(p).not.toContain('8.50')
  })
})

describe('앱이 다시 켜지면', () => {
  it('돌던 대화는 멈춤으로, 기다리던 허락은 거절로 읽는다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-load-'))
    const at = new Date().toISOString()
    fs.writeFileSync(path.join(dir, 'c1.json'), JSON.stringify({ id: 'c1', rid: 'p', title: 't', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'waiting', claims: ['a.md'], created: at, updated: at, items: [{ kind: 'ask', at, id: 'k', tool: 'Bash', summary: 'ls' }] }))
    const chats = new AgentChats({ dir, runner: fake, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const c = chats.get('c1')
    expect(c.state).toBe('stopped')
    expect(c.claims).toEqual([])
    expect(c.items[0]).toMatchObject({ kind: 'ask', answer: 'deny', expired: true })
    expect(c.items.at(-1)!.kind).toBe('error')
    expect(chats.resumeRestarted()).toBe(0) // 세션이 없으면 이어 갈 것이 없다
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('사용자가 멈춘 것은 앱을 다시 켜도 남고, 재시작으로 멈춘 대화는 사용자가 멈춘 것이 아니다 (명세 107 C7)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-stopped-'))
    const at = new Date().toISOString()
    const chat = (id: string, more: object) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, rid: 'p', title: id, agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'stopped', claims: [], changed: [], items: [], todos: [], created: at, updated: at, ...more }))
    chat('by-user', { stoppedBy: 'user' })
    chat('by-app', {})
    chat('was-running', { state: 'running' })
    chat('was-stopping', { state: 'running', stoppedBy: 'user' }) // 멈추고 마무리되기 전에 앱이 꺼졌다
    const chats = new AgentChats({ dir, runner: fake, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    expect(['by-user', 'by-app', 'was-running', 'was-stopping', 'none'].map((id) => chats.stoppedByUser(id))).toEqual([true, false, false, true, false])
    expect(chats.get('by-user')).not.toHaveProperty('stoppedBy')
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('세션이 있던 대화는 같은 세션으로 저절로 이어 가고, 두 번 이어 간 대화와 보관한 대화는 멈춤 그대로', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-restart-'))
    const at = new Date().toISOString()
    const chat = (id: string, more: object) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, rid: 'p', title: id, agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'running', created: at, updated: at, items: [{ kind: 'user', at, text: '계산' }], sessionId: `old-${id}`, ...more }))
    chat('go', {})
    chat('twice', { restarts: 2 })
    chat('kept', { archived: true })
    const chats = new AgentChats({ dir, runner: fake, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    expect(chats.get('go').items.at(-1)).toMatchObject({ kind: 'error', text: '앱이 다시 켜져 멈췄습니다. 같은 대화로 저절로 이어 갑니다' })
    expect(chats.get('twice').items.at(-1)).toMatchObject({ kind: 'error', text: '앱이 다시 켜져 멈췄습니다. 이어서 지시하면 다시 시작합니다' })
    const before = seen.length
    expect(chats.resumeRestarted()).toBe(1)
    await vi.waitFor(() => expect(chats.get('go').state).toBe('idle'))
    expect(seen.slice(before)).toHaveLength(1)
    expect(seen.at(-1)).toMatchObject({ prompt: expect.stringContaining('앱이 다시 켜졌습니다'), sessionId: 'old-go' })
    // 차례가 잘 끝나면 횟수를 지운다
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'go.json'), 'utf8')).restarts).toBeUndefined()
    expect(chats.get('twice').state).toBe('stopped')
    expect(chats.resumeRestarted()).toBe(0) // 한 번만
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('줄 서 있던 지시와 그동안 보낸 지시를 둘 다 읽는다 (11/19 중앙 대화에서 줄 선 지시 하나가 사라짐)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-queued-'))
    const at = new Date().toISOString()
    fs.writeFileSync(path.join(dir, 'q.json'), JSON.stringify({
      id: 'q', rid: 'p', title: 'q', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'queued', claims: [], created: at, updated: at, sessionId: 'old-q',
      items: [{ kind: 'user', at, text: '첫 지시' }, { kind: 'user', at, text: '둘째 지시', queued: true }],
      turn: { prompt: '첫 지시' }, pending: [{ prompt: '둘째 지시' }],
    }))
    const chats = new AgentChats({ dir, runner: fake, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    expect(chats.get('q').state).toBe('queued')
    const before = seen.length
    chats.resumeRestarted()
    await vi.waitFor(() => expect(chats.get('q').state).toBe('idle'))
    const read = seen.slice(before).map((s) => s.prompt).join('\n')
    expect(read).toContain('첫 지시')
    expect(read).toContain('둘째 지시')
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('줄 선 대화는 두 번 다시 켜져도 지시를 지닌 채 줄에 남고, 이어 가는 말에는 멈춘 차례의 마지막 지시가 붙는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-queued-'))
    const at = new Date().toISOString()
    const chat = (id: string, more: object) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, rid: 'p', title: id, agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', claims: [], created: at, updated: at, items: [{ kind: 'user', at, text: `지시 ${id}` }], ...more }))
    chat('q', { state: 'queued', turn: { prompt: '줄 선 지시' }, restarts: 2 })
    const open = (limit: number) => new AgentChats({ dir, runner: fake, limit, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    for (let i = 0; i < 2; i++) {
      const c = open(0)
      expect(c.get('q').state).toBe('queued')
      c.stopAll()
    }
    chat('old', { state: 'queued' }) // 차례를 저장하기 전 버전에서 줄 선, 세션도 없는 새 대화
    chat('run', { state: 'running', sessionId: 'old-run' })
    const chats = open(3)
    const before = seen.length
    expect(chats.resumeRestarted()).toBe(2) // old · run (q는 줄에서)
    await vi.waitFor(() => ['q', 'old', 'run'].forEach((id) => expect(chats.get(id).state).toBe('idle')))
    const prompts = seen.slice(before).map((s) => s.prompt)
    expect(prompts).toContainEqual(expect.stringContaining('줄 선 지시'))
    expect(prompts).toContainEqual(expect.stringContaining('지시 old'))
    expect(prompts).toContainEqual(expect.stringMatching(/멈춘 차례의 마지막 지시:\n> 지시 run/))
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('첫 차례의 세션이 열리기 전에 앱이 꺼진 대화는 받은 지시 그대로 다시 줄을 서서 시작한다 (12/28)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-opening-'))
    const read = (id: string) => JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')) as { state: string; opening?: { prompt: string }; restarts?: number }
    // 세션을 열지 못한 채 닫힐 때까지 기다리는 에이전트
    const slow: AgentRunner = async function* (input): AsyncIterable<RunEvent> { await new Promise<void>((r) => input.signal.addEventListener('abort', () => r(), { once: true })); yield* [] }
    const open = (runner: AgentRunner) => new AgentChats({ dir, runner, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const long = `맡긴 일 ${'가'.repeat(3000)} 끝`
    const one = open(slow)
    const { id } = one.create({ rid: 'p', text: long })
    expect(read(id)).toMatchObject({ state: 'running', opening: { prompt: expect.stringContaining(long) } })
    const crashed = fs.readFileSync(path.join(dir, `${id}.json`), 'utf8') // 갑자기 꺼졌을 때의 파일
    one.stopAll()
    await vi.waitFor(() => expect(read(id).state).toBe('stopped'))

    // 정리하고 닫힘: 횟수에 세지 않는다
    const two = open(fake)
    expect(two.get(id).state).toBe('queued')
    expect(read(id).restarts).toBeUndefined()
    const before = seen.length
    two.resumeRestarted()
    await vi.waitFor(() => expect(two.get(id).state).toBe('idle'))
    expect(seen.slice(before)).toHaveLength(1)
    expect(seen.at(-1)!.prompt).toContain(long) // 자르지 않은 지시
    expect(two.get(id).items.filter((it) => it.kind === 'user')).toHaveLength(1)
    expect(read(id).opening).toBeUndefined()
    two.stopAll()

    // 갑자기 꺼짐: 한 번 센다. 두 번을 넘으면 멈추고 지시는 「다음에 보냄」에 남아 다음 말과 함께 읽힌다
    fs.writeFileSync(path.join(dir, `${id}.json`), crashed)
    expect(open(fake).get(id).state).toBe('queued')
    expect(read(id).restarts).toBe(1)
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ ...JSON.parse(crashed), restarts: 2 }))
    const three = open(fake)
    expect(three.get(id).state).toBe('stopped')
    expect(three.get(id).items.find((it) => it.kind === 'user')).toMatchObject({ queued: true })
    expect(three.resumeRestarted()).toBe(0)
    three.send(id, { text: '이어서' })
    await vi.waitFor(() => expect(three.get(id).state).toBe('idle'))
    expect(seen.at(-1)!.prompt).toContain(long)
    three.stopAll()

    // 사용자가 멈춘 것은 다시 시작하지 않는다
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ ...JSON.parse(crashed), stoppedBy: 'user' }))
    expect(open(fake).get(id).state).toBe('stopped')
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('끝난 대화 · 사용자 답을 기다리던 대화는 깨우지 않는다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-quiet-'))
    const at = new Date().toISOString()
    for (const [id, state] of [['i', 'idle'], ['w', 'waiting']]) fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, rid: 'p', title: id, agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state, claims: [], created: at, updated: at, items: [], sessionId: `s-${id}` }))
    const chats = new AgentChats({ dir, runner: fake, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    expect(chats.resumeRestarted()).toBe(0)
    expect(chats.get('i').state).toBe('idle')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('하위 대화가 도는 자리 (11/30)', () => {
  it('중앙이 연 하위 대화의 안내에만 서버 주소 · 작업 폴더 · 계정 · 그림 검사 포트', async () => {
    const { appBriefFor } = await import('./agentPrompts.js')
    const place = { cwd: '/w/app-1', server: { url: 'http://127.0.0.1:8131', sample: false, locked: false }, account: 'Pro', shotsPort: '8300' }
    const base = { rid: 'proj', title: 'P', scope: { kind: 'project' } as const, write: 'notes' as const, others: [] }
    const kid = briefFor({ ...base, parent: true, place })
    for (const s of ['http://127.0.0.1:8131', "the user's real app", '/w/app-1', '"Pro"', 'SHOTS_PORT=8300', 'with GET only', 'never by calling its API']) expect(kid).toContain(s)
    expect(briefFor({ ...base, place })).not.toContain('Where you run')
    // 사용자에게 줄 명령에는 도는 컴퓨터 이름 (12/14 피드백 14:40 #2)
    expect(briefFor({ ...base, parent: true, place: { ...place, computer: 'Mac-Studio' } })).toContain('must run on Mac-Studio in /w/app-1')
    const app = appBriefFor({ branch: 'claude/app-x', write: 'notes', parent: true, place: { ...place, server: { url: 'http://127.0.0.1:8130', sample: true, locked: true } } })
    expect(app).toContain('example mode with sample data')
    expect(app).toContain('workbench MCP tools')
  })
})

describe('새 대화 id의 날짜 (11/30)', () => {
  it('UTC가 아니라 이 컴퓨터 시간대의 날짜, 시간대를 주면 그 시간대의 날짜', async () => {
    const { chatId } = await import('./agentChatsBase.js')
    const d = new Date('2026-11-29T17:19:00Z') // 서울 11/30 02:19
    expect(chatId(d, 'Asia/Seoul')).toMatch(/^2026-11-30-[0-9a-f]{8}$/)
    expect(chatId(d, 'UTC')).toMatch(/^2026-11-29-[0-9a-f]{8}$/)
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    expect(chatId(d).slice(0, 10)).toBe(local)
    expect(chatId(d, 'Not/AZone').slice(0, 10)).toBe(local)
  })
})


describe('함께 보는 대화 (명세 59)', () => {
  it('also면 이 프로젝트를 scope.also로 함께 보는 대화도 목록에 넣고, 다른 프로젝트 대화는 뺀다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-also-'))
    const at = new Date().toISOString()
    const chat = (id: string, rid: string, scope: ChatScope) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, rid, title: id, agent: 'claude-code', scope, write: 'notes', state: 'idle', claims: [], created: at, updated: at, items: [] }))
    chat('mine', 'p', { kind: 'project' })
    chat('withP', 'q', { kind: 'project', also: ['p'] })
    chat('other', 'r', { kind: 'project', also: ['s'] })
    // listAll은 다른 컴퓨터 대화까지 합치는 SharedChats의 것이다 (shareDir가 없으면 이 컴퓨터 것만)
    const chats = new SharedChats({ dir, runner: fake, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort()
    expect(ids(chats.list('p'))).toEqual(['mine'])
    expect(ids(chats.list('p', true))).toEqual(['mine', 'withP'])
    expect(ids(chats.listAll('p', true))).toEqual(['mine', 'withP'])
    expect(ids(chats.list())).toEqual(['mine', 'other', 'withP'])
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('inList: 프로젝트를 고르지 않으면 모두, also가 아니면 제 프로젝트만', () => {
    const c = { rid: 'q', scope: { also: ['p'] } }
    expect(inList(c, undefined)).toBe(true)
    expect(inList(c, 'q')).toBe(true)
    expect(inList(c, 'p')).toBe(false)
    expect(inList(c, 'p', true)).toBe(true)
    expect(inList({ rid: 'q', scope: {} }, 'p', true)).toBe(false)
  })
})

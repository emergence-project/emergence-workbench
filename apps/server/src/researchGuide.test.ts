// 프로젝트 · 라이브러리 대화가 받는 앱의 글 (명세 136 C2 · C3 · C4 · C9). 대화를 열 때 쓰는 함수가 만든 글을 그대로 잰다
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import { LIBRARY_RID, withInstallDefaults } from '@rw/core'
import { CENTRAL_RID, DEBATE_RID } from '@rw/core/contract/agentChats'
import { agentEnvironment, received } from './agentEnvironments.js'
import { fieldTools } from './agentFieldTools.js'
import { agentGuide } from './agentGuide.js'
import { noteToolsOff } from './agentNoteTools.js'
import { appBriefFor, briefFor } from './agentPrompts.js'
import { centralBrief } from './centralBrief.js'
import { MORE } from './envFolders.js'
import { createMcpServer } from './mcp.js'
import { CONFIRM_BRIEF, GUIDE_BRIEF, LIBRARY_PUSH_BRIEF, SAFETY, SAFETY_APP } from './mcpInstructions.js'
import type { McpOptions } from './mcpOptions.js'
import { registeredTools } from './mcpResearchWrites.js'
import { DELETE_PATHS_BRIEF } from './researchBrief.js'
import { setPluginStates } from './plugins/index.js'
import { Workbench } from './workbench.js'

const RULES = '.agents/rules/research-use.md'
const IDS = [['trial'], [LIBRARY_RID]] as const
let tmp: string, configDir: string, repo: string
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-research-guide-'))
  configDir = path.join(tmp, 'config'); repo = path.join(tmp, 'repo')
  fs.mkdirSync(repo)
})
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const got = (id: string) => received('project', { configDir, boxed: true, appBoxed: false, devReport: false, project: { id, title: 'Trial project', repo } }).system
/** 그 대화에 여는 앱 MCP (routes/agentChats.ts mcpFor와 같은 값) */
const server = (id: string, write: 'read' | 'notes' = 'notes', field = fieldTools([new Workbench(repo)], undefined)) => createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', chat: 'c', library: id === LIBRARY_RID, ...noteToolsOff({ rid: id, scope: { kind: 'project' }, write }), ...field })
const instructions = (s: ReturnType<typeof createMcpServer>): string => String(Reflect.get(s.server, '_instructions'))
const names = (s: ReturnType<typeof createMcpServer>, on = true) => registeredTools(s).filter((t) => !on || t.on).map((t) => t.name)
/** 어느 대화든 받을 수 있는 도구의 이름 (밑줄이 있는 것만: rules · about은 보통 낱말이기도 하다) */
const everyTool = () => new Set([{ chat: 'c', main: true, naming: true, converts: true }, { central: true, groupRoom: true }, { appChat: 'c', chat: 'c', screen: true }, { outside: true }]
  .flatMap((o) => names(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', ...o }), false)).filter((n) => n.includes('_')))
const named = (text: string) => { const all = everyTool(); return [...new Set(text.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [])].filter((w) => all.has(w)) }

/** 그 연결에서 도구 rules를 인자 없이 부른 답 */
const rulesOf = async (o: Partial<McpOptions>): Promise<string> => {
  const fetch = (async () => new Response(JSON.stringify({ rules: null, files: [] }), { headers: { 'content-type': 'application/json' } })) as unknown as typeof globalThis.fetch
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', fetch, ...o }).connect(a)
  const c = new Client({ name: 'claude-code', version: '0' })
  await c.connect(b)
  return (await c.callTool({ name: 'rules', arguments: {} }) as { content: { text: string }[] }).content[0]!.text
}

describe('연구 대화가 받는 앱의 글 (명세 136)', () => {
  it.each(IDS.flatMap(([id]) => [[id, true], [id, false]] as const))('C2 5,000자를 넘지 않는다: %s, 격리 %s', (id, boxed) => {
    // 프로젝트의 제목과 id는 앱의 글이 아니라서 빼고 잰다: 길이가 그 이름에 따라 달라지지 않는다
    const own = received('project', { configDir, boxed, appBoxed: false, devReport: false, project: { id: id === LIBRARY_RID ? id : 'pqzid', title: 'QZTITLE', repo } }).system.replaceAll('QZTITLE', '').replaceAll('pqzid', '')
    expect(own).toContain('##### 물음') // 답 · 물음 양식도 넣어서 잰다
    expect([...own].length).toBeLessThanOrEqual(5000)
  })

  it.each(['claude-code', 'codex', 'gemini'])('C2 범위를 주제로 좁힌 대화와 맥의 파이썬 프로젝트도 5,000자를 넘지 않는다: %s', (agent) => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
    Object.defineProperty(process, 'platform', { value: 'darwin' })
    onTestFinished(() => { Object.defineProperty(process, 'platform', platform) })
    const guide = agentGuide({ kind: 'project', configDir })
    for (const boxed of [true, false]) for (const scope of [{ kind: 'project' as const }, { kind: 'topic' as const, target: 'x' }])
      expect([...briefFor({ rid: 'pqzid', title: '', scope, write: 'notes', others: [], guide, agent, boxed, python: true }).replaceAll('pqzid', '')].length, `${boxed} ${scope.kind}`).toBeLessThanOrEqual(5000)
  })

  it.each(IDS)('격리된 대화에는 다른 프로젝트 · 앱 코드를 경로 목록 없이 한 문장으로만 알린다: %s', (id) => {
    const folders = () => ({ read: [], write: [], files: [], more: ['/other'] })
    const own = received('project', { configDir, boxed: true, appBoxed: false, devReport: false, folders, project: { id: id === LIBRARY_RID ? id : 'pqzid', title: 'QZTITLE', repo } }).system.replaceAll('QZTITLE', '').replaceAll('pqzid', '')
    expect(own).toContain(MORE); expect(own).not.toContain('/other')
    expect(MORE.length).toBeLessThan(170)
  })

  it.each(IDS)('C3 앱이 정하는 넷이 있고, 앱 개발의 PR 규칙은 없다: %s', (id) => {
    const text = got(id)
    expect(text).toContain(`(${RULES})`)
    for (const x of ['Every claim has evidence', 'Only the user confirms', 'Manuscripts and raw data are protected', 'Stop and ask']) expect(text, x).toContain(x)
    // 멈추고 묻는 다섯과 git으로 되돌릴 수 없는 일의 목록이 빠지지 않는다
    for (const x of ['only five things', 'the goal or the done conditions', 'work git cannot undo', 'money, accounts or passwords', 'work outside the request', 'did not finish as agreed', 'format of stored data',
      'erasing git history (deleting unpushed work or an unmerged branch, force-pushing)', 'not in git', 'a push to a public repository', 'making private content public',
      'even if no permission card appears or the card takes one press']) expect(text, x).toContain(x)
    expect(text).not.toMatch(/working\.md|pull request|CI is green|high-risk|\bmerg|「?사용자는 <대상>/i)
  })

  it.each([['trial', 'notes'], ['trial', 'read'], [LIBRARY_RID, 'notes']] as const)('C3 받지 않은 도구를 말하지 않는다: %s, %s', (id, write) => {
    const s = server(id, write), have = names(s)
    expect(named(got(id)).filter((n) => !have.includes(n)), '받는 글').toEqual([])
    expect(named(instructions(s)).filter((n) => !have.includes(n)), '도구 안내').toEqual([])
    // 노트를 쓰는 순서는 그 도구를 받는 대화에만 적는다
    expect(instructions(s).includes('note_edit with baseHash')).toBe(have.includes('note_edit'))
  })

  it.each(['run-check', 'meaning', 'review'] as const)('C3 앱이 한 가지만 시켜 연 대화의 여는 줄도 받지 않은 도구를 말하지 않는다: %s', (asked) => {
    const have = names(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', chat: 'c', asked }))
    const o = { rid: 'trial', title: 'T', scope: { kind: 'project' as const }, others: [], guide: 'G', asked }
    for (const agent of ['claude-code', 'codex']) for (const boxed of [true, false]) for (const write of ['read', 'notes'] as const) {
      const text = briefFor({ ...o, agent, boxed, write })
      expect(named(text).filter((n) => !have.includes(n)), `${agent} ${boxed} ${write}`).toEqual([])
      expect(text.includes('wake_later')).toBe(asked === 'run-check')
    }
    expect(named(briefFor({ ...o, asked: undefined, write: 'notes' }))).toEqual(expect.arrayContaining(['central_help', 'work_note', 'chat_message']))
  })

  // 12/26 피드백: 라이브러리 대화에 confirm_ask를 부르라고 안내하고 서버가 403으로 거절했다
  it('라이브러리 대화는 서버가 거절하는 카드 도구를 받지 않고, 올릴 도구가 없다고 안내받는다', async () => {
    const cards = ['confirm_ask', 'project_info_propose'], shown = async (id: string) => (await agentEnvironment(id === LIBRARY_RID ? 'library' : 'project', { configDir, boxed: true, appBoxed: false, project: { id, title: 'T', repo } })).tools
    const lib = server(LIBRARY_RID), project = server('trial')
    expect(names(project)).toEqual(expect.arrayContaining(cards)); expect(await shown('trial')).toEqual(expect.arrayContaining(cards))
    expect(instructions(project)).toContain(CONFIRM_BRIEF); expect(instructions(project)).not.toContain(LIBRARY_PUSH_BRIEF)
    for (const have of [names(lib), await shown(LIBRARY_RID)]) { expect(have.filter((n) => cards.includes(n))).toEqual([]); expect(have).toContain('chat_message'); expect(have).toContain('guide_propose') }
    expect(instructions(lib)).toContain(LIBRARY_PUSH_BRIEF); expect(instructions(lib)).not.toContain('confirm_ask')
  })

  // 12/26 피드백: 안내가 카드를 말하지 않아 에이전트가 규칙의 고친 글을 대화에 적고, 사용자가 손으로 붙여야 했다
  it('지침 파일은 guide_propose로 바꾸라고 프로젝트 대화에만 알린다', async () => {
    expect(instructions(server('trial'))).toContain(GUIDE_BRIEF)
    expect(await rulesOf({ chat: 'c' })).toContain(GUIDE_BRIEF)
    expect(instructions(server(LIBRARY_RID))).not.toContain('guide_propose')
    for (const o of [{ chat: 'c', library: true }, { chat: 'c', asked: 'run-check' as const }, { outside: true }]) expect(await rulesOf(o)).not.toContain('guide_propose')
  })

  it('C3 특정 유형 도구의 안내는 쓰는 프로젝트의 대화에만 있다', () => {
    setPluginStates({ flow: { installed: true, at: '' }, verification: { installed: true, at: '' } })
    onTestFinished(() => setPluginStates(withInstallDefaults({}, false)))
    const domain = /verification_|Lean|problem_|study_chapter/
    for (const [id] of IDS) expect(instructions(server(id)), id).not.toMatch(domain)
    fs.writeFileSync(path.join(repo, 'lean-toolchain'), 'x')
    const lib = path.join(tmp, 'lib')
    fs.mkdirSync(path.join(lib, 'study'), { recursive: true })
    expect(fieldTools([], lib).studyOff).toBe(true)
    fs.writeFileSync(path.join(lib, 'study', 'fruit.yaml'), 'title: Fruit\nchapters: []\n')
    const s = server('trial', 'notes', fieldTools([new Workbench(repo)], lib))
    expect(instructions(s)).toContain('verification_find')
    expect(instructions(s)).toContain('study_chapter')
    expect(instructions(s)).not.toContain('problem_')
    expect(names(s)).toEqual(expect.arrayContaining(['verification_check', 'study_chapter']))
  })

  it('C4 프로젝트의 AGENTS.md와 저장소 스킬이 들어가고, 프로젝트가 앞선다는 줄과 느슨해지지 않는 것의 줄이 함께 있다', async () => {
    fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# This repository\n\n- REPO-RULE\n')
    fs.mkdirSync(path.join(repo, '.claude/skills/theirs'), { recursive: true })
    fs.writeFileSync(path.join(repo, '.claude/skills/theirs/SKILL.md'), '---\nname: theirs\ndescription: d\n---\nbody\n')
    const e = await agentEnvironment('project', { configDir, boxed: true, appBoxed: false, project: { id: 'trial', title: 'T', repo } })
    const text = e.texts[0]!.text
    expect(text).toContain('REPO-RULE')
    expect(e.skills.repo.map((s) => s.name)).toEqual(['theirs'])
    expect(text).toContain("The project's guidance comes first on the research method and the format of texts.")
    expect(text).toContain("It never loosens the rules below, this conversation's scope, its read-only and note-writing limits, the safety rules of the tools, the sandbox or the permission checks.")
  })

  it('할 일 99: 지우기를 카드로 묻는 대화(격리 없음)에만, 카드가 지울 것을 읽도록 절대 경로로 지우라고 알린다', () => {
    const text = (boxed: boolean) => received('project', { configDir, boxed, appBoxed: false, devReport: false, project: { id: 'trial', title: 'Trial project', repo } }).system
    expect(text(false)).toContain(DELETE_PATHS_BRIEF)
    expect(text(true)).not.toContain(DELETE_PATHS_BRIEF)
  })

  // mcpCentral · mcpApp · mcpDebate: 작업 한 줄에 시도의 시작과 끝을 적는 도구를 더함 (12/30, 명세 180 PR 2)
  it('C9 중앙 · 토론 · 앱 개발은 기본 원칙을 그대로 받는다', () => {
    for (const kind of ['central', 'app', 'feedback', 'outside'] as const) {
      expect(agentGuide({ kind, configDir }), kind).toContain('(.agents/rules/working.md)')
      expect(agentGuide({ kind, configDir }), kind).not.toContain('research-use.md')
    }
    for (const rid of [CENTRAL_RID, DEBATE_RID]) expect(briefFor({ rid, title: 'T', scope: { kind: 'all' }, write: 'read', others: [], guide: 'G' })).toContain('app principles from About')
    for (const o of [{ central: true }, { appChat: 'c', chat: 'c' }]) expect(instructions(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', ...o }))).toContain('note_edit with baseHash')
  })

  it('화면 링크의 예시에 작업 목록 · 작업 · 개념노트의 주소가 있다. 중앙 · 토론은 제 id가 프로젝트가 아니라서 자리만 적는다', () => {
    for (const at of ['#/r/trial/tasks', '#/r/trial/k/<task id>', '#/r/trial/c/<concept id>']) expect(got('trial')).toContain(at)
    // 라이브러리도 프로젝트가 아니다: #/r/_library/…는 열리는 화면이 없다 (12/28 피드백)
    for (const at of ['#/library/t/<concept id>', '#/review?key=concept:<concept id>']) expect(got(LIBRARY_RID)).toContain(at)
    expect(got(LIBRARY_RID)).not.toContain(`#/r/${LIBRARY_RID}`)
    for (const rid of [CENTRAL_RID, DEBATE_RID]) {
      const brief = briefFor({ rid, title: 'T', scope: { kind: 'all' }, write: 'read', others: [] })
      for (const at of ['#/r/<project id>/tasks', '#/r/<project id>/k/<task id>', '#/library/t/<concept id>']) expect(brief).toContain(at)
      expect(brief).not.toContain(`#/r/${rid}/`)
    }
  })

  // 줄이기 전(d730074f)의 코드에서 뽑은 해시. 중앙 · 토론 · 앱 개발의 글을 뜻하고 바꿨으면 새 값으로 고친다
  // first: #1598이 고위험 목록에 앱 문서 파일을 더해 중앙의 첫 안내가 바뀜 (12/25)
  // first: 명세 133 PR 7이 중앙의 첫 안내에 「판단」 한 줄을, 고위험 목록에 파일을 더함 (12/25)
  // first: #1622가 고위험 목록(관문)에 appLocalChecks.ts를 더함 (12/25)
  // debate · first: 명세 138 PR 2가 격리 안내의 막혔을 때 한 문장을 바꿈 (12/25)
  // central · app · first: 「작업 설명」을 「작업 목록」으로 부르며 안내의 work description을 work list로 바꿈 (12/25 사용자 결정)
  // central · debate · app · first: 에이전트 제안의 안내 한 줄에서 수 한도를 빼고 제안 기준을 가리킴 (12/25)
  // first: 명세 140이 고위험 목록(관문)에 앱 비밀번호의 파일을 더함 (12/26)
  // first: 고위험 목록에 격리 벽 · 돈 한도 · git을 다루는 파일을 더함 (12/26 사용자 결정)
  // first: 중앙이 보관하지 않은 모든 대화에 말을 보낼 수 있다는 한 줄을 더함 (12/26 사용자 결정)
  // app · first: 승인한 명세의 고위험 PR을 카드 없이 합치는 조건을 안내에 더함 (12/26 사용자 결정)
  // app · first: main 병합을 app_sync가 하게 되어 앱 고치기 안내의 git merge를 app_sync로 바꾸고, 고위험 목록에 appSyncMerge.ts를 더함 (12/26)
  // app: 고친 곳의 시험만 이 컴퓨터에서 돌리고 전체 시험은 CI에 맡기게 함 (12/26)
  // first: 앱 고치기를 더 여는 기준에 CPU를 더하고 최대 6을 컴퓨터마다의 상한으로 바꿈 (12/26 사용자 결정)
  // first: 맡긴 일도 작업 목록에 두고 맡은 대화를 잇게 함 (12/27 사용자 결정, 명세 127)
  // first: 중앙이 지금 켜진 설정을 사용자에게 묻지 않고 settings_read로 읽는다는 한 문장을 더함 (12/27 사용자 「설정 읽기 도구 만들어」)
  // first: 중앙의 PR 닫기 도구(pr_close) 한 줄과 고위험 목록의 prClose.ts를 더함 (12/27 사용자 결정)
  // mcpApp: 앱 문서의 글만 바꿀 때는 카드로 제안한다는 한 줄(DOC_BRIEF)을 더함 (12/27 사용자가 고른 통일안)
  // first: 최근 합친 PR과만 겹치면 묻지 않고 새 대화를 연다고 표의 「새 대화 열기」 줄을 바꿈 (12/27 사용자 결정)
  // first: 고위험 목록(관문)에 명세의 줄을 나누는 spec-lines.mjs를 더함 (12/27)
  // 모두: 도구의 코드 이름을 「대상_동작」으로 맞춤 (12/27 사용자 결정, packages/core/src/tool-names.ts OLD_TOOL_NAMES)
  // app: 격리 안에서 임시 폴더에는 파일 쓰기 도구가 아니라 셸로 쓴다는 말을 더함 (12/28 피드백)
  // first: 명세 93이 고위험 목록에 저장 공간을 정리하며 지우는 파일을 더함 (12/28)
  // first: 고위험 목록(관문)에 합치기의 REST 길 ghRest.ts와 그 시험을 더함 (12/28 피드백)
  // central · debate: 화면 링크의 예시에 작업 목록과 작업의 주소를 더하고, 프로젝트가 아닌 제 id 대신 <project id>를 적음 (12/28 피드백)
  // first: 명세 162가 고위험 목록에 agentChatsTurns.ts(나눈 파일)와 agentKeep.ts를 더함 (12/29)
  // first: 사용자가 에이전트 · 모델 · 노력을 지시하면 chat_open에 적는다는 한 문장을 더함 (12/28 사용자 결정)
  // central · debate: 화면 링크의 예시에 개념노트의 주소 하나를 더함 (12/28 피드백)
  // app: 예제 서버를 손으로 띄울 때 빈 포트를 받는 명령 한 문장을 더함 (12/28 피드백)
  // app: 격리에 든 대화가 올리기 전에 돌릴 검사에 화면 문구(check-wording.mjs)를 더함 (12/28 피드백)
  // first: 토론을 사회자가 조율하게 되어, 토론의 차례를 말한 한 문장을 바꿈 (12/29 사용자 결정, 명세 168)
  // first: 명세 139가 중앙의 안내에 setting_propose 한 줄을, 고위험 목록에 설정 제안 카드의 파일을 더함 (12/29)
  // mcpDebate: 브랜치만 올릴 때는 confirm_ask를 only "push"로 부른다는 한 문장을 더함 (12/31 피드백)
  // first: 명세 187이 고위험 목록에 폰의 열쇠와 지문을 다루는 파일을 더함 (1/1)
  // first: 같은 목록에 서버의 폰을 끊는 길(phoneServer.ts)을 더함 (1/1)
  // central · app: 사용자가 돌릴 명령은 bash 블록에 적고, 끝나면 앱이 출력을 보낸다는 한 줄(TERMINAL_BRIEF)을 더함 (2027-01-01 피드백)
  // first: 앱 고치기의 상한을 「코어 하나 · 메모리 3GB에 하나」가 아니라 이 컴퓨터의 상한이라고 적음. 수는 컴퓨터마다 달라 넣지 않는다 (2027-01-01 사용자 결정)
  // first: 중앙의 PR 댓글 도구(pr_comment) 한 줄과 github_read의 댓글 읽기, 고위험 목록의 prComment.ts를 더함 (2027-01-02 사용자 결정)
  // mcpCentral · mcpDebate: 개념을 설명하거나 주장의 근거로 쓰기 전에 사용자가 확인한 개념노트를 먼저 찾는다는 한 줄을 더함. 앱 고치기 대화에는 보내지 않는다 (2027-01-02 전체 검토)
  it('C9 중앙 · 토론 · 앱 개발이 받는 글은 줄이기 전과 바이트까지 같다', () => {
    const hash = (all: string[]) => createHash('sha256').update(all.join('\n\0\n')).digest('hex').slice(0, 16)
    const each = [true, false].flatMap((boxed) => (['read', 'notes'] as const).map((write) => ({ boxed, write, guide: 'G' })))
    const hub = (rid: string) => hash(each.map((o) => briefFor({ ...o, rid, title: 'T', scope: { kind: 'all' }, others: [] })))
    const mcp = (o: object) => hash([instructions(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', plugins: [], ...o }))])
    expect({
      central: hub(CENTRAL_RID), debate: hub(DEBATE_RID),
      app: hash(each.flatMap((o) => [false, true].map((feedback) => appBriefFor({ ...o, feedback, branch: 'claude/app-x' })))),
      first: hash([centralBrief(true, true), centralBrief(false, false)]),
      mcpCentral: mcp({ central: true }), mcpApp: mcp({ appChat: 'c', chat: 'c' }), mcpDebate: mcp({ chat: 'c', debate: true }), safety: hash([SAFETY_APP]),
    }).toEqual({
      central: '41cb4e054d814201', debate: '97864cd83c76fd52', app: 'd612c65efe397a3a', first: 'fcb771a6fda290ee',
      mcpCentral: '0aa9a75c75471c77', mcpApp: 'c578f815c1cada80', mcpDebate: '7b8615c33b624685', safety: '50c139ba83e0f622',
    })
  })

  it('tells a conversation to look for the user\'s checked concept note before it explains a concept, but not a conversation that changes an app', () => {
    const line = 'A note the user checked (checked: ok) comes before your own account'
    const text = (o: object) => instructions(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', plugins: [], ...o }))
    for (const o of [{}, { chat: 'c' }, { central: true }, { chat: 'c', debate: true }, { outside: true }]) expect(text(o), JSON.stringify(o)).toContain(line)
    for (const o of [{ appChat: 'c', chat: 'c' }, { appChat: 'c', chat: 'c', otherApp: true }]) expect(text(o), JSON.stringify(o)).not.toContain(line)
  })

  const none = { notesOff: true }
  it.each([['노트 끔', none], ['노트만', { conceptsOff: true }], ['노트와 개념노트', { notesOff: false }], ['한 가지만 시킨 대화', { ...none, asked: 'run-check' as const }]])('C3 rules의 안전 규칙은 켜진 도구만 말하고 여는 줄과 맞는다: %s', async (_, o) => {
    const opts = { chat: 'c', ...o }
    const text = await rulesOf(opts), have = names(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', ...opts }))
    expect(named(text).filter((n) => !have.includes(n))).toEqual([])
    expect(text).not.toContain('Edit repository files directly')
    for (const x of ['as your opening instructions say', 'Only the user approves research results', 'Edit manuscripts only when the user asks', 'locked: true', 'changes only when the user approves']) expect(text, x).toContain(x)
    // 쓰기 도구가 열린 대화의 여는 줄(「Edit code and data with Write and Edit.」)과 어긋나지 않게, 막혔다고 단정하지 않는다
    expect(text).not.toContain('The file editing tools are blocked')
    expect(text).not.toContain('approved: true')
  })

  it('C9 중앙 · 토론 · 앱 개발의 rules는 전의 안전 규칙을, 앱 밖은 넓힌 안전 규칙을 준다', async () => {
    for (const o of [{ central: true }, { chat: 'c', debate: true }, { appChat: 'c', chat: 'c' }]) expect(await rulesOf(o)).toContain(SAFETY_APP)
    expect(await rulesOf({ outside: true })).toContain(SAFETY)
  })

  it('안전 규칙은 모든 연구에 맞는 말로 적는다. 중앙과 앱 개발 대화는 전의 글을 받는다', () => {
    expect(SAFETY).toContain('Only the user approves research results')
    expect(SAFETY).toContain('Edit manuscripts only when the user asks')
    expect(SAFETY).not.toMatch(/LaTeX|physics/)
    expect(SAFETY_APP).toContain('Only the user approves physics and mathematics')
    expect(SAFETY_APP).toContain('Edit manuscripts (LaTeX manuscripts) only when the user asks')
  })
})

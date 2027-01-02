// 중앙 대화 (11/16 "중앙 에이전트"): 읽기만 하는 중앙이 하위 대화를 열고 · 보내고 · 닫으며, 사용자의 말 앞에 하위 대화 요약을 붙인다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { APP_RID } from '@rw/core/contract/agentChats'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { CENTRAL_BRIEF, CentralChats, criticalOf } from './agentCentral.js'
import { digestOf, KID_REPORT_MAX, kidReport, kidSig, lastReport } from './agentCentralDigest.js'
import { judge, type AgentRunner, type PolicyCtx, type RunEvent, type RunInput } from './agentChats.js'
import { appRoom as roomFor, memLine, MEM_FREE_GB, PER_CHAT_GB, type Mem } from './appMemory.js'
import { sampleAppWork } from './appWorktree.js'

const GB = 1024 ** 3
import { ClaudeAccounts } from './claudeAccounts.js'

const W = 'mcp__workbench__'
const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: '_central', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, repo: '/w/app', readable: [], claimedBy: () => undefined, ...o })

describe('중앙 대화의 허락 규칙', () => {
  it('읽기 · 하위 대화 도구는 허락하고, 고치기 · 기록 쓰기 · 앱 올리기는 하위 대화에 맡기라고 막고, 목록 밖 명령은 우회 허락으로 묻는다', () => {
    for (const tool of ['note_read', 'project_status', 'chat_open', 'chat_send', 'chat_list', 'chat_close']) expect(judge(ctx(), `${W}${tool}`, {}).kind, tool).toBe('allow')
    expect(judge(ctx(), 'Read', { file_path: '/w/app/CLAUDE.md' }).kind).toBe('allow')
    for (const command of ['npm i', 'ls > /tmp/a.txt']) expect(judge(ctx(), 'Bash', { command }).kind, command).toBe('ask')
    // 임시 폴더 밖 파일 쓰기는 허락으로도 풀지 않는다 (11/24)
    expect(judge(ctx(), 'Bash', { command: 'ls > a.txt' }).kind).toBe('deny')
    for (const [tool, input] of [['Edit', { file_path: '/w/app/a.ts' }], [`${W}note_edit`, {}], [`${W}record_add`, {}], [`${W}journal_add`, {}], [`${W}app_submit`, {}], [`${W}feedback_answer`, {}]] as const) {
      const v = judge(ctx(), tool, input)
      expect(v.kind, tool).toBe('deny')
      expect(v.kind === 'deny' && v.message).toContain('chat_open')
    }
  })
  it('squash 합치기는 크리티컬이 아니고, squash가 아닌 합치기 · main 푸시는 크리티컬 (11/19)', () => {
    const ask = (summary: string) => ({ kind: 'ask', at: '', id: 'a', tool: 'Bash', summary }) as Parameters<typeof criticalOf>[0]
    expect(criticalOf(ask('gh pr merge 3 --squash'), { rid: APP_RID })).toBeUndefined()
    expect(criticalOf(ask('PR 합치기 (squash)'), { rid: APP_RID })).toBeUndefined()
    expect(criticalOf(ask('gh pr merge 3 --merge'), { rid: APP_RID })?.key).toBe('merge')
    expect(criticalOf(ask('git push origin main'), { rid: APP_RID })?.key).toBe('merge')
  })
})

describe('하위 대화 요약', () => {
  it('마지막 에이전트 글을 줄이고, 보관한 것은 빼고 한 줄씩', () => {
    expect(lastReport([{ kind: 'text', at: '', text: '처음' }, { kind: 'text', at: '', text: '하위 에이전트', sub: true }, { kind: 'text', at: '', text: `끝 ${'가'.repeat(400)}` }])).toMatch(/^끝 가+…$/)
    expect(lastReport([{ kind: 'user', at: '', text: '말' }])).toBeUndefined()
    const d = digestOf([
      { id: 'a', rid: '_app', title: '그림 안 보임', state: 'running', archived: false, pr: { number: 7, url: 'u' }, report: '고치는 중', updated: '' },
      { id: 'b', rid: 'chiral', title: '2절', state: 'waiting', wait: 'plan', archived: false, updated: '' },
      { id: 'c', rid: 'chiral', title: '끝난 것', state: 'idle', archived: true, updated: '' },
    ])
    expect(d).toContain('a · app · "그림 안 보임" · working · PR #7 · last: 고치는 중')
    expect(d).toContain('waiting for plan approval')
    expect(d).not.toContain('끝난 것')
    expect(digestOf([])).toContain('none open')
  })
  it('지난 차례 뒤 바뀌지 않은 대화는 id · 제목 · 상태 한 줄만 (11/20 토큰 아끼기)', () => {
    const a = { id: 'a', rid: '_app', title: '그림', state: 'idle' as const, archived: false, pr: { number: 7, url: 'u' }, report: '- 바꾼 것: 가', reported: true, updated: '' }
    const b = { ...a, id: 'b', title: '목록', report: '- 바꾼 것: 나' }
    const d = digestOf([a, b], 0, new Map([['a', kidSig(a)], ['b', kidSig({ ...b, report: '옛 보고' })]]))
    expect(d).toContain('- a · "그림" · done with its turn · unchanged')
    expect(d).not.toContain('바꾼 것: 가')
    expect(d).toContain('b · app · "목록" · done with its turn · PR #7 · report: - 바꾼 것: 나')
    expect(digestOf([a], 0, new Map([['a', kidSig({ ...a, state: 'running' })]]))).not.toContain('unchanged')
  })
})

describe('중앙 안내: 앱 안 링크 (11/19)', () => {
  it('하위 대화 · 피드백 · PR을 말할 때 앱이 링크로 바꾸는 꼴(전체 대화 id · 피드백 키 · #번호)로 쓰라고 한다', () => {
    expect(CENTRAL_BRIEF).toMatch(/full chat id .*#\/agent\/<id>/)
    expect(CENTRAL_BRIEF).toContain('#/feedback/<key>')
    expect(CENTRAL_BRIEF).toContain('pull request as #number')
  })
})

describe('하위 대화의 보고 (11/19)', () => {
  const report = '끝났습니다.\n\n## 보고\n- 바꾼 것: 목록이 이어짐\n- 위치: PR #9\n- 판단: 없음\n- 남은 일: 없음'
  it('마지막 글의 「## 보고」 절을 줄바꿈 그대로 꺼낸다', () => {
    expect(kidReport([{ kind: 'text', at: '', text: report }])).toBe('- 바꾼 것: 목록이 이어짐\n- 위치: PR #9\n- 판단: 없음\n- 남은 일: 없음')
    expect(kidReport([{ kind: 'text', at: '', text: '**보고:**\n- 바꾼 것: 가' }])).toBe('- 바꾼 것: 가')
    expect(kidReport([{ kind: 'text', at: '', text: '보고만 하고 절은 없음' }])).toBeUndefined()
  })
  it('앱이 덧붙인 글(합침 알림)에 가리지 않고, 그 뒤에 사용자가 말했으면 지난 보고는 쓰지 않는다. 상한에서 자른다', () => {
    const merged = { kind: 'text' as const, at: '', text: 'Merged PR #9. The app picks up the new version and restarts when idle.' }
    expect(kidReport([{ kind: 'text', at: '', text: report }, merged])).toContain('- 위치: PR #9')
    expect(kidReport([{ kind: 'text', at: '', text: report }, { kind: 'user', at: '', text: '더 고쳐' }, merged])).toBeUndefined()
    expect(kidReport([{ kind: 'text', at: '', text: `## 보고\n${'가'.repeat(KID_REPORT_MAX + 10)}` }])).toHaveLength(KID_REPORT_MAX + 1)
  })
  it('요약 줄에는 보고를 한 줄로 줄여 싣는다', () => {
    const d = digestOf([{ id: 'a', rid: '_app', title: '목록', state: 'idle', archived: false, report: '- 바꾼 것: 가\n- 위치: 나', reported: true, updated: '' }])
    expect(d).toContain('· done with its turn · report: - 바꾼 것: 가 - 위치: 나')
  })
})

describe('중앙과 하위 대화', () => {
  const dirs: string[] = []
  const seen: RunInput[] = []
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    yield { type: 'text', text: `받음: ${input.prompt.split('\n').at(-1)}` }
    yield { type: 'result', ok: true }
  }
  const make = (settings = () => DEFAULT_AGENT_SETTINGS) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-central-'))
    dirs.push(dir)
    const chats = new CentralChats({ dir, runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), settings })
    chats.memory = async () => ({ free: 0.9, total: 32 * GB })
    return chats
  }
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0 })

  it('reads the live preference before asking the agent for questions in Central and the tour', async () => {
    let enabled = true
    const chats = make(() => ({ ...DEFAULT_AGENT_SETTINGS, nextActions: enabled }))
    const tour = { current: 'home', hasProject: false, available: false, practiced: false }
    for (const on of [true, false, true]) {
      enabled = on
      for (const body of [{ text: 'question', tour }, { text: 'question' }]) {
        const c = chats.talk(body)
        await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
        expect(seen.at(-1)!.prompt.includes('<!--rw-next:')).toBe(on)
      }
    }
    expect(seen).toHaveLength(6)
    chats.stopAll()
  })

  it('새 대화를 여는 길은 키 없는 에이전트를 막는다', () => {
    const chats = make()
    chats['deps'].keyed = (b) => { if (b.agent === 'gemini') throw new Error('NO KEY') }
    expect(() => chats.startable({ agent: 'gemini' })).toThrow('NO KEY')
    expect(() => chats.startable({})).not.toThrow()
  })

  it('중앙도 정한 기본 에이전트로 열고, 화면에서 고른 에이전트가 있으면 그것으로 연다', () => {
    const codex = () => ({ ...DEFAULT_AGENT_SETTINGS, agent: 'codex' as const })
    const a = make(codex), b = make(codex)
    expect(a.talk({ text: '안녕' }).agent).toBe('codex')
    expect(b.talk({ text: '안녕', start: { agent: 'claude-code' } }).agent).toBe('claude-code')
    a.stopAll(); b.stopAll()
  })

  it('처음 말하면 중앙을 Opus · 읽기만으로 열고 안내를 붙인다. 하위 대화를 열면 다음 말 앞에 그 요약이 붙는다', async () => {
    const chats = make()
    expect(chats.centralState()).toEqual({ kids: [], app: true })
    const c = chats.talk('앱 그림이 안 보여')
    expect(c).toMatchObject({ rid: '_central', write: 'read', model: 'opus', scope: { kind: 'all' } })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(seen[0]!.central).toBe(true)
    expect(seen[0]!.appChat).toBeUndefined()
    // 작업 폴더가 앱 저장소여도 앱 개발 스킬(저장소 스킬)은 받지 않는다 (12/4 D1)
    expect(seen[0]!.skillsRepo).toBeUndefined()
    expect(seen[0]!.prompt).toContain(CENTRAL_BRIEF.split('\n')[0])
    // 화면에 보이는 것은 사용자의 말뿐
    expect(chats.get(c.id).items[0]).toMatchObject({ kind: 'user', text: '앱 그림이 안 보여' })

    const kid = await chats.openKid({ role: 'app', title: '그림 안 보임', task: '앱 그림이 안 보여' })
    expect(kid).toMatchObject({ rid: '_app', title: '그림 안 보임' })
    expect(chats.get(kid.id).parent).toBe(c.id)
    // 보고 없이 끝나 앱이 한 번 다시 부탁하고(11/30), 그 차례도 보고가 없으면 마지막 글이 실린다
    await vi.waitFor(() => expect(chats.centralState().kids[0]?.noReport).toBe(true))
    expect(seen.at(-1)!.appChat).toBe(kid.id)
    expect(chats.centralState().kids.map((k) => k.id)).toEqual([kid.id])
    expect(chats.centralState().kids[0]!.report).toBe('받음: - 불편했던 점: …')

    chats.talk('어떻게 됐어?')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const p = seen.filter((s) => s.central).at(-1)!.prompt
    expect(p).toContain(`${kid.id} · app · "그림 안 보임" · done with its turn · report missing`)
    expect(p).not.toContain(CENTRAL_BRIEF.split('\n')[0]) // 세션이 이어지면 안내는 한 번만
    expect(p.endsWith('어떻게 됐어?')).toBe(true)

    // 그 사이 바뀐 것이 없으면 다음 차례에는 한 줄만
    chats.talk('그래서?')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const p2 = seen.filter((s) => s.central).at(-1)!.prompt
    expect(p2).toContain(`${kid.id} · "그림 안 보임" · done with its turn · unchanged`)
    expect(p2).not.toContain('받음: 앱 그림이 안 보여')
    chats.stopAll()
  })

  it('하위 대화는 설정 › 대화 종류별 설정의 시작 권한으로 열고, 중앙은 중앙 규칙(읽기만) 그대로 (12/1)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-central-trust-'))
    dirs.push(dir)
    const settings = { ...DEFAULT_AGENT_SETTINGS, kinds: { ...DEFAULT_AGENT_SETTINGS.kinds, sub: { trust: 'ask' as const } } }
    const chats = new CentralChats({ dir, runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), settings: () => settings })
    chats.memory = async () => ({ free: 0.9, total: 32 * GB })
    const c = chats.talk('노트 다듬어 줘')
    expect(chats.get(c.id)).toMatchObject({ write: 'read', mode: 'edit' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어 줘' })
    expect(chats.get(kid.id)).toMatchObject({ write: 'notes', mode: 'ask' })
    const app = await chats.openKid({ role: 'app', title: '그림', task: '고쳐 줘' })
    expect(chats.get(app.id)).toMatchObject({ write: 'notes', mode: 'ask' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).not.toBe('running'))
    chats.stopAll()
  })

  it('프로젝트 작성 · 이어 보내기 · 닫기, 그리고 중앙이 아닌 대화와 일하는 대화는 막는다', async () => {
    const chats = make()
    const c = chats.talk('노트 다듬어 줘')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    await expect(chats.openKid({ role: 'project', title: 'x', task: 'y' })).rejects.toThrow(/project/)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절 다듬기', task: '노트 다듬어 줘' })
    // 프로젝트 작성도 자동으로 연다 (11/30 사용자 "스레드 기본 처리 권한은 자동으로"). 노트 고치기는 여전히 note_edit → 수정 검토
    expect(chats.get(kid.id)).toMatchObject({ rid: 'chiral', write: 'notes', mode: 'auto', scope: { kind: 'project' }, parent: c.id })
    expect(() => chats.closeKid(kid.id, '끝')).toThrow(/일하는 중|working/)
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    chats.sendKid(kid.id, '3절도')
    await vi.waitFor(() => expect(seen.at(-1)!.prompt).toContain('3절도'))
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    const closed = chats.closeKid(kid.id, '2 · 3절을 다듬음\n수정 검토에 있음\n남은 일 없음')
    expect(closed).toMatchObject({ archived: true, summary: expect.stringContaining('수정 검토') })
    expect(digestOf(chats.centralState().kids)).toContain('none open')
    // 중앙이 열지 않은 대화: 말은 보내지만(agentCentralSend.test.ts) 닫지는 않는다
    const other = chats.create({ rid: 'chiral', text: '혼자 연 대화' })
    expect(() => chats.closeKid(other.id, '끝')).toThrow(/하위 대화|sub-conversation/)
    chats.stopAll()
  })

  it('자동으로 연 프로젝트 작성 대화도 노트는 note_edit(수정 검토)로만 고치고, 파일을 바로 고치는 도구는 막는다', () => {
    const p = ctx({ rid: 'chiral', write: 'notes', mode: 'auto', scope: { kind: 'project' }, repo: '/w/chiral' })
    expect(judge(p, 'mcp__workbench__note_edit', { file: 'notes/a.md', baseHash: 'h' })).toEqual({ kind: 'allow', claim: 'notes/a.md' })
    expect(judge(p, 'Write', { file_path: '/w/chiral/notes/a.md', content: 'x' }).kind).toBe('deny')
    expect(judge(p, 'Edit', { file_path: '/w/chiral/notes/a.md', old_string: 'a', new_string: 'b' }).kind).toBe('deny')
    expect(judge(p, 'Bash', { command: 'rm notes/a.md' })).toMatchObject({ kind: 'ask', does: 'delete', once: true })
    // 읽기 전용 대화는 자동이어도 바꾸지 않는다
    expect(judge({ ...p, write: 'read' }, 'mcp__workbench__note_edit', { file: 'notes/a.md', baseHash: 'h' }).kind).toBe('deny')
  })

  it('앱 고치기를 더 열지는 남은 메모리와 CPU로 정한다 (최소 1 · 최대 이 컴퓨터의 안전 상한)', () => {
    const big = { free: 0.6, total: 32 * GB }
    const appRoom = (live: number, n: number, m: Mem) => roomFor(live, { memory: n, cpu: n }, m)
    expect(appRoom(0, 0, { free: 0.01, total: 32 * GB })).toEqual({ ok: true })
    expect(appRoom(2, 0, big)).toEqual({ ok: true })
    expect(appRoom(2, 0, { free: 0.2, total: 32 * GB })).toEqual({ ok: false, why: 'memory' })
    // 작은 맥은 비율보다 GB가 기준
    expect(appRoom(1, 0, { free: 0.4, total: 8 * GB })).toEqual({ ok: false, why: 'memory' })
    expect(appRoom(1, 0, { free: (MEM_FREE_GB + 0.5) / 16, total: 16 * GB })).toEqual({ ok: true })
    // 막 연 대화는 아직 덜 쓰니 하나마다 미리 빼 둔다: 60%(19.2GB) − 4 × 3GB < 8GB
    expect(appRoom(4, Math.ceil((0.6 * 32 - 8) / PER_CHAT_GB), big)).toEqual({ ok: false, why: 'memory' })
    // 메모리가 넉넉하면 여섯을 넘어도 열고, CPU가 바쁘면 하나까지만 (12/26)
    const studio = { free: 0.88, total: 64 * GB, cpus: 18, busy: 0.5 }
    expect(appRoom(6, 0, studio)).toEqual({ ok: true })
    expect(appRoom(26, 0, studio)).toEqual({ ok: true })
    expect(appRoom(27, 0, studio)).toEqual({ ok: false, why: 'cap' })
    expect(appRoom(1, 0, { ...studio, busy: 0.95 })).toEqual({ ok: false, why: 'cpu' })
    expect(appRoom(0, 0, { ...studio, busy: 1 })).toEqual({ ok: true })
    expect(memLine(2, { free: 0.18, total: 32 * GB })).toBe('앱 고치기 2개 일함 · 남은 메모리 18%(5.8GB)')
    expect(memLine(2, { free: 0.18, total: 32 * GB, busy: 0.92 })).toBe('앱 고치기 2개 일함 · 남은 메모리 18%(5.8GB) · CPU 사용 92%')
  })

  it('앱 고치기 대화는 메모리가 넉넉해도 CPU에 여유가 없으면 더 열지 않고 까닭을 말한다', async () => {
    let release!: () => void
    const hold = new Promise<void>((r) => { release = r })
    const slow: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      seen.push(input)
      yield { type: 'session', id: `s${seen.length}` }
      if (input.appChat) await hold
      yield { type: 'result', ok: true }
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-central-'))
    dirs.push(dir)
    const chats = new CentralChats({ dir, runner: slow, limit: 5, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')) })
    const c = chats.talk('셋 다 고쳐')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.memory = async () => ({ free: 1, total: 128 * GB })
    for (let i = 0; i < 2; i++) await chats.openKid({ role: 'app', title: `고침 ${i}`, task: '고쳐' })
    chats.memory = async () => ({ free: 1, total: 128 * GB, cpus: 18, busy: 0.95 })
    await expect(chats.openKid({ role: 'app', title: '하나 더', task: '고쳐' })).rejects.toThrow(/CPU 사용 95%.*CPU에 여유.*이어 보내/)
    release()
    chats.stopAll()
  })

  it('중앙과 급한 앱 고치기는 줄을 서지 않고 메모리도 보지 않는다 (급한 것은 한 번에 하나), 줄 선 차례는 앱이 다시 켜져도 남는다', async () => {
    let release!: () => void
    const hold = new Promise<void>((r) => { release = r })
    const slow: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      seen.push(input)
      yield { type: 'session', id: `s${seen.length}` }
      if (input.appChat) await hold
      yield { type: 'result', ok: true }
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-central-'))
    dirs.push(dir)
    const opts = { dir, runner: slow, limit: 1, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')) }
    const chats = new CentralChats(opts)
    chats.memory = async () => ({ free: 1, total: 128 * GB })
    const c = chats.talk('고쳐')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const a = await chats.openKid({ role: 'app', title: '하나', task: '고쳐' })
    await vi.waitFor(() => expect(chats.get(a.id).state).toBe('running'))
    const b = await chats.openKid({ role: 'app', title: '둘', task: '두 번째 지시' })
    expect(chats.get(b.id).state).toBe('queued')
    // 자리가 다 찼어도 중앙은 바로 돈다
    chats.talk('어떻게 됐어?')
    expect(chats.get(c.id).state).toBe('running')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    // 메모리가 바닥나도 급한 앱 고치기는 바로 열고, 둘째는 막는다
    chats.memory = async () => ({ free: 0.01, total: 32 * GB })
    const u = await chats.openOrHold({ role: 'app', title: '앱 멈춤', task: '앱이 멈췄어', urgent: true })
    expect(chats.get(u.kid!.id)).toMatchObject({ state: 'running' })
    await expect(chats.openKid({ role: 'app', title: '또', task: '고쳐', urgent: true })).rejects.toThrow(/한 번에 하나|one urgent/)
    chats.stopAll()
    release()
    await vi.waitFor(() => expect(chats.get(a.id).state).not.toBe('running'))

    // 다시 켜면: 줄 선 대화는 받은 지시 그대로 다시 줄을 서고, 자리가 나면 그 지시로 돈다
    const again = new CentralChats(opts)
    expect(again.get(b.id).state).toBe('queued')
    expect(again.get(b.id).items.some((it) => it.kind === 'error')).toBe(false)
    seen.length = 0
    again.resumeRestarted()
    await vi.waitFor(() => expect(again.get(b.id).state).toBe('idle'))
    expect(seen.find((s) => s.appChat === b.id)!.prompt).toContain('두 번째 지시')
    again.stopAll()
  })
})

describe('중앙의 계정과 피드백 수', () => {
  const FIX = path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback')
  it('중앙은 고른 계정 폴더로 돌고, 상태 줄에 맡을 피드백 수를 붙이되 스스로 열지 않는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-central-'))
    const seen: RunInput[] = []
    const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> { seen.push(input); yield { type: 'session', id: 's' }; yield { type: 'result', ok: true } }
    const fb = path.join(dir, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    const accounts = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => '/usr/bin/true', home: path.join(dir, 'home') })
    const pro = accounts.add('Pro').accounts[1]!.id
    accounts.setRole('central', pro)
    const chats = new CentralChats({ dir, runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, accounts: { claude: accounts }, feedback: { dir: fb } })
    const waiting = chats.feedbackTurns().items.filter((i) => !i.taken && !i.chat).length
    expect(waiting).toBeGreaterThan(0)
    const c = chats.talk('안녕')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(chats.get(c.id).account).toBe(pro)
    expect(seen[0]!.env).toEqual({ CLAUDE_CONFIG_DIR: accounts.dirOf(pro) })
    expect(seen[0]!.prompt).toContain(`[Feedback waiting for the agent: ${waiting}.`)
    expect(seen[0]!.prompt).toContain('Feedback is always handled by feedback sub-conversations, never by you')
    expect(chats.centralState().kids).toEqual([])
    // The central state no longer carries the old 「내 차례」 lists (feedback, crashed): no screen or tool read them
    expect(Object.keys(chats.centralState()).sort()).toEqual(['app', 'id', 'kids'])
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('오래된 대화 정리와 중앙 메모', () => {
  const dirs: string[] = []
  const seen: RunInput[] = []
  const asked: string[] = []
  const fake: AgentRunner = Object.assign(async function* (input: RunInput): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    yield { type: 'text', text: '고쳤습니다' }
    yield { type: 'result', ok: true }
  } as (input: RunInput) => AsyncIterable<RunEvent>, { side: async (o: { prompt: string }) => { asked.push(o.prompt); return '그림 고침\nPR #9\n남은 일 없음' } })
  const make = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tidy-'))
    dirs.push(dir)
    const chats = new CentralChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {} }, { file: path.join(dir, 'memo', 'central-memo.md'), where: 'local' })
    return { chats, dir: path.join(dir, 'chats') }
  }
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; asked.length = 0 })

  it('끝나고 7일 지난 대화를 보관하고, 작은 모델의 요약을 남긴 뒤 원문을 압축한다. 열면 다시 보인다', async () => {
    const { chats, dir } = make()
    const old = chats.create({ rid: 'p', text: '그림 고쳐 줘', title: '그림' })
    const fresh = chats.create({ rid: 'p', text: '새 일', title: '새 일' })
    await vi.waitFor(() => expect(chats.get(old.id).state).toBe('idle'))
    await vi.waitFor(() => expect(chats.get(fresh.id).state).toBe('idle'))
    const later = Date.now() + 8 * 86_400_000
    // 정리 전에는 보관하지 않았다 (8일 뒤로 보고 정리하면 둘 다 보관)
    const stored = JSON.parse(fs.readFileSync(path.join(dir, `${fresh.id}.json`), 'utf8'))
    expect(stored.archived).toBeUndefined()
    expect(await chats.tidy(later)).toBe(2)
    const rows = chats.list('p')
    expect(rows.every((r) => r.archived)).toBe(true)
    expect(rows.find((r) => r.id === old.id)?.summary).toBe('그림 고침\nPR #9\n남은 일 없음')
    expect(asked[0]).toContain('three short lines')
    expect(fs.existsSync(path.join(dir, `${old.id}.items.json.gz`))).toBe(true)
    expect(JSON.parse(fs.readFileSync(path.join(dir, `${old.id}.json`), 'utf8')).items).toEqual([])
    // 열면 원문이 그대로, 꺼내면 다시 쓰인다
    expect(chats.get(old.id).items[0]).toMatchObject({ kind: 'user', text: '그림 고쳐 줘' })
    chats.archive(old.id, false)
    expect(JSON.parse(fs.readFileSync(path.join(dir, `${old.id}.json`), 'utf8')).items.length).toBeGreaterThan(0)
    // 지우면 압축 파일도
    chats.archive(old.id, true)
    chats.remove(old.id)
    expect(fs.existsSync(path.join(dir, `${old.id}.items.json.gz`))).toBe(false)
    // 7일이 안 됐거나 일하는 대화 · 중앙 대화는 두지 않는다
    expect(await chats.tidy(Date.now())).toBe(0)
  })

  it('중앙 메모: 저장하면 새 중앙 대화와 메모가 바뀐 다음 말에 붙고, 그대로면 붙이지 않는다', async () => {
    const { chats } = make()
    expect(chats.memo()).toEqual({ text: '', where: 'local' })
    expect(chats.setMemo('  앞으로 그림 캡션은 전/후  ').text).toBe('앞으로 그림 캡션은 전/후')
    const c = chats.talk('안녕')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(seen.at(-1)!.prompt).toContain('[Central memo]\n앞으로 그림 캡션은 전/후')
    chats.send(c.id, { text: '다음' })
    await vi.waitFor(() => expect(seen.length).toBe(2))
    expect(seen.at(-1)!.prompt).not.toContain('Central memo')
    chats.setMemo('앞으로 그림 캡션은 전/후\n피드백은 하위 대화가')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.send(c.id, { text: '또' })
    await vi.waitFor(() => expect(seen.length).toBe(3))
    expect(seen.at(-1)!.prompt).toContain('[Central memo (updated)]')
    expect(() => chats.setMemo('가'.repeat(4001))).toThrow()
  })
})

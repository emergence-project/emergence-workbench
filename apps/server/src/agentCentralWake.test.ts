// 중앙을 저절로 깨우기 (11/18): 하위 대화가 끝나거나 · 허락을 기다리거나 · CI가 실패하거나 · PR이 합쳐지면 앱이 중앙을 깨우고,
// 중앙은 크리티컬하지 않은 허락에 스스로 답한다 (사용자 "허락이 크리티컬한 것이 아니면 자동이면 좋을 것 같아")
import { DEFAULT_AGENT_SETTINGS, parseInline } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUTO_SEND_MAX, CENTRAL_BRIEF, CRITICAL, CentralChats, criticalOf } from './agentCentral.js'
import { reportNudge } from './agentPrompts.js'
import { judge, type AgentRunner, type PolicyCtx, type RunEvent, type RunInput } from './agentChats.js'
import { sampleAppWork, type AppChecks, type AppWork } from './appWorktree.js'
import { NO_PR_MS, RECHECK_MS } from './agentCi.js'
import type { Mem } from './appMemory.js'

const GB = 1024 ** 3

const ctx: PolicyCtx = { rid: '_central', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, repo: '/w/app', readable: [], claimedBy: () => undefined }

describe('중앙을 저절로 깨우기', () => {
  const dirs: string[] = []
  // 남은 메모리 (시험마다 넣는다. 기본은 넉넉하게)
  let mem: Mem = { free: 0.9, total: 32 * GB }
  const seen: RunInput[] = []
  let release: (() => void) | undefined
  // 앱의 보고 부탁에 어떻게 답할지 (시험마다 바꾼다)
  const nudge = { hold: false, report: false }
  // [helper] · [taken] 대화가 열린 채 받은 지시
  const helperGot: string[] = []
  // [web] = 웹 읽기 허락을 기다림, [plan] = 계획 승인을 기다림(계획 모드일 때), [odd] = 모르는 도구 허락을 기다림(자동 모드도 묻는다), [rm] = 지우기 허락을 기다림, [hold] = release까지 일하는 중
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('[web]')) {
      const d = await input.canUseTool('WebFetch', { url: 'https://example.com/doc', prompt: '읽기' })
      yield { type: 'text', text: d.allow ? 'ran' : 'declined' }
    } else if (input.prompt.includes('[odd]')) {
      const d = await input.canUseTool('Mystery', { what: `cat \${TMPDIR:-/tmp}/a $f/tc \`date\` ${'x'.repeat(120)}` })
      yield { type: 'text', text: d.allow ? 'ran' : 'declined' }
    } else if (input.prompt.includes('[rm]')) {
      const d = await input.canUseTool('Bash', { command: 'rm out.txt' })
      yield { type: 'text', text: d.allow ? 'removed' : 'kept' }
    } else if (input.prompt.includes('[ask]')) {
      // 질문 카드를 기다림
      const d = await input.canUseTool('AskUserQuestion', { questions: [{ question: '어느 쪽?', header: '쪽', multiSelect: false, options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }] }] })
      yield { type: 'text', text: d.allow ? 'answered' : 'skipped' }
    } else if (input.prompt.includes('[plan]')) {
      const d = await input.canUseTool('ExitPlanMode', { plan: '1. 2절 다듬기' })
      yield { type: 'text', text: d.allow ? 'planned' : 'revise' }
    } else if (input.prompt.startsWith('[crash]')) {
      yield { type: 'tool', tool: 'Read', input: { file_path: 'notes/a.md' } }
      throw new Error('Claude Code process exited with code 1. stderr: boom')
    } else if (input.prompt.startsWith(reportNudge().slice(0, 40))) {
      // 앱의 보고 부탁 (11/30): hold면 release까지 일하는 중, report면 보고 절로 답한다
      if (nudge.hold) await new Promise<void>((r) => { release = r })
      yield { type: 'text', text: nudge.report ? '## 보고\n- 바꾼 것: 2절\n- 위치: notes/2절\n- 판단: 없음\n- 남은 일: 없음' : '정리했습니다' }
    } else if (input.prompt.includes('[helper]')) {
      // 하위 에이전트를 뒤에서 돌리고 차례를 끝냄 (12/26). release 뒤 끝나고, [goes]면 스스로 이어서 보고한다. 그 뒤의 지시는 inbox로 받는다
      yield { type: 'job', id: 'h1', patch: { kind: 'agent', title: '조사', bg: true, state: 'running' } }
      yield { type: 'tasks', count: 1 }
      yield { type: 'text', text: '하위 에이전트를 기다립니다' }
      yield { type: 'result', ok: true }
      await new Promise<void>((r) => { release = r; input.signal.addEventListener('abort', () => r(), { once: true }) })
      if (input.signal.aborted) return
      yield { type: 'job', id: 'h1', patch: { state: 'done' } }
      yield { type: 'tasks', count: 0 }
      if (input.prompt.includes('[goes]')) {
        yield { type: 'text', text: '## 보고\n- 결론: 조사 끝' }
        yield { type: 'result', ok: true }
      }
      for await (const x of input.inbox!) { helperGot.push(x.prompt); yield { type: 'text', text: '정리했습니다' }; yield { type: 'result', ok: true } }
      return
    } else if (input.prompt.includes('[taken]')) {
      // 일하는 중에 받은 지시를 실행기가 가져갔지만(inbox는 빔) 에이전트는 아직 읽지 않은 채 차례가 끝남 (12/26)
      const taken: { prompt: string }[] = []
      input.control?.({ interrupt: async () => true, unread: () => [...taken] })
      const it = input.inbox![Symbol.asyncIterator]()
      const first = await it.next()
      if (first.done) return
      taken.push(first.value)
      yield { type: 'text', text: '앞 일을 했습니다' }
      yield { type: 'result', ok: true }
      await new Promise((r) => setTimeout(r, 20))
      taken.length = 0
      helperGot.push(first.value.prompt)
      yield { type: 'text', text: '이어서 했습니다' }
      yield { type: 'result', ok: true }
      for (let x = await it.next(); !x.done; x = await it.next()) { helperGot.push(x.value.prompt); yield { type: 'text', text: '정리했습니다' }; yield { type: 'result', ok: true } }
      return
    } else {
      if (input.prompt.includes('[hold]')) await new Promise<void>((r) => { release = r })
      if (input.signal.aborted) return // 멈춤: Claude Code처럼 결과 없이 끝난다
      if (input.prompt.includes('[report]')) yield { type: 'text', text: `고쳤습니다.\n\n## 보고\n- 바꾼 것: 2절 문장 다듬기\n- 위치: notes/2절\n- 판단: 없음\n- 남은 일: 편집 검토에서 확인 ${'가'.repeat(400)}` }
      else yield { type: 'text', text: `받음: ${input.prompt.split('\n').at(-1)}` }
    }
    yield { type: 'result', ok: true }
  }
  const make = async (wakeMs: number, app: AppWork = sampleAppWork(path.join(os.tmpdir(), 'rw-wake-wt'))) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-wake-'))
    dirs.push(dir)
    const chats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.wakeMs = wakeMs
    chats.memory = async () => mem
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    return { chats, c }
  }
  const centralPrompts = () => seen.filter((s) => s.central).map((s) => s.prompt)
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; helperGot.length = 0; release = undefined; nudge.hold = false; nudge.report = false })

  it('중앙은 chat_answer를 쓸 수 있다', () => {
    expect(judge(ctx, 'mcp__workbench__chat_answer', {}).kind).toBe('allow')
  })

  it('청한 앱 고치기가 자리를 기다리면 「맡음」을 먼저, 열리면 그 대화의 링크를 요청한 대화에 남긴다 (12/18 피드백)', async () => {
    const { chats, c } = await make(5)
    const asker = chats.create({ rid: 'chiral', text: '혼자 하는 일' })
    await vi.waitFor(() => expect(chats.get(asker.id).state).toBe('idle'))
    chats.memory = async () => ({ free: 0.01, total: 32 * 1024 ** 3 })
    const first = await chats.openKid({ role: 'app', title: '하나', task: '[hold]' })
    await vi.waitFor(() => expect(release).toBeDefined())
    chats.help(asker.id, '앱 버그: 그림이 안 보임')
    const lines = () => chats.get(asker.id).items.flatMap((i) => (i.kind === 'talk' ? [{ what: i.what, to: i.to.id }] : []))
    expect(await chats.openOrHold({ role: 'app', title: '그림 안 보임', task: '고쳐', request: asker.id })).toEqual({ held: 1 })
    expect(lines()).toEqual([{ what: 'held', to: c.id }])
    release!()
    await vi.waitFor(() => expect(lines()).toHaveLength(2))
    const kid = chats.centralState().kids.find((k) => k.title === '그림 안 보임')!
    expect(kid.id).not.toBe(first.id)
    expect(lines()[1]).toEqual({ what: 'taken', to: kid.id })
    chats.stopAll()
  })

  it('하위 대화의 차례가 끝나면 중앙을 깨우고, 화면에는 「자동」 표시가 붙은 한 줄만 보인다', async () => {
    const { chats, c } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    const p = centralPrompts()[1]!
    expect(p).toContain('[Automatic wake-up from the app, not written by the user.')
    expect(p).toContain(`- ${kid.id} · chiral · "2절"`)
    expect(p).toContain('last text (no report section): 정리했습니다')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(chats.get(c.id).items.find((i) => i.kind === 'user' && i.auto)).toMatchObject({ text: expect.stringContaining('「2절」 차례 끝남') })
    chats.stopAll()
  })

  it('아직 보내지 않은 깨우기(차례 끝 · 중재 요청)는 파일에 남아, 앱이 다시 켜진 뒤 중앙을 깨운다 (12/5)', async () => {
    const { chats, c } = await make(60_000) // 깨우기를 모으는 동안 앱이 꺼지게
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    const dir = dirs.at(-1)!, file = path.join(dir, `${c.id}.json`)
    const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')).wakes as Record<string, { kind: string }[]> | undefined
    await vi.waitFor(() => expect(saved()?.[kid.id]?.map((e) => e.kind)).toEqual(['end']))
    chats.help(kid.id, '다른 프로젝트의 3절을 고쳐 주세요')
    expect(saved()?.[kid.id]?.map((e) => e.kind)).toEqual(['end', 'help'])
    chats.stopAll()
    expect(centralPrompts()).toHaveLength(1)

    const again = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(os.tmpdir(), 'rw-wake-wt')) })
    again.wakeMs = 5
    again.memory = async () => mem
    again.resumeRestarted()
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    const p = centralPrompts()[1]!
    expect(p).toContain('[Automatic wake-up from the app, not written by the user.')
    expect(p).toContain(`- ${kid.id} · chiral · "2절"`)
    expect(p).toContain('asks you to mediate')
    expect(p).toContain('다른 프로젝트의 3절을 고쳐 주세요')
    expect(p).toContain('ended its turn')
    await vi.waitFor(() => expect(again.get(c.id).state).toBe('idle'))
    expect(saved()).toBeUndefined() // 보낸 깨우기는 파일에서 지운다
    again.stopAll()
  })

  it('하위 대화가 길어 앞 줄을 잘라 낸 뒤에도(400줄) 차례가 끝날 때마다 중앙을 깨운다', async () => {
    const { chats, c } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '긴 일', task: '시작' })
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.stopAll()
    // 긴 대화를 만든다: 대화 파일에 줄을 채워 다시 읽는다 (앱이 다시 켜진 것처럼)
    const dir = dirs.at(-1)!, file = path.join(dir, `${kid.id}.json`)
    const saved: { items: unknown[] } = JSON.parse(fs.readFileSync(file, 'utf8'))
    saved.items = [...Array.from({ length: 420 }, () => ({ kind: 'text', at: '2026-11-20T00:00:00.000Z', text: '채움', sub: true })), ...saved.items]
    fs.writeFileSync(file, JSON.stringify(saved))
    const again = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {} })
    again.wakeMs = 5
    for (const [n, text] of [[3, '하나 더'], [4, '또 하나']] as const) {
      again.send(kid.id, { text })
      await vi.waitFor(() => expect(centralPrompts()).toHaveLength(n))
      await vi.waitFor(() => expect(again.get(c.id).state).toBe('idle'))
      expect(again.get(kid.id).items).toHaveLength(400)
    }
    again.stopAll()
  })

  it('비정상 종료(11/20): 하위 대화든 아니든 오류 · 하던 일 · 이력을 중앙에게 알리고, 이력은 대화 기록에 남는다', async () => {
    const { chats, c } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '[crash] 다듬어' })
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    let p = centralPrompts()[1]!
    expect(p).toContain(`crashed: the agent process ended abnormally (the user did not stop it). Open it: #/agent/${kid.id}`)
    expect(p).toContain('error: Claude Code process exited with code 1. stderr: boom')
    expect(p).toMatch(/last instruction: .*\[crash\] 다듬어/)
    expect(p).toContain('last tool calls: Read')
    expect(p).toContain('history: first crash in this conversation')
    expect(p).not.toContain('ended its turn')
    expect(chats.centralState().kids[0]!.crashes).toBe(1)
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.send(kid.id, { text: '[crash] 다시' })
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(3))
    p = centralPrompts()[2]!
    expect(p).toMatch(/history: crashed 1 time before in this conversation \(\d{4}-/)
    expect(p).toContain('It crashed again')
    expect(chats.get(kid.id).items.filter((i) => i.kind === 'error' && i.crash)).toHaveLength(2)
    expect(chats.get(c.id).items.some((i) => i.kind === 'user' && i.auto && i.text.includes('「2절」 비정상 종료 (2번째)'))).toBe(true)
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    // 하위 대화가 아닌 대화: 알림
    chats.create({ rid: 'chiral', text: '[crash] 혼자' })
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(4))
    expect(centralPrompts()[3]).toContain('not your sub-conversation')
    expect(chats.centralState()).not.toHaveProperty('crashed')
    chats.stopAll()
  })

  it('대화가 중재를 청하면(central_help, 11/19) 그 대화가 일하는 중이어도 중앙을 바로 깨운다', async () => {
    const { chats, c } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '[hold] 다듬어' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('running'))
    expect(chats.help(kid.id, '다른 프로젝트의 3절도 고쳐야 함')).toMatchObject({ central: c.id, mine: true })
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    const p = centralPrompts()[1]!
    expect(p).toContain('asks you to mediate')
    expect(p).toContain('다른 프로젝트의 3절도 고쳐야 함')
    expect(p).not.toContain('ended its turn')
    expect(() => chats.help(c.id, '나')).toThrow()
    release!()
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    chats.stopAll()
  })

  it('중앙이 일하는 중이면 그 차례가 끝난 뒤에 깨운다', async () => {
    const { chats, c } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    chats.talk('[hold] 기다려')
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    await new Promise((r) => setTimeout(r, 30))
    expect(chats.flushWakes()).toBe(false)
    expect(centralPrompts()).toHaveLength(2)
    release!()
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(3))
    expect(centralPrompts()[2]).toContain('[Automatic wake-up')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.stopAll()
  })

  it('보내기 전에 사용자가 말하면 깨우기를 그 말 앞에 붙여 한 번에 보낸다', async () => {
    const { chats, c } = await make(60_000)
    await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    await vi.waitFor(() => expect(chats.centralState().kids[0]!.state).toBe('idle'))
    chats.talk('어때?')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const p = centralPrompts().at(-1)!
    expect(p).toContain('[Automatic wake-up')
    expect(p.endsWith('[The user writes:]\n어때?')).toBe(true)
    expect(chats.flushWakes()).toBe(false) // 이미 보냄
    expect(chats.get(c.id).items.filter((i) => i.kind === 'user' && i.auto)).toEqual([])
    chats.stopAll()
  })

  it('크리티컬하지 않은 허락은 중앙이 답하고(카드에 표시), 크리티컬한 것은 막아 사용자에게 남긴다', async () => {
    const { chats } = await make(60_000)
    const run = await chats.openKid({ role: 'app', title: '돌리기', task: '[odd]' })
    const del = await chats.openKid({ role: 'project', project: 'chiral', title: '지우기', task: '[rm]' })
    await vi.waitFor(() => expect(chats.centralState().kids.filter((k) => k.state === 'waiting')).toHaveLength(2))
    const kids = chats.centralState().kids
    const runAsk = kids.find((k) => k.id === run.id)!.ask!
    const delAsk = kids.find((k) => k.id === del.id)!.ask!
    expect(runAsk.critical).toBeUndefined()
    expect(delAsk.critical).toBe(CRITICAL.find((x) => x.key === 'delete')!.ko)
    expect(() => chats.answerKid({ id: del.id, ask: delAsk.id, answer: 'allow' })).toThrow(/크리티컬|Critical/)
    chats.answerKid({ id: run.id, ask: runAsk.id, answer: 'allow' })
    await vi.waitFor(() => expect(chats.get(run.id).state).toBe('idle'))
    expect(chats.get(run.id).items.find((i) => i.kind === 'ask')).toMatchObject({ answer: 'allow', by: 'central' })
    // 명령은 $ · 백틱이 들어 있어도 원문 그대로 코드 하나로 읽히고, 자른 끝에 …가 붙는다 (12/27 피드백 01:44)
    const line = chats.get(chats.get(run.id).parent!).items.find((i) => i.kind === 'text' && i.text.startsWith('자동: 「돌리기」'))
    expect(parseInline(line?.kind === 'text' ? line.text : '')).toEqual([
      { kind: 'text', text: '자동: 「돌리기」의 ' },
      { kind: 'code', text: expect.stringMatching(/^Mystery · .*cat \$\{TMPDIR:-\/tmp\}\/a \$f\/tc `date` x+…$/) },
      { kind: 'text', text: ' → 허락' },
    ])
    expect(chats.get(run.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' }))
    expect(() => chats.answerKid({ id: run.id, ask: runAsk.id, answer: 'allow' })).toThrow(/이미|already/)
    chats.stopAll()
  })

  it('차례 중간의 크리티컬 허락은 중앙을 혼자 깨우지 않는다 (12/1 피드백): 사용자가 작업 현황에서 답한다', async () => {
    const { chats } = await make(5)
    const del = await chats.openKid({ role: 'project', project: 'chiral', title: '지우기', task: '[rm]' })
    await vi.waitFor(() => expect(chats.get(del.id).state).toBe('waiting'))
    const ask = chats.centralState().kids.find((k) => k.id === del.id)!.ask!
    expect(ask.critical).toBeTruthy()
    await new Promise((r) => setTimeout(r, 50))
    expect(centralPrompts().some((p) => p.includes(`ask ${ask.id}`))).toBe(false)
    chats.stopAll()
  })

  it('질문 카드는 중앙을 혼자 깨우지 않고 (12/27 피드백) 사용자의 말에 함께 실리며, 작업 현황에서는 바로 내 차례다', async () => {
    const { chats, c } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '질문', task: '[ask]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const ask = chats.centralState().kids.find((k) => k.id === kid.id)!.ask!
    expect(ask.critical).toBe('질문')
    expect(chats.board(c.id).kids.find((k) => k.id === kid.id)).toMatchObject({ turn: true })
    await new Promise((r) => setTimeout(r, 50))
    expect(centralPrompts().some((p) => p.includes(`ask ${ask.id}`))).toBe(false)
    expect(chats.flushWakes()).toBe(false)
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.send(c.id, { text: '어디까지 왔어' })
    await vi.waitFor(() => expect(centralPrompts().some((p) => p.includes(`waits for the user's answers to its questions: ask ${ask.id}`))).toBe(true))
    chats.stopAll()
  })

  it('계획 카드는 사용자만 답한다 (11/30 사용자 결정): 중앙의 chat_answer는 409, 깨우기는 사용자에게 알리라고, 사용자가 답하면 이어 간다', async () => {
    const { chats, c } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '계획', task: '먼저 읽기' })
    expect(chats.get(kid.id).mode).toBe('auto')
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    // 첫 차례가 끝났다는 깨우기가 중앙에 닿고 중앙이 쉴 때까지 (느린 CI에서 그 깨우기가 아래 flushWakes에 남아 있던 흔들림, 12/1)
    await vi.waitFor(() => expect(centralPrompts().some((p) => p.includes(kid.id) && p.includes('ended its turn'))).toBe(true))
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.settings(kid.id, { mode: 'plan' })
    chats.sendKid(kid.id, '[plan]')
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const ask = chats.get(kid.id).items.find((i) => i.kind === 'ask' && i.plan !== undefined)!
    const id = ask.kind === 'ask' ? ask.id : ''
    expect(() => chats.answerKid({ id: kid.id, ask: id, answer: 'allow' })).toThrow(/계획 카드는 사용자만|Only the user answers a plan card/)
    expect(chats.centralState().kids.find((k) => k.id === kid.id)).toMatchObject({ wait: 'plan', ask: { id } })
    // 차례 중간의 계획 카드는 중앙을 혼자 깨우지 않고 (12/1 피드백: 중앙이 할 일이 없다), 다음에 중앙에게 가는 말에 함께 실린다
    await new Promise((r) => setTimeout(r, 50))
    expect(centralPrompts().some((p) => p.includes(`ask ${id}`))).toBe(false)
    expect(chats.flushWakes()).toBe(false)
    chats.send(c.id, { text: '어디까지 왔어' })
    await vi.waitFor(() => expect(centralPrompts().some((p) => p.includes(`waits for plan approval: ask ${id}`))).toBe(true))
    expect(centralPrompts().find((p) => p.includes(`ask ${id}`))).toContain('only the user answers this card (chat_answer refuses it)')
    chats.answer(kid.id, id, 'allow', { mode: 'edit' })
    await vi.waitFor(() => expect(chats.get(kid.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'planned' })))
    expect(chats.get(kid.id).items.find((i) => i.kind === 'ask')).toMatchObject({ answer: 'allow', mode: 'edit' })
    expect(chats.get(kid.id).items.find((i) => i.kind === 'ask')).not.toHaveProperty('by')
    // 차례가 끝나 중앙을 깨운다: 그 차례까지 기다려야 정리한 폴더에 쓰지 않는다
    await vi.waitFor(() => expect(centralPrompts().some((p) => p.includes(kid.id) && p.includes('ended its turn'))).toBe(true))
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.stopAll()
  })

  it('피드백 대화(중앙이 열지 않음)의 허락 기다림도 중앙을 깨우고 중앙이 답한다. 다른 대화는 거절 (11/23 "앞으로 허락 묻지 말고 너가 해")', async () => {
    const { chats, c } = await make(5)
    const fb = chats.create({ rid: '_app', text: '[web]', title: '피드백', mode: 'edit' }, { feedback: '2026-11-23#1' })
    await vi.waitFor(() => expect(chats.get(fb.id).state).toBe('waiting'))
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    const ask = chats.get(fb.id).items.find((i) => i.kind === 'ask')!
    expect(centralPrompts()[1]).toContain(`waits for permission: ask ${ask.kind === 'ask' && ask.id}`)
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.answerKid({ id: fb.id, ask: ask.kind === 'ask' ? ask.id : '', answer: 'allow' })
    await vi.waitFor(() => expect(chats.get(fb.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' })))
    expect(chats.get(c.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: expect.stringMatching(/자동: .* → 허락/) }))
    const mine = chats.create({ rid: '_app', text: '[web]', mode: 'edit' })
    await vi.waitFor(() => expect(chats.get(mine.id).state).toBe('waiting'))
    const a2 = chats.get(mine.id).items.find((i) => i.kind === 'ask')!
    expect(() => chats.answerKid({ id: mine.id, ask: a2.kind === 'ask' ? a2.id : '', answer: 'allow' })).toThrow(/피드백 대화가 아닙니다|feedback conversation/)
    chats.stopAll()
  })

  it(`저절로 깨어난 중앙은 사용자가 말하기 전까지 한 하위 대화에 ${AUTO_SEND_MAX}번까지만 보낸다`, async () => {
    const { chats, c } = await make(60_000)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    expect(chats.flushWakes()).toBe(true)
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    for (let i = 0; i < AUTO_SEND_MAX; i++) {
      chats.sendKid(kid.id, `다시 ${i}`)
      await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    }
    expect(() => chats.sendKid(kid.id, '또')).toThrow(new RegExp(`${AUTO_SEND_MAX}`))
    chats.talk('계속해')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(() => chats.sendKid(kid.id, '이제 됨')).not.toThrow()
    chats.stopAll()
  })

  it('남은 메모리가 모자라면 기다리게 두었다가, 메모리가 풀리면 1분마다 확인할 때 열고 중앙 대화에 적는다', async () => {
    mem = { free: 0.1, total: 32 * GB }
    const { chats, c } = await make(60_000)
    // 메모리가 모자라도 최소 하나는 연다
    expect((await chats.openOrHold({ role: 'app', title: '고침 0', task: '[hold] 고쳐' })).kid).toBeDefined()
    await expect(chats.openKid({ role: 'app', title: '바로', task: '고쳐' })).rejects.toThrow(/chat_send|이어 보내/)
    expect(await chats.openOrHold({ role: 'app', title: '하나 더', task: '고쳐' })).toEqual({ held: 1 })
    expect(chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'text', text: expect.stringMatching(/「하나 더」을 기다리게.*앱 고치기 1개 일함 · 남은 메모리 10%\(3\.2GB\)/) })
    await chats.tickCentral()
    expect(chats.centralState().kids.map((k) => k.title)).not.toContain('하나 더')
    mem = { free: 0.6, total: 32 * GB }
    await chats.tickCentral()
    expect(chats.centralState().kids.map((k) => k.title)).toContain('하나 더')
    expect(chats.get(c.id).items.some((i) => i.kind === 'text' && i.text.includes('기다리던 「하나 더」을 열었습니다'))).toBe(true)
    release!()
    chats.stopAll()
    mem = { free: 0.9, total: 32 * GB }
  })

  // 보고 없이 끝난 하위 대화 (11/30 사용자 피드백): 앱이 한 번 다시 부탁하고, 그 차례가 끝난 뒤에 중앙을 깨운다
  const nudges = (chats: CentralChats, id: string) => chats.get(id).items.filter((i) => i.kind === 'user' && i.auto)
  const kidPrompts = () => seen.filter((s) => !s.central).map((s) => s.prompt)

  it('보고 없이 쉬며 끝나면 한 번만 다시 부탁하고(흐린 앱 줄), 그래도 없으면 「보고 없음」과 중앙 글에 그렇게 적는다', async () => {
    const { chats, c } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    expect(nudges(chats, kid.id)).toEqual([expect.objectContaining({ text: '보고가 없어 앱이 한 번 다시 부탁했어요', auto: true })])
    expect(kidPrompts().filter((p) => p === reportNudge())).toHaveLength(1)
    expect(reportNudge()).toMatch(/^## 보고$/m)
    expect(chats.centralState().kids[0]).toMatchObject({ noReport: true, report: '정리했습니다' })
    const p = centralPrompts()[1]!
    expect(p).toContain('report missing: no report section, also after the app asked it once.')
    expect(chats.get(c.id).items.some((i) => i.kind === 'user' && i.auto && i.text.includes('「2절」 차례 끝남 · 보고 없음'))).toBe(true)
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    // 앱의 부탁은 중앙이 저절로 보내는 횟수(AUTO_SEND_MAX)에 들지 않는다: 중앙은 그대로 두 번 보낼 수 있다
    for (let i = 0; i < AUTO_SEND_MAX; i++) chats.sendKid(kid.id, `[report] ${i}`)
    expect(() => chats.sendKid(kid.id, '하나 더')).toThrow(/2번 보냈습니다/)
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    expect(chats.centralState().kids[0]!.noReport).toBeUndefined()
    expect(nudges(chats, kid.id)).toHaveLength(1)
    chats.stopAll()
  })

  it('부탁한 차례가 끝날 때까지 중앙을 깨우지 않고, 보고가 오면 그 보고로 한 번 깨운다', async () => {
    nudge.hold = true
    nudge.report = true
    const { chats } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    await vi.waitFor(() => expect(nudges(chats, kid.id)).toHaveLength(1))
    await vi.waitFor(() => expect(release).toBeDefined())
    expect(chats.get(kid.id).state).toBe('running')
    await new Promise((r) => setTimeout(r, 60))
    expect(centralPrompts()).toHaveLength(1)
    release!()
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    const p = centralPrompts()[1]!
    expect(p).toContain('  report:\n    - 바꾼 것: 2절')
    expect(p).not.toContain('report missing')
    expect(chats.centralState().kids[0]).toMatchObject({ reported: true })
    expect(chats.centralState().kids[0]!.noReport).toBeUndefined()
    await new Promise((r) => setTimeout(r, 30))
    expect(centralPrompts()).toHaveLength(2)
    chats.stopAll()
  })

  it('일하는 동안 보낸 지시가 남아 있으면 그 차례가 먼저이고, 부탁은 그 뒤에 따로 한 번 (한 글로 섞이지 않는다)', async () => {
    const { chats } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '[hold] 다듬어' })
    await vi.waitFor(() => expect(release).toBeDefined())
    chats.send(kid.id, { text: '3절도' })
    release!()
    await vi.waitFor(() => expect(nudges(chats, kid.id)).toHaveLength(1))
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    const mine = kidPrompts()
    expect(mine.filter((p) => p.includes(reportNudge()))).toEqual([reportNudge()])
    expect(mine.some((p) => p.includes('3절도') && !p.includes('## 보고'))).toBe(true)
    // 부탁은 「3절도」 차례 뒤에 온다
    const items = chats.get(kid.id).items.filter((i) => i.kind === 'user').map((i) => i.text)
    expect(items.indexOf('보고가 없어 앱이 한 번 다시 부탁했어요')).toBeGreaterThan(items.indexOf('3절도'))
    chats.stopAll()
  })

  it('실행기가 가져갔지만 아직 읽지 않은 지시가 있으면 그 차례가 먼저이고, 부탁은 그 뒤에 (12/26 피드백)', async () => {
    const { chats } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '조사', task: '[taken] 조사해' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('running'))
    chats.sendKid(kid.id, '이어서 조사하라')
    await vi.waitFor(() => expect(helperGot).toHaveLength(2))
    expect(helperGot[0]).toContain('이어서 조사하라')
    expect(helperGot[1]).toBe(reportNudge())
    const texts = chats.get(kid.id).items.flatMap((i) => (i.kind === 'text' || i.kind === 'user' && i.nudge ? [i.text] : []))
    expect(texts.indexOf('보고가 없어 앱이 한 번 다시 부탁했어요')).toBeGreaterThan(texts.indexOf('이어서 했습니다'))
    chats.stopAll()
  })

  it('하위 에이전트가 도는 채 차례를 끝내면 부탁하지도 중앙을 깨우지도 않고, 이어 간 차례의 보고로 한 번 깨운다 (12/26 피드백)', async () => {
    const { chats } = await make(5)
    chats.reportWaitMs = 40
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '조사', task: '[helper] [goes] 조사해' })
    await vi.waitFor(() => { expect(release).toBeDefined(); expect(chats.get(kid.id).state).toBe('idle') })
    await new Promise((r) => setTimeout(r, 100))
    expect(nudges(chats, kid.id)).toEqual([])
    expect(centralPrompts()).toHaveLength(1)
    release!()
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    expect(centralPrompts()[1]).toContain('결론: 조사 끝')
    await new Promise((r) => setTimeout(r, 100))
    expect(nudges(chats, kid.id)).toEqual([])
    expect(centralPrompts()).toHaveLength(2)
    chats.stopAll()
  })

  it('하위 에이전트가 끝났는데 이어 가지 않으면 잠시 뒤 한 번 부탁한다', async () => {
    const { chats } = await make(5)
    chats.reportWaitMs = 40
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '조사', task: '[helper] 조사해' })
    await vi.waitFor(() => { expect(release).toBeDefined(); expect(chats.get(kid.id).state).toBe('idle') })
    release!()
    await vi.waitFor(() => expect(helperGot).toEqual([reportNudge()]))
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(2))
    expect(nudges(chats, kid.id)).toHaveLength(1)
    chats.stopAll()
  })

  it('하위 에이전트를 기다리다 앱이 다시 켜지면 보고를 부탁하지 않고 중앙을 깨운다', async () => {
    const { chats } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '조사', task: '[helper] 조사해' })
    await vi.waitFor(() => { expect(release).toBeDefined(); expect(chats.get(kid.id).state).toBe('idle') })
    chats.stopAll()
    const dir = dirs.at(-1)!
    const again = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(os.tmpdir(), 'rw-wake-wt')) })
    again.wakeMs = 5
    const before = centralPrompts().length
    again.resumeRestarted()
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(before + 1))
    expect(centralPrompts().at(-1)).toContain('하위 에이전트를 기다립니다')
    expect(nudges(again, kid.id)).toEqual([])
    again.stopAll()
  })

  it('앱이 다시 켜진 뒤 저절로 이어 가지 못한 하위 대화 · 피드백 대화는 중앙에 알리고, 그 밖의 대화는 알리지 않는다 (12/28)', async () => {
    const { chats, c } = await make(5)
    chats.stopAll()
    const dir = dirs.at(-1)!, at = new Date().toISOString()
    const put = (id: string, more: object) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, rid: 'chiral', title: `제목-${id}`, agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'running', claims: [], created: at, updated: at, items: [{ kind: 'user', at, text: '일' }], opening: { prompt: '일' }, restarts: 2, ...more }))
    put('fb', { feedback: '2026-12-28 10:00 홈' })
    put('kid', { parent: c.id })
    put('mine', {})
    const again = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(os.tmpdir(), 'rw-wake-wt')) })
    again.wakeMs = 5
    again.memory = async () => mem
    const before = centralPrompts().length
    again.resumeRestarted()
    await vi.waitFor(() => expect(centralPrompts()).toHaveLength(before + 1))
    const p = centralPrompts().at(-1)!
    expect(p).toContain('제목-fb')
    expect(p).toContain('제목-kid')
    expect(p).toContain('did not continue it by itself')
    expect(p).not.toContain('제목-mine')
    again.stopAll()
  })

  it('부탁한 차례가 앱이 다시 켜져 끊기면: 끊긴 동안은 「보고 없음」이 아니고, 이어 간 말은 부탁 글이 아닌 마지막 지시를 싣고, 이어 간 차례는 다시 부탁하지 않는다', async () => {
    nudge.hold = true
    const { chats, c } = await make(5)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    await vi.waitFor(() => expect(nudges(chats, kid.id)).toHaveLength(1))
    await vi.waitFor(() => expect(release).toBeDefined())
    chats.stopAll() // 부탁한 차례가 도는 채로 앱이 꺼진다 (파일에는 일하는 중)
    nudge.hold = false
    const dir = dirs.at(-1)!
    const again = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(os.tmpdir(), 'rw-wake-wt')) })
    again.wakeMs = 5
    again.memory = async () => mem
    expect(again.get(kid.id).state).toBe('stopped')
    expect(again.centralState().kids.find((k) => k.id === kid.id)!.noReport).toBeUndefined()
    const before = kidPrompts().length
    expect(again.resumeRestarted()).toBe(1) // 일하던 것은 이 하위 대화뿐 (중앙은 쉬고 있었다)
    await vi.waitFor(() => expect(again.get(kid.id).state).toBe('idle'))
    const resumed = kidPrompts().slice(before).find((p) => p.includes('다시 켜졌') || p.includes('restarted'))!
    expect(resumed).not.toContain('보고가 없어 앱이')
    expect(resumed).toContain('> [중앙이 전함] 다듬어') // 중앙이 연 대화의 첫 지시는 중앙이 전한 말 (11/30)
    expect(resumed).toContain('## 보고')
    expect(nudges(again, kid.id)).toHaveLength(1)
    expect(again.get(kid.id).items.filter((i) => i.kind === 'user' && i.resumed)).toHaveLength(1)
    await new Promise((r) => setTimeout(r, 30))
    expect(kidPrompts().filter((p) => p === reportNudge())).toHaveLength(1)
    expect(again.centralState().kids.find((k) => k.id === kid.id)!.noReport).toBe(true)
    await vi.waitFor(() => expect(again.get(c.id).state).toBe('idle'))
    again.stopAll()
  })

  it('보고가 있거나, 중앙의 하위 대화가 아니거나, 기다림 · 멈춤 · 오류로 끝나면 부탁하지 않는다', async () => {
    const { chats } = await make(5)
    const done = await chats.openKid({ role: 'project', project: 'chiral', title: '보고함', task: '[report] 다듬어' })
    const crash = await chats.openKid({ role: 'project', project: 'chiral', title: '죽음', task: '[crash] 다듬어' })
    const waits = await chats.openKid({ role: 'app', title: '허락', task: '[rm] 지워' })
    const stops = await chats.openKid({ role: 'project', project: 'chiral', title: '멈춤', task: '[hold] 기다려' })
    const alone = chats.create({ rid: 'chiral', text: '혼자 연 대화' })
    await vi.waitFor(() => expect(chats.get(waits.id).state).toBe('waiting'))
    await vi.waitFor(() => expect(release).toBeDefined())
    chats.stop(stops.id)
    release!()
    await vi.waitFor(() => {
      for (const id of [done.id, alone.id]) expect(chats.get(id).state).toBe('idle')
      expect(chats.get(crash.id).state).toBe('error')
      expect(chats.get(stops.id).state).toBe('stopped')
    })
    await new Promise((r) => setTimeout(r, 30))
    for (const id of [done.id, crash.id, waits.id, stops.id, alone.id]) expect(nudges(chats, id)).toEqual([])
    expect(kidPrompts()).not.toContain(reportNudge())
    // 기다리던 대화도 답을 받아 보고 없이 쉬며 끝나면 그때 한 번 부탁한다
    const ask = chats.get(waits.id).items.find((i) => i.kind === 'ask' && !i.answer)
    chats.answer(waits.id, ask?.kind === 'ask' ? ask.id : '', 'deny')
    await vi.waitFor(() => expect(nudges(chats, waits.id)).toHaveLength(1))
    await vi.waitFor(() => expect(centralPrompts().some((p) => p.includes(`- ${waits.id} ·`) && p.includes('report missing'))).toBe(true))
    await vi.waitFor(() => expect(chats.get(chats.centralState().id!).state).toBe('idle'))
    chats.stopAll()
  })

  it('메모리가 모자라도 앱 고치기가 모두 끝나면 기다리던 일을 연다', async () => {
    mem = { free: 0.1, total: 32 * GB }
    const { chats } = await make(60_000)
    await chats.openOrHold({ role: 'app', title: '고침 0', task: '[hold] 고쳐' })
    expect(await chats.openOrHold({ role: 'app', title: '하나 더', task: '고쳐' })).toEqual({ held: 1 })
    release!()
    await vi.waitFor(() => expect(chats.centralState().kids.map((k) => k.title)).toContain('하나 더'))
    chats.stopAll()
    mem = { free: 0.9, total: 32 * GB }
  })

  it('1분마다 PR의 CI 실패와 합쳐짐을 찾아 깨운다', async () => {
    let merged = false
    const base = sampleAppWork(path.join(os.tmpdir(), 'rw-wake-wt'))
    const app: AppWork = {
      ...base,
      async checks() { return { pr: 234, checks: [{ name: 'check', state: 'FAILURE' }], done: true, ok: false, log: 'expected 1 to be 2' } },
      // 같은 브랜치의 옛 PR(#1)은 이미 합쳐져 있다: 지금 연 PR 번호로 물어야 그것을 합쳐짐으로 읽지 않는다
      async prMerged(_dir, _branch, number) { asked.push(number); return number === 1 ? { number: 1, sha: 'old' } : merged ? { number: number ?? 234, sha: 'abc' } : undefined },
    }
    const asked: (number | undefined)[] = []
    const { chats, c } = await make(60_000, app)
    const kid = await chats.openKid({ role: 'app', title: '그림', task: '고쳐' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    await chats.appSubmit(kid.id, { title: '그림 고침', body: 'b' })
    chats.talk('알겠어') // 끝남 알림을 비운다
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(chats.centralState().kids.find((k) => k.id === kid.id)?.ci).toBe('pending')
    await chats.tickCentral()
    expect(chats.centralState().kids.find((k) => k.id === kid.id)?.ci).toBe('failed') // 작업 현황 줄이 바로 바뀐다
    expect(chats.flushWakes()).toBe(true)
    expect(centralPrompts().at(-1)).toContain('expected 1 to be 2')
    expect(chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'user', auto: true, text: expect.stringContaining('「그림」 CI 실패') })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    await chats.tickCentral() // 같은 실패는 한 번만
    expect(chats.flushWakes()).toBe(false)
    merged = true
    await chats.tickCentral()
    expect(chats.flushWakes()).toBe(true)
    expect(centralPrompts().at(-1)).toContain('its pull request was merged')
    expect(chats.centralState().kids.find((k) => k.id === kid.id)).toMatchObject({ merged: 'abc' })
    expect(chats.centralState().kids.find((k) => k.id === kid.id)?.ci).toBeUndefined()
    expect(asked.length).toBeGreaterThan(0)
    expect(asked.every((n) => n === chats.get(kid.id).pr?.number)).toBe(true)
    chats.stopAll()
  })

  // 12/27 피드백 「CI」: 닫힌 PR의 끝난 CI가 「도는 중」으로 되돌아가 시간이 끝없이 늘었다
  it('하위 대화의 PR을 합치지 않고 닫으면 CI 줄을 거두고, CI를 더 묻지 않고, 중앙을 깨우지 않는다. 다시 열어 합치면 알아챈다', async () => {
    const FAILED: AppChecks = { pr: 234, checks: [{ name: 'check', state: 'FAILURE' }], done: true, ok: false }
    let now: AppChecks = FAILED, asked = 0, mergeAsked = 0, merged = false
    const app: AppWork = {
      ...sampleAppWork(path.join(os.tmpdir(), 'rw-wake-wt3')),
      async checks() { asked++; return now },
      async prMerged(_d, _b, number) { mergeAsked++; return merged ? { number: number ?? 234, sha: 'abe' } : undefined },
    }
    const { chats, c } = await make(60_000, app)
    const kid = await chats.openKid({ role: 'app', title: '닫힘', task: '고쳐' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    await chats.appSubmit(kid.id, { title: '고침', body: 'b' })
    await chats.tickCentral()
    chats.talk('알겠어')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.flushWakes()
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const inner = chats as unknown as { chats: Map<string, { ci?: string; ciSince?: string }>; ciAsked: Map<string, number> }
    const stored = inner.chats.get(kid.id)!
    expect(stored.ci).toBe('failed')
    // 막 올린 PR은 목록에 늦게 나올 수 있다: 끝난 결과를 「도는 중」으로 되돌리지 않고 기다린다
    now = { checks: [], done: false, ok: false }
    await chats.tickCentral()
    expect(stored.ci).toBe('failed')
    expect(chats.flushWakes()).toBe(false)
    // 이미 「도는 중」으로 잘못 적힌 대화도 거둔다
    stored.ci = 'pending'
    stored.ciSince = new Date(Date.now() - NO_PR_MS - 1000).toISOString()
    await chats.tickCentral()
    expect(stored.ci).toBeUndefined()
    const n = asked
    await chats.tickCentral()
    const m = mergeAsked
    await chats.tickCentral()
    expect(asked).toBe(n)
    expect(mergeAsked).toBe(m)
    expect(chats.flushWakes()).toBe(false)
    merged = true
    inner.ciAsked.set(kid.id, Date.now() - RECHECK_MS - 1000)
    await chats.tickCentral()
    expect(chats.centralState().kids.find((k) => k.id === kid.id)).toMatchObject({ merged: 'abe' })
    chats.stopAll()
  })

  // 12/25 피드백 「파일 잠금」: 일하는 중인 하위 대화는 합침을 보지 않아, 합친 뒤에도 그 PR이 고친 파일을 계속 잡았다
  it('일하는 중인 하위 대화의 PR이 합쳐져도 merged를 적고, 중앙에 알리는 것은 차례가 끝난 뒤에', async () => {
    let merged = false
    const base = sampleAppWork(path.join(os.tmpdir(), 'rw-wake-wt2'))
    const app: AppWork = { ...base, async prMerged(_d, _b, number) { return merged ? { number: number ?? 234, sha: 'abd' } : undefined } }
    const { chats, c } = await make(60_000, app)
    const kid = await chats.openKid({ role: 'app', title: '버튼', task: '고쳐' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    await chats.appSubmit(kid.id, { title: '버튼 고침', body: 'b' })
    chats.talk('알겠어')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const stored = (chats as unknown as { chats: Map<string, { state: string; merged?: string }> }).chats.get(kid.id)!
    stored.state = 'running'
    merged = true
    await chats.tickCentral()
    expect(stored.merged).toBe('abd')
    expect(chats.flushWakes()).toBe(false)
    stored.state = 'idle'
    await chats.tickCentral()
    expect(chats.flushWakes()).toBe(true)
    expect(centralPrompts().at(-1)).toContain('its pull request was merged')
    chats.stopAll()
  })

  it('크리티컬 목록: 지우기 · 내보내기 · 연구 노트 고치기 · 합치기 · 다시 시작 · 계정은 크리티컬, 일반 명령 · 앱 계획은 아님', () => {
    const ask = (tool: string, summary: string, does?: 'edit' | 'delete' | 'outside') => ({ kind: 'ask' as const, at: '', id: 'a', tool, summary, ...(does && { does }) })
    expect(criticalOf(ask('Bash', 'pnpm test'), { rid: '_app' })).toBeUndefined()
    expect(criticalOf(ask('ExitPlanMode', '그림 고치기 계획'), { rid: '_app' })).toBeUndefined()
    expect(criticalOf(ask('Edit', 'a.ts', 'edit'), { rid: '_app' })).toBeUndefined()
    expect(criticalOf(ask('Edit', 'notes/a.md', 'edit'), { rid: 'chiral' })?.key).toBe('notes')
    expect(criticalOf(ask('Bash', 'rm -rf out', 'delete'), { rid: '_app' })?.key).toBe('delete')
    expect(criticalOf(ask('Bash', ['gh', 'pr', 'merge', '12'].join(' ')), { rid: '_app' })?.key).toBe('merge')
    expect(criticalOf(ask('Bash', ['pnpm', 'service' + ':restart'].join(' ')), { rid: '_app' })?.key).toBe('restart')
    expect(criticalOf(ask('Bash', 'curl -X POST x'), { rid: '_app' })?.key).toBe('outside')
    expect(criticalOf(ask('Bash', 'gh auth login'), { rid: '_app' })?.key).toBe('money')
    for (const x of CRITICAL) expect(CENTRAL_BRIEF).toContain(x.en)
  })
})

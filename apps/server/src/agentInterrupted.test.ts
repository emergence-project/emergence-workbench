import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { AgentChats, type AgentRunner, type RunEvent, type RunInput } from './agentChats.js'
import { eventsOf } from './agentRunner.js'
import { commandHead, interruptedCommands, interruptedPrompt } from './agentInterrupted.js'

const at = '2026-11-30T10:00:00.000Z'
const user = (text: string, queued?: boolean): ChatItem => ({ kind: 'user', at, text, ...(queued && { queued }) })
/** done: 결과가 돌아왔나 (없으면 이 칸이 생기기 전에 적은 옛 단계) */
const step = (tool: string, summary: string, o: { sub?: boolean; done?: boolean } = {}): ChatItem => ({ kind: 'step', at, tool, summary, ...o })
const run = (tool: string, summary: string) => step(tool, summary, { done: false })
const fin = (tool: string, summary: string) => step(tool, summary, { done: true })

describe('끊긴 명령 찾기', () => {
  it('결과가 오지 않은 명령만, 부른 차례대로 (결과가 온 명령은 뒤에 도는 호출이 있어도 빼고)', () => {
    expect(interruptedCommands([user('올려 줘'), fin('Read', 'a.ts'), { kind: 'text', at, text: '봤다' }, run('Bash', 'git push origin HEAD'), run('Bash', 'pnpm test')]))
      .toEqual([{ tool: 'Bash', command: 'git push origin HEAD' }, { tool: 'Bash', command: 'pnpm test' }])
    // 리뷰에서 찾은 경우: 끝난 push 뒤에 읽기와 아직 도는 하위 에이전트 호출
    expect(interruptedCommands([user('x'), fin('Bash', 'git push'), fin('Read', 'b.ts'), run('Agent', '찾기')])).toEqual([])
    expect(interruptedCommands([user('x'), run('Bash', 'pnpm test'), fin('Bash', 'git status')])).toEqual([{ tool: 'Bash', command: 'pnpm test' }])
  })

  it('done이 없는 옛 대화는 그 차례의 마지막 단계가 명령일 때 그 하나만', () => {
    expect(interruptedCommands([user('x'), step('Bash', 'git push origin HEAD'), step('Bash', 'pnpm test')])).toEqual([{ tool: 'Bash', command: 'pnpm test' }])
    expect(interruptedCommands([user('x'), step('Bash', 'git push'), step('Read', 'b.ts'), step('Agent', '찾기')])).toEqual([])
  })

  it('글 · 생각 · 차례 끝 · 오류 · 끊긴 줄에서 멈춘다', () => {
    for (const stop of [{ kind: 'text', at, text: '다음' }, { kind: 'think', at, text: '음' }, { kind: 'result', at, ok: true }, { kind: 'error', at, text: '멈춤' }, { kind: 'interrupted', at, tool: 'Bash', command: 'ls' }] as ChatItem[]) {
      expect(interruptedCommands([user('x'), step('Bash', 'ls'), stop])).toEqual([])
    }
    expect(interruptedCommands([user('x')])).toEqual([])
  })

  it('명령 뒤에 끼는 줄(그 차례에 섞여 읽히거나 줄 선 지시 · 우회 실행 · 곁 질문 · 사용량 · 요약 · 고침)은 건너뛴다', () => {
    const cmd = { tool: 'Bash', command: 'gh pr merge 3 --squash' }
    expect(interruptedCommands([user('합쳐'), run('Bash', 'gh pr merge 3 --squash'), user('그리고 main 받아', true)])).toEqual([cmd])
    expect(interruptedCommands([user('합쳐'), run('Bash', 'gh pr merge 3 --squash'), { kind: 'user', at, text: '이것도 봐 줘', mid: true }])).toEqual([cmd])
    expect(interruptedCommands([user('합쳐'), step('Bash', 'gh pr merge 3 --squash'), { kind: 'bypass', at, command: 'gh pr merge 3 --squash', how: 'once' }])).toEqual([cmd])
    expect(interruptedCommands([user('합쳐'), run('Bash', 'gh pr merge 3 --squash'),
      { kind: 'side', at, q: '왜?' }, { kind: 'usage', at }, { kind: 'compact', at, auto: true, before: 9 }, { kind: 'edit', at, file: 'a.md', parts: [], added: 1, removed: 0 }, { kind: 'todos', at, todos: [] }])).toEqual([cmd])
  })

  it('차례를 연 지시에서 멈춘다: 멈춤으로 끝나 차례 끝 줄이 없는 앞 차례의 명령은 세지 않고, 그 차례에 섞인 지시 앞의 명령은 센다', () => {
    expect(interruptedCommands([user('먼저'), run('Bash', 'pnpm old'), user('다음'), run('Bash', 'pnpm new')])).toEqual([{ tool: 'Bash', command: 'pnpm new' }])
    expect(interruptedCommands([user('먼저'), run('Bash', 'pnpm old'), { kind: 'user', at, text: '이것도', mid: true }, run('Bash', 'pnpm new')]))
      .toEqual([{ tool: 'Bash', command: 'pnpm old' }, { tool: 'Bash', command: 'pnpm new' }])
  })

  it('읽기 도구는 세지 않고, 앱의 올리기 · 합치기는 센다. 하위 에이전트의 줄은 건너뛴다', () => {
    expect(interruptedCommands([user('x'), run('Bash', 'gh pr merge 12'), run('Agent', '찾기'), step('Grep', 'foo', { sub: true }), { kind: 'text', at, text: '하위', sub: true }]))
      .toEqual([{ tool: 'Bash', command: 'gh pr merge 12' }])
    expect(interruptedCommands([user('x'), run('app_submit', '고침 올리기'), fin('Read', 'b.ts')])).toEqual([{ tool: 'app_submit', command: '고침 올리기' }])
  })

  type Ask = { answer?: 'allow' | 'deny'; sub?: boolean; call?: string }
  const ask = (o: Ask = {}): ChatItem => ({ kind: 'ask', at, id: 'k', tool: 'Bash', summary: 'rm -rf build', ...o })
  const call = (tool: string, summary: string, id: string, done = false): ChatItem => ({ kind: 'step', at, tool, summary, done, call: id })

  it('허락한 명령은 돌기 시작했고, 답하지 않은 카드의 명령은 돌지 않았다. 하위 에이전트의 카드는 주 에이전트의 명령을 빼지 않는다', () => {
    expect(interruptedCommands([user('x'), run('Bash', 'rm -rf build'), ask({ answer: 'allow' })])).toEqual([{ tool: 'Bash', command: 'rm -rf build' }])
    expect(interruptedCommands([user('x'), run('Bash', 'rm -rf build'), ask()])).toEqual([])
    // 거절 · 막음도 결과가 와서 done이 된다
    expect(interruptedCommands([user('x'), fin('Bash', 'rm -rf build'), ask({ answer: 'deny' })])).toEqual([])
    expect(interruptedCommands([user('x'), run('Bash', 'pnpm build'), run('Agent', '확인'), step('Bash', 'rm x', { sub: true }), ask({ answer: 'deny', sub: true }), { kind: 'blocked', at, tool: 'Bash', reason: '막음', sub: true }]))
      .toEqual([{ tool: 'Bash', command: 'pnpm build' }])
    // 나란히 부른 명령 하나가 허락을 기다리는 동안 다른 하나가 돌던 대화
    expect(interruptedCommands([user('x'), run('Bash', 'pnpm test'), run('Bash', 'rm -rf build'), ask()])).toEqual([{ tool: 'Bash', command: 'pnpm test' }])
  })

  it('거절한 카드 · 막은 일은 결과가 온 단계 대신 도는 명령을 빼지 않는다 (#871 두 번째 검토)', () => {
    const y = [{ tool: 'Bash', command: 'pnpm y' }]
    expect(interruptedCommands([user('x'), fin('Bash', 'rm x'), run('Bash', 'pnpm y'), ask({ answer: 'deny' })])).toEqual(y)
    expect(interruptedCommands([user('x'), fin('Bash', 'gh pr create'), run('Bash', 'pnpm y'), { kind: 'blocked', at, tool: 'Bash', reason: '앱이 올린다' }])).toEqual(y)
    expect(interruptedCommands([user('x'), call('Bash', 'rm x', 'a', true), call('Bash', 'pnpm y', 'b'), ask({ answer: 'deny', call: 'a' })])).toEqual(y)
    // done이 없는 옛 대화: 거절 · 막음이 가리키는 마지막 명령을 뺀다
    expect(interruptedCommands([user('x'), step('Bash', 'rm x'), ask({ answer: 'deny' })])).toEqual([])
  })

  it('카드에 호출 id가 있으면 이름이 아니라 그 호출을 뺀다 (가까운 같은 도구가 아니라)', () => {
    expect(interruptedCommands([user('x'), call('Bash', 'pnpm a', 'a'), call('Bash', 'pnpm b', 'b'), ask({ call: 'a' })])).toEqual([{ tool: 'Bash', command: 'pnpm b' }])
    expect(interruptedCommands([user('x'), call('Bash', 'pnpm a', 'a'), call('Bash', 'pnpm b', 'b'), { kind: 'blocked', at, tool: 'Bash', reason: '막음', call: 'b' }]))
      .toEqual([{ tool: 'Bash', command: 'pnpm a' }])
  })

  it('실행기 사건: 도구 호출의 id와, 결과가 오면 같은 id의 끝남 (주 · 하위 에이전트)', () => {
    expect(eventsOf({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'ls' } }] } }))
      .toEqual([{ type: 'tool', tool: 'Bash', input: { command: 'ls' }, id: 'tu1' }])
    expect(eventsOf({ type: 'user', parent_tool_use_id: 'x', message: { content: [{ type: 'tool_result', tool_use_id: 'tu1', content: 'ok' }, { type: 'text', text: 'hi' }] } }))
      .toEqual([{ type: 'toolDone', id: 'tu1', text: 'ok' }])
    expect(eventsOf({ type: 'user', message: { content: '이어서' } })).toEqual([])
  })

  it('명령 머리는 첫 줄을 80자까지', () => {
    expect(commandHead('\n  git commit -m "a"\nmore')).toBe('git commit -m "a"')
    expect(commandHead('x'.repeat(100))).toBe(`${'x'.repeat(80)}…`)
  })

  it('안내는 끊긴 명령이 있을 때만', () => {
    expect(interruptedPrompt([])).toBe('')
    const p = interruptedPrompt([{ tool: 'Bash', command: 'git push' }, { tool: 'app_merge', command: '#12' }])
    expect(p).toContain('`git push`')
    expect(p).toContain('app_merge `#12`')
    expect(p).toContain('그 결과는 모릅니다')
    expect(p).toContain('먼저 지금 상태를 확인하세요')
    expect(p).toMatch(/push · merge · gh pr merge · app_submit · app_merge · 지우기\)은 그냥 다시 돌리지 마세요/)
  })
})

describe('앱이 다시 켜지면 끊긴 명령', () => {
  const seen: RunInput[] = []
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: 'next' }
    yield { type: 'text', text: '확인했다' }
    yield { type: 'result', ok: true }
  }
  const open = (dir: string) => new AgentChats({ dir, runner: fake, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
  const write = (dir: string, id: string, more: object) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, rid: 'p', title: id, agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'running', claims: [], created: at, updated: at, sessionId: `old-${id}`, ...more }))
  const cutLines = (items: ChatItem[]) => items.filter((x) => x.kind === 'interrupted')

  it('명령마다 옅은 줄 하나를 달고, 저절로 이어 가는 말에 결과를 모른다는 안내를 붙인다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-cut-'))
    write(dir, 'go', { items: [user('PR 올려'), run('Bash', 'git push -u origin HEAD'), run('Bash', 'gh pr create --fill')] })
    write(dir, 'calm', { items: [user('읽어'), step('Bash', 'ls'), { kind: 'text', at, text: '다 봤다' }] })
    const chats = open(dir)
    const go = chats.get('go').items
    expect(cutLines(go)).toEqual([
      { kind: 'interrupted', at: expect.any(String), tool: 'Bash', command: 'git push -u origin HEAD' },
      { kind: 'interrupted', at: expect.any(String), tool: 'Bash', command: 'gh pr create --fill' },
    ])
    // 끊긴 줄은 멈춤 줄 앞에
    expect(go.at(-1)).toMatchObject({ kind: 'error', text: '앱이 다시 켜져 멈췄습니다. 같은 대화로 저절로 이어 갑니다' })
    expect(cutLines(chats.get('calm').items)).toEqual([])

    const before = seen.length
    expect(chats.resumeRestarted()).toBe(2)
    await vi.waitFor(() => ['go', 'calm'].forEach((id) => expect(chats.get(id).state).toBe('idle')))
    const prompts = seen.slice(before).map((s) => ({ session: s.sessionId, prompt: s.prompt }))
    const goPrompt = prompts.find((p) => p.session === 'old-go')!.prompt
    expect(goPrompt).toContain('앱이 다시 켜졌습니다')
    expect(goPrompt).toContain('`git push -u origin HEAD`')
    expect(goPrompt).toContain('그 결과는 모릅니다')
    expect(goPrompt).toContain('그냥 다시 돌리지 마세요')
    expect(prompts.find((p) => p.session === 'old-calm')!.prompt).not.toContain('그 결과는 모릅니다')
    // 대화에 보이는 말은 그대로 (안내는 에이전트에게만)
    expect(chats.get('go').items.filter((x) => x.kind === 'user').at(-1)).toMatchObject({ text: '앱이 다시 켜졌습니다. 멈춘 데서 이어서 해 주세요.' })
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('도는 동안 결과가 온 단계 줄에 done을 적어 파일에 남긴다 (결과가 오지 않은 것은 false)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-done-'))
    let release: (() => void) | undefined
    let turns = 0
    const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's' }
      if (++turns > 1) { yield { type: 'result', ok: true }; return }
      yield { type: 'tool', tool: 'Bash', input: { command: 'git push' }, id: 'a' }
      yield { type: 'tool', tool: 'Bash', input: { command: 'pnpm test' }, id: 'b' }
      yield { type: 'toolDone', id: 'a' }
      await new Promise<void>((r) => { release = r })
      yield { type: 'result', ok: true }
    }
    const chats = new AgentChats({ dir, runner, limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const id = chats.create({ rid: 'p', text: '올려' }).id
    await vi.waitFor(() => expect(release).toBeDefined())
    const saved = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')) as { items: ChatItem[] }
    expect(saved.items.filter((x) => x.kind === 'step')).toMatchObject([{ summary: 'git push', done: true }, { summary: 'pnpm test', done: false }])
    // 여기서 앱이 꺼졌다면: 다시 켜질 때 결과가 오지 않은 pnpm test만 끊긴 명령이다
    expect(interruptedCommands(saved.items)).toEqual([{ tool: 'Bash', command: 'pnpm test' }])
    // 다시 시작은 그 명령이 끝나기를 기다린다 (restartHold.ts COMMAND_GRACE_MS)
    expect(chats.restartHolds()).toEqual({ running: 1, background: 0, command: 1, tools: 0 })
    // 일하는 중에 보낸 지시는 그 차례에 섞여 읽히는 줄(mid)이라 끊긴 명령 찾기가 건너뛴다
    chats.send(id, { text: '이것도 봐 줘' })
    const now = chats.get(id).items
    expect(now.at(-1)).toMatchObject({ kind: 'user', text: '이것도 봐 줘', mid: true })
    expect(interruptedCommands(now)).toEqual([{ tool: 'Bash', command: 'pnpm test' }])
    release!()
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('같은 명령에 줄은 한 번만: 다시 켜져도 이미 단 명령은 다시 달지 않는다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-cut-once-'))
    write(dir, 'c', { items: [user('합쳐'), step('Bash', 'gh pr merge 3 --squash')] })
    open(dir).stopAll()
    // 이어 가기 전에 또 다시 켜짐: 파일은 멈춤이지만 돌던 것으로 남은 경우까지 (끊긴 줄 · 멈춤 줄 뒤에서 멈춘다)
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'c.json'), 'utf8'))
    fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify({ ...saved, state: 'running' }))
    const again = open(dir)
    expect(cutLines(again.get('c').items)).toHaveLength(1)
    again.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('이어 가기 횟수를 다 쓴 대화 · 허락을 기다리던 대화는 깨우지 않는다 (끊긴 줄은 돌던 대화에만)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-cut-cap-'))
    write(dir, 'twice', { restarts: 2, items: [user('올려'), step('Bash', 'git push')] })
    write(dir, 'wait', { state: 'waiting', items: [user('지워'), step('Bash', 'rm -rf out'), { kind: 'ask', at, id: 'k', tool: 'Bash', summary: 'rm -rf out' }] })
    const chats = open(dir)
    expect(cutLines(chats.get('twice').items)).toHaveLength(1)
    expect(cutLines(chats.get('wait').items)).toEqual([])
    expect(chats.resumeRestarted()).toBe(0)
    expect(chats.get('twice').state).toBe('stopped')
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

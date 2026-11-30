import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { AgentChats, type AgentRunner, type RunEvent, type RunInput } from './agentChats.js'
import { commandHead, interruptedCommands, interruptedPrompt } from './agentInterrupted.js'

const at = '2026-11-30T10:00:00.000Z'
const user = (text: string): ChatItem => ({ kind: 'user', at, text })
const step = (tool: string, summary: string, sub?: boolean): ChatItem => ({ kind: 'step', at, tool, summary, ...(sub && { sub }) })

describe('끊긴 명령 찾기', () => {
  it('차례 끝에 결과 없이 남은 명령만, 부른 차례대로', () => {
    expect(interruptedCommands([user('올려 줘'), step('Read', 'a.ts'), { kind: 'text', at, text: '봤다' }, step('Bash', 'git push origin HEAD'), step('Bash', 'pnpm test')]))
      .toEqual([{ tool: 'Bash', command: 'git push origin HEAD' }, { tool: 'Bash', command: 'pnpm test' }])
  })

  it('단계 뒤에 글 · 생각 · 차례 끝이 왔으면 결과가 돌아온 것이다', () => {
    expect(interruptedCommands([user('x'), step('Bash', 'ls'), { kind: 'text', at, text: '다음' }])).toEqual([])
    expect(interruptedCommands([user('x'), step('Bash', 'ls'), { kind: 'think', at, text: '음' }])).toEqual([])
    expect(interruptedCommands([user('x'), step('Bash', 'ls'), { kind: 'result', at, ok: true }])).toEqual([])
    expect(interruptedCommands([user('x')])).toEqual([])
  })

  it('읽기 도구는 세지 않고, 앱의 올리기 · 합치기는 센다. 하위 에이전트의 줄은 건너뛴다', () => {
    expect(interruptedCommands([user('x'), step('Bash', 'gh pr merge 12'), step('Agent', '찾기'), step('Grep', 'foo', true), { kind: 'text', at, text: '하위', sub: true }]))
      .toEqual([{ tool: 'Bash', command: 'gh pr merge 12' }])
    expect(interruptedCommands([user('x'), step('app_submit', '고침 올리기'), step('Read', 'b.ts')])).toEqual([{ tool: 'app_submit', command: '고침 올리기' }])
  })

  it('허락한 명령은 돌기 시작했고, 허락받지 못했거나 막은 명령은 돌지 않았다', () => {
    const ask = (answer?: 'allow' | 'deny'): ChatItem => ({ kind: 'ask', at, id: 'k', tool: 'Bash', summary: 'rm -rf build', ...(answer && { answer }) })
    expect(interruptedCommands([user('x'), step('Bash', 'rm -rf build'), ask('allow')])).toEqual([{ tool: 'Bash', command: 'rm -rf build' }])
    expect(interruptedCommands([user('x'), step('Bash', 'rm -rf build'), ask('deny')])).toEqual([])
    expect(interruptedCommands([user('x'), step('Bash', 'ls'), step('Bash', 'git push'), { kind: 'blocked', at, tool: 'Bash', reason: '앱이 올린다' }]))
      .toEqual([{ tool: 'Bash', command: 'ls' }])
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
    write(dir, 'go', { items: [user('PR 올려'), step('Bash', 'git push -u origin HEAD'), step('Bash', 'gh pr create --fill')] })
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

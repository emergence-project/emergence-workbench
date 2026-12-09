// 읽지 못한 명령의 허락 카드는 사용자만 답한다 (12/2 사용자 결정 C2): 격리 밖 대화가 앱이 뜻을 읽지 못한 명령을 내면 묻는 카드가 뜨고,
// 그 카드는 「사용자만 답하는 카드」 장치(크리티컬 까닭)로 중앙의 chat_answer를 거절한다. 다른 카드에 중앙이 답하는 것은 그대로다.
// 판정 함수에 글만 넣어 본다 (명령을 돌리지 않는다: 가짜 실행기는 허락 여부만 글로 적는다)
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import { judge, type AgentRunner, type PolicyCtx, type RunEvent } from './agentChats.js'
import { criticalOf, type Ask } from './agentKid.js'
import { sampleAppWork } from './appWorktree.js'

const UNREAD = 'echo aGkK | base64 -d | sh'
const base = { planOk: true, readable: [] as string[], claimedBy: () => undefined, repo: '/w/wt' }
const appAuto: PolicyCtx = { ...base, rid: '_app', write: 'notes', mode: 'auto', scope: { kind: 'app' } }
const projAuto: PolicyCtx = { ...base, rid: 'p', write: 'notes', mode: 'auto', scope: { kind: 'project' }, repo: '/w/p', sandboxed: () => false }

describe('판정: 읽지 못한 명령의 카드에 사용자만 답하는 까닭을 붙인다', () => {
  it('묻는 모양(열쇠 · 하는 일 · 「늘」 없음)은 그대로이고 크리티컬 까닭만 더한다', () => {
    for (const c of [UNREAD, 'eval "$x"', '$cmd a', 'GIT_PAGER=cat git log']) {
      for (const ctx of [appAuto, projAuto]) {
        const v = judge(ctx, 'Bash', { command: c })
        expect(v, c).toMatchObject({ kind: 'ask', key: `unread:${c}`, does: 'run', once: true, critical: 'outside' })
        if (v.kind !== 'ask') continue
        const card: Ask = { kind: 'ask', at: '', id: 'a', tool: 'Bash', summary: v.summary, does: 'run', once: true, critical: 'outside' }
        expect(criticalOf(card, { rid: ctx.rid })?.ko, c).toBe('읽지 못한 명령')
      }
    }
  })
  it('다른 묻기는 그대로다: 모르는 프로그램은 「늘」이 있는 실행 묻기이고 중앙이 답한다', () => {
    const v = judge(appAuto, 'Bash', { command: 'zzfoo a' })
    expect(v).toMatchObject({ kind: 'ask', key: 'run:zzfoo', does: 'run' })
    expect(v).not.toHaveProperty('critical')
    expect(v).not.toHaveProperty('once')
  })
})

describe('넓힘 (12/2): 다른 갈래의 묻기도 줄을 읽지 못했으면 사용자만', () => {
  const projAsk: PolicyCtx = { ...projAuto, mode: 'edit', auto: () => ({ read: true, run: false, web: false }) }
  const appAsk: PolicyCtx = { ...appAuto, mode: 'ask' }
  it('실행 토글이 꺼진 「실행」 카드 · 앱 고치기 수동의 「명령」 카드도 읽지 못한 명령 카드가 된다', () => {
    for (const c of [UNREAD, 'eval "ls -la"', '$cmd ls']) {
      for (const ctx of [projAsk, appAsk]) expect(judge(ctx, 'Bash', { command: c }), `${ctx.mode} ${c}`).toMatchObject({ kind: 'ask', key: `unread:${c}`, once: true, critical: 'outside' })
    }
  })
  it('읽을 수 있는 줄 · 모르는 프로그램뿐인 줄의 묻기는 그대로다', () => {
    expect(judge(projAsk, 'Bash', { command: 'node a.js' })).not.toHaveProperty('critical')
    expect(judge(appAsk, 'Bash', { command: 'ls -la' })).toMatchObject({ kind: 'ask', key: 'Bash:ls -la' })
  })
  it('줄의 낱말로 더 구체적인 까닭이 있으면 그 이름을 지킨다', () => {
    const card: Ask = { kind: 'ask', at: '', id: 'a', tool: 'Bash', summary: 'eval "git push origin main"', does: 'run', once: true, critical: 'outside' }
    expect(criticalOf(card, { rid: '_app' })?.ko).not.toBe('읽지 못한 명령')
  })
})

describe('중앙의 chat_answer', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  it('읽지 못한 명령 카드는 중앙의 답을 409로 거절하고 사용자의 답은 받는다. 다른 카드에는 중앙이 전처럼 답한다', async () => {
    const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's' }
      const cmd = input.prompt.includes('[unread]') ? UNREAD : input.prompt.includes('[prog]') ? 'zzfoo a' : ''
      if (cmd) {
        const d = await input.canUseTool('Bash', { command: cmd })
        yield { type: 'text', text: d.allow ? 'ran' : 'declined' }
      } else yield { type: 'text', text: '받음' }
      yield { type: 'result', ok: true }
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-unread-chats-'))
    dirs.push(dir)
    const chats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), settings: () => DEFAULT_AGENT_SETTINGS })
    chats.wakeMs = 60_000
    chats.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const status = (f: () => unknown) => { try { f(); return 200 } catch (e) { return (e as { status?: number }).status ?? -1 } }

    const kid = await chats.openKid({ role: 'app', title: '읽지 못함', task: '[unread]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const ask = chats.centralState().kids.find((k) => k.id === kid.id)!.ask!
    expect(ask.critical).toBe('읽지 못한 명령')
    expect(chats.get(kid.id).items.find((i) => i.kind === 'ask')).toMatchObject({ does: 'run', once: true, critical: 'outside' })
    expect(status(() => chats.answerKid({ id: kid.id, ask: ask.id, answer: 'allow' }))).toBe(409)
    expect(chats.get(kid.id).state).toBe('waiting')
    // 읽지 못한 명령은 무거운 카드다 (12/9 할 일 31 재검토): 명령 전문을 담은 문장을 쳐야 허락된다
    expect(status(() => chats.answer(kid.id, ask.id, 'allow'))).toBe(400)
    chats.answer(kid.id, ask.id, 'allow', { typed: '사용자는 echo aGkK | base64 -d | sh 실행을 허용합니다' })
    await vi.waitFor(() => expect(chats.get(kid.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' })))
    expect(chats.get(kid.id).items.find((i) => i.kind === 'ask')).not.toHaveProperty('by')

    const other = await chats.openKid({ role: 'app', title: '모르는 프로그램', task: '[prog]' })
    await vi.waitFor(() => expect(chats.get(other.id).state).toBe('waiting'))
    const ask2 = chats.centralState().kids.find((k) => k.id === other.id)!.ask!
    expect(ask2).not.toHaveProperty('critical')
    expect(status(() => chats.answerKid({ id: other.id, ask: ask2.id, answer: 'allow' }))).toBe(200)
    await vi.waitFor(() => expect(chats.get(other.id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' })))
    expect(chats.get(other.id).items.find((i) => i.kind === 'ask')).toMatchObject({ by: 'central' })
    chats.stopAll()
  })
})

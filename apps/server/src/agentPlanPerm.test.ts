// 계획 카드에서 고른 권한은 메뉴에서 고른 것과 같다: 그 대화의 옛 자동 허용 토글을 고른 권한의 기본값으로 맞춘다 (12/27 피드백 「계획 카드」)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { autoOf } from '@rw/core'
import { AgentChats, type AgentRunner } from './agentChats.js'

type Picked = 'ask' | 'edit' | 'auto'
/** 토글을 직접 바꾼 「계획 먼저」 대화 (웹 보기만 더 켬) */
const TOGGLED = { read: true, run: false, web: true }
/** 실행까지 켜 둔 것: 좁은 권한을 고르면 명령을 다시 묻는지 본다 */
const WIDE = { read: true, run: true, web: true }
const PRESET = {
  ask: { read: false, run: false, web: false },
  edit: { read: true, run: false, web: false },
  auto: { read: true, run: true, web: true },
}

/** 계획을 내고, 승인되거나 다시 켠 앱이 이어 주면 명령 하나를 돌리는 에이전트 */
const runner: AgentRunner = async function* (input) {
  yield { type: 'session', id: 's' }
  const go = input.prompt.includes('restarted') || (await input.canUseTool('ExitPlanMode', { plan: '1. 고치기' })).allow
  if (input.signal.aborted) return
  if (go) yield { type: 'text', text: (await input.canUseTool('Bash', { command: 'python run.py' })).allow ? 'ran' : 'declined' }
  yield { type: 'result', ok: true }
}
const open = (dir: string) => new AgentChats({ dir, runner, limit: 1, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
const asksOf = (chats: AgentChats, id: string) => chats.get(id).items.flatMap((i) => (i.kind === 'ask' ? [i] : []))

/** 계획 카드를 띄운 대화. restart면 카드를 띄운 채 앱을 다시 켠 것 */
async function planned(restart: boolean, auto = TOGGLED) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-plan-perm-'))
  let chats = open(dir)
  const { id } = chats.create({ rid: 'p', text: '해 줘', mode: 'plan', write: 'notes', auto })
  await vi.waitFor(() => expect(chats.get(id).state).toBe('waiting'))
  expect(autoOf(chats.get(id))).toEqual(auto)
  if (restart) {
    chats.stopAll()
    await vi.waitFor(() => expect(chats.get(id).state).not.toBe('waiting'))
    await new Promise((ok) => setTimeout(ok, 50))
    chats = open(dir)
  }
  return { chats, id, card: asksOf(chats, id)[0]!.id }
}

for (const restart of [false, true]) {
  const when = restart ? '다시 켠 뒤 남은 계획 카드' : '계획 카드'

  it(`${when}: 「자동」으로 승인하면 옛 토글이 지워져 다음 명령을 묻지 않는다`, async () => {
    const { chats, id, card } = await planned(restart)
    chats.answer(id, card, 'allow', { mode: 'auto' })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    expect(asksOf(chats, id)).toHaveLength(1) // 계획 카드뿐
    expect(chats.get(id).items).toContainEqual(expect.objectContaining({ kind: 'text', text: 'ran' }))
    expect(chats.get(id)).toMatchObject({ mode: 'auto', modeBy: 'pick' })
    expect(autoOf(chats.get(id))).toEqual(PRESET.auto)
    chats.stopAll()
  })

  it.each<Picked>(['edit', 'ask'])(`${when}: 「%s」로 승인하면 그 권한의 기본값이 되고, 실행을 켜 두었어도 명령은 묻는다`, async (mode) => {
    const { chats, id, card } = await planned(restart, WIDE)
    chats.answer(id, card, 'allow', { mode })
    await vi.waitFor(() => expect(asksOf(chats, id)).toHaveLength(2))
    expect(autoOf(chats.get(id))).toEqual(PRESET[mode])
    chats.answer(id, asksOf(chats, id)[1]!.id, 'deny')
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    chats.stopAll()
  })

  it(`${when}: 거절하면 토글을 그대로 둔다`, async () => {
    const { chats, id, card } = await planned(restart)
    chats.answer(id, card, 'deny', { note: '다시' })
    expect(chats.get(id).mode).toBe('plan')
    expect(autoOf(chats.get(id))).toEqual(TOGGLED)
    chats.stopAll()
  })
}

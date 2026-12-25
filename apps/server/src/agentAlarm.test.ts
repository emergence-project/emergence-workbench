// 확인 예약 (12/23 피드백 「백그라운드 작업」): 예약한 시각에 앱이 대화를 깨운다
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { AlarmBody } from '@rw/core/contract/agentAlarm'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ALARM_FAILS, ALARM_ROW, AlarmChats, clockOf } from './agentAlarm.js'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import type { SendBody } from './agentChatsBase.js'

const MIN = 60_000

describe('확인 예약', () => {
  const dirs: string[] = [], made: CentralChats[] = [], seen: RunInput[] = []
  let release: (() => void) | undefined
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('[hold]')) await new Promise<void>((r) => { release = r; input.signal.addEventListener('abort', () => r()) })
    yield { type: 'text', text: '끝' }
    yield { type: 'result', ok: true }
  }
  const make = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-alarm-'))) => {
    if (!dirs.includes(dir)) dirs.push(dir)
    const chats: CentralChats = new CentralChats({ dir, runner: fake, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.wakeMs = 5; chats.talkMs = 5
    made.push(chats)
    return { chats, dir }
  }
  const idle = (chats: CentralChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const open = async (chats: CentralChats, text = '계산') => { const c = chats.create({ rid: 'chiral', text, title: text }); if (!text.includes('[')) await idle(chats, c.id); return c.id }
  const say = (chats: CentralChats, id: string, text: string) => chats.send(id, { text, typed: true } as SendBody)
  const wakes = () => seen.filter((s) => s.prompt.startsWith('[Automatic message from the app'))
  const row = (chats: CentralChats, id: string) => chats.get(id).jobs?.find((j) => j.id.startsWith('alarm-'))
  const later = (min: number) => Date.now() + min * MIN + 1000
  afterEach(() => { release?.(); for (const c of made.splice(0)) c.stopAll(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; release = undefined })

  it('예약한 시각 전에는 깨우지 않고, 지나면 한 번 깨워 확인할 것을 준다', async () => {
    const { chats } = make(), id = await open(chats)
    const set = chats.setAlarm(id, { minutes: 90, check: 'r15.log의 끝을 본다' })
    expect(Date.parse(set.at) - Date.now()).toBeGreaterThan(89 * MIN)
    expect(row(chats, id)).toMatchObject({ state: 'running', stoppable: true, title: `확인 예약 · ${clockOf(new Date(set.at))}`, summary: 'r15.log의 끝을 본다' })
    chats.ringAlarms(later(80))
    expect(wakes()).toHaveLength(0)
    chats.ringAlarms(later(90))
    await vi.waitFor(() => expect(wakes()).toHaveLength(1))
    expect(wakes()[0]!.prompt).toContain('r15.log의 끝을 본다')
    await idle(chats, id)
    // 사용자의 말이 아니라 자동 알림으로 보인다
    const last = chats.get(id).items.filter((x): x is Extract<ChatItem, { kind: 'user' }> => x.kind === 'user').at(-1)!
    expect(last.auto).toBe(true)
    expect(last.point).toBeUndefined()
    expect(row(chats, id)!.state).toBe('done')
    chats.ringAlarms(later(500))
    expect(wakes()).toHaveLength(1)
  })

  it('새로 예약하면 앞의 것을 바꾸고, 줄의 ×와 보관은 예약을 지운다', async () => {
    const { chats } = make(), id = await open(chats)
    expect(chats.setAlarm(id, { minutes: 10, check: '가' }).replaced).toBe(false)
    expect(chats.setAlarm(id, { minutes: 60, check: '나' }).replaced).toBe(true)
    expect(chats.get(id).jobs).toHaveLength(1)
    chats.ringAlarms(later(10))
    expect(wakes()).toHaveLength(0)
    await chats.stopJob(id, row(chats, id)!.id)
    expect(row(chats, id)!.state).toBe('stopped')
    chats.setAlarm(id, { minutes: 5, check: '다' })
    chats.archive(id, true)
    chats.ringAlarms(later(100))
    expect(wakes()).toHaveLength(0)
    expect(chats.get(id).archived).toBe(true)
  })

  it('일하는 중이면 깨우지 않고 예약을 두었다가 쉬면 깨운다', async () => {
    const { chats } = make(), id = await open(chats, '[hold]')
    await vi.waitFor(() => expect(release).toBeTruthy())
    chats.setAlarm(id, { minutes: 5, check: '본다' })
    chats.ringAlarms(later(5))
    expect(row(chats, id)!.state).toBe('running')
    release!()
    await idle(chats, id)
    chats.ringAlarms(later(5))
    await vi.waitFor(() => expect(wakes()).toHaveLength(1))
  })

  it('사용자가 멈춘 대화는 깨우지 않는다', async () => {
    const { chats } = make(), id = await open(chats, '[hold]')
    await vi.waitFor(() => expect(release).toBeTruthy())
    chats.setAlarm(id, { minutes: 5, check: '본다' })
    chats.stop(id, 'user')
    await vi.waitFor(() => expect(chats.get(id).state).toBe('stopped'))
    chats.ringAlarms(later(5))
    expect(wakes()).toHaveLength(0)
    expect(row(chats, id)!.state).toBe('running')
  })

  it('앱이 다시 켜져도 예약이 남고, 꺼진 사이 지난 예약은 켜진 뒤 깨운다', async () => {
    const { chats, dir } = make(), id = await open(chats)
    chats.setAlarm(id, { minutes: 30, check: '결과 파일' })
    chats.stopAll()
    const file = path.join(dir, `${id}.json`), saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    saved.jobs[0].alarm.at = new Date(Date.now() - MIN).toISOString()
    fs.writeFileSync(file, JSON.stringify(saved))
    const again = make(dir).chats
    expect(row(again, id)!.state).toBe('running')
    again.resumeRestarted()
    await vi.waitFor(() => expect(wakes()).toHaveLength(1))
  })

  it('다른 대화의 알림이 모여 있어도 깨우는 글이 사용자의 말로 가지 않는다', async () => {
    const { chats } = make(), id = await open(chats), other = await open(chats, '다른 일')
    chats.message(other, { kind: 'tell', to: id, text: '알림 하나' })
    chats.setAlarm(id, { minutes: 5, check: '본다' })
    chats.ringAlarms(later(5))
    await vi.waitFor(() => expect(wakes()).toHaveLength(1))
    expect(wakes()[0]!.prompt).not.toContain('[The user writes:]')
  })

  it(`사용자의 말 없이 ${ALARM_ROW}번 깨우면 더 예약하지 않고, 사용자가 말하면 다시 된다`, async () => {
    const { chats } = make(), id = await open(chats)
    for (let i = 1; i <= ALARM_ROW; i++) {
      chats.setAlarm(id, { minutes: 5, check: '본다' })
      chats.ringAlarms(later(5))
      await vi.waitFor(() => expect(wakes()).toHaveLength(i))
      await idle(chats, id)
    }
    expect(() => chats.setAlarm(id, { minutes: 5, check: '본다' })).toThrow(String(ALARM_ROW))
    say(chats, id, '계속해')
    await idle(chats, id)
    expect(chats.setAlarm(id, { minutes: 5, check: '본다' }).at).toBeTruthy()
  })

  it(`깨우는 글을 보내지 못하면 줄에 까닭을 적고, ${ALARM_FAILS}번 못 보내면 예약을 실패로 닫아 더 보내지 않는다`, async () => {
    const { chats, dir } = make(), id = await open(chats)
    chats.setAlarm(id, { minutes: 5, check: '본다' })
    // the send below AlarmChats (what ringAlarms calls) fails, as when the conversation cannot be opened now
    const send = vi.spyOn(Object.getPrototypeOf(AlarmChats.prototype) as { send(...a: unknown[]): unknown }, 'send').mockImplementation(() => { throw new Error('지금 열 수 없는 대화') })
    try {
      for (let i = 1; i < ALARM_FAILS; i++) {
        chats.ringAlarms(later(5))
        expect(row(chats, id)).toMatchObject({ state: 'running', stoppable: true, summary: `대화를 깨우지 못해 다시 시도함 (${i}/${ALARM_FAILS}): 지금 열 수 없는 대화` })
      }
      expect(send).toHaveBeenCalledTimes(ALARM_FAILS - 1)
      chats.ringAlarms(later(5))
      expect(row(chats, id)).toMatchObject({ state: 'failed', summary: `대화를 깨우지 못해 예약을 닫음 (${ALARM_FAILS}번 시도): 지금 열 수 없는 대화` })
      expect(row(chats, id)!.ended).toBeTruthy()
      // closed: no further tries, and the reason is in the conversation file
      chats.ringAlarms(later(500))
      expect(send).toHaveBeenCalledTimes(ALARM_FAILS)
      expect(JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')).jobs[0]).toMatchObject({ state: 'failed', alarm: { fails: ALARM_FAILS, row: 0 } })
    } finally { send.mockRestore() }
    expect(wakes()).toHaveLength(0)
    // a new reservation starts clean, and one failed try does not stop the next one from waking
    chats.setAlarm(id, { minutes: 5, check: '다시 본다' })
    send.mockRestore()
    const once = vi.spyOn(Object.getPrototypeOf(AlarmChats.prototype) as { send(...a: unknown[]): unknown }, 'send').mockImplementationOnce(() => { throw new Error('잠깐 안 됨') })
    try {
      chats.ringAlarms(later(5))
      expect(row(chats, id)).toMatchObject({ state: 'running', summary: `대화를 깨우지 못해 다시 시도함 (1/${ALARM_FAILS}): 잠깐 안 됨` })
      chats.ringAlarms(later(5))
      await vi.waitFor(() => expect(wakes()).toHaveLength(1))
      expect(wakes()[0]!.prompt).toContain('다시 본다')
      // the row that woke the conversation shows the check again, not the failed try
      expect(row(chats, id)).toMatchObject({ state: 'done', summary: '다시 본다' })
    } finally { once.mockRestore() }
  })

  it('시간은 5분에서 7일까지만 받는다', () => {
    const ok = (minutes: number) => AlarmBody.safeParse({ minutes, check: '본다' }).success
    expect([4, 5, 7 * 24 * 60, 7 * 24 * 60 + 1].map(ok)).toEqual([false, true, true, false])
  })
})

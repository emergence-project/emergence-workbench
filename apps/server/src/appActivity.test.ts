// 앱 이력의 활동 (12/27): 바뀐 설정 · 가리기 · 보관 · 켠 버전 · 읽을 때 더하는 PR과 대화 · API
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ChatRow } from '@rw/core/contract/agentChats'
import { ActivityReply } from '@rw/core/contract/appHistory'
import { buildApp } from './app.js'
import { AppActivity, noteSettings, setAppActivity } from './appActivity.js'
import { readActivity } from './appActivityRead.js'
import { settingChanges, settingText } from './settingsDiff.js'
import { asUser, fastPassword } from './testPassword.js'

let tmp = ''
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-act-')) })
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
let n = 0
const fresh = (app?: string, now?: () => Date) => new AppActivity(path.join(tmp, `c${n++}`), app, now)
const texts = (a: unknown, b: unknown) => settingChanges(a, b).map(settingText)

describe('바뀐 설정', () => {
  it('뜻이 정해진 값은 앞과 뒤를 적는다', () => {
    expect(texts({ sync: { pull: { mode: 'auto', every: 300 } }, ui: { theme: 'system' } }, { sync: { pull: { mode: 'manual', every: 300 } }, ui: { theme: 'dark' } })).toEqual(['받는 간격: 5분 → 수동', '테마: system → dark'])
    expect(texts({ sync: {} }, { sync: { pull: { mode: 'auto', every: 600 } }, multiDevice: true })).toEqual(['받는 간격: 기본값 → 10분', '여러 기기로 쓰기: 기본값 → 켬'])
    expect(texts({ agents: { screenEvery: 6, sleepFrom: '00:00' } }, { agents: { screenEvery: 0, sleepFrom: '02:00' } })).toEqual(['제안 검수 반복주기: 6시간 → 끔', '수면시간 시작: 00:00 → 02:00'])
  })
  it('이름 · 이메일 · 경로 · 주소 · 계정이 든 칸은 「바뀜」만 적는다', () => {
    const secret = { gitIdentity: { name: 'Kim', email: 'kim@example.org' }, library: '/Users/kim/lib', personalRepo: 'https://github.com/kim/x', people: [{ name: 'Kim' }], agents: { per: { claude: { account: 'kim-work' } } }, somethingNew: 'kim-secret-value' }
    const out = settingChanges({}, secret)
    expect(JSON.stringify(out)).not.toMatch(/kim/i)
    expect(out.map(settingText)).toContain('커밋 이름: 바뀜')
  })
  it('바뀌지 않았거나 앱의 표식이면 적지 않고, 한꺼번에 많이 바뀌면 묶음마다 한 줄이다', () => {
    expect(settingChanges({ ui: { theme: 'dark' }, meAt: 'a' }, { ui: { theme: 'dark' }, meAt: 'b', firstRun: 'x' })).toEqual([])
    const many = Object.fromEntries('abcdefgh'.split('').map((k) => [k, 1]))
    expect(settingChanges({ ui: {} }, { ui: many })).toEqual([{ key: 'ui' }])
  })
})

describe('적기', () => {
  it('90일이 지난 줄은 읽지 않고, 다시 켠 뒤 처음 쓸 때 뺀다', () => {
    const dir = path.join(tmp, 'old')
    new AppActivity(dir, 'v1', () => new Date('2026-09-01T00:00:00Z')).did({ what: 'tidy', n: 1 })
    const h = new AppActivity(dir, 'v1', () => new Date('2026-12-27T00:00:00Z'))
    expect(h.acts()).toEqual([])
    h.did({ what: 'tidy', n: 2 })
    expect(fs.readFileSync(h.file, 'utf8').trim().split('\n')).toHaveLength(1)
  })
  it('앞과 다른 버전으로 켜면 새 버전이라고 적는다', () => {
    const dir = path.join(tmp, 'ver')
    for (const v of ['aaaaaaa1', 'aaaaaaa1', 'bbbbbbb2']) new AppActivity(dir, v).started()
    expect(new AppActivity(dir).acts().map((a) => a.kind === 'app' && a.what === 'start' && !!a.fresh)).toEqual([false, false, true])
  })
  it('값 없는 같은 칸을 잇달아 고치면 10분에 한 줄이고, 쓰지 못해도 던지지 않는다', () => {
    let at = Date.parse('2026-12-27T00:00:00Z')
    const h = fresh('v', () => new Date(at))
    for (let i = 0; i < 5; i++) { h.setting({ key: 'ui.layouts' }); at += 60_000 }
    at += 10 * 60_000
    h.setting({ key: 'ui.layouts' })
    expect(h.acts()).toHaveLength(2)
    const file = path.join(tmp, 'not-a-folder')
    fs.writeFileSync(file, '')
    const bad = new AppActivity(file)
    expect(() => { bad.setting({ key: 'ui' }); bad.started() }).not.toThrow()
  })
})

describe('읽기', () => {
  it('PR과 앱이 연 대화를 읽을 때 더하고, 종류와 찾는 말로 거른다', async () => {
    const root = path.join(tmp, 'repo')
    fs.mkdirSync(root)
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.org', ...a], { cwd: root })
    git('init', '-q')
    git('remote', 'add', 'origin', 'https://github.com/example/example.git')
    git('commit', '-q', '--allow-empty', '-m', '목록을 고침 (#7)')
    git('commit', '-q', '--allow-empty', '-m', 'no pull request')
    git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    const h = fresh('v1'), created = new Date().toISOString()
    h.did({ what: 'tidy', n: 3 })
    const chat = (o: Partial<ChatRow>) => ({ id: 'c', title: '제목', created, ...o }) as ChatRow
    const from = { root, chats: [chat({ id: 'c-fb', feedback: 'k' }), chat({ id: 'c-mine' }), chat({ id: 'c-other', feedback: 'k', machine: '다른 맥' })] }
    const all = await readActivity(h, from, 'mac', {})
    expect(all.rows.map((r) => r.kind).sort()).toEqual(['app', 'git', 'run'])
    expect((await readActivity(h, from, 'mac', { kind: 'git' })).rows).toMatchObject([{ text: '목록을 고침', pr: 7, url: 'https://github.com/example/example/pull/7' }])
    expect((await readActivity(h, from, 'mac', { kind: 'run' })).rows).toMatchObject([{ chat: 'c-fb', text: '피드백 대화를 엶: 제목' }])
    expect((await readActivity(h, from, 'mac', { q: '작업 폴더' })).rows).toHaveLength(1)
    // 대화의 제목은 파일에 남지 않는다
    expect(fs.readFileSync(h.file, 'utf8')).not.toContain('제목')
  })
  it('에이전트가 받는 글은 10줄까지다', async () => {
    const h = fresh('v1')
    for (let i = 0; i < 14; i++) h.did({ what: 'tidy', n: i + 1 })
    const r = await readActivity(h, {}, 'mac', {})
    expect([r.total, r.rows.length, r.text.split('\n').length]).toEqual([14, 14, 12])
    expect(r.text).toContain('외 4개')
  })
})

describe('앱', () => {
  it('화면 설정과 AI 키를 바꾸면 적고, 키는 「바뀜」만 남는다', async () => {
    const dir = path.join(tmp, 'app'), key = `sk-ant-${'a1'.repeat(20)}`
    fs.mkdirSync(dir)
    const app = buildApp({ configDir: dir, appPassword: fastPassword(dir) })
    const user = await asUser(app)
    try {
      await app.inject({ method: 'PUT', url: '/api/settings', headers: { 'x-rw-screen': '1' }, payload: { ui: { theme: 'dark' } } })
      const put = await user({ method: 'PUT', url: '/api/settings/ai-key', payload: { provider: 'claude', key } })
      expect(put.statusCode).toBe(200)
      const r = await app.inject({ url: '/api/app-history/activity?kind=setting' })
      expect(ActivityReply.parse(r.json()).rows.map((x) => x.text)).toEqual(['AI 키: 바뀜', '테마: system → dark'])
      expect(fs.readFileSync(path.join(dir, 'history/activity.jsonl'), 'utf8')).not.toContain('sk-ant')
    } finally { await app.close() }
  })
  it('견주다 던져도 설정 저장을 막지 않는다', () => {
    const h = fresh()
    h.setting = () => { throw new Error('x') }
    setAppActivity(h)
    expect(() => noteSettings({}, { multiDevice: true })).not.toThrow()
  })
})

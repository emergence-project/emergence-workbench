import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'

// 설정 › 동기화 (10/19 결정): 수동 | 자동과 간격을 config.yaml sync:에 두고 바로 적용한다
const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-sync-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

describe('동기화 설정', () => {
  it('처음에는 앱을 켤 때 정한 값, 바꾸면 그 칸만 저장하고 범위 밖 값은 무시한다', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'a'), researchAutoPullMs: 600_000, recordsAutoPublishMs: 30_000 })
    const get = async () => (await app.inject({ method: 'GET', url: '/api/settings/sync' })).json()
    expect(await get()).toMatchObject({ publish: { mode: 'auto', every: 30 }, pull: { mode: 'auto', every: 600 }, available: { publish: true, pull: true, update: false } })
    const put = (payload: Record<string, unknown>) => app.inject({ method: 'PUT', url: '/api/settings/sync', payload })
    expect((await put({ pull: { every: 900 } })).json().pull).toEqual({ mode: 'auto', every: 900 })
    expect((await put({ publish: { mode: 'manual' } })).json().publish).toEqual({ mode: 'manual', every: 30 })
    expect((await put({ pull: { every: 5 } })).json().pull).toEqual({ mode: 'auto', every: 900 })
    expect((await app.inject({ method: 'GET', url: '/api/researches/x/records/publish' })).statusCode).toBeGreaterThanOrEqual(200)
    const saved = fs.readFileSync(path.join(tmp, 'a', 'config.yaml'), 'utf8')
    expect(saved).toMatch(/sync:/)
    expect(saved).toMatch(/every: 900/)
    await app.close()
  })

  it('일하는 중에 다시 켜는 간격: 처음에는 45분, 고를 수 있는 값만 받고 다른 칸을 바꿔도 남는다 (명세 162)', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'r') })
    const get = async () => (await app.inject({ method: 'GET', url: '/api/settings/sync' })).json().restart
    const put = (payload: Record<string, unknown>) => app.inject({ method: 'PUT', url: '/api/settings/sync', payload })
    expect(await get()).toBe(2700)
    for (const v of [0, 1800, 10800, 'idle']) expect((await put({ restart: v })).json().restart).toBe(v)
    for (const v of [5, 'never', null]) expect((await put({ restart: v })).json().restart).toBe('idle')
    await put({ pull: { every: 900 } })
    expect(await get()).toBe('idle')
    await app.close()
  })

  it('저장한 값은 다시 켜도 남는다', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'a'), researchAutoPullMs: 600_000 })
    expect((await app.inject({ method: 'GET', url: '/api/settings/sync' })).json().pull).toEqual({ mode: 'auto', every: 900 })
    await app.close()
  })

  // 12/2 공개 배포 「알림만」: 앱 업데이트 칸을 저장하지 않았으면 새 설치(firstRun)는 수동, 옛 설치는 자동. 읽기만으로 파일을 바꾸지 않는다
  describe('앱 업데이트의 처음 값', () => {
    const repo = { root: path.join(tmp, 'no-app'), running: 'abc', steps: { install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => true } }
    const open = (name: string, config: string | null) => {
      const configDir = path.join(tmp, name)
      fs.mkdirSync(configDir, { recursive: true })
      if (config !== null) fs.writeFileSync(path.join(configDir, 'config.yaml'), config)
      return { configDir, app: buildApp({ configDir, appRepo: repo, appAutoUpdate: { everyMs: 3_600_000, idleMs: 300_000 } }) }
    }
    const update = async (app: ReturnType<typeof buildApp>) => (await app.inject({ method: 'GET', url: '/api/settings/sync' })).json().update

    it('새 설치는 수동(알림만)이고 설정 파일은 그대로다', async () => {
      const { configDir, app } = open('fresh', 'firstRun: 2026-12-03T00:00:00.000Z\n')
      expect(await update(app)).toEqual({ mode: 'manual', every: 3600 })
      expect(fs.readFileSync(path.join(configDir, 'config.yaml'), 'utf8')).toBe('firstRun: 2026-12-03T00:00:00.000Z\n')
      await app.close()
    })

    it('옛 설치(firstRun 없음)는 자동 그대로', async () => {
      const { app } = open('old', null)
      expect(await update(app)).toEqual({ mode: 'auto', every: 3600 })
      await app.close()
    })

    it('저장한 값이 늘 이긴다', async () => {
      const { app } = open('fresh-saved', 'firstRun: 2026-12-03T00:00:00.000Z\nsync:\n  update:\n    mode: auto\n    every: 600\n')
      expect(await update(app)).toEqual({ mode: 'auto', every: 600 })
      await app.close()
      const old = open('old-saved', 'sync:\n  update:\n    mode: manual\n    every: 600\n')
      expect(await update(old.app)).toEqual({ mode: 'manual', every: 600 })
      await old.app.close()
    })

    it('새 설치에서 스위치를 켜면 그때 자동으로 저장한다', async () => {
      const { configDir, app } = open('fresh-on', 'firstRun: 2026-12-03T00:00:00.000Z\n')
      const r = await app.inject({ method: 'PUT', url: '/api/settings/sync', payload: { update: { mode: 'auto' } } })
      expect(r.json().update).toEqual({ mode: 'auto', every: 3600 })
      expect(fs.readFileSync(path.join(configDir, 'config.yaml'), 'utf8')).toMatch(/mode: auto/)
      await app.close()
    })
  })
})


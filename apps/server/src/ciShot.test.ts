// feedback_answer의 after가 그림을 받지 못한 까닭 (12/28 피드백): 내려받기 실패와 그림 없음이 같은 글이었다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appWorktrees, THIS_APP } from './appWorktree.js'
import { SHOTS_TIMEOUT } from './ciShot.js'

describe('CI가 찍은 화면 그림 받기', () => {
  let base: string
  beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cishot-')) })
  afterAll(() => fs.rmSync(base, { recursive: true, force: true }))

  /** 가짜 gh: 마지막 실행의 상태와 내려받기가 하는 일 */
  const shot = (name: string, o: { runs?: string; download?: (to: string, timeout?: number) => void }) =>
    appWorktrees(base, base, undefined, THIS_APP, async (_dir, args, timeout) => {
      if (args[1] === 'list') return o.runs ?? '[{"databaseId":5,"status":"completed"}]'
      o.download?.(args[args.indexOf('--dir') + 1]!, timeout)
      return ''
    }).shot(base, 'claude/x', name)
  const png = (to: string) => fs.writeFileSync(path.join(to, 'home.png'), 'PNG')

  it('받으면 그 그림을 주고, 큰 묶음이라 긴 한도로 부른다. 임시 폴더는 남기지 않는다', async () => {
    let limit: number | undefined
    expect(String(await shot('home', { download: (to, timeout) => { limit = timeout; png(to) } }))).toBe('PNG')
    expect(limit).toBe(SHOTS_TIMEOUT)
    expect(fs.readdirSync(base)).toEqual([])
  })

  it('묶음에 그 이름이 없으면 이름을 확인하라고 한다', async () => {
    await expect(shot('hoem', { download: png })).rejects.toThrow(/CI 실행 5의 그림 묶음은 받았지만.*screens\.mjs/)
  })

  it('내려받기가 실패하면 gh의 오류를 싣고, 주소의 서명은 지운다', async () => {
    const fail = (stderr: string) => () => { throw Object.assign(new Error('Command failed: gh'), { stderr }) }
    await expect(shot('home', { download: fail('no valid artifacts found to download\n') })).rejects.toThrow(/내려받지 못했습니다.*gh: no valid artifacts found to download/)
    const e = await shot('home', { download: fail('Get "https://blob.example/a.zip?sig=SECRET&se=1": connection reset') }).catch((x: Error) => x.message)
    expect(e).toContain('connection reset')
    expect(e).not.toContain('SECRET')
    expect(fs.readdirSync(base)).toEqual([])
  })

  it('시간 한도로 끊기면 그렇다고 알린다', async () => {
    await expect(shot('home', { download: () => { throw Object.assign(new Error('Command failed: gh'), { killed: true, stderr: '' }) } })).rejects.toThrow(/300초 안에 끝나지 않아/)
  })

  it('CI가 끝나지 않았거나 없으면 그렇게 알린다', async () => {
    await expect(shot('home', { runs: '[{"databaseId":5,"status":"in_progress"}]' })).rejects.toThrow(/아직 끝나지 않았습니다/)
    await expect(shot('home', { runs: '[]' })).rejects.toThrow(/CI 실행이 없습니다/)
  })
})

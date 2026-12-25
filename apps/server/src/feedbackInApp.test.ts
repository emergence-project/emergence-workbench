// 피드백 항목의 「지금 앱에 들어 있음」(inApp): commit이 커밋 해시면 해시로, "#n"뿐이면 합친 커밋 제목의 「(#n)」으로 본다 (12/13 피드백 14:03 댓글)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fb-inapp-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

describe('피드백 항목이 지금 앱에 들어 있는가', () => {
  it('해시 · PR 번호 · 둘 다 모두 본다', async () => {
    const root = path.join(tmp, 'app')
    fs.mkdirSync(root)
    const g = (...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' }).trim()
    g('init', '--quiet', '-b', 'main')
    g('commit', '--quiet', '--allow-empty', '-m', '첫 업데이트 (#1)')
    const first = g('rev-parse', 'HEAD')
    g('commit', '--quiet', '--allow-empty', '-m', '둘째 (#2)')
    const dir = path.join(tmp, 'feedback')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, '2026-12-13.md'), '# 피드백 2026-12-13\n\n## 10:00 · 수정 · 가\n\n가\n\n## 10:01 · 수정 · 나\n\n나\n\n## 10:02 · 수정 · 다\n\n다\n\n## 10:03 · 수정 · 라\n\n라\n\n## 10:04 · 수정 · 마\n\n마\n\n## 10:05 · 수정 · 바\n\n바\n')
    fs.writeFileSync(path.join(dir, 'status.yaml'), [
      `2026-12-13 10:00 가:\n  state: 반영\n  commit: "${first.slice(0, 7)}"`,
      '2026-12-13 10:01 나:\n  state: 반영\n  commit: "#1"',
      '2026-12-13 10:02 다:\n  state: 반영\n  commit: "#2"',
      '2026-12-13 10:03 라:\n  state: 반영\n  commit: "#1, #2"',
      // commit 없이 처리 첫 줄에만 PR (12/25 피드백 13:44 「일부 반영 9/10인데 체크가 하나도 없어」): 화면이 그 PR을 읽는 자리와 같게
      '2026-12-13 10:04 마:\n  state: 반영\n  note: "수정 완료 (#1)\\n자세한 말"',
      '2026-12-13 10:05 바:\n  state: 반영\n  note: "수정 완료 (#2)"',
    ].join('\n') + '\n')
    const steps = { install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => false }
    const app = buildApp({ configDir: path.join(tmp, 'config'), feedbackDir: dir, appRepo: { root, running: first, steps } })
    const entries: { key: string; inApp?: boolean }[] = (await app.inject({ method: 'GET', url: '/api/feedback/all' })).json().entries
    const of = (k: string) => entries.find((e) => e.key === `2026-12-13 ${k}`)?.inApp
    expect(of('10:00 가')).toBe(true)
    expect(of('10:01 나')).toBe(true)
    expect(of('10:02 다')).toBe(false) // 저장소에는 있지만 도는 앱은 첫 커밋
    expect(of('10:03 라')).toBe(false)
    expect(of('10:04 마')).toBe(true)
    expect(of('10:05 바')).toBe(false)
    await app.close()
  })
})

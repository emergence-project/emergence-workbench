// 저장 공간 (명세 93의 읽기 조각): 만든 파일로 센 값과 맞는지(C1), 노트 · 일지가 들지 않는지(C7), 쓰는 색인을 세지 않는지(C4)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConceptIndex } from './conceptIndex.js'
import { agentCacheDir } from './agentCache.js'
import { StorageMeter, type StoragePlaces } from './storageUse.js'

let tmp: string, configDir: string, wb: string, lib: string, home: string
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-storage-'))
  configDir = path.join(tmp, 'config'); wb = path.join(tmp, 'a/workbench'); lib = path.join(tmp, 'lib'); home = path.join(tmp, 'home')
  vi.stubEnv('RW_AGENT_CACHE_DIR', ''); vi.stubEnv('XDG_CACHE_HOME', '')
})
afterEach(() => { vi.unstubAllEnvs(); fs.rmSync(tmp, { recursive: true, force: true }) })
const put = (file: string, bytes: number) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'x'.repeat(bytes)) }
const places = () => ({ configDir, workbenches: [wb], libraryPath: lib, home })
/** 다 셀 때까지 화면처럼 다시 묻는다 */
const all = async (meter = new StorageMeter(), at: () => StoragePlaces = places) => {
  for (;;) { const rows = await meter.use(at); if (rows.every((r) => r.counted)) return rows }
}
const use = async () => Object.fromEntries((await all()).map((r) => [r.kind, [r.files, r.bytes]]))

describe('빠졌던 묶음 (12/26)', () => {
  it('작업 폴더 · 꾸러미 · 대화 · 계정 · 검증 · 시안을 센다', async () => {
    put(path.join(configDir, 'agent-worktrees/c1/node_modules/a/index.js'), 100); put(path.join(configDir, 'agent-worktrees/c2/x.ts'), 1)
    put(path.join(agentCacheDir({ home }), 'lean/p-1/mathlib-cache/m.olean'), 40)
    put(path.join(configDir, 'agent-chats/b.json'), 50); put(path.join(configDir, 'agent-chats/a.items.json.gz'), 30); put(path.join(configDir, 'agent-chats/a.json'), 4)
    // 긴 대화에서 잘려 따로 저장한 앞줄은 그 대화의 묶음에 (agentChatOlder.ts)
    put(path.join(configDir, 'agent-chats/a.older.jsonl'), 3); put(path.join(configDir, 'agent-chats/b.older.jsonl'), 5)
    put(path.join(configDir, 'claude-accounts/a1/projects/s.jsonl'), 60); put(path.join(configDir, 'codex-accounts/a2/sessions/s.jsonl'), 6)
    put(path.join(configDir, 'verification/library/k/packages/f'), 70); put(path.join(configDir, 'verification/work/w/lake/f'), 7); put(path.join(configDir, 'verification/checks.json'), 1000)
    put(path.join(configDir, 'agent-mockups/c1/m.png'), 80); put(path.join(configDir, 'agent-uploads/c1/0123456789abcdef/a.pdf'), 90)
    expect(await use()).toMatchObject({
      'chat-worktrees': [2, 101], 'agent-packages': [1, 40], 'open-chats': [2, 55], 'archived-chats': [3, 37], accounts: [2, 66], 'verification-work': [2, 77], 'chat-mockups': [1, 80], 'chat-uploads': [1, 90],
    })
  })
  it('서버 기록 파일을 센다', async () => {
    put(path.join(home, 'Library/Logs/research-workspace.log'), 90)
    expect((await use())['server-log']).toEqual([1, 90])
  })
  it('집 폴더를 주지 않으면(예제 모드) 설정 폴더 밖을 세지 않는다', async () => {
    put(path.join(agentCacheDir({ home }), 'x'), 40)
    const rows = await all(new StorageMeter(), () => ({ configDir, workbenches: [wb] }))
    expect(rows.find((r) => r.kind === 'agent-packages')).toMatchObject({ files: 0, bytes: 0 })
  })
  it('계정 폴더는 따로 묶고, 읽을 수 없는 파일도 센다 (파일을 열지 않는다)', async () => {
    const f = path.join(configDir, 'claude-accounts/a1/.credentials.json')
    put(f, 25); fs.chmodSync(f, 0)
    expect((await all()).find((r) => r.kind === 'accounts')).toEqual({ kind: 'accounts', group: 'account', counted: true, files: 1, bytes: 25 })
  })
})

describe('StorageMeter', () => {
  it('다 센 뒤 잠깐은 그 결과를 주고, 지나면 새로 센다', async () => {
    let now = 0
    const meter = new StorageMeter(() => now), of = async () => (await all(meter)).find((r) => r.kind === 'figure-cache')!.files
    put(path.join(configDir, 'figure-cache/a.svg'), 1); expect(await of()).toBe(1)
    put(path.join(configDir, 'figure-cache/b.svg'), 1); expect(await of()).toBe(1)
    now = 60_000; expect(await of()).toBe(2)
  })
})

describe('storageUse', () => {
  it('아무것도 없으면 모두 0', async () => {
    expect(Object.values(await use()).every(([f, b]) => f === 0 && b === 0)).toBe(true)
  })
  it('묶음마다 만든 파일의 수와 크기를 센다', async () => {
    put(path.join(wb, '.build/n1/main.pdf'), 100); put(path.join(wb, '.build/n1/aux/main.log'), 20)
    put(path.join(configDir, 'figure-cache/a.svg'), 5)
    put(path.join(configDir, 'library-build/paper-x/main.pdf'), 7)
    put(path.join(configDir, 'latex-previews/prb/main.pdf'), 9)
    put(path.join(wb, '.trash/old/note.md'), 11)
    put(path.join(wb, 'comments/.migrated/key/c.md'), 13)
    put(path.join(configDir, 'agent-edits/edits-1.json.broken-2026'), 17); put(path.join(configDir, 'agent-edits/edits-1.json'), 1000)
    expect(await use()).toMatchObject({
      'latex-build': [2, 120], 'figure-cache': [1, 5], 'library-build': [1, 7], 'template-previews': [1, 9],
      'note-trash': [1, 11], 'moved-records': [1, 13], 'broken-edits': [1, 17],
    })
  })
  it('보관해 압축한 대화만 세고, 지금 대화는 세지 않는다', async () => {
    put(path.join(configDir, 'agent-chats/a.items.json.gz'), 30); put(path.join(configDir, 'agent-chats/a.json'), 4)
    put(path.join(configDir, 'agent-chats/b.json'), 500)
    expect((await use())['archived-chats']).toEqual([2, 34])
  })
  it('git 밖 작업물의 옛 판만 센다 (지금 판과 git에 오른 작업물은 아니다)', async () => {
    const big = path.join(wb, 'outputs/2026-01-01-big'), small = path.join(wb, 'outputs/2026-01-01-small')
    put(path.join(big, '.gitignore'), 1)
    for (const n of [2, 9, 10]) put(path.join(big, `.versions/${n}/f.bin`), n)
    put(path.join(small, '.versions/1/f.txt'), 50); put(path.join(small, '.versions/2/f.txt'), 50)
    expect((await use())['output-versions']).toEqual([2, 11])
  })
  it('지금 라이브러리의 개념 색인은 빼고 옛 것만 센다', async () => {
    const now = ConceptIndex.fileFor(configDir, lib)
    put(now, 900); put(`${now}-wal`, 900)
    put(path.join(configDir, 'index/concepts-0123456789ab.sqlite'), 40); put(path.join(configDir, 'index/concepts-0123456789ab.sqlite-wal'), 2)
    expect((await use())['old-index']).toEqual([2, 42])
  })
  it('노트 · 원고 · 일지 · 기록 · 맡긴 일은 어느 묶음에도 없고, 링크는 따라가지 않는다', async () => {
    for (const f of ['notes/n1/note.md', 'manuscript/main.tex', 'log/2026-01-01.md', 'comments/project.md', 'tasks/t.md', 'outputs/o/f.txt']) put(path.join(wb, f), 100)
    fs.mkdirSync(path.join(wb, '.build'), { recursive: true }); fs.symlinkSync(path.join(wb, 'notes'), path.join(wb, '.build/link'))
    expect(Object.values(await use()).reduce((n, [f]) => n + f!, 0)).toBe(0)
  })
})

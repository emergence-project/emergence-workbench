// 저장 공간 (명세 93의 읽기 조각): 만든 파일로 센 값과 맞는지(C1), 노트 · 일지가 들지 않는지(C7), 쓰는 색인을 세지 않는지(C4)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ConceptIndex } from './conceptIndex.js'
import { storageUse } from './storageUse.js'

let tmp: string, configDir: string, wb: string, lib: string
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-storage-'))
  configDir = path.join(tmp, 'config'); wb = path.join(tmp, 'a/workbench'); lib = path.join(tmp, 'lib')
})
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))
const put = (file: string, bytes: number) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'x'.repeat(bytes)) }
const use = async () => Object.fromEntries((await storageUse({ configDir, workbenches: [wb], libraryPath: lib })).map((r) => [r.kind, [r.files, r.bytes]]))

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

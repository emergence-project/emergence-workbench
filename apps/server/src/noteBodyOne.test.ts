// noteBody reads one note's folder, not every note (noteList.ts), and returns exactly what the whole fresh list would
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { listNotes, noteBodies, noteBody } from './noteList.js'
import { app, R, repo, useSampleApp } from './testkit.js'
import { Workbench } from './workbench.js'

useSampleApp()

const RID = R.split('/').pop()!
const N = 30
let wb: Workbench
let files: string[] = []
const abs = (file: string) => path.join(repo, file)
const body = (doc: string) => app.inject({ method: 'GET', url: `/api/researches/${RID}/docs/body?doc=${encodeURIComponent(doc)}` })
const put = (doc: string, text: string, baseHash: string) => app.inject({ method: 'PUT', url: `/api/researches/${RID}/docs/body`, payload: { doc, body: text, baseHash } })
/** Note files (body · note.yaml) read from disk while run() works, as repository paths */
async function noteReads(run: () => unknown): Promise<string[]> {
  const reads = vi.spyOn(fs, 'readFileSync')
  try {
    await run()
    return [...new Set(reads.mock.calls.map(([f]) => path.relative(repo, String(f))).filter((f) => /^workbench\/(notes|calc|topics)\/[^/]+\/(.+\/)?(note\.md|main\.tex|note\.yaml)$/.test(f)))]
  } finally { reads.mockRestore() }
}

beforeAll(async () => {
  wb = new Workbench(path.join(repo, 'workbench'))
  for (let i = 0; i < N; i++) expect((await app.inject({ method: 'POST', url: `${R}/notes`, payload: { kind: i % 5 ? 'note' : 'calc', name: `One ${i}` } })).statusCode).toBe(200)
  files = listNotes(wb, true).filter((n) => n.title.startsWith('One ')).map((n) => n.file)
  expect(files).toHaveLength(N)
})

describe('노트 하나 읽기', () => {
  it('노트마다 전체를 새로 읽어 고른 것과 같은 줄 · 본문을 준다', () => {
    const all = noteBodies(wb, true)
    expect(all.length).toBeGreaterThanOrEqual(N)
    for (const want of all) expect(noteBody(wb, want.row.file)).toEqual(want)
  })

  it('노트 문서를 읽고 저장할 때 다른 노트의 본문 · note.yaml을 읽지 않는다', async () => {
    const doc = files[7]!, own = [doc, path.posix.join(path.posix.dirname(doc), 'note.yaml')]
    let got!: Awaited<ReturnType<typeof body>>
    const onRead = await noteReads(async () => { got = await body(doc) })
    expect(got.statusCode).toBe(200)
    expect(onRead.filter((f) => !own.includes(f))).toEqual([])
    expect(onRead).toContain(doc)
    const onSave = await noteReads(async () => { expect((await put(doc, `${got.json().body}\n한 줄 더.\n`, got.json().hash)).statusCode).toBe(200) })
    expect(onSave.filter((f) => !own.includes(f))).toEqual([])
    expect(fs.readFileSync(abs(doc), 'utf8')).toContain('한 줄 더.')
  })

  it('방금 바뀐 것을 늘 디스크에서 본다: 잠금 423 · 다른 곳에서 고친 본문 409 · 고친 이름', async () => {
    const doc = files[3]!, yaml = path.join(path.dirname(abs(doc)), 'note.yaml')
    listNotes(wb) // the list cache is warm and at most 1 second old from here on
    const d0 = (await body(doc)).json()
    fs.appendFileSync(abs(doc), '\n밖에서 더한 줄\n')
    const stale = await put(doc, 'x', d0.hash)
    expect(stale.statusCode).toBe(409)
    fs.writeFileSync(yaml, `${fs.readFileSync(yaml, 'utf8').replace(/^name:.*\n/m, '')}locked: true\nname: 밖에서 고친 이름\n`)
    const d1 = (await body(doc)).json()
    expect(d1).toMatchObject({ locked: true, title: '밖에서 고친 이름' })
    expect(d1.body).toContain('밖에서 더한 줄')
    expect((await put(doc, 'x', d1.hash)).statusCode).toBe(423)
    expect(fs.readFileSync(abs(doc), 'utf8')).toContain('밖에서 더한 줄')
  })

  it('막 만든 노트를 바로 열고, 주제 폴더로 옮긴 노트는 옛 경로로도 찾고, 없는 노트는 404', async () => {
    listNotes(wb)
    const made = await app.inject({ method: 'POST', url: `${R}/notes`, payload: { kind: 'note', name: 'One fresh' } })
    expect(made.statusCode).toBe(200)
    const fresh = listNotes(wb, true).find((n) => n.title === 'One fresh')!.file
    expect(noteBody(wb, fresh).row.title).toBe('One fresh')
    // moved by hand into a topic folder: the old path still finds it (the whole-list path)
    const old = files[11]!, folder = path.basename(path.dirname(old))
    expect(old.startsWith('workbench/notes/')).toBe(true)
    fs.mkdirSync(path.join(wb.topicsDir, 'moved-topic'), { recursive: true })
    fs.renameSync(path.dirname(abs(old)), path.join(wb.topicsDir, 'moved-topic', folder))
    const moved = noteBody(wb, old)
    expect(moved.row.file).toBe(`workbench/topics/moved-topic/${folder}/note.md`)
    expect(noteBody(wb, moved.row.file)).toEqual(noteBodies(wb, true).find((s) => s.row.file === moved.row.file))
    expect(() => noteBody(wb, 'workbench/notes/no-such-note/note.md')).toThrow(/노트가 아님/)
    expect(() => noteBody(wb, 'workbench/notes/../notes/no-such-note/note.md')).toThrow(/노트가 아님/)
    expect(() => noteBody(wb, 'workbench/research.yaml')).toThrow(/노트가 아님/)
  })
})

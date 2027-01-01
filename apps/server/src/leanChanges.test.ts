// 기댄 글이 바뀐 정본 (명세 156 C23)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import YAML from 'yaml'
import { buildApp } from './app.js'
import { bodyHash } from './conceptNotes.js'
import { localDate } from './fsutil.js'
import { fixture } from './testkit.js'

const RID = 'sample-research'
const A = 'workbench/notes/canon/note.md', B = 'workbench/notes/base/note.md'
const BODY = '# Canon\n\nUses [[Base]] and [[Ground]].\n'

let tmp: string, app: ReturnType<typeof buildApp>
const at = (rel: string) => path.join(tmp, RID, rel)
const ground = () => path.join(tmp, 'library/concepts/ground.md')
const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
/** 그 날 낮에 커밋한다 */
const commit = (root: string, day: string) => {
  const env = { ...process.env, GIT_AUTHOR_DATE: `${day}T12:00:00`, GIT_COMMITTER_DATE: `${day}T12:00:00` }
  execFileSync('git', ['-C', root, 'add', '-A'], { env })
  execFileSync('git', ['-C', root, '-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '-qm', day], { env })
}
const review = (day: string) => put(at('workbench/notes/canon/note.yaml'), YAML.stringify({ name: 'Canon', checked: { at: day, hash: bodyHash(BODY) } }))
const concept = (body: string, head = {}) => put(ground(), `---\n${YAML.stringify({ title: 'Ground', ...head })}---\n${body}`)
const leans = async () => {
  const r = (await app.inject({ method: 'GET', url: `/api/researches/${RID}/notes/leans` })).json() as { leans: { file: string; changed: { title: string }[] }[] }
  return r.leans.map((x) => [x.file, x.changed.map((c) => c.title).sort()])
}

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-lean-'))
  fs.cpSync(fixture, path.join(tmp, RID), { recursive: true, filter: (s) => !s.includes('.build') })
  put(at(A), BODY)
  put(at(B), '# Base\n\nOne.\n')
  put(at('workbench/notes/base/note.yaml'), YAML.stringify({ name: 'Base' }))
  review('2026-03-10')
  concept('One.\n')
  for (const root of [path.join(tmp, RID), path.join(tmp, 'library')]) { execFileSync('git', ['init', '-q', root]); commit(root, '2026-03-05') }
  put(path.join(tmp, 'config/config.yaml'), `library: ${path.join(tmp, 'library')}\nresearches: []\n`)
  app = buildApp({ configDir: path.join(tmp, 'config') })
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: path.join(tmp, RID) } })).statusCode).toBe(200)
})
afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

it('링크한 노트와 개념노트의 본문이 확인한 날 뒤에 바뀌면 알리고, 다시 확인하면 사라진다', async () => {
  expect(await leans()).toEqual([])
  put(at(B), '# Base\n\nTwo.\n')
  concept('Two.\n')
  commit(path.join(tmp, RID), '2026-03-12')
  commit(path.join(tmp, 'library'), '2026-03-12')
  expect(await leans()).toEqual([[A, ['Base', 'Ground']]])
  const rows = (await app.inject({ method: 'GET', url: `/api/researches/${RID}/notes` })).json().notes as { file: string; review?: string; reviewedAt?: string }[]
  expect(rows.find((n) => n.file === A)).toMatchObject({ review: 'ok', reviewedAt: '2026-03-10' })
  const doc = (await app.inject({ method: 'GET', url: `/api/researches/${RID}/docs/body?doc=${encodeURIComponent(A)}` })).json()
  const again = await app.inject({ method: 'PATCH', url: `/api/researches/${RID}/docs/head`, payload: { doc: A, patch: { review: 'ok' }, baseHash: doc.headHash } })
  expect(again.statusCode, again.body).toBe(200)
  expect((YAML.parse(fs.readFileSync(at('workbench/notes/canon/note.yaml'), 'utf8')) as { checked: { at: string } }).checked.at).toBe(localDate())
  expect(await leans()).toEqual([])
})

it('올리지 않은 고침도 알린다', async () => {
  put(at(B), '# Base\n\nTwo.\n')
  expect(await leans()).toEqual([[A, ['Base']]])
})

it('머리말만 바뀐 것, 확인한 날까지의 고침, 그대로 되돌린 글은 알리지 않는다', async () => {
  put(at(B), '# Base\n\nTwo.\n')
  commit(path.join(tmp, RID), '2026-03-10')
  concept('One.\n', { checked: { at: '2026-03-12', hash: bodyHash('One.\n') } })
  commit(path.join(tmp, 'library'), '2026-03-12')
  expect(await leans()).toEqual([])
  put(at(B), '# Base\n\nThree.\n')
  commit(path.join(tmp, RID), '2026-03-13')
  put(at(B), '# Base\n\nTwo.\n')
  commit(path.join(tmp, RID), '2026-03-14')
  expect(await leans()).toEqual([])
})

it('확인 전인 노트는 보지 않는다', async () => {
  fs.rmSync(at('workbench/notes/canon/note.yaml'))
  put(at(B), '# Base\n\nTwo.\n')
  expect(await leans()).toEqual([])
})

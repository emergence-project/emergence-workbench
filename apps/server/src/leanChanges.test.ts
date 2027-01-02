// 기댄 글이 바뀐 정본 (명세 156 C23 · C30 · C31 · C32)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import YAML from 'yaml'
import { buildApp } from './app.js'
import { bodyHash } from './conceptNotes.js'
import { hashOf, localDate } from './fsutil.js'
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

const yamlFile = () => at('workbench/notes/canon/note.yaml')
const checked = () => (YAML.parse(fs.readFileSync(yamlFile(), 'utf8')) as { checked: Record<string, unknown> }).checked
/** 사용자가 노트 문서에서 「확인함」을 누른다 */
const press = async () => {
  const doc = (await app.inject({ method: 'GET', url: `/api/researches/${RID}/docs/body?doc=${encodeURIComponent(A)}` })).json()
  const r = await app.inject({ method: 'PATCH', url: `/api/researches/${RID}/docs/head`, payload: { doc: A, patch: { review: 'ok' }, baseHash: doc.headHash } })
  expect(r.statusCode, r.body).toBe(200)
}
/** 에이전트가 A의 한 문장을 고치자고 제안하고 사용자가 승인한다 */
const approveEdit = async () => {
  const sent = await app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: { kind: 'note', rid: RID, file: A }, baseHash: hashOf(fs.readFileSync(at(A), 'utf8')), edits: [{ old: 'Uses', new: 'Rests on' }], agent: 'claude' } })
  expect(sent.json(), sent.body).toMatchObject({ suggested: 1 })
  const [s] = (await app.inject({ method: 'GET', url: '/api/agent-edits' })).json().suggestions as { id: string }[]
  const r = await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s!.id, take: true } })
  expect(r.statusCode, r.body).toBe(200)
}

it('C30: 「확인함」을 누르면 기댄 글의 해시를 적고, 확인한 날 안에 바뀐 글도 알린다. 다시 확인하면 사라진다', async () => {
  await press()
  expect(checked()).toEqual({ at: localDate(), hash: bodyHash(BODY), leans: [{ note: B, hash: bodyHash('# Base\n\nOne.\n') }, { concept: 'ground', hash: bodyHash('One.\n') }] })
  expect(await leans()).toEqual([])
  // 같은 날, 커밋하기 전의 고침
  put(at(B), '# Base\n\nTwo.\n')
  expect(await leans()).toEqual([[A, ['Base']]])
  concept('Two.\n')
  expect(await leans()).toEqual([[A, ['Base', 'Ground']]])
  // 그대로 되돌린 글은 바뀐 것이 아니다
  put(at(B), '# Base\n\nOne.\n')
  expect(await leans()).toEqual([[A, ['Ground']]])
  await press()
  expect(await leans()).toEqual([])
})

it('C30: 기댄 노트가 확인한 뒤 주제 폴더로 옮겨 가도 같은 글로 보고 해시로 견준다', async () => {
  await press()
  put(at('workbench/topics/t/topic.yaml'), 'title: T\n')
  fs.renameSync(at('workbench/notes/base'), at('workbench/topics/t/base'))
  expect(await leans()).toEqual([])
  put(at('workbench/topics/t/base/note.md'), '# Base\n\nTwo.\n')
  expect(await leans()).toEqual([[A, ['Base']]])
})

it('C30: 제목을 바꾸며 함께 확인해도 기댄 글의 해시를 적는다', async () => {
  const doc = (await app.inject({ method: 'GET', url: `/api/researches/${RID}/docs/body?doc=${encodeURIComponent(A)}` })).json()
  const r = await app.inject({ method: 'PATCH', url: `/api/researches/${RID}/docs/head`, payload: { doc: A, patch: { title: 'Canon two', review: 'ok' }, baseHash: doc.headHash } })
  expect(r.statusCode, r.body).toBe(200)
  expect(checked().leans).toEqual([{ note: B, hash: bodyHash('# Base\n\nOne.\n') }, { concept: 'ground', hash: bodyHash('One.\n') }])
})

it('C30: 노트 목록의 길로 확인해도 기댄 글의 해시를 적는다', async () => {
  const row = ((await app.inject({ method: 'GET', url: `/api/researches/${RID}/notes` })).json().notes as { file: string; hash: string }[]).find((n) => n.file === A)!
  const r = await app.inject({ method: 'PATCH', url: `/api/researches/${RID}/notes/head`, payload: { file: A, patch: { review: 'ok' }, baseHash: row.hash } })
  expect(r.statusCode, r.body).toBe(200)
  expect(checked().leans).toEqual([{ note: B, hash: bodyHash('# Base\n\nOne.\n') }, { concept: 'ground', hash: bodyHash('One.\n') }])
})

it('C31: 에이전트의 제안을 승인해도 「기댄 글이 바뀜」은 남고, 다시 확인해야 사라진다', async () => {
  await press()
  put(at(B), '# Base\n\nTwo.\n')
  expect(await leans()).toEqual([[A, ['Base']]])
  await approveEdit()
  const next = BODY.replace('Uses', 'Rests on')
  expect(fs.readFileSync(at(A), 'utf8')).toBe(next)
  // 확인한 날과 본문의 해시만 바뀌고, 기댄 글의 해시는 확인할 때의 것 그대로다
  expect(checked()).toEqual({ at: localDate(), hash: bodyHash(next), leans: [{ note: B, hash: bodyHash('# Base\n\nOne.\n') }, { concept: 'ground', hash: bodyHash('One.\n') }] })
  expect(await leans()).toEqual([[A, ['Base']]])
  await press()
  expect(await leans()).toEqual([])
})

it('C31: 해시를 적지 않은 옛 확인에서 제안을 승인하면 기댄 글을 견주던 날을 남겨, 알림이 사라지지 않는다', async () => {
  put(at(B), '# Base\n\nTwo.\n')
  commit(path.join(tmp, RID), '2026-03-12')
  expect(await leans()).toEqual([[A, ['Base']]])
  await approveEdit()
  expect(await leans()).toEqual([[A, ['Base']]])
  expect(checked()).toEqual({ at: localDate(), hash: bodyHash(BODY.replace('Uses', 'Rests on')), leansAt: '2026-03-10' })
  // 한 번 더 승인해도 그 날이 남는다
  put(at(A), fs.readFileSync(at(A), 'utf8').replace('Rests on', 'Uses'))
  put(yamlFile(), YAML.stringify({ name: 'Canon', checked: { ...checked(), hash: bodyHash(BODY) } }))
  await approveEdit()
  expect(checked().leansAt).toBe('2026-03-10')
  expect(await leans()).toEqual([[A, ['Base']]])
  await press()
  expect(checked().leansAt).toBeUndefined()
  expect(await leans()).toEqual([])
})

it('C32: 해시를 적지 않은 옛 확인은 날짜로 견주고, 읽기만 해서는 노트 정보를 고쳐 쓰지 않는다', async () => {
  const before = fs.readFileSync(yamlFile(), 'utf8')
  put(at(B), '# Base\n\nTwo.\n')
  commit(path.join(tmp, RID), '2026-03-12')
  expect(await leans()).toEqual([[A, ['Base']]])
  await app.inject({ method: 'GET', url: `/api/researches/${RID}/notes` })
  expect(fs.readFileSync(yamlFile(), 'utf8')).toBe(before)
})

// 명세 114 「새 판 알림」: 노트가 쓰는 작업물에 새 판이 오면 볼 때까지 기다림이고, 함께 바뀐 노트를 알린다
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { OutputOne } from '@rw/core/contract/outputs'
import { app, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

let n = 0
/** 같은 대화가 같은 이름을 건넨다 (두 번째부터 새 판) */
async function hand(name: string) {
  fs.writeFileSync(path.join(repo, name), `a,b\n1,${++n}\n`)
  const r = await app.inject({ method: 'POST', url: `${R}/outputs`, headers: { 'x-rw-agent': 'claude-code' }, payload: { path: name, chat: 'chat-v' } })
  expect(r.statusCode).toBe(200)
  return OutputOne.parse(r.json()).output
}
const read = async (id: string) => OutputOne.parse((await app.inject({ method: 'GET', url: `${R}/outputs/${id}` })).json()).output
const patch = async (id: string, state: string) => (await app.inject({ method: 'PATCH', url: `${R}/outputs/${id}`, payload: { baseHash: (await read(id)).hash, state } })).statusCode
function note(slug: string, id: string, name: string) {
  const file = `workbench/notes/${slug}/note.md`
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
  fs.writeFileSync(path.join(repo, file), `# ${slug}\n\n![표](../../outputs/${id}/${name})\n`)
  return file
}
const changed = (o: Awaited<ReturnType<typeof read>>) => o.uses.filter((u) => u.changed).map((u) => u.ref)

it('새 판이 오면 기다림이 되고, 확인하면 쓰임으로 돌아온다. 그동안 보관은 막는다', async () => {
  const { id, name } = await hand('one.csv')
  const a = note('nv-a', id, name)
  // 새 판이 아니라 처음 건넨 것을 노트에 넣었다: 바뀐 노트는 없다
  expect(await read(id)).toMatchObject({ state: 'used' })
  expect(changed(await hand('one.csv'))).toEqual([a])
  expect(await read(id)).toMatchObject({ state: 'waiting', uses: [{ ref: a, changed: true }] })
  expect(await patch(id, 'archived')).toBe(400)
  // 새 판이 온 뒤에 넣은 노트는 바뀐 것이 아니다
  const b = note('nv-b', id, name)
  expect(changed(await read(id))).toEqual([a])
  expect(await patch(id, 'checked')).toBe(200)
  expect(changed(await read(id))).toEqual([])
  expect((await read(id)).state).toBe('used')
  // 되돌리기(다시 기다림)는 알림도 되살린다
  expect(await patch(id, 'waiting')).toBe(200)
  expect(changed(await read(id))).toEqual([a])
  expect(changed(await hand('one.csv')).sort()).toEqual([a, b])
})

it('새 판을 보기 전에 처음 넣은 노트는 알리지 않고, 노트에서 빼면 알림도 사라진다', async () => {
  const { id, name } = await hand('two.csv')
  await hand('two.csv')
  const file = note('nv-c', id, name)
  expect(await read(id)).toMatchObject({ state: 'used' })
  expect(changed(await hand('two.csv'))).toEqual([file])
  fs.writeFileSync(path.join(repo, file), '# 뺌\n')
  expect(await read(id)).toMatchObject({ state: 'waiting', uses: [] })
})

it('폴더에서 직접 고친 판은 알리지 않는다', async () => {
  const { id, name, folder } = await hand('three.csv')
  note('nv-d', id, name)
  await hand('three.csv')
  fs.writeFileSync(path.join(repo, folder, name), 'mine\n')
  await app.inject({ method: 'GET', url: `${R}/outputs` })
  expect(await read(id)).toMatchObject({ state: 'used', stored: 'checked' })
})

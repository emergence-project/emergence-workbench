// 앱 휴지통 (명세 93 C3): 15일 뒤 비우기, 도중에 실패하거나 꺼진 때, 다른 디스크, 되살릴 자리
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AppTrash } from './appTrash.js'

const DAY = 24 * 60 * 60_000
let tmp: string, config: string, home: string, now: number
const put = (file: string, text = 'x') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
beforeEach(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-app-trash-')); config = path.join(tmp, 'config'); home = path.join(tmp, 'home'); now = Date.parse('2026-12-26T00:00:00Z') })
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })
const make = (rename?: typeof fs.renameSync) => new AppTrash(config, () => now, rename)
const anywhere = { baseOf: () => tmp }
const otherDisk: typeof fs.renameSync = () => { throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' }) }
const kind = 'broken-edits' as const

it('15일이 지난 것만 목록을 읽을 때 비운다', async () => {
  const t = make(), old = path.join(home, 'old'), fresh = path.join(home, 'fresh')
  put(old); await t.put({ kind, name: 'old', paths: [old] })
  now += DAY; put(fresh); await t.put({ kind, name: 'fresh', paths: [fresh] })
  now += 14 * DAY - 1
  expect((await t.list()).map((i) => i.name)).toEqual(['fresh', 'old'])
  now += 1
  expect((await t.list()).map((i) => i.name)).toEqual(['fresh'])
  expect(fs.readdirSync(t.root)).toHaveLength(1)
})

it('하나라도 옮기지 못하면 모두 제자리에 되돌린다', async () => {
  let n = 0
  const t = make((a, b) => { if (++n === 2) throw new Error('disk'); fs.renameSync(a, b) })
  put(path.join(home, 'a'), 'A'); put(path.join(home, 'b'), 'B')
  await expect(t.put({ kind, name: 'x', paths: [path.join(home, 'a'), path.join(home, 'b')] })).rejects.toThrow('disk')
  expect(['a', 'b'].map((f) => fs.readFileSync(path.join(home, f), 'utf8'))).toEqual(['A', 'B'])
  expect(await t.list()).toEqual([])
})

it('다른 디스크면 복사한 뒤 원본을 지운다. 링크와 고친 때는 그대로다', async () => {
  const t = make(otherDisk), dir = path.join(home, 'd'), at = new Date('2026-01-02T00:00:00Z')
  put(path.join(dir, 'a'), 'A'); fs.symlinkSync('a', path.join(dir, 'l')); fs.utimesSync(path.join(dir, 'a'), at, at)
  const id = await t.put({ kind, name: 'd', paths: [dir] })
  expect(fs.existsSync(dir)).toBe(false)
  await t.restore(id, anywhere)
  expect(fs.readFileSync(path.join(dir, 'a'), 'utf8')).toBe('A')
  expect(fs.readlinkSync(path.join(dir, 'l'))).toBe('a')
  expect(fs.statSync(path.join(dir, 'a')).mtime).toEqual(at)
})

it('다른 디스크로 복사하지 못하면 원본은 그대로다', async () => {
  const t = make(otherDisk), f = path.join(home, 'a'); put(f, 'A')
  vi.spyOn(fs.promises, 'cp').mockRejectedValue(new Error('ENOSPC'))
  await expect(t.put({ kind, name: 'a', paths: [f] })).rejects.toThrow('ENOSPC')
  expect(fs.readFileSync(f, 'utf8')).toBe('A')
  expect(await t.list()).toEqual([])
})

/** 폴더를 지우다 파일 하나만 지우고 멈춘다. 처음 한 번만 (wipe는 실패하면 다시 해 보므로 두 번) */
function halfRemove(times = 2) {
  const rm = fs.promises.rm.bind(fs.promises)
  let left = times
  return vi.spyOn(fs.promises, 'rm').mockImplementation(async (p, o) => {
    if (left-- <= 0) return rm(p, o)
    fs.rmSync(path.join(String(p), 'a'), { force: true })
    throw new Error('EACCES')
  })
}

it('다른 디스크에서 원본을 일부만 지우고 멈춰도 원래 자리는 비고, 온전한 사본을 되살린다', async () => {
  const t = make(otherDisk), dir = path.join(home, 'd'); put(path.join(dir, 'a'), 'A'); put(path.join(dir, 'b'), 'B')
  halfRemove()
  const id = await t.put({ kind, name: 'd', paths: [dir] })
  expect(fs.existsSync(dir)).toBe(false)
  // 떼어 낸 것은 다음에 목록을 읽을 때 치운다
  expect(fs.readdirSync(home)).toHaveLength(1)
  expect(await t.list()).toHaveLength(1)
  expect(fs.readdirSync(home)).toEqual([])
  await t.restore(id, anywhere)
  expect(['a', 'b'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))).toEqual(['A', 'B'])
})

it('다른 디스크로 되살린 뒤 휴지통의 원본을 일부만 지우고 멈춰도 되살린 것은 온전하고, 휴지통은 다음에 빈다', async () => {
  const t = make(otherDisk), dir = path.join(home, 'd'); put(path.join(dir, 'a'), 'A'); put(path.join(dir, 'b'), 'B')
  const id = await t.put({ kind, name: 'd', paths: [dir] })
  halfRemove(4)
  await t.restore(id, anywhere)
  expect(['a', 'b'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))).toEqual(['A', 'B'])
  expect(await t.list()).toEqual([])
  expect(fs.readdirSync(t.root)).toEqual([])
})

it('다른 디스크에서 원본을 떼어 내지 못하면 사본을 치우고 원본을 그대로 둔다', async () => {
  const t = make(otherDisk), dir = path.join(home, 'd'); put(path.join(dir, 'a'), 'A')
  const rename = fs.renameSync
  vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (String(a) === dir) throw new Error('EPERM'); rename(a, b) })
  await expect(t.put({ kind, name: 'd', paths: [dir] })).rejects.toThrow('EPERM')
  expect(fs.readFileSync(path.join(dir, 'a'), 'utf8')).toBe('A')
  expect(await t.list()).toEqual([])
})

it('기록만 쓰고 꺼졌으면 항목을 치우고, 일부만 옮기고 꺼졌으면 되살릴 수 있다', async () => {
  const t = make(), a = path.join(home, 'a'), b = path.join(home, 'b')
  const id = '20261226T000000-00000001', half = '20261226T000000-00000002'
  put(a, 'A'); put(b, 'B')
  put(path.join(t.root, id, 'trash.yaml'), `kind: ${kind}\nname: x\nat: 2026-12-26T00:00:00.000Z\nfiles: [{ as: "0", from: ${a} }]\n`)
  put(path.join(t.root, half, 'trash.yaml'), `kind: ${kind}\nname: y\nat: 2026-12-26T00:00:00.000Z\nfiles: [{ as: "0", from: ${path.join(home, 'c')} }, { as: "1", from: ${b} }]\n`)
  put(path.join(t.root, half, 'files/0'), 'C')
  expect((await t.list()).map((i) => i.name)).toEqual(['y'])
  expect(fs.readFileSync(a, 'utf8')).toBe('A')
  await t.restore(half, anywhere)
  expect(fs.readFileSync(path.join(home, 'c'), 'utf8')).toBe('C')
  expect(fs.readFileSync(b, 'utf8')).toBe('B')
})

it('기록을 읽지 못하는 항목은 15일이 지나도 저절로 비우지 않는다', async () => {
  const t = make(), id = '20260101T000000-00000001'
  put(path.join(t.root, id, 'trash.yaml'), 'kind: ['); put(path.join(t.root, id, 'files/0'), '글')
  now += 400 * DAY
  expect(await t.list()).toMatchObject([{ id }])
  await expect(t.restore(id, anywhere)).rejects.toMatchObject({ status: 409 })
  expect(fs.existsSync(path.join(t.root, id, 'files/0'))).toBe(true)
  await t.empty([id])
  expect(await t.list()).toEqual([])
})

it('원래 폴더를 모르거나 링크로 바뀌었으면 되살리지 않는다', async () => {
  const t = make(), f = path.join(home, 'd/a'); put(f, 'A')
  const id = await t.put({ kind, name: 'a', paths: [f] })
  await expect(t.restore(id, { baseOf: () => undefined })).rejects.toMatchObject({ status: 409 })
  fs.rmSync(path.join(home, 'd'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'outside')); fs.symlinkSync(path.join(tmp, 'outside'), path.join(home, 'd'))
  await expect(t.restore(id, anywhere)).rejects.toMatchObject({ status: 409 })
  expect(fs.readdirSync(path.join(tmp, 'outside'))).toEqual([])
  // 폴더가 없어졌으면 다시 만든다
  fs.rmSync(path.join(home, 'd')); await t.restore(id, anywhere)
  expect(fs.readFileSync(f, 'utf8')).toBe('A')
})

it('둘 가운데 하나의 자리가 차 있으면 아무것도 옮기지 않는다', async () => {
  const t = make(), a = path.join(home, 'a'), b = path.join(home, 'b'); put(a, 'A'); put(b, 'B')
  const id = await t.put({ kind, name: 'x', paths: [a, b] })
  put(b, '새')
  await expect(t.restore(id, anywhere)).rejects.toMatchObject({ status: 409 })
  expect(fs.existsSync(a)).toBe(false)
  expect(fs.readFileSync(b, 'utf8')).toBe('새')
  expect(await t.list()).toHaveLength(1)
})

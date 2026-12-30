// 라이브러리의 글과 큰 파일을 둘 곳 (명세 172): 목록에는 이 컴퓨터에 연결된 클라우드만 나오고, 고르면 새 PDF가 거기에 놓인다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { findClouds, inCloud, makeFolder, placeName } from './cloudPlaces.js'
import { Registry } from './registry.js'

let home: string, lib: string, configDir: string
beforeEach(() => {
  home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-places-')))
  lib = path.join(home, 'work', 'library'); configDir = path.join(home, 'work', 'config')
  fs.mkdirSync(lib, { recursive: true }); fs.mkdirSync(configDir, { recursive: true })
  fs.writeFileSync(path.join(configDir, 'config.yaml'), `library: ${JSON.stringify(lib)}\n`)
})
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }) })
const mk = (...p: string[]) => { const d = path.join(home, ...p); fs.mkdirSync(d, { recursive: true }); return d }
const storage = (...p: string[]) => mk('Library', 'CloudStorage', ...p)

describe('findClouds', () => {
  it('연결된 것만, 계정이 둘이면 두 줄, 처음 보는 클라우드도', async () => {
    expect(await findClouds(home)).toEqual([])
    mk('Library', 'Mobile Documents', 'com~apple~CloudDocs')
    storage('GoogleDrive-lab@example.com'); storage('GoogleDrive-me@example.com'); storage('Dropbox'); storage('Box-Box'); storage('NewCloud-x'); storage('iCloudDrive-iCloudDrive')
    fs.writeFileSync(path.join(home, 'Library', 'CloudStorage', '.DS_Store'), '')
    expect((await findClouds(home)).map(({ name, account }) => [name, account])).toEqual([
      ['iCloud Drive', undefined], ['Box', undefined], ['Dropbox', undefined], ['Google Drive', 'lab@example.com'], ['Google Drive', 'me@example.com'], ['NewCloud-x', undefined],
    ])
  })
  it('응답하지 않는 클라우드와 다시 연결하며 남은 옛 폴더는 빼고, 허락이 없는 것은 남긴다', async () => {
    storage('Dropbox'); storage('Dropbox (2026. 11. 26. 오후 7:02)'); storage('Box (11-26-26 7.02 PM)'); const dead = storage('MYBOX-none'), denied = storage('OneDrive-a')
    const read = fs.promises.readdir.bind(fs.promises)
    const spy = vi.spyOn(fs.promises, 'readdir').mockImplementation(((d: string) => d === dead ? Promise.reject(Object.assign(new Error('x'), { code: 'ETIMEDOUT' })) : d === denied ? Promise.reject(Object.assign(new Error('x'), { code: 'EPERM' })) : read(d)) as never)
    try { expect((await findClouds(home)).map((c) => path.basename(c.id))).toEqual(['Box (11-26-26 7.02 PM)', 'Dropbox', 'OneDrive-a']) } finally { spy.mockRestore() }
  })
  it('홈의 폴더도 찾고, 같은 폴더를 가리키는 링크는 한 번만', async () => {
    const box = storage('Dropbox'); fs.symlinkSync(box, path.join(home, 'Dropbox'), 'junction')
    mk('OneDrive - Lab'); mk('Dropbox-notes')
    expect((await findClouds(home)).map(({ name, account }) => [name, account])).toEqual([['Dropbox', undefined], ['OneDrive', 'Lab']])
  })
  it('이름에서 서비스와 계정을 가른다', () => {
    expect(placeName('OneDrive-Personal')).toEqual({ name: 'OneDrive', account: 'Personal' })
    expect(placeName('Dropbox')).toEqual({ name: 'Dropbox' })
  })
  it('폴더가 지금 없어도 클라우드의 경로인지 안다', () => {
    expect(inCloud(path.join(home, 'Library', 'CloudStorage', 'Dropbox', 'papers'), home)).toBe(true)
    expect(inCloud(path.join(home, 'OneDrive', 'papers'), home)).toBe(true)
    expect(inCloud(path.join(home, 'Documents', 'papers'), home)).toBe(false)
  })
})

it('클라우드가 답하지 않으면 기다리다 그만둔다: 앱이 멈추지 않는다', async () => {
  const stuck = vi.spyOn(fs.promises, 'mkdir').mockReturnValue(new Promise(() => undefined))
  try { expect(await makeFolder(path.join(home, 'x'), 20)).toBe('silent') } finally { stuck.mockRestore() }
  expect(await makeFolder(path.join(home, 'x', 'y'))).toBe('ok')
})

describe('/api/library/places', () => {
  const open = () => {
    const app = buildApp({ configDir, home })
    const put = (payload: object) => app.inject({ method: 'PUT', url: '/api/library/places', payload })
    const get = async () => (await app.inject({ method: 'GET', url: '/api/library/places' })).json()
    return { app, put, get, folders: () => new Registry(configDir).pdfFoldersSet }
  }

  it('클라우드를 고르면 내 드라이브 안에 폴더를 만들어 맨 앞에 두고, 있던 폴더는 남긴다. 이 컴퓨터로 되돌릴 수 있다', async () => {
    const old = mk('Documents', 'papers'); storage('GoogleDrive-lab@example.com', 'Shared drives'); storage('GoogleDrive-lab@example.com', '내 드라이브'.normalize('NFD'))
    fs.appendFileSync(path.join(configDir, 'config.yaml'), `pdfFolders: [${JSON.stringify(old)}]\n`)
    const { app, put, get, folders } = open()
    try {
      const first = await get()
      expect(first.files).toMatchObject({ at: 'here', folder: old, onGithub: false })
      const id = first.files.clouds[0].id
      const r = await put({ files: id })
      expect(r.statusCode).toBe(200)
      expect(r.json().files.at).toBe(id)
      const made = r.json().files.folder
      expect(made.normalize('NFC')).toBe(path.join(id, '내 드라이브', 'Emergence Workbench', 'papers'))
      expect(fs.statSync(made).isDirectory()).toBe(true)
      expect(folders()).toEqual([made, old])
      expect((await put({ files: 'here' })).json().files).toMatchObject({ at: 'here', folder: old })
      expect(folders()).toEqual([old, made])
    } finally { await app.close() }
  })

  it('이미 그 클라우드의 폴더를 쓰고 있으면 새로 만들지 않는다', async () => {
    const mine = storage('Dropbox', 'My papers'), old = mk('Documents', 'papers')
    fs.appendFileSync(path.join(configDir, 'config.yaml'), `pdfFolders: [${JSON.stringify(old)}, ${JSON.stringify(mine)}]\n`)
    const { app, put, folders } = open()
    try {
      expect((await put({ files: path.join(home, 'Library', 'CloudStorage', 'Dropbox') })).statusCode).toBe(200)
      expect(folders()).toEqual([mine, old])
      expect(fs.readdirSync(path.join(home, 'Library', 'CloudStorage', 'Dropbox'))).toEqual(['My papers'])
    } finally { await app.close() }
  })

  it('연결이 끊기면 알리고 고른 값은 그대로 둔다. 그 뒤 이 컴퓨터를 골라도 빠지지 않는다', async () => {
    const box = storage('Dropbox')
    const { app, put, get, folders } = open()
    try {
      const at = (await put({ files: box })).json().files.folder
      fs.rmSync(path.join(home, 'Library'), { recursive: true })
      expect((await get()).files).toMatchObject({ at: 'gone', folder: at, clouds: [] })
      expect((await put({ files: box })).statusCode).toBe(404)
      expect((await put({ files: 'here' })).json().files).toMatchObject({ at: 'here', folder: path.join(lib, 'pdfs') })
      expect(folders()).toContain(at)
    } finally { await app.close() }
  })

  it('쓸 자리를 찾지 못하면 까닭을 알리고 아무것도 바꾸지 않는다', async () => {
    const drive = storage('GoogleDrive-lab@example.com')
    const { app, put, get } = open()
    try {
      expect((await put({ files: drive })).statusCode).toBe(409)
      expect(fs.readdirSync(drive)).toEqual([])
      expect((await get()).files.at).toBe('here')
    } finally { await app.close() }
  })

  it('GitHub가 없으면 글은 이 컴퓨터이고, 동기화 폴더가 맞추는 라이브러리는 바꾸지 않는다', async () => {
    const { app, put, get } = open()
    try {
      expect((await get()).text).toEqual({ at: 'here', account: null, canGithub: false, signedIn: false })
      expect((await put({ text: 'github' })).statusCode).toBe(409)
    } finally { await app.close() }
    fs.appendFileSync(path.join(configDir, 'config.yaml'), 'librarySync: folder\n')
    const b = open()
    try {
      expect((await b.get()).text.at).toBe('folder')
      expect((await b.put({ text: 'here' })).statusCode).toBe(409)
    } finally { await b.app.close() }
  })
})

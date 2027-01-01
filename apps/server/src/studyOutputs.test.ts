import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { studyOutputUrl, studyPlaceOf } from '@rw/core'
import { app, tmp, useSampleApp } from './testkit.js'

useSampleApp()
let lib: string
beforeEach(() => {
  lib = fs.mkdtempSync(path.join(tmp, 'study-files-'))
  fs.mkdirSync(path.join(lib, 'study'))
  fs.writeFileSync(path.join(lib, 'study', 'nn.yaml'), 'title: NN\nkind: 강의\nchapters:\n  - title: One\n  - title: Two\n')
  app.registry.setLibrary(lib)
})
const rid = studyPlaceOf('nn'), base = `/api/researches/${encodeURIComponent(rid)}/outputs`
const upload = (name: string, body: string | Buffer, at: { chapter?: number | string; title?: string } = {}, headers: Record<string, string> = {}) =>
  app.inject({ method: 'PUT', url: `/api/library/study/nn/files?name=${encodeURIComponent(name)}&chapter=${at.chapter ?? 0}${at.title ? `&title=${at.title}` : ''}`, headers: { 'content-type': 'application/octet-stream', ...headers }, payload: body })
const list = async () => { const r = await app.inject({ url: base }); expect(r.statusCode, r.body).toBe(200); return r.json().outputs as { id: string; name: string; folder: string; hash: string; outsideGit?: boolean; slides?: boolean; versions: unknown[] }[] }
const book = async () => (await app.inject({ url: '/api/library/study/nn' })).json()
const folders = () => { const d = path.join(lib, 'study', 'nn', 'outputs'); return fs.existsSync(d) ? fs.readdirSync(d).filter((x) => !x.startsWith('.')) : [] }

describe('공부 주제가 가진 작업물 (2027-01-01 사용자 결정)', () => {
  it('올린 파일은 주제의 폴더에 들어가고 그 장에서 열린다', async () => {
    const html = '<html><head><meta name="hz:slide-selector" content="section"></head><body><section>Hi</section></body></html>'
    const r = await upload('slides.html', html, { chapter: 1, title: 'Two' })
    expect(r.statusCode, r.body).toBe(200)
    const [o] = await list()
    expect(o).toMatchObject({ name: 'slides.html', slides: true })
    expect(o!.folder).toBe(`study/nn/outputs/${o!.id}/`)
    expect(r.json().chapters[0].read).toEqual([])
    expect(r.json().chapters[1].read).toMatchObject([{ label: 'slides.html', url: studyOutputUrl(rid, o!.id), done: true }])
    expect((await app.inject({ url: `${base}/${encodeURIComponent(o!.id)}/file` })).body).toBe(html)
    // 프로젝트의 작업물에는 섞이지 않는다
    const sample = app.registry.list()[0]!.id
    expect((await app.inject({ url: `/api/researches/${sample}/outputs` })).body).not.toContain('slides.html')
  })
  it('이름이 같은 파일을 또 올리면 앞의 것을 덮지 않고 따로 둔다', async () => {
    await upload('a.txt', 'one'); await upload('a.txt', 'two')
    const all = await list()
    expect(all).toHaveLength(2)
    expect(all.map((o) => o.versions.length)).toEqual([1, 1])
    expect((await book()).chapters[0].read).toHaveLength(2)
  })
  it('앱에서 고치고 지울 수 있다. 지워도 장에는 이름이 남는다', async () => {
    await upload('a.md', '# A')
    const [o] = await list(), url = `${base}/${encodeURIComponent(o!.id)}`
    const edited = await app.inject({ method: 'PUT', url: `${url}/text`, payload: { baseHash: o!.hash, text: '# B' } })
    expect(edited.statusCode, edited.body).toBe(200)
    expect(fs.readFileSync(path.join(lib, o!.folder, 'a.md'), 'utf8')).toBe('# B')
    const gone = await app.inject({ method: 'DELETE', url, payload: { baseHash: edited.json().output.hash } })
    expect(gone.statusCode, gone.body).toBe(200)
    expect(await list()).toEqual([])
    expect((await book()).chapters[0].read).toHaveLength(1)
  })
  it('없는 장 · 그새 바뀐 장 · 에이전트의 올리기는 거절하고 파일을 남기지 않는다', async () => {
    expect((await upload('a.txt', 'x', { chapter: 9 })).statusCode).toBeGreaterThanOrEqual(400)
    expect((await upload('a.txt', 'x', { chapter: '' })).statusCode).toBe(400)
    expect((await upload('a.txt', 'x', { chapter: 0, title: 'Two' })).statusCode).toBe(409)
    expect((await upload('a.txt', 'x', {}, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect(folders()).toEqual([])
    expect((await app.inject({ url: `/api/researches/${encodeURIComponent('_study:none')}/outputs` })).statusCode).toBe(404)
  })
  it('이름에 경로를 적어도 주제의 폴더를 벗어나지 않는다', async () => {
    const r = await upload('../../evil.txt', 'x')
    expect(fs.existsSync(path.join(lib, 'evil.txt')) || fs.existsSync(path.join(lib, 'study', 'evil.txt'))).toBe(false)
    if (r.statusCode === 200) for (const o of await list()) expect(o.name).not.toContain('/')
  })
  it('링크로 밖을 가리키는 폴더는 읽지 않는다', async () => {
    fs.symlinkSync(tmp, path.join(lib, 'study', 'nn'))
    expect((await app.inject({ url: base })).statusCode).toBe(403)
    expect((await upload('a.txt', 'x')).statusCode).toBe(403)
  })
  it('10MB가 넘는 파일은 git에서 빼고 알린다', async () => {
    const r = await upload('big.bin', Buffer.alloc(10 * 1024 * 1024 + 1))
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200)
    expect((await list())[0]!.outsideGit).toBe(true)
  })
  it('에이전트는 만든 파일을 주제와 장에 건넨다. 프로젝트에는 장을 적지 못한다', async () => {
    const file = path.join(fs.mkdtempSync(path.join(tmp, 'made-')), 'plot.svg')
    fs.writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg"/>')
    const hand = (to: string, chapter?: number) => app.inject({ method: 'POST', url: `/api/researches/${encodeURIComponent(to)}/outputs`, headers: { 'x-rw-agent': 'claude-code' }, payload: { path: file, ...(chapter && { chapter }) } })
    expect((await hand(app.registry.list()[0]!.id, 1)).statusCode).toBe(400)
    expect((await hand(rid, 7)).statusCode).toBeGreaterThanOrEqual(400)
    expect(folders()).toEqual([])
    const r = await hand(rid, 2)
    expect(r.statusCode, r.body).toBe(200)
    expect((await book()).chapters[1].read).toMatchObject([{ label: 'plot.svg', done: true }])
  })
  it('주제를 지웠다 되살리면 파일도 다시 보이고, 같은 이름의 새 주제는 옛 파일을 물려받지 않는다', async () => {
    await upload('a.txt', 'x')
    const gone = await app.inject({ method: 'DELETE', url: '/api/library/study/nn' })
    expect(gone.statusCode, gone.body).toBe(200)
    expect(folders()).toHaveLength(1)
    const made = await app.inject({ method: 'POST', url: '/api/library/study', payload: { title: 'NN', chapters: ['One'] } })
    expect(made.json().id).not.toBe('nn')
    const back = await app.inject({ method: 'POST', url: `/api/library/study-trash/${encodeURIComponent(gone.json().id)}/restore`, payload: {} })
    expect(back.statusCode, back.body).toBe(200)
    expect(await list()).toHaveLength(1)
  })
})

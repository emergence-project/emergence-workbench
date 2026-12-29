// HTML 슬라이드의 글 고치기 (12/27): 가둔 틀과, 큰 슬라이드의 저장
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { OUTPUT_FRAME_CSP } from './outputFrame.js'
import { SLIDE_FRAME } from './slideFrame.js'
import { app, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

const DECK = '<!doctype html><html><head><meta name="hz:slide-selector" content=".slide"></head><body><section class="slide"><p data-text-path="0">글</p></section></body></html>'
type Row = { id: string; hash: string; slides?: true; versions: { n: number; by: string }[] }
const add = async (name: string, text: string): Promise<Row> => {
  fs.writeFileSync(path.join(repo, name), text)
  return (await app.inject({ method: 'POST', url: `${R}/outputs`, headers: { 'x-rw-agent': 'claude-code' }, payload: { path: name } })).json<{ output: Row }>().output
}
const put = (o: Row, payload: object, headers: Record<string, string> = {}) => app.inject({ method: 'PUT', url: `${R}/outputs/${o.id}/text`, headers, payload })

describe('슬라이드를 고치는 가둔 틀', () => {
  it('웹 쪽과 같은 CSP로 가둔다: 앱의 자료 · 바깥 연결 · 저장소에 닿지 못한다', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/outputs/slide-frame' })
    expect(r.headers['content-security-policy']).toBe(OUTPUT_FRAME_CSP)
    expect(r.headers['referrer-policy']).toBe('no-referrer')
    expect(r.body).toContain('<iframe sandbox="allow-scripts"></iframe>')
    expect(r.body).not.toContain('allow-same-origin')
  })
  it('감싼 쪽의 스크립트는 하나고 끝까지 읽힌다. 안에 넣는 스크립트도 그렇고, WebRTC를 없애는 줄이 먼저다', () => {
    const scripts = [...SLIDE_FRAME.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!)
    expect(scripts).toHaveLength(1)
    // 스크립트 안에 <!-- 나 <script 가 있으면 브라우저가 끝을 다르게 읽는다
    expect(scripts[0]).not.toMatch(/<!--|<\/?script/i)
    expect(() => new Function(scripts[0]!)).not.toThrow()
    const head = new Function(`${scripts[0]!.split('\n')[0]}; return HEAD`)() as string
    const inner = [...head.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!)
    expect(inner).toHaveLength(2)
    expect(inner[0]).toContain('delete window.RTCPeerConnection')
    expect(() => new Function(inner[1]!)).not.toThrow()
  })
  it('「보기」의 틀은 앱이 말한 장에서 연다. 숫자가 아니면 넣지 않는다', async () => {
    const o = await add('deck.html', DECK)
    const get = async (q: string) => (await app.inject({ method: 'GET', url: `${R}/outputs/${o.id}/file?view=frame${q}` })).body
    expect(await get('&at=4')).toContain("location.hash = '#4'")
    expect(await get('&at=0')).toContain('rwPost')
    expect(await get('&at=0')).not.toContain("location.hash = '#")
    for (const q of ['', '&at=x', "&at=1';alert(1)//"]) expect(await get(q)).not.toContain('rwPost')
  })
})

describe('슬라이드의 저장', () => {
  it('글마다 주소가 있는 html에만 표시가 있다', async () => {
    expect((await add('deck.html', DECK)).slides).toBe(true)
    expect((await add('page.html', '<!doctype html><p data-text-path="0">글</p>')).slides).toBeUndefined()
  })
  it('5MB가 넘는 슬라이드도 「나」의 새 판이 되고, 에이전트와 낡은 hash는 거절한다', async () => {
    const big = DECK.replace('</body>', () => `<img src="data:image/png;base64,${'A'.repeat(6 * 1024 * 1024)}"></body>`)
    const o = await add('big.html', big), text = big.replace('>글<', '>고친 글<')
    expect((await put(o, { baseHash: o.hash, text }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    const r = await put(o, { baseHash: o.hash, text, note: '슬라이드에서 수정:글' })
    expect(r.statusCode).toBe(200)
    expect(r.json<{ output: Row }>().output.versions.map((v) => [v.n, v.by])).toEqual([[1, 'claude-code'], [2, 'me']])
    const dir = path.join(repo, 'workbench/outputs', o.id)
    expect(fs.readFileSync(path.join(dir, 'big.html'), 'utf8') === text).toBe(true)
    expect(fs.readFileSync(path.join(dir, '.versions/1/big.html'), 'utf8') === big).toBe(true)
    expect((await put(o, { baseHash: o.hash, text: big })).statusCode).toBe(409)
  })
})

describe('앱에서 만드는 슬라이드 (12/28)', () => {
  type Full = Row & { name: string; folder: string; state: string; versions: { n: number; by: string; kept: boolean }[] }
  const agent = { 'x-rw-agent': 'claude-code' }
  const make = (payload: object = {}, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url: `${R}/outputs/slides`, headers, payload })
  const patch = (o: Row, payload: object, headers: Record<string, string> = {}) => app.inject({ method: 'PATCH', url: `${R}/outputs/${o.id}`, headers, payload: { baseHash: o.hash, ...payload } })
  const hand = (payload: object) => app.inject({ method: 'POST', url: `${R}/outputs`, headers: agent, payload })
  const one = (r: { json<T>(): T }) => r.json<{ output: Full }>().output

  it('빈 슬라이드는 「나」의 판 1이고 확인함이다. 에이전트는 만들지 못한다', async () => {
    const o = one(await make())
    expect(o).toMatchObject({ name: '제목 없는 슬라이드.html', state: 'checked', slides: true, versions: [{ n: 1, by: 'me', kept: true }] })
    const html = fs.readFileSync(path.join(repo, o.folder, o.name), 'utf8')
    expect(html).toContain('data-placeholder="눌러서 제목 입력"')
    expect(() => new Function(/<script>([\s\S]*)<\/script>/.exec(html)![1]!)).not.toThrow()
    expect((await make({}, agent)).statusCode).toBe(403)
  })
  it('사본은 지금 판의 내용이고 원래 것은 그대로다. 슬라이드가 아니면 거절한다', async () => {
    const src = await add('src.html', DECK), o = one(await make({ from: src.id }))
    expect(o.name).toBe('src 사본.html')
    expect(fs.readFileSync(path.join(repo, o.folder, o.name), 'utf8')).toBe(DECK)
    expect((await make({ from: (await add('plain.html', '<p>글</p>')).id })).statusCode).toBe(400)
  })
  it('이름을 바꾸면 판 사본까지 함께 바뀐다. 다른 확장자 · 경로 · 에이전트가 건넨 것은 거절한다', async () => {
    const o = one(await make()), two = one(await put(o, { baseHash: o.hash, text: DECK }))
    const r = one(await patch(two, { name: '발표.html' }))
    expect(r).toMatchObject({ name: '발표.html', versions: [{ n: 1, kept: true }, { n: 2, kept: true }] })
    expect((await app.inject({ method: 'GET', url: `${R}/outputs/${o.id}/file?v=1` })).body).toContain('data-placeholder')
    for (const name of ['발표.md', '../밖.html', 'output.yaml']) expect((await patch(r, { name })).statusCode).toBe(400)
    expect((await patch(r, { name: '다른.html' }, agent)).statusCode).toBe(403)
    expect((await patch(await add('theirs.html', DECK), { name: 'mine.html' })).statusCode).toBe(400)
  })
  it('에이전트는 사용자가 만든 작업물에 새 판을 건네고, 다른 대화의 작업물에는 붙이지 못한다', async () => {
    const o = one(await make())
    fs.writeFileSync(path.join(repo, 'next.html'), DECK)
    const next = one(await hand({ path: 'next.html', output: o.id, chat: 'c1' }))
    expect(next).toMatchObject({ id: o.id, name: o.name, state: 'waiting', versions: [{ by: 'me' }, { by: 'c1' }] })
    const theirs = one(await hand({ path: 'next.html', name: 'theirs2.html', chat: 'c1' }))
    expect((await hand({ path: 'next.html', output: theirs.id, chat: 'c2' })).statusCode).toBe(403)
    expect((await hand({ path: 'next.html', output: theirs.id, chat: 'c1' })).statusCode).toBe(200)
    fs.writeFileSync(path.join(repo, 'next.md'), '글')
    expect((await hand({ path: 'next.md', output: o.id, chat: 'c1' })).statusCode).toBe(400)
  })
  it('슬라이드 줄의 틀도 같은 벽 안이고, 스크립트가 끝까지 읽힌다', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/outputs/slide-strip' })
    expect(r.headers['content-security-policy']).toBe(OUTPUT_FRAME_CSP)
    const scripts = [...r.body.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!)
    expect(scripts).toHaveLength(1)
    expect(() => new Function(scripts[0]!)).not.toThrow()
    const tail = new Function(`${scripts[0]!.split('\n')[0]}; return TAIL`)() as string
    expect(() => new Function(/^<script>([\s\S]*)<\/script>$/.exec(tail)![1]!)).not.toThrow()
  })
})

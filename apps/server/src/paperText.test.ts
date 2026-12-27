// 논문 PDF 본문 읽기 (명세 87 PR 2, read_paper_text): 쪽 머리 · 쪽 범위 · 6만 자 끊기 · PDF가 없는 키의 까닭 · 구절 찾기 (명세 144 PR 1)
import fs from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { createMcpServer } from './mcp.js'
import { findInPages, pagesText } from './paperText.js'
import { pdfPages } from './pdfText.js'
import { app, tmp, useSampleApp } from './testkit.js'

useSampleApp()

/** 테스트 앱에 이은 MCP 도구 read_paper_text의 답 글 */
async function readPaperText(args: Record<string, unknown>): Promise<string> {
  const [a, b] = InMemoryTransport.createLinkedPair()
  const toApp = (async (input: string | URL) => {
    const u = new URL(String(input))
    const res = await app.inject({ method: 'GET', url: u.pathname + u.search })
    return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: toApp }).connect(a)
  const client = new Client({ name: 'test', version: '0' })
  await client.connect(b)
  return ((await client.callTool({ name: 'read_paper_text', arguments: args })).content as { text: string }[])[0]!.text
}

describe('paper text', () => {
  it('쪽 머리와 함께 고른 쪽만 돌려준다', () => {
    const r = pagesText('k', ['first', 'second', 'third'], 2, 3)
    expect(r).toEqual({ key: 'k', pages: 3, from: 2, to: 3, text: '[page 2]\nsecond\n\n[page 3]\nthird' })
    // 범위를 넘는 쪽은 끝 쪽으로 줄인다
    expect(pagesText('k', ['a', 'b'], 5).from).toBe(2)
  })

  it('한도를 넘으면 앞 쪽에서 끊고 next로 이어 읽을 쪽을 알린다. 한 쪽이 한도를 넘으면 그 쪽을 자른다', () => {
    const pages = ['x'.repeat(40), 'y'.repeat(40), 'z'.repeat(40)]
    const r = pagesText('k', pages, 1, 3, 100)
    expect(r.to).toBe(2)
    expect(r.next).toBe(3)
    expect(r.text.length).toBeLessThanOrEqual(100)
    const one = pagesText('k', ['w'.repeat(500), 'v'], 1, 2, 100)
    expect(one).toMatchObject({ from: 1, to: 1, next: 2 })
    expect(one.text).toContain('(page 1 cut)')
  })

  it('글이 없는 PDF는 까닭을 알린다', () => {
    expect(() => pagesText('k', [])).toThrow(/No text|글을 뽑지/)
  })

  describe('구절 찾기 (명세 144 C1)', () => {
    const find = (pages: string[], q: string, from?: number, to?: number) => findInPages('k', pages, q, from, to).found!
    const pagesOf = (pages: string[], q: string) => find(pages, q).hits.map((h) => h.page)

    it('구절이 있는 쪽과 앞뒤 글을 돌려주고, 없으면 total이 0이다', () => {
      const pages = ['Intro only.', 'We find that the gap is 0.53 meV in zero field.']
      expect(findInPages('k', pages, 'the gap is 0.53 meV')).toEqual({ key: 'k', pages: 2, from: 1, to: 2, text: '', found: { total: 1, hits: [{ page: 2, before: 'We find that ', match: 'the gap is 0.53 meV', after: ' in zero field.' }], noText: [] } })
      expect(find(pages, 'the gap is 0.35 meV')).toEqual({ total: 0, hits: [], noText: [] })
      // 쪽 범위 밖은 보지 않는다
      expect(find(pages, 'the gap', 1, 1).total).toBe(0)
    })

    it('줄바꿈 · 줄 끝에서 나뉜 낱말 · 붙은 글자가 달라도 찾는다', () => {
      const page = 'The magne-\ntization is ﬁnite in the long-\nrange ordered\n phase, an eﬃcient test.'
      for (const q of ['The magnetization is finite', 'long-range ordered phase', 'magne-\ntization', 'magne- tization is ﬁnite', 'an efficient test']) expect(pagesOf(['', page], q)).toEqual([2])
      expect(pagesOf(['the magnetization is finite'], 'magne-\ntization is ﬁnite')).toEqual([1])
      expect(pagesOf(['바닥상태의 엉\n킴이 크다'], '바닥상태의 엉킴이')).toEqual([1])
    })

    it('비슷한 글은 찾은 것으로 하지 않는다', () => {
      // 대소문자 · 부호 · 윗첨자 · 낱말의 일부 · 수의 일부
      expect(find(['The Gap is −0.53, about 10² sites, 12.1 K'], 'The gap').total).toBe(0)
      expect(find(['is −0.53'], 'is 0.53').total).toBe(0)
      expect(find(['about 10² sites'], 'about 102 sites').total).toBe(0)
      expect(find(['is 0.53 meV'], 'is 0.5').total).toBe(0)
      expect(find(['at 12.1 K'], '2.1 K').total).toBe(0)
      expect(find(['nonlinear response'], 'linear response').total).toBe(0)
      // 낱말 사이의 줄바꿈과 식의 빼기는 나뉜 낱말이 아니다
      expect(find(['the\nrapist'], 'therapist').total).toBe(0)
      expect(find(['x-\ny'], 'xy').total).toBe(0)
      // 정규식 글자는 글자 그대로
      expect(find(['f(x)=abc'], 'f(x)=a.c').total).toBe(0)
      expect(find(['f(x)=a.c [1]'], 'f(x)=a.c [1]').total).toBe(1)
    })

    it('나뉜 낱말 · 이은 낱말 · 수의 가운데에서 시작하거나 끝나는 구절은 찾은 것으로 하지 않는다', () => {
      for (const [page, q] of [
        ['This is an un-\nstable phase.', 'stable phase'], ['a non-linear response', 'linear response'], ['the magnet-\nization here', 'the magnet'],
        ['the spin-1/2 chain', 'spin-1'], ['with S = 1/2 moments', 'S = 1'], ['gap is −0.53 meV', '0.53 meV'], ['errors below 10−9.', 'errors below 10'],
        ['gap is −\n0.53 meV', '0.53 meV'], ['gap is − 0.53 meV', '0.53 meV'], ['S = 1/\n2 moments', 'S = 1'], ['about 10−\n3 of it', 'about 10'], ['is 0.53 meV', '.53 meV'],
        ['We can’t exclude it', 'We can'], ['E = −J cos k', 'J cos k'], ['non‑stable phase', 'stable phase'], ['J2 = 0.5', '2 = 0.5'], ['ratio 1:2', 'ratio 1'],
      ] as const) expect([q, find([page], q).total]).toEqual([q, 0])
      expect(find(['This is un-', 'stable phase.'], 'stable phase').total).toBe(0)
      // 낱말째로 옮기면 찾는다
      expect(find(['an un-\nstable phase, spin-1/2 chain'], 'unstable phase, spin-1/2 chain').total).toBe(1)
      for (const [page, q] of [
        ['a non-Abelian phase', 'non-\nAbelian phase'], ['the X-ray data', 'the X-\nray data'], ['in order – The gap', 'order –\nThe gap'], ['the mag\u00ADnetic order', 'the magnetic order'],
        ['Size: 12 sites, 0.5, 2 K', '12 sites, 0.5'], ['약10개의 자리', '10개의 자리'], ['about 12 meV.', 'about 12'],
      ] as const) expect([q, find([page], q).total]).toEqual([q, 1])
    })

    it('긴 한국어 구절도 찾는다', () => {
      const long = '바닥상태의 얽힘 엔트로피는 경계의 길이에 비례한다 '.repeat(40).slice(0, 995).trim()
      expect(find([`앞 글. ${long.replace(/얽힘/g, '얽\n힘')} 뒤 글`], long).total).toBe(1)
    })

    it('쪽을 넘는 구절은 두 쪽을 함께 알리고, 많으면 앞의 다섯만 준다', () => {
      expect(find(['the ground', 'state is unique'], 'ground state').hits).toEqual([{ page: 1, endPage: 2, before: 'the ', match: 'ground state', after: ' is unique' }])
      const many = find(['spin '.repeat(9)], 'spin')
      expect(many.total).toBe(9)
      expect(many.hits).toHaveLength(5)
    })

    it('글을 뽑지 못한 쪽을 「찾지 못함」과 가른다', () => {
      expect(find(['a', ' ', 'b'], 'zzz').noText).toEqual([2])
      expect(find(['the ground', '', 'state is unique'], 'ground state').total).toBe(0)
      expect(() => find(['', ''], 'a')).toThrow(/No text|글을 뽑지/)
      expect(() => find(['a', ''], 'a', 2, 2)).toThrow(/No text|글을 뽑지/)
      expect(() => find(['a'], '  ')).toThrow(/empty|비어/)
    })

    it('API와 도구가 예제 논문에서 찾고, PDF가 없는 키는 까닭을 돌려준다 (C1 · C2)', async () => {
      const lib = path.join(tmp, 'paper-text-lib')
      fs.mkdirSync(lib)
      fs.writeFileSync(path.join(lib, 'references.bib'), ['doeStructurePlanar2004', 'noPdfHere2020'].map((k) => `@article{${k},\n  title = {T},\n  year = {2004},\n}\n`).join(''))
      app.registry.setLibrary(lib)
      await app.inject({ method: 'PUT', url: '/api/papers/folders', payload: { folders: [path.join(import.meta.dirname, '../../../fixtures/sandbox-papers/pdf')] } })
      const get =(key: string, q: string) => app.inject({ method: 'GET', url: `/api/papers/${key}/text?find=${encodeURIComponent(q)}` })
      const hit = await get('doeStructurePlanar2004', 'if and only if every Kempe chain is short')
      expect(hit.statusCode).toBe(200)
      expect(hit.json().found).toMatchObject({ total: 1, hits: [{ page: 1 }] })
      expect((await get('doeStructurePlanar2004', 'if every Kempe chain is long')).json().found.total).toBe(0)
      const none = await get('noPdfHere2020', 'a')
      expect(none.statusCode).toBe(404)
      expect(none.json().error).toMatch(/noPdfHere2020의 PDF가|No PDF for noPdfHere2020/)

      expect(await readPaperText({ key: 'doeStructurePlanar2004', find: 'every Kempe\nchain is short' })).toMatch(/found 1 time.*\n\n\[page 1\]\n.*>>>every Kempe chain is short<<</)
      expect(await readPaperText({ key: 'doeStructurePlanar2004', find: 'no such words' })).toContain('Not found in pages 1-1 of 1')
      expect(await readPaperText({ key: 'noPdfHere2020', find: 'a' })).toContain(none.json().error)
    })
  })

  it('실제 PDF에서 쪽마다 글을 뽑는다', async () => {
    const pages = await pdfPages(path.join(import.meta.dirname, '../../../fixtures/sandbox-papers/pdf/readerGraph2010.pdf'))
    expect(pages.length).toBeGreaterThan(0)
    expect(pages.join(' ').trim().length).toBeGreaterThan(0)
  })

  it('라이브러리에 없거나 PDF가 없는 키는 404와 까닭을 돌려준다', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/papers/noSuchKey2099/text' })
    expect(r.statusCode).toBe(404)
    expect(r.json().error).toMatch(/noSuchKey2099|No such paper|논문이 없습니다/)
  })
})

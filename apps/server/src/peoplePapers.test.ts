import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { usePaperFetcher } from './paperAdd.js'
import { freshCount, markPapers, mergePersonFiles, movePerson, photoFile, readPeoplePapers, refreshPersonPapers, useS2Wait } from './peoplePapers.js'
useS2Wait(async () => undefined)

const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-people-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
afterEach(() => usePaperFetcher(async () => new Response('', { status: 599 })))

const now = Date.parse('2026-10-19T00:00:00Z')
const entry = (id: string, date: string, authors: string[], title = `Paper ${id}`) =>
  `<entry><id>http://arxiv.org/abs/${id}v1</id><published>${date}T10:00:00Z</published><title>${title}</title>${authors.map((a) => `<author><name>${a}</name></author>`).join('')}</entry>`

describe('이름을 고친 사람의 사진 · 새 논문', () => {
  it('사진도 새 논문도 없던 사람이 뺀 사람의 이름을 받아도, 뺀 사람의 것이 보이지도 지워지지도 않는다', async () => {
    const d = fs.mkdtempSync(path.join(dir, 'move-'))
    fs.mkdirSync(path.join(d, 'people'))
    fs.writeFileSync(photoFile(d, 'gone'), 'photo')
    usePaperFetcher(async () => new Response(`<feed>${entry('2610.00001', '2026-10-10', ['Ada E. Example'])}</feed>`))
    const gone = await refreshPersonPapers(d, 'gone', { name: 'Ada E. Example' }, { now })
    movePerson(d, 'kept', 'gone')
    expect(fs.existsSync(photoFile(d, 'gone'))).toBe(false)
    expect(fs.readFileSync(photoFile(d, 'kept'), 'utf8')).toBe('photo')
    expect(readPeoplePapers(d)).toEqual({ kept: gone })
  })
})

describe('사람 페이지의 새 논문', () => {
  it('arXiv: 이름 첫 글자까지 맞는 저자의 최근 90일 논문만, 처음 찾은 것은 본 것으로', async () => {
    const urls: string[] = []
    usePaperFetcher(async (url) => {
      urls.push(url)
      return new Response(`<feed>${entry('2610.00001', '2026-10-10', ['Ada E. Example', 'Bea Sample'])}${entry('2610.00002', '2026-10-11', ['Adam Example'])}${entry('2601.00003', '2026-01-02', ['Ada Example'])}${entry('2610.00004', '2026-10-12', ['Zed Example'])}</feed>`)
    })
    const e = await refreshPersonPapers(dir, 'ada-e-example', { name: 'Ada E. Example', aliases: ['A. Example'] }, { now })
    expect(decodeURIComponent(urls[0]!)).toContain('search_query=au:example_a')
    expect(e.source).toBe('arxiv')
    // Adam도 성 · 첫 글자가 같아 걸린다(그래서 「제외」와 Semantic Scholar ID가 있다). 90일 밖 · 다른 첫 글자는 빠진다
    expect(e.papers.map((p) => p.arxiv)).toEqual(['2610.00002', '2610.00001'])
    expect(freshCount(e)).toBe(0)
  })

  it('한글 이름은 arXiv에 보내지 않는다: 빈 저자가 섞이면 영문 이름까지 거절된다', async () => {
    const urls: string[] = []
    usePaperFetcher(async (url) => { urls.push(decodeURIComponent(url)); return new Response('<feed></feed>') })
    await refreshPersonPapers(dir, 'yesi-hong', { name: 'Yesi Hong', aliases: ['홍예시'] }, { now })
    expect(urls[0]).toContain('search_query=au:hong_y&')
    const only = await refreshPersonPapers(dir, '홍예시', { name: '홍예시' }, { now })
    expect(urls).toHaveLength(1)
    expect(only.error).toBeUndefined()
  })

  it('프로필을 합치면 새 논문 기록을 모으고, 다른 쪽에 보이던 논문은 다시 보인다', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-merge-'))
    const paper = (id: string, date: string) => ({ id, title: id, date, authors: [], url: `https://example.org/${id}` })
    const e = (papers: object[], seen: string[], hidden: string[]) => ({ at: 1, source: 'arxiv', key: 'k', papers, seen, hidden })
    fs.writeFileSync(path.join(d, 'people-papers.json'), JSON.stringify({
      gone: e([paper('a', '2026-10-02'), paper('b', '2026-10-01')], ['a'], ['b']), kept: e([paper('a', '2026-10-02')], [], ['a', 'c']),
    }))
    mergePersonFiles(d, 'gone', 'kept')
    const cache = readPeoplePapers(d)
    expect(Object.keys(cache)).toEqual(['kept'])
    expect(cache.kept).toMatchObject({ seen: ['a'], hidden: ['c', 'b'] })
    expect(cache.kept!.papers.map((p) => p.id)).toEqual(['a', 'b'])
    fs.rmSync(d, { recursive: true, force: true })
  })

  it('하루 안에는 다시 찾지 않고, 하루가 지나면 새로 나온 논문만 새것이며 숨긴 것은 세지 않는다', async () => {
    let calls = 0
    usePaperFetcher(async () => { calls++; return new Response(`<feed>${entry('2610.00009', '2026-10-19', ['Ada Example'])}${entry('2610.00001', '2026-10-10', ['Ada E. Example'])}</feed>`) })
    await refreshPersonPapers(dir, 'ada-e-example', { name: 'Ada E. Example', aliases: ['A. Example'] }, { now: now + 60_000 })
    expect(calls).toBe(0)
    const e = await refreshPersonPapers(dir, 'ada-e-example', { name: 'Ada E. Example', aliases: ['A. Example'] }, { now: now + 25 * 3600_000 })
    expect(calls).toBe(1)
    expect(freshCount(e)).toBe(1)
    markPapers(dir, 'ada-e-example', { hide: 'arxiv:2610.00009' })
    expect(freshCount(readPeoplePapers(dir)['ada-e-example'])).toBe(0)
  })

  it('찾는 동안 누른 「제외」를 잃지 않는다', async () => {
    const person = { name: 'Bo Example' }
    usePaperFetcher(async () => new Response(`<feed>${entry('2610.00021', '2026-10-15', ['Bo Example'])}</feed>`))
    await refreshPersonPapers(dir, 'bo-example', person, { now })
    usePaperFetcher(async () => {
      markPapers(dir, 'bo-example', { hide: 'arxiv:2610.00021' })
      return new Response(`<feed>${entry('2610.00022', '2026-10-19', ['Bo Example'])}${entry('2610.00021', '2026-10-15', ['Bo Example'])}</feed>`)
    })
    const e = await refreshPersonPapers(dir, 'bo-example', person, { now: now + 25 * 3600_000 })
    expect(e.hidden).toContain('arxiv:2610.00021')
    expect(readPeoplePapers(dir)['bo-example']!.hidden).toContain('arxiv:2610.00021')
  })

  it('Semantic Scholar 저자 ID가 있으면 그 ID로 찾고(찾는 법이 바뀌면 바로), 실패하면 지난 결과를 남긴다', async () => {
    usePaperFetcher(async (url) => {
      expect(url).toContain('/author/12345/papers')
      return Response.json({ data: [
        { paperId: 'p1', title: 'Kempe chains', publicationDate: '2026-10-01', externalIds: { ArXiv: '2610.01234', DOI: '10.1/x' }, authors: [{ name: 'Ada Example' }] },
        { paperId: 'p2', title: 'Old one', publicationDate: '2025-01-01', externalIds: null, authors: [] },
        { paperId: 'p3', title: 'No arXiv', publicationDate: '2026-09-30', externalIds: {}, authors: [{ name: 'Ada Example' }], url: 'https://www.semanticscholar.org/paper/p3' },
      ] })
    })
    const e = await refreshPersonPapers(dir, 'ada-e-example', { name: 'Ada E. Example', s2: '12345' }, { now: now + 26 * 3600_000 })
    expect(e.source).toBe('s2')
    expect(e.papers.map((p) => p.id)).toEqual(['arxiv:2610.01234', 's2:p3'])
    expect(e.papers[0]).toMatchObject({ doi: '10.1/x', url: 'https://arxiv.org/abs/2610.01234' })

    usePaperFetcher(async () => new Response('', { status: 503 }))
    const failed = await refreshPersonPapers(dir, 'ada-e-example', { name: 'Ada E. Example', s2: '12345' }, { now: now + 60 * 3600_000 })
    expect(failed.error).toContain('503')
    expect(failed.papers).toHaveLength(2)
    // 요청이 많음(429)은 두 번 더 해 보고, 그래도 안 되면 한 시간 뒤에 다시 찾는다
    let tries = 0
    usePaperFetcher(async () => { tries++; return new Response('', { status: 429 }) })
    const busy = await refreshPersonPapers(dir, 'ada-e-example', { name: 'Ada E. Example', s2: '12345' }, { now: now + 90 * 3600_000 })
    expect(tries).toBe(3)
    expect(busy.error).toMatch(/요청이 많아|busy/)
    expect(await refreshPersonPapers(dir, 'ada-e-example', { name: 'Ada E. Example', s2: '12345' }, { now: now + 91.5 * 3600_000 })).not.toBe(busy)
  })
})

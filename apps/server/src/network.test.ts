import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { usePaperFetcher } from './paperAdd.js'
import { moveOldIds, photoFile, photoStamp, useS2Wait } from './peoplePapers.js'
import { app, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

describe('네트워킹 (사람과 노트 참고 문헌의 논문)', () => {
  it('저자와 소속의 사람이 저절로 들어오고, 사람 페이지에 그 사람이 저자인 bib 항목이 보인다', async () => {
    fs.writeFileSync(path.join(repo, 'refs.bib'), [
      '@article{ex2022, title = {Discharging rules}, author = {Collaborator, Ben and Sample, Bea}, year = {2022}, eprint = {0000.00001}}',
      '@article{other, title = {Something else}, author = {Example, Eve-Ann}, year = {2020}}',
      '',
    ].join('\n'))
    const list = (await app.inject({ method: 'GET', url: '/api/network' })).json()
    expect(list.people.map((p: { id: string }) => p.id)).toContain('ben-collaborator')

    const ben = (await app.inject({ method: 'GET', url: '/api/network/people/ben-collaborator' })).json()
    expect(ben.person.author).toBe(true)
    expect(ben.papers.map((p: { key: string }) => p.key)).toEqual(['ex2022'])
    expect(ben.papers[0].where[0].rid).toBe('sample-research')
  })

  it('사람을 더하고 빼면 앱 설정에 남는다', async () => {
    const put = await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Bea Sample' }] } })
    expect(put.statusCode).toBe(200)
    const bea = (await app.inject({ method: 'GET', url: '/api/network/people/bea-sample' })).json()
    expect(bea.person.added).toBe(true)
    expect(bea.papers.map((p: { key: string }) => p.key)).toEqual(['ex2022'])

    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [] } })
    expect((await app.inject({ method: 'GET', url: '/api/network/people/bea-sample' })).statusCode).toBe(404)
    expect((await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: 'x' } })).statusCode).toBe(400)
  })

  it('같은 이름의 사람이 둘이 되는 저장은 거절하고 아무도 잃지 않는다', async () => {
    const put = (people: object[]) => app.inject({ method: 'PUT', url: '/api/network/people', payload: { people } })
    await put([{ name: 'Bea Sample', note: '먼저 있던 사람' }, { name: 'Cy Advisor' }])
    expect((await put([{ name: 'Bea Sample', note: '먼저 있던 사람' }, { name: 'bea  sample' }])).statusCode).toBe(409)
    const { people } = (await app.inject({ method: 'GET', url: '/api/network' })).json()
    expect(people.filter((p: { added: boolean }) => p.added).map((p: { name: string }) => p.name).sort()).toEqual(['Bea Sample', 'Cy Advisor'])
  })

  it('한도를 넘는 저장은 까닭과 함께 거절하고, 전에 저장한 것은 그대로 둔다 (12/27 피드백)', async () => {
    const put = (people: object[]) => app.inject({ method: 'PUT', url: '/api/network/people', payload: { people } })
    const saved = async () => (await app.inject({ method: 'GET', url: '/api/network' })).json().people.filter((p: { added: boolean }) => p.added)
    const hundred = Array.from({ length: 100 }, (_, i) => ({ name: `Person N${i}`, ...(i === 0 && { note: '가'.repeat(200) }) }))
    try {
      expect((await put(hundred)).statusCode).toBe(200)
      const tooMany = await put([...hundred, { name: 'One More' }])
      expect(tooMany.statusCode).toBe(400)
      expect(tooMany.json().error).toContain('100명까지')
      const longNote = await put([{ name: 'Person N0', note: '가'.repeat(500) }])
      expect(longNote.statusCode).toBe(400)
      expect(longNote.json().error).toBe('한 줄 메모: 200자까지 저장할 수 있습니다 (지금 500자)')
      // 목록에 없던 노트 저자의 논문을 제외하면 사람이 하나 는다: 그 길도 말없이 버리지 않는다
      const hide = await app.inject({ method: 'POST', url: '/api/network/people/ben-collaborator/papers', payload: { paper: 'arxiv:000000001' } })
      expect(hide.statusCode).toBe(400)
      expect(await saved()).toHaveLength(100)
      expect((await saved())[0].note).toHaveLength(200)
    } finally { await put([]) }
  })

  it('노트 저자도 한도를 넘으면 거절하고 그대로 둔다', async () => {
    const before = (await app.inject({ method: 'GET', url: '/api/latex-setup' })).json().authors
    const put = await app.inject({ method: 'PUT', url: '/api/authors', payload: { authors: [{ name: 'Ben Collaborator', affiliations: Array.from({ length: 11 }, (_, i) => `Institute ${i}`) }] } })
    expect(put.statusCode).toBe(400)
    expect(put.json().error).toBe('소속: 10개까지 저장할 수 있습니다 (지금 11개)')
    expect((await app.inject({ method: 'GET', url: '/api/latex-setup' })).json().authors).toEqual(before)
  })

  it('이름을 고치면 사진이 새 이름의 사람을 따라간다', async () => {
    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Cy Advisor' }] } })
    await app.inject({ method: 'PUT', url: '/api/network/people/cy-advisor/photo', payload: { data: `data:image/jpeg;base64,${Buffer.from('jpg').toString('base64')}` } })
    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Cyrus Advisor' }], renamed: { from: 'cy-advisor', to: 'cyrus-advisor' } } })
    expect((await app.inject({ method: 'GET', url: '/api/network/people/cyrus-advisor' })).json().person.photo).toBeGreaterThan(0)
    expect((await app.inject({ method: 'GET', url: '/api/network/people/cy-advisor/photo' })).statusCode).toBe(404)
  })

  it('뺀 사람의 사진이 남은 이름으로 고쳐도 제 사진이 따라간다', async () => {
    const put = (people: object[], renamed?: object) => app.inject({ method: 'PUT', url: '/api/network/people', payload: { people, renamed } })
    const photo = (id: string, bytes: string) => app.inject({ method: 'PUT', url: `/api/network/people/${id}/photo`, payload: { data: `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}` } })
    await put([{ name: 'Gone Person' }, { name: 'Dee Kept' }])
    await photo('gone-person', 'gone')
    await photo('dee-kept', 'dee')
    await put([{ name: 'Dee Kept' }])
    await put([{ name: 'Gone Person' }], { from: 'dee-kept', to: 'gone-person' })
    expect((await app.inject({ method: 'GET', url: '/api/network/people/gone-person/photo' })).body).toBe('dee')
  })

  it('옛 id로 저장한 사진은 그 id를 쓰던 사람이 하나일 때만 새 id로 옮긴다', () => {
    const hong = { id: '홍길동', name: '홍길동' }, li = { id: 'u674eu96f7', name: '李雷' }
    const withPhoto = (name: string) => { const dir = path.join(tmp, name); fs.mkdirSync(path.join(dir, 'people'), { recursive: true }); fs.writeFileSync(photoFile(dir, 'person'), 'jpg'); return dir }
    const two = withPhoto('old-ids-two'), one = withPhoto('old-ids-one')
    moveOldIds(two, [hong, li])
    expect(photoStamp(two, 'person')).toBeGreaterThan(0)
    moveOldIds(one, [hong, { id: 'ada-e-example', name: 'Ada E. Example' }])
    expect(photoStamp(one, 'person')).toBeUndefined()
    expect(photoStamp(one, hong.id)).toBeGreaterThan(0)
  })

  it('다시 켤 때는 옮기지 않아, 뺀 사람의 사진이 나중에 더한 사람에게 붙지 않는다', async () => {
    const configDir = path.join(tmp, 'config'), marker = path.join(configDir, 'people', '.ids-moved')
    expect(fs.existsSync(marker)).toBe(true)
    fs.writeFileSync(photoFile(configDir, 'a'), 'jpg') // 뺀 사람 "A"의 사진
    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: '李 A' }] } })
    const again = buildApp({ configDir })
    try {
      const { people } = (await again.inject({ method: 'GET', url: '/api/network' })).json()
      const li = people.find((p: { name: string }) => p.name === '李 A')
      expect(li).toBeTruthy()
      expect(li.photo).toBeUndefined()
    } finally { await again.close() }
  })

  it('등록 추천은 bib에서 아는 것(편 수, 다른 이름, 최근 논문, 있는 곳)만 주고, 사람 페이지는 함께 쓴 사람을 준다', async () => {
    fs.writeFileSync(path.join(repo, 'refs.bib'), [
      '@article{a, title = {First}, author = {Tester, Theo and Collaborator, Ben}, year = {2019}}',
      '@article{b, title = {Second}, author = {Tester, T. and Sample, Bea}, year = {2021}}',
      '',
    ].join('\n'))
    const { suggestions } = (await app.inject({ method: 'GET', url: '/api/network/suggestions' })).json()
    const kato = suggestions.find((s: { name: string }) => s.name === 'Theo Tester')
    expect(kato).toMatchObject({ count: 2, aliases: ['T. Tester'], latest: { title: 'Second', year: '2021' }, where: ['예제 연구 — 5색 정리 재유도'] })

    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Theo Tester', affiliations: ['Example University'], email: 'k@x.jp' }] } })
    const page = (await app.inject({ method: 'GET', url: '/api/network/people/theo-tester' })).json()
    expect(page.person).toMatchObject({ affiliations: ['Example University'], orgs: ['Example University'], email: 'k@x.jp' })
    expect(page.coauthors).toEqual([{ id: 'ben-collaborator', name: 'Ben Collaborator', count: 1 }])
  })

  it('다른 사람의 논문을 제외하면 그 사람의 목록 · 공저자에서 빠지고, 목록을 다시 저장해도 남으며, 복원된다', async () => {
    fs.writeFileSync(path.join(repo, 'refs.bib'), [
      '@article{mine, title = {Mine}, author = {Tester, Theo and Collaborator, Ben}, year = {2021}}',
      '@article{namesake, title = {By a namesake}, author = {Tester, Tina and Collaborator, Ben}, year = {2022}, eprint = {2201.00001}}',
      '',
    ].join('\n'))
    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Theo Tester' }] } })
    const page = async (id = 'theo-tester') => (await app.inject({ method: 'GET', url: `/api/network/people/${id}` })).json()
    const keys = (list: { key: string }[]) => list.map((p) => p.key)
    const wrong = (await page()).papers.find((p: { key: string }) => p.key === 'namesake')
    const set = (excluded: boolean, id = 'theo-tester') => app.inject({ method: 'POST', url: `/api/network/people/${id}/papers`, payload: { paper: wrong.id, excluded } })
    expect((await set(true)).statusCode).toBe(200)
    expect(keys((await page()).papers)).toEqual(['mine'])
    expect(keys((await page()).excluded)).toEqual(['namesake'])
    expect((await page()).coauthors[0]).toMatchObject({ id: 'ben-collaborator', count: 1 })
    expect((await page('ben-collaborator')).coauthors).toEqual([{ id: 'theo-tester', name: 'Theo Tester', count: 1 }])
    // 화면은 목록을 통째로 저장한다: 받은 excluded를 돌려보내면 남는다
    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Theo Tester', star: true, excluded: (await page()).person.excluded }] } })
    expect(keys((await page()).excluded)).toEqual(['namesake'])
    await set(false)
    expect(keys((await page()).papers)).toEqual(['namesake', 'mine'])
    // 저자는 사람 목록에 따로 없어도 제외할 수 있다
    await set(true, 'ben-collaborator')
    expect(keys((await page('ben-collaborator')).papers)).toEqual(['mine'])
    await set(false, 'ben-collaborator')
  })

  it('프로필 합치기: 저자와 사람을 하나로 하고, 두 쪽의 값 · 사진 · 새 논문을 남기며, 이름이 아닌 것은 거절한다', async () => {
    const before = (await app.inject({ method: 'GET', url: '/api/latex-setup' })).json().authors
    const configDir = path.join(tmp, 'config')
    try {
      await app.inject({ method: 'PUT', url: '/api/authors', payload: { authors: [
        { name: '홍예시', email: 'me@example.org', affiliations: ['Example University'] },
        { name: 'Yesi Hong', email: 'hong@uni.example', affiliations: ['Example Institute'], corresponding: true }, { name: 'Ben Collaborator', affiliations: [] },
      ] } })
      await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Yesi Hong', tags: ['Graph Theory'], aliases: ['Y. Hong'] }, { name: 'Theo Tester' }] } })
      const id = encodeURIComponent('홍예시')
      await app.inject({ method: 'PUT', url: `/api/network/people/${id}/photo`, payload: { data: `data:image/jpeg;base64,${Buffer.from('me').toString('base64')}` } })
      const merge = (payload: object) => app.inject({ method: 'POST', url: `/api/network/people/${id}/merge`, payload })
      expect((await merge({ other: 'yesi-hong', name: 'Someone Else' })).statusCode).toBe(400)
      expect((await merge({ other: '홍예시', name: '홍예시' })).statusCode).toBe(400)
      expect((await merge({ other: 'nobody', name: '홍예시' })).statusCode).toBe(404)
      expect((await merge({ other: 'yesi-hong', name: 'Yesi Hong' })).statusCode).toBe(200)

      const { people } = (await app.inject({ method: 'GET', url: '/api/network' })).json()
      expect(people.map((p: { name: string }) => p.name)).toEqual(['Yesi Hong', 'Ben Collaborator', 'Theo Tester'])
      expect(people[0]).toMatchObject({ author: true, email: 'me@example.org', emails: ['hong@uni.example'], affiliations: ['Example University', 'Example Institute'], aliases: ['홍예시', 'Y. Hong'], tags: ['Graph Theory'], photo: expect.any(Number) })
      expect((await app.inject({ method: 'GET', url: `/api/network/people/${id}` })).statusCode).toBe(404)
      expect((await app.inject({ method: 'GET', url: '/api/latex-setup' })).json().authors[0].corresponding).toBe(true)
    } finally {
      fs.rmSync(photoFile(configDir, 'yesi-hong'), { force: true })
      await app.inject({ method: 'PUT', url: '/api/authors', payload: { authors: before } })
      await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [] } })
    }
  })

  it('같은 논문은 DOI · arXiv · 제목 가운데 하나만 같아도 한 편으로 세고, 한글 제목의 다른 논문은 합치지 않는다', async () => {
    fs.writeFileSync(path.join(repo, 'refs.bib'), [
      '@article{a, title = {Same Work}, author = {Tester, Theo}, year = {2019}, doi = {10.1/a}}',
      '@article{b, title = {Same work, published}, author = {Tester, Theo}, year = {2020}, doi = {10.1/A}, eprint = {2001.00001}}',
      '@article{c, title = {same-work}, author = {Tester, Theo}, year = {2021}}',
      '@article{d, title = {격자의 색칠}, author = {Tester, Theo}, year = {2022}}',
      '@article{e, title = {평면 그래프}, author = {Tester, Theo}, year = {2023}}',
      '',
    ].join('\n'))
    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Theo Tester' }] } })
    const page = (await app.inject({ method: 'GET', url: '/api/network/people/theo-tester' })).json()
    expect(page.papers.map((p: { key: string }) => p.key)).toEqual(['e', 'd', 'a'])
  })
})

describe('분야 이름표 새 분류로 읽기', () => {
  it('옛 이름은 새 분류 이름으로, 겹치면 하나로, 모르는 이름은 그대로', async () => {
    const { renameTags } = await import('./routes/network.js')
    expect(renameTags(['Quantum Many-Body Theory', 'Condensed Matter', 'Anyons', 'Quantum Information'])).toEqual(['Quantum Many-Body', 'Anyons', 'Quantum Information Theory'])
  })

  it('사람 페이지 (10/19): 사진을 넣고 빼고, 찾지 않는 모드의 새 논문은 저장된 것만, 나오는 곳에 이름이 든 기록', async () => {
    fs.writeFileSync(path.join(repo, 'refs.bib'), '@article{ex2022, title = {Discharging rules}, author = {Collaborator, Ben and Sample, Bea}, year = {2022}, eprint = {0000.00001}}\n')
    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Bea Sample', s2: '777' }] } })
    const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64')
    const put = await app.inject({ method: 'PUT', url: '/api/network/people/bea-sample/photo', payload: { data: png } })
    expect(put.statusCode).toBe(200)
    const bea = put.json().people.find((p: { id: string }) => p.id === 'bea-sample')
    expect(bea).toMatchObject({ s2: '777', photo: expect.any(Number) })
    const img = await app.inject({ method: 'GET', url: '/api/network/people/bea-sample/photo' })
    expect(img.headers['content-type']).toBe('image/png')
    expect((await app.inject({ method: 'PUT', url: '/api/network/people/bea-sample/photo', payload: { data: 'data:text/html;base64,AA==' } })).statusCode).toBe(400)
    await app.inject({ method: 'DELETE', url: '/api/network/people/bea-sample/photo' })
    expect((await app.inject({ method: 'GET', url: '/api/network/people/bea-sample/photo' })).statusCode).toBe(404)

    // 테스트 앱은 바깥에 묻지 않는다: 저장된 것(people-papers.json)만 돌려준다
    fs.writeFileSync(path.join(tmp, 'config', 'people-papers.json'), JSON.stringify({ 'bea-sample': { at: 1, source: 's2', key: 's2:777', seen: ['arxiv:1'], hidden: ['arxiv:3'], papers: [
      { id: 'arxiv:2', title: 'New one', date: '2026-10-10', authors: ['Bea Sample'], arxiv: '2610.2', url: 'https://arxiv.org/abs/2610.2' },
      { id: 'arxiv:1', title: 'Discharging rules', date: '2026-10-01', authors: ['Bea Sample'], arxiv: '0000.00001', url: 'https://arxiv.org/abs/0000.00001' },
      { id: 'arxiv:3', title: 'Namesake', date: '2026-10-02', authors: ['B. Sample'], url: 'https://arxiv.org/abs/3' },
    ] } }))
    const np = (await app.inject({ method: 'GET', url: '/api/network/people/bea-sample/new-papers' })).json()
    expect(np).toMatchObject({ live: false, source: 's2', hidden: 1 })
    expect(np.papers.map((p: { id: string; fresh: boolean; inLibrary: boolean }) => [p.id, p.fresh, p.inLibrary])).toEqual([['arxiv:2', true, false], ['arxiv:1', false, true]])
    expect((await app.inject({ method: 'GET', url: '/api/network' })).json().people.find((p: { id: string }) => p.id === 'bea-sample').newPapers).toBe(1)
    await app.inject({ method: 'POST', url: '/api/network/people/bea-sample/new-papers/seen' })
    expect((await app.inject({ method: 'GET', url: '/api/network' })).json().people.find((p: { id: string }) => p.id === 'bea-sample').newPapers).toBeUndefined()

    await app.inject({ method: 'POST', url: '/api/researches/sample-research/comments/project', payload: { kind: '메모', title: 'p', text: 'Bea Sample에게 그림 물어보기' } })
    const page = (await app.inject({ method: 'GET', url: '/api/network/people/bea-sample' })).json()
    const here = page.appears.find((a: { rid: string }) => a.rid === 'sample-research')
    expect(here.papers).toBeGreaterThan(0)
    expect(here.records.map((r: { text: string }) => r.text)).toContain('Bea Sample에게 그림 물어보기')
    await app.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [] } })
  })
})

describe('새 논문 찾기 (실사용 앱: peoplePapersMs)', () => {
  afterEach(() => { vi.useRealTimers(); usePaperFetcher(async () => new Response('', { status: 599 })); useS2Wait((ms) => new Promise((r) => setTimeout(r, ms))) })
  const feed = (id: string, name: string) => `<feed><entry><id>http://arxiv.org/abs/${id}v1</id><published>${new Date().toISOString()}</published><title>Paper ${id}</title><author><name>${name}</name></author></entry></feed>`

  it('사람마다 하루가 지난 것만 4초 간격으로 다시 찾고, 사람 페이지는 그 자리에서 찾으며, 「제외」은 목록에서 빠진다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    useS2Wait(async () => undefined)
    const configDir = path.join(tmp, 'config-live')
    const urls: string[] = []
    usePaperFetcher(async (url) => { urls.push(decodeURIComponent(url)); return new Response(feed('2610.00031', 'Cy Fresh')) })
    const live = buildApp({ configDir, peoplePapersMs: 6 * 60 * 60_000 })
    try {
      await live.inject({ method: 'PUT', url: '/api/network/people', payload: { people: [{ name: 'Cy Fresh' }, { name: 'Di Recent' }] } })
      // Cy 말고는 모두 방금 찾았다: 하루가 지나지 않아 건너뛴다
      const ids: string[] = (await live.inject({ method: 'GET', url: '/api/network' })).json().people.map((p: { id: string }) => p.id)
      expect(ids).toContain('di-recent')
      const recent = { at: Date.now(), source: 'arxiv', key: 'stale-key', seen: [], hidden: [], papers: [] }
      fs.writeFileSync(path.join(configDir, 'people-papers.json'), JSON.stringify(Object.fromEntries(ids.filter((id) => id !== 'cy-fresh').map((id) => [id, recent]))))
      await vi.advanceTimersByTimeAsync(59_999)
      expect(urls).toEqual([])
      await vi.advanceTimersByTimeAsync(1 + 4000 + 60_000)
      expect(urls).toHaveLength(1)
      expect(urls[0]).toContain('au:fresh_c')

      const np = (await live.inject({ method: 'GET', url: '/api/network/people/cy-fresh/new-papers' })).json()
      expect(np).toMatchObject({ live: true, source: 'arxiv', hidden: 0 })
      expect(np.papers.map((p: { id: string }) => p.id)).toEqual(['arxiv:2610.00031'])
      expect(urls).toHaveLength(1)

      const hide = await live.inject({ method: 'POST', url: '/api/network/people/cy-fresh/new-papers/hide', payload: { paper: 'arxiv:2610.00031' } })
      expect(hide.statusCode).toBe(200)
      const after = (await live.inject({ method: 'GET', url: '/api/network/people/cy-fresh/new-papers' })).json()
      expect(after).toMatchObject({ papers: [], hidden: 1 })
      expect((await live.inject({ method: 'POST', url: '/api/network/people/cy-fresh/new-papers/hide', payload: {} })).statusCode).toBe(400)
    } finally { await live.close() }
  })
})

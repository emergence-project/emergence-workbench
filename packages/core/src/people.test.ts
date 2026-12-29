import { describe, expect, it } from 'vitest'
import { isAuthorOf, mergePeople, nameKey, normalizePeople, orgOf, paperKeys, personId, sameReason, suggestPeople } from './people.js'

describe('네트워킹의 사람', () => {
  it('이름을 성과 첫 글자로 읽는다', () => {
    expect(nameKey('Example, Ada E.')).toEqual({ family: 'example', initial: 'a' })
    expect(nameKey('Ada E. Example')).toEqual({ family: 'example', initial: 'a' })
    expect(nameKey('Sch{\\"o}n, B.')).toEqual({ family: 'schon', initial: 'b' })
    expect(personId('Ada E. Example')).toBe('ada-e-example')
  })

  it('한글 · 한자 · 가나 · 키릴 이름도 저마다 다른 id를 받아, 둘째 사람이 목록에서 빠지지 않는다', () => {
    expect(personId('홍길동')).toBe('홍길동')
    expect(personId('홍길동'.normalize('NFD'))).toBe('홍길동')
    expect(personId('Bjørn Example')).toBe('bj-rn-example')
    const names = ['홍길동', '성춘향', '李雷', '韩梅梅', 'さくら', 'ざくろ', 'Иван Пример', 'Анна Пример', '李 A', '王 A']
    expect(new Set(names.map(personId)).size).toBe(names.length)
    // 사진 파일 이름(peoplePapers.ts photoFile)이 받는 글자만 쓴다
    for (const n of names) expect(personId(n)).toMatch(/^[a-z0-9가-힣-]+$/)
    expect(normalizePeople(names.map((name) => ({ name })))).toHaveLength(names.length)
  })

  it('bib author 줄에서 저자를 찾는다 (성이 같고 첫 글자가 같을 때만)', () => {
    const ada = { name: 'Ada E. Example' }
    expect(isAuthorOf(ada, 'Sample, Bea and Example, Ada E.')).toBe(true)
    expect(isAuthorOf(ada, 'Bea Sample and A. Example and others')).toBe(true)
    expect(isAuthorOf(ada, 'Example, Eve-Ann')).toBe(false)
    expect(isAuthorOf(ada, undefined)).toBe(false)
    expect(isAuthorOf({ name: 'Ady Example', aliases: ['Ada Example'] }, 'Example, Ada')).toBe(true)
  })

  it('목록을 고르고 같은 사람은 한 번만', () => {
    expect(normalizePeople([{ name: ' Ada  Example ' }, { name: 'ada example' }, { name: '' }, 3, { name: 'A', aliases: ['B', ''], note: 'x' }]))
      .toEqual([{ name: 'Ada Example' }, { name: 'A', aliases: ['B'], note: 'x' }])
    expect(normalizePeople('nope')).toEqual([])
    // 즐겨찾기는 true일 때만 남긴다
    expect(normalizePeople([{ name: 'A', star: true }, { name: 'B', star: 'yes' }])).toEqual([{ name: 'A', star: true }, { name: 'B' }])
  })

  it('분야 이름표를 고르고, 소속 줄에서 기관 이름만 뽑는다', () => {
    expect(normalizePeople([{ name: 'A', tags: ['그래프 이론', '그래프 이론', ''] }])).toEqual([{ name: 'A', tags: ['그래프 이론'] }])
    expect(orgOf('Department of Mathematics, Example Institute of Science and Technology, Example City 00000, Exland')).toBe('Example Institute of Science and Technology')
    expect(orgOf('Department of Computer Science, University of California, Davis, CA 95616, USA')).toBe('University of California')
    expect(orgOf('Example Institute for Advanced Study, Example City')).toBe('Example Institute for Advanced Study')
    expect(orgOf('Example Graph Lab')).toBe('Example Graph Lab')
  })

  it('소속·이메일·홈페이지를 받고, http 주소가 아닌 홈페이지는 버린다', () => {
    expect(normalizePeople([{ name: 'A B', affiliations: ['Example College', ' ', 'EXLAB'], email: ' a@b.c ', homepage: 'https://x.org' }, { name: 'C D', homepage: 'javascript:x' }]))
      .toEqual([{ name: 'A B', affiliations: ['Example College', 'EXLAB'], email: 'a@b.c', homepage: 'https://x.org' }, { name: 'C D' }])
  })

  it('참고 문헌에 자주 나오고 아직 없는 사람을 추천한다', () => {
    const authors = [
      'Example, Ada E. and Sample, Bea and Tester, Theo',
      'Sample, Bea and Example, Ada E.',
      'Bea Sample and Tester, T. and others',
      'Quill, Rowan and {Sample}, Bea',
      'Example, Ada E.',
    ]
    const s = suggestPeople(authors, [{ name: 'Ada E. Example' }])
    expect(s).toEqual([{ name: 'Bea Sample', count: 4 }, { name: 'Theo Tester', count: 2, aliases: ['T. Tester'] }])
    expect(suggestPeople(["D{\\'e}nes Sample", "Sample, D\\'enes"], [])).toEqual([{ name: 'Dénes Sample', count: 2 }])
  })
})

describe('프로필 합치기와 논문 제외', () => {
  it('같은 사람일 근거: 이메일 · Semantic Scholar ID · 성과 이니셜. 한글 이름과 영문 이름은 모른다', () => {
    expect(sameReason({ name: 'Bea Sample', email: 'B@x.org' }, { name: '배예시', emails: ['b@x.org'] })).toBe('email')
    expect(sameReason({ name: 'Bea Sample', s2: '7' }, { name: '배예시', s2: '7' })).toBe('s2')
    expect(sameReason({ name: 'Bea Sample' }, { name: 'B. Sample' })).toBe('name')
    expect(sameReason({ name: 'Bea Sample' }, { name: '배예시' })).toBeNull()
  })

  it('하나만 둘 수 있는 값은 앞의 것을 쓰고 뒤의 것은 메모에 남긴다. 자리는 앞에 있던 곳', () => {
    const r = mergePeople([], [{ name: 'Gus Grey' }, { name: 'B. Sample', homepage: 'https://b.example', s2: '2', note: 'later' }, { name: 'Bea Sample', homepage: 'https://a.example', s2: '1', star: true }, { name: 'Zed' }], 'bea-sample', 'b-sample', 'Bea Sample')
    expect(r.lost).toBe(false)
    expect(r.people.map((p) => p.name)).toEqual(['Gus Grey', 'Bea Sample', 'Zed'])
    expect(r.people[1]).toEqual({ name: 'Bea Sample', aliases: ['B. Sample'], note: 'later · https://b.example · Semantic Scholar 2', star: true, homepage: 'https://a.example', s2: '1' })
  })

  it('개수 제한에 걸려 잃는 것이 있으면 lost', () => {
    const affs = (k: string) => [1, 2, 3].map((n) => `${k}${n}`)
    expect(mergePeople([], [{ name: 'A B', affiliations: affs('x') }, { name: 'C D', affiliations: affs('y') }], 'a-b', 'c-d', 'A B').lost).toBe(true)
  })

  it('논문은 arXiv · DOI · 제목으로 가리킨다', () => {
    expect(paperKeys({ title: 'Same Work!', doi: '10.1/A' })).toEqual(['doi:101a', 'title:samework'])
    expect(paperKeys({ key: 'k' })).toEqual(['key:k'])
  })
})

// 명세 109 C3 · C4 · C6 · C8: 노트의 출처 링크를 만들고 읽는 함수
import { describe, expect, it } from 'vitest'
import { canPutInNote, claimLink, claimLinks, claimLinkState, claimParagraph, claimRefOf, markHash } from './claim-link.js'

const H = 'a'.repeat(64)
const ref = { task: '2026-12-22-fit', claim: 'C-05', mark: H }
const link = claimLink('지수 맞춤', ref)
const refs = (text: string) => claimLinks(text).map((l) => `${l.task} ${l.claim}`)
const mark = { version: 1, at: '2026-12-22 10:00', items: [{ kind: 'statement', hash: H }, { kind: 'file', path: 'a.csv', hash: H, git: false }], more: [] }

describe('출처 링크', () => {
  it('명세의 글 꼴로 만들고 다시 읽는다', () => {
    expect(link).toBe(`[지수 맞춤 · C-05](../tasks/2026-12-22-fit.md#claim=C-05&mark=${H})`)
    const text = `앞 글 ${link} 뒤`
    const [l] = claimLinks(text)
    expect(l).toMatchObject({ ...ref, text: '지수 맞춤 · C-05' })
    expect(text.slice(l!.start, l!.end)).toBe(link)
    expect(text.slice(l!.markAt, l!.markAt + 64)).toBe(H)
  })
  it('제목의 대괄호 · 줄바꿈이 링크를 깨뜨리지 않는다', () => {
    for (const title of ['[[노트]]의 x', 'a\nb', '끝 ]', '`x`']) expect(refs(claimLink(title, ref)), title).toEqual(['2026-12-22-fit C-05'])
  })
  it('노트가 어디 있든(경로가 달라도) 읽고, 다른 링크는 세지 않는다', () => {
    const to = (href: string) => `[x](${href}#claim=C-05&mark=${H})`
    expect(refs([to('../../../tasks/2026-12-22-fit.md'), to('tasks/2026-12-22-fit.md')].join('\n'))).toHaveLength(2)
    expect(refs([to('https://x.org/tasks/2026-12-22-fit.md'), to('../notes/2026-12-22-fit.md'), `!${link}`, `\\${link}`, link.replace(H, 'abc')].join('\n\n'))).toEqual([])
    expect(claimRefOf(`../tasks/2026-12-22-fit.md#claim=C-05&mark=${H}`)).toEqual(ref)
    expect(claimRefOf('../tasks/2026-12-22-fit.md')).toBeUndefined()
  })
  it('목록 · 인용 · 손으로 쓴 여러 문단의 링크도 센다', () => {
    expect(refs(`손으로 쓴 글.\n이어서 ${link}\n\n- 하나 ${link}\n\n    이어지는 문단 ${link}\n\n> 인용 ${link}`)).toHaveLength(4)
  })
  it('코드 안의 링크와 머리말은 세지 않는다', () => {
    const cases = [`\`\`\`\n${link}\n\`\`\``, `~~~md\n${link}\n~~~`, `글\n\n    ${link}\n`, `글 \`${link}\` 글`, `> \`\`\`\n> ${link}\n> \`\`\``, `---\nx: "${link}"\n---\n글`, `\`\`\`\n${link}`]
    for (const c of cases) expect(refs(c), c).toEqual([])
    expect(refs(`\`\`\`\nx\n\`\`\`\n\n${link}\n\n\`a\` ${link}`)).toHaveLength(2)
  })
})

describe('처음 꼴 (C2)', () => {
  const c = { statement: 'L=32에서 지수가 0.23이다', condition: 'L ≤ 32' }
  it('주장 문장 + 조건 + 출처 링크 한 문단', () => {
    expect(claimParagraph('지수 맞춤', c, ref, 'ko')).toBe(`L=32에서 지수가 0.23이다 (조건: L ≤ 32) ${link}`)
    expect(claimParagraph('지수 맞춤', { statement: 'x\n\ny' }, ref, 'en')).toBe(`x y ${link}`)
  })
  it('「없다」 주장은 조건의 검색 범위와 때가 같이 들어간다', () => {
    const none = { statement: '검색 범위 안에서 반례는 없다', condition: 'arXiv 2020-01~2026-12 · "counterexample" · 검색한 때 2026-12-17' }
    expect(claimParagraph('탐색', none, ref, 'ko')).toContain(none.condition)
  })
  it('문장 맨 앞이 제목이나 목록이 되지 않는다', () => {
    for (const s of ['# 제목', '- 목록', '1. 하나', '> 인용', '```코드']) expect(claimParagraph('t', { statement: s }, ref, 'ko')).toMatch(/^(\\|1\\)/)
    expect(claimParagraph('t', { statement: '-1보다 크다' }, ref, 'ko')).toMatch(/^-1보다/)
  })
})

describe('지문의 해시', () => {
  it('승인한 때 · git 추적 · 항목의 차례로는 바뀌지 않고, 근거와 아는 정정이 다르면 바뀐다', () => {
    const h = markHash(mark)
    expect(h).toMatch(/^[0-9a-f]{64}$/)
    expect(markHash({ ...mark, at: 'x', items: [{ ...mark.items[1], git: true }, mark.items[0]!] })).toBe(h)
    expect(markHash({ ...mark, items: [mark.items[0]!] })).not.toBe(h)
    expect(markHash({ ...mark, more: [{ kind: 'correction', ref: 'R2', hash: H }] })).not.toBe(h)
  })
})

describe('반영할 수 있는 주장 (C4)과 링크의 상태 (C8)', () => {
  const ok = { verdict: 'approve' as const, mark }
  it('승인 · 지문 일치 · 바뀐 주장 아님만', () => {
    expect(canPutInNote(ok, 'match')).toBe(true)
    for (const [c, r] of [[{ mark }, 'match'], [{ ...ok, verdict: 'pause' as const }, 'match'], [{ ...ok, replacedBy: 'C-06' }, 'match'], [{ verdict: 'approve' as const }, 'match'], [ok, 'changed'], [ok, 'unable'], [ok, undefined]] as const) expect(canPutInNote(c, r)).toBe(false)
  })
  it('여섯 가지 다름과 같음', () => {
    const h = markHash(mark)
    expect(claimLinkState(ok, h, 'match')).toBe('ok')
    expect(claimLinkState(ok, h, 'changed')).toBe('recheck')
    expect(claimLinkState({ ...ok, verdict: 'send-back' }, h, undefined)).toBe('recheck')
    expect(claimLinkState(ok, h, 'unable')).toBe('unable')
    expect(claimLinkState(ok, H, 'match')).toBe('old')
    expect(claimLinkState({}, h, undefined)).toBe('old')
    expect(claimLinkState({ ...ok, verdict: 'discard' }, h, undefined)).toBe('dropped')
    expect(claimLinkState({ replacedBy: 'C-06' }, h, undefined)).toBe('replaced')
    expect(claimLinkState(undefined, h, undefined)).toBe('gone')
  })
})

import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { conceptBaseName, conceptFileNameOf, conceptFileOf, conceptIdOfFile, conceptLinkTarget, isConceptId, wikiLinkInner } from './concept-id.js'
import { conceptOfRecord, conceptRecordTarget } from './comment-target.js'
import { sha256Hex } from './sha256.js'

describe('개념노트 id (명세 86)', () => {
  it('concepts/의 영문 · 숫자 이름은 예전 id, 그 밖은 라이브러리 안 경로', () => {
    expect(conceptIdOfFile('concepts/planar-graph.md')).toBe('planar-graph')
    expect(conceptIdOfFile('concepts/평면 그래프.md')).toBe('concepts/평면 그래프')
    expect(conceptIdOfFile('concepts/graph/planar.md')).toBe('concepts/graph/planar')
    expect(conceptIdOfFile('그래프/평면 그래프.md')).toBe('그래프/평면 그래프')
    expect(conceptIdOfFile('Root note.md')).toBe('Root note')
    expect(conceptIdOfFile('concepts/a.txt')).toBeNull()
    expect(conceptIdOfFile('.obsidian/x.md')).toBeNull()
    expect(conceptIdOfFile('a/../b.md')).toBeNull()
  })
  it('쓸 수 있는 id', () => {
    expect(isConceptId('planar-graph')).toBe(true)
    expect(isConceptId('그래프/평면 그래프')).toBe(true)
    for (const bad of ['', '/a', 'a/', 'a//b', '../a', 'a/.hidden', 'a\\b', 'a\nb', ' a', 'dir/x.md', 'a'.repeat(401)]) expect(isConceptId(bad)).toBe(false)
    expect(conceptBaseName('그래프/평면 그래프')).toBe('평면 그래프')
  })
  it('기록 대상 이름: 예전 id는 그대로, 경로 id는 슬러그와 sha256 앞 8자 (겹치지 않게)', () => {
    expect(conceptRecordTarget('planar-graph')).toBe('concept-planar-graph')
    const a = conceptRecordTarget('그래프/평면 그래프')
    const b = conceptRecordTarget('그래프/연결 그래프')
    expect(a).toBe(`concept-${createHash('sha256').update('그래프/평면 그래프').digest('hex').slice(0, 8)}`)
    expect(a).not.toBe(b)
    expect(conceptRecordTarget('topics/graph theory')).toMatch(/^concept-topics_graph_theory-[0-9a-f]{8}$/)
    expect(conceptRecordTarget('topics/graph theory')).toMatch(/^[a-z]+(?:-[A-Za-z0-9._-]{1,160})?$/)
  })
  it('sha256은 node와 같다', () => {
    for (const s of ['', 'abc', '한글 경로/노트', 'x'.repeat(200)]) expect(sha256Hex(s)).toBe(createHash('sha256').update(s).digest('hex'))
  })
})

describe('개념노트 파일과 기록 (명세 86 PR 2)', () => {
  it('id → 파일: 예전 id는 concepts/, 경로 id는 그대로', () => {
    expect(conceptFileOf('alpha')).toBe('concepts/alpha.md')
    expect(conceptFileOf('topology/Lie group')).toBe('topology/Lie group.md')
    for (const id of ['alpha', 'topology/Lie group', '그래프']) expect(conceptIdOfFile(conceptFileOf(id))).toBe(id)
  })
  it('기록 → 노트 id: rw-source가 먼저, 없으면 대상 이름', () => {
    const id = 'topology/Lie group'
    expect(conceptOfRecord(conceptRecordTarget(id), conceptFileOf(id))).toBe(id)
    expect(conceptOfRecord('concept-alpha')).toBe('alpha')
    expect(conceptOfRecord('concept-alpha', 'concepts/alpha.md')).toBe('alpha')
    expect(conceptOfRecord('paper-smith2020', 'smith2020.pdf')).toBeNull()
  })
})

describe('옵시디언 링크 이름 (명세 86 PR 3)', () => {
  it('새 노트의 파일 이름은 제목 그대로, 못 쓰는 글자만 -로', () => {
    expect(conceptFileNameOf('Kempe recoloring')).toBe('Kempe recoloring')
    expect(conceptFileNameOf('평면 그래프')).toBe('평면 그래프')
    expect(conceptFileNameOf('C*-algebra')).toBe('C--algebra')
    expect(conceptFileNameOf('a/b\\c:d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j')
    // 옵시디언이 받지 않는 링크 글자도 (12/13)
    expect(conceptFileNameOf('Sec #2 ^x [draft]')).toBe('Sec -2 -x -draft-')
    // 숨김 파일 · 확장자처럼 보이는 이름을 만들지 않는다
    expect(conceptFileNameOf('.hidden')).toBe('-hidden')
    expect(conceptFileNameOf('notes.md')).toBe('notes-md')
    expect(isConceptId(`concepts/${conceptFileNameOf('  two   spaces ')}`)).toBe(true)
  })
  it('링크 이름은 파일 이름, 같은 파일 이름이 또 있으면 경로', () => {
    expect(conceptLinkTarget('alpha', false)).toBe('alpha')
    expect(conceptLinkTarget('alpha', true)).toBe('concepts/alpha')
    expect(conceptLinkTarget('topology/Lie group', false)).toBe('Lie group')
    expect(conceptLinkTarget('topology/Lie group', true)).toBe('topology/Lie group')
  })
  it('링크 글: 이름과 보이는 이름이 같으면 이름만', () => {
    expect(wikiLinkInner('Lie group', 'Lie group')).toBe('Lie group')
    expect(wikiLinkInner('lie-group', 'Lie group')).toBe('lie-group|Lie group')
    expect(wikiLinkInner('Lie group', 'Lie group', '#Proof')).toBe('Lie group#Proof|Lie group')
  })
})

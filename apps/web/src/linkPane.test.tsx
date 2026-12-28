// 노트의 링크 칸: 세 노트가 같은 묶음 · 차례 · 수 (12/28 사용자 결정)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ChatRow, LibraryInfo, NoteRow } from './api'
import { LinkPane, linkPaneCount, usedCount, type NoteLink } from './LinkPane'
import { conceptLink, projectNoteLink, taskLink } from './noteLinkState'
import { firstParagraph, usesByProject } from './PaperNoteSide'
import { hasNoteViews } from './topicOf'
import { wikiNames } from './wikiLinks'

const link = (key: string): NoteLink => ({ key, title: key, kind: 'concept', onClick: () => {} })
const chat = { id: 'c', title: '대화', rid: 'p', changed: [], updated: new Date().toISOString(), state: 'idle' } as unknown as ChatRow
const draw = (p: Partial<Parameters<typeof LinkPane>[0]>) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><LinkPane rid="p" out={[]} back={[]} missing={[]} {...p} /></QueryClientProvider>)

describe('링크 칸', () => {
  it('참조한 노트 · 사용처 · 관련 대화 · 아직 없는 노트 차례이고, 사용처에는 프로젝트 이름이 붙는다', () => {
    const html = draw({ out: [link('Euler')], back: [link('Kempe')], projects: [{ rid: 'q', project: '예제 연구', notes: [{ file: 'a.md', title: '목록 색칠' }] }], chats: [chat], missing: [{ ...link('없는 이름'), missing: true }] })
    const at = ['data-ui="참조한 노트"', 'data-ui="사용처"', '예제 연구', '목록 색칠', 'data-ui="관련 대화"', 'data-ui="아직 없는 노트 절"'].map((x) => html.indexOf(x))
    expect(at.every((x) => x >= 0)).toBe(true)
    expect(at).toEqual([...at].sort((a, b) => a - b))
  })
  it('빈 묶음은 숨고, 모두 비면 없다고 알린다. 읽지 못한 사용처는 없다고 하지 않는다', () => {
    expect(draw({ out: [link('Euler')] })).not.toContain('사용처')
    expect(draw({})).toContain('이 노트의 링크가 없습니다')
    const failed = draw({ error: '끊김' })
    expect(failed).toContain('사용처를 읽지 못했습니다: 끊김')
    expect(failed).not.toContain('이 노트의 링크가 없습니다')
  })
  it('수는 보이는 것의 합이다: 노트 없이 프로젝트 전체가 쓰면 하나로 센다', () => {
    const projects = [{ rid: 'q', project: 'Q', notes: [{ file: 'a', title: 'a' }, { file: 'b', title: 'b' }] }, { rid: 'r', project: 'R', notes: [] }]
    expect(usedCount([1], projects)).toBe(4)
    expect(linkPaneCount({ out: [link('a')], back: [link('b')], projects, chats: [chat], missing: [link('c')] })).toBe(7)
  })
  it('참조한 노트를 개념노트 · 프로젝트 노트 · 작업으로 나누고, 줄마다 상태의 이름을 적는다', () => {
    const note = { id: 'a', type: 'note' as const, file: 'workbench/notes/a/note.md', title: '목록 색칠', status: 'blocked' as const, mtime: 1 }
    const html = draw({ out: [taskLink('p', { id: '2026-12-01-x', title: '확인할 일' }), projectNoteLink('p', note), projectNoteLink('p', { ...note, project: { rid: 'q', title: '다른 연구' } }),
      conceptLink({ id: 'e', title: 'Euler', checked: 'changed', unfinished: ['빈 절'] }, () => {}), conceptLink({ id: 'k', title: 'Kempe', checked: 'ok', unfinished: [] }, () => {})] })
    const at = ['개념노트 2', 'Euler', 'Kempe', '프로젝트 노트 2', '목록 색칠', '작업 1', '확인할 일'].map((x) => html.indexOf(x))
    expect(at.every((x) => x >= 0)).toBe(true)
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect([...html.matchAll(/class="iv-state">([^<]+)/g)].map((m) => m[1])).toEqual(['확인 뒤 고침 · 미완성', '확인함', '멈춤', '다른 연구 · 멈춤'])
    expect(draw({ out: [link('Euler')] })).not.toContain('프로젝트 노트')
  })
  it('열 개가 넘으면 접는다', () => {
    const html = draw({ out: Array.from({ length: 13 }, (_, i) => link(`n${i}`)) })
    expect(html).toContain('· 13')
    expect(html).toContain('3개 더 보기')
    expect(html).not.toContain('n10')
  })
})

describe('문헌노트의 칸에 쓸 것', () => {
  it('본문의 [[링크]] 이름: 별칭 · 절 · 폴더를 떼고, 수식 · 코드 · 그림은 뺀다', () => {
    expect(wikiNames('[[Kempe chain|사슬]] [[math/Euler formula#증명]] [[Kempe chain]] `[[code]]` $[[1]]$ ![[fig.png]]')).toEqual(['Kempe chain', 'Euler formula'])
  })
  it('요약은 본문의 첫 문단이다', () => {
    expect(firstParagraph('# 제목\n\n## 요약\n\n사슬의 길이를\n정리했다.\n\n## 방법\n\n다음')).toBe('사슬의 길이를 정리했다.')
    expect(firstParagraph('# 제목\n\n## 요약\n')).toBe('')
  })
  it('사용처는 프로젝트마다 한 번', () => {
    expect(usesByProject([{ rid: 'p', project: 'P', file: 'a.md', noteTitle: '하나' }, { rid: 'p', project: 'P', file: 'b.tex' }, { rid: 'q', project: 'Q' }]))
      .toEqual([{ rid: 'p', project: 'P', notes: [{ file: 'a.md', title: '하나' }, { file: 'b.tex', title: 'b.tex' }] }, { rid: 'q', project: 'Q', notes: [] }])
  })
})

describe('링크 · 인용한 논문 칸이 있는 탭', () => {
  const notes = [{ file: 'n/a.md' }, { file: 'n/old.tex' }] as unknown as NoteRow[]
  const library = { notes: [{ kind: 'concept', id: 'c', format: 'md' }, { kind: 'concept', id: 'tex' }, { kind: 'paper', id: 'p', format: 'md' }, { kind: 'paper', id: 'tex' }] } as unknown as LibraryInfo
  it('Markdown으로 쓴 연구노트 · 개념노트 · 문헌노트만', () => {
    const has = (t: Parameters<typeof hasNoteViews>[0]) => hasNoteViews(t, { notes, library })
    expect([has({ k: 'part', file: 'n/a.md' }), has({ k: 'concept', id: 'c' }), has({ k: 'paper', id: 'p' })]).toEqual([true, true, true])
    expect([has({ k: 'part', file: 'n/old.tex' }), has({ k: 'part', file: 'other.md' }), has({ k: 'concept', id: 'tex' }), has({ k: 'paper', id: 'tex' }), has({ k: 'map' }), has(undefined)]).toEqual([false, false, false, false, false, false])
  })
})

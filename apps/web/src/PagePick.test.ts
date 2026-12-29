import { LIBRARY_RID } from '@rw/core'
import { afterEach, expect, it, vi } from 'vitest'
import { APP_RID, CENTRAL_RID } from './api'
import { pagePickRid, readPagePick } from './PagePick'

afterEach(() => vi.unstubAllGlobals())

/** inside: 그 요소를 둘러싼 것의 선택자 */
class FakeElement { private inside: string[]; constructor(...inside: string[]) { this.inside = inside } closest(q: string) { return q.split(', ').some((x) => this.inside.includes(x)) ? this : null } querySelector() { return null } }

function screen(start: FakeElement, { end = start, active = new FakeElement('body'), feedback = false } = {}) {
  vi.stubGlobal('HTMLElement', FakeElement)
  vi.stubGlobal('Element', FakeElement)
  vi.stubGlobal('location', { hash: '#/feedback' })
  const range = { startContainer: start, endContainer: end, commonAncestorContainer: start, getBoundingClientRect: () => ({ left: 10, bottom: 20 }) }
  vi.stubGlobal('window', { getSelection: () => ({ rangeCount: 1, toString: () => ' 고른 말 ', getRangeAt: () => range }) })
  vi.stubGlobal('document', { title: '피드백 — Emergence Workbench', activeElement: active, body: { classList: { contains: () => feedback } } })
}

it('화면의 글을 고르면 그 글과 어느 화면인지를 읽는다', () => {
  screen(new FakeElement('body'))
  expect(readPagePick()).toMatchObject({ text: '고른 말', x: 10, y: 20, from: '피드백 (#/feedback)' })
})

it('자기 메뉴가 있는 곳 · 입력칸 · 피드백 모드에서는 띄우지 않는다', () => {
  for (const own of ['.note-ask', '.cn-edit', '.pdf-area', '.ob-scroll', '.xterm', '[data-ui="대화 줄들"]', 'textarea', 'button']) {
    screen(new FakeElement(own))
    expect(readPagePick(), own).toBeNull()
  }
  screen(new FakeElement('body'), { end: new FakeElement('.note-ask') })
  expect(readPagePick()).toBeNull()
  // 크롬처럼: 입력칸 안의 고름도 글은 나오고 시작 자리는 그 칸의 바깥 요소다
  screen(new FakeElement('body'), { active: new FakeElement('input') })
  expect(readPagePick()).toBeNull()
  screen(new FakeElement('body'), { feedback: true })
  expect(readPagePick()).toBeNull()
})

it('앱 문서의 편집기에서 고른 글도 대화에 붙일 수 있다 (12/27 통일안). 다른 편집기는 그대로다', () => {
  const inEditor = new FakeElement('.cn-edit', '[contenteditable="true"]', '[data-ui="앱 문서 글"]')
  screen(inEditor, { active: inEditor })
  expect(readPagePick()).toMatchObject({ text: '고른 말' })
  const note = new FakeElement('.cn-edit', '[contenteditable="true"]')
  screen(note, { active: note })
  expect(readPagePick()).toBeNull()
})

it('프로젝트 화면은 그 프로젝트, 지식은 지식, 앱 문서의 글은 앱, 그 밖은 중앙의 대화를 찾는다', () => {
  expect(pagePickRid({ page: 'overview', rid: 'p' }, true)).toBe('p')
  expect(pagePickRid({ page: 'library' }, true)).toBe(LIBRARY_RID)
  expect(pagePickRid({ page: 'feedback' }, true)).toBe(CENTRAL_RID)
  expect(pagePickRid({ page: 'about', part: 'agents' }, true)).toBe(APP_RID)
  // 앱 고치기 대화를 열 수 없는 앱
  expect(pagePickRid({ page: 'about', part: 'agents' }, false)).toBe(CENTRAL_RID)
})

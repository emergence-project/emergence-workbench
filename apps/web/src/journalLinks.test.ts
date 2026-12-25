// 일지 줄은 그날의 일지 파일을 연다 (12/26: 일지 영역을 뺀 뒤에도 기록 화면으로 보내서, 누른 줄을 찾을 수 없었다)
import { expect, it } from 'vitest'
import { hideComments } from './RepoFileTab'
import { href, parseRoute } from './router'
import { journalRoute } from './workRecords'

it('일지 줄의 주소는 그날의 일지 파일이다', () => {
  const route = journalRoute('alpha', '2026-12-26')
  expect(route).toEqual({ page: 'file', rid: 'alpha', path: 'workbench/log/2026-12-26.md' })
  expect(parseRoute(href(route))).toEqual(route)
})

it('읽기 화면은 숨은 메모를 빼고, 코드 안의 것은 둔다', () => {
  expect(hideComments('끝냄\n<!-- rw-todo: a -->\n')).toBe('끝냄\n\n')
  expect(hideComments('`<!-- 예 -->` 다음 <!-- 숨김\n두 줄 -->끝')).toBe('`<!-- 예 -->` 다음 끝')
  expect(hideComments('```html\n<!-- 예 -->\n```\n<!-- 숨김 -->')).toBe('```html\n<!-- 예 -->\n```\n')
})

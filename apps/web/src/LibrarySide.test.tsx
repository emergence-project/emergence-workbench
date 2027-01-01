import fs from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { LibrarySide, type LibraryRow } from './LibrarySide'

// 머리줄은 브라우저의 상태를 읽어 글로 그리지 못한다: 안의 목록만 본다
vi.mock('./SectionToc', () => ({ SideTabs: ({ children }: { children: ReactNode }) => children }))

const row = (key: string): LibraryRow => ({ key, label: key, on: false, ui: key, go: () => undefined })

it('「프로젝트」 옆에 접힌 것까지 모두 센 수를 적는다 (12/29에 말없이 빠졌다)', () => {
  const projects = Array.from({ length: 7 }, (_, i) => row(`p${i}`))
  const html = renderToStaticMarkup(<LibrarySide title="논문" ui="목록" home={row('home')} list={row('list')} projects={projects} />)
  expect(html).toContain('<span class="side-name-n">7</span>')
  expect(html).not.toContain('data-ui="p5"')
})

it('원고의 장은 원고 이름보다 안쪽에 있다 (12/29에 들여쓰기 규칙만 빠졌다)', () => {
  const css = fs.readFileSync(new URL('./styles/note-screen.css', import.meta.url), 'utf8')
  expect(css).toMatch(/\.nav\.tree-part \{ padding-left: var\(--sp-3\); \}/)
})

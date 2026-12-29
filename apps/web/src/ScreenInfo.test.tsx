// 문서가 없는 화면의 정보 칸 (12/27): 화면마다 한 문장과, 실제로 있는 소개 절로 가는 링크
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { SCREENS, ScreenInfo } from './ScreenInfo'

it('모든 화면의 링크가 있는 소개 절을 가리킨다', () => {
  const docs = path.resolve(import.meta.dirname, '../../../docs/about')
  const missing = Object.entries(SCREENS).filter(([, [, about]]) => !fs.existsSync(path.join(docs, `${about}.md`))).map(([page, [, about]]) => `${page}: ${about}`)
  expect(missing).toEqual([])
})
it('이름 · 종류 · 요약과 소개 링크를 보인다', () => {
  const html = renderToStaticMarkup(<ScreenInfo page="settings" name="설정" />)
  for (const s of ['설정', '앱 화면', SCREENS.settings[0], '#/about/layout/settings']) expect(html).toContain(s)
  expect(html.match(/<h3/g)).toHaveLength(1) // 시안대로 「기본정보」 한 절
})

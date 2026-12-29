// 설정 › 작업물 (명세 163): 에이전트가 만드는 형식
import { DEFAULT_UI } from '@rw/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { OutputFormatSettings } from './OutputFormatSettings'

it('만드는 형식 넷은 처음에 모두 맡김이고, 고를 것이 셋이면 버튼 묶음으로 보인다', () => {
  const s = renderToStaticMarkup(<OutputFormatSettings ui={{ ...DEFAULT_UI, makeTable: 'csv' }} onChange={() => {}} />)
  expect(s.match(/data-ui="만드는 형식 줄"/g)).toHaveLength(4)
  expect(s.match(/<option value="agent" selected="">에이전트에게 맡김/g)).toHaveLength(2)
  expect(s.match(/role="radiogroup"/g)).toHaveLength(2)
  expect(s).toMatch(/aria-checked="true"[^>]*>csv/); expect(s).toMatch(/aria-checked="true"[^>]*>에이전트에게 맡김/)
  expect(s).toContain('tex (beamer)')
})

// 수정 창(topic-dialog.css)과 작업 문서(task-doc.css)는 둘 다 td- 이름을 쓴다. 같은 이름을 함께 쓰면 뒤에 읽는 쪽이 다른 화면을 바꾼다
// (12/23 피드백 「글을 적는 란의 크기가 너무 좁아진 것 같아」: 작업 문서의 .td-top이 수정 창의 입력란을 좁혔다)
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

const classes = (file: string): Set<string> => {
  const css = fs.readFileSync(path.join(import.meta.dirname, 'styles', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  return new Set([...css.matchAll(/\.(td-[a-z-]+)/g)].map((m) => m[1]!))
}

it('수정 창과 작업 문서는 같은 td- 클래스를 쓰지 않는다', () => {
  const dialog = classes('topic-dialog.css')
  expect(dialog.size).toBeGreaterThan(0)
  expect([...classes('task-doc.css')].filter((c) => dialog.has(c))).toEqual([])
})

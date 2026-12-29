// 같은 에이전트 제안으로 두 번 생긴 피드백은 처음 항목에 붙고, 에이전트가 새로 맡지 않는다 (12/27)
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { agentTurns } from '@rw/core'
import type { Reports } from '@rw/core/contract/proposals'
import { buildApp } from './app.js'
import { addFeedbackComment, appendFeedback, listAllFeedback } from './feedback.js'
import { handOffPlan } from './feedbackGroups.js'
import { tmp, useSampleApp } from './testkit.js'

useSampleApp()

const ID = 'r-20261223-181130-462759'
const FIRST = '2026-12-25 13:21 노트', AGAIN = '2026-12-27 01:21 노트'
let n = 0
/** 같은 보고를 12/25와 12/27에 받은 피드백 폴더. status = 처음 항목의 처리 기록 */
function twice(status?: string): string {
  const dir = path.join(tmp, `same-report-${++n}`)
  fs.mkdirSync(dir)
  appendFeedback(dir, { kind: '수정', target: '노트', text: '처음 받은 글' }, new Date(2026, 11, 25, 13, 21), { report: ID })
  appendFeedback(dir, { kind: '수정', target: '노트', text: '다시 받은 글' }, new Date(2026, 11, 27, 1, 21), { report: ID })
  if (status) fs.writeFileSync(path.join(dir, 'status.yaml'), `"${FIRST}":\n${status}`)
  return dir
}
const files = (dir: string) => fs.readdirSync(dir).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')])
const keys = (dir: string) => listAllFeedback(dir).map((e) => e.key)
const turns = (dir: string) => listAllFeedback(dir).filter((e) => agentTurns(e).length).map((e) => e.key)

it('처음 항목이 끝났으면 다시 생긴 항목은 거기에 붙고, 에이전트 차례도 맡기기도 없다. 파일은 그대로다', () => {
  const dir = twice('  state: 반영\n  commit: "#1622"\n  handled_at: 2026-12-25T15:25\n')
  const before = files(dir)
  const all = listAllFeedback(dir)
  expect(all.map((e) => e.key)).toEqual([FIRST])
  expect(all[0]!.merged).toMatchObject([{ date: '2026-12-27', time: '01:21', text: '다시 받은 글' }])
  expect(turns(dir)).toEqual([])
  expect(() => handOffPlan(all, dir, AGAIN, () => undefined)).toThrow(/찾지 못했습니다/)
  expect(files(dir)).toEqual(before)
})

it('둘 다 처리 전이면 처음 항목 하나만 에이전트 차례다', () => {
  expect(turns(twice())).toEqual([FIRST])
})

it('처음 항목을 다른 항목에 합쳤으면 그 대표 항목에 붙는다', () => {
  const dir = twice('  state: 반영\n  merged_into: "2026-12-26 10:00 홈"\n')
  appendFeedback(dir, { kind: '수정', target: '홈', text: '대표' }, new Date(2026, 11, 26, 10, 0))
  const all = listAllFeedback(dir)
  expect(all.map((e) => e.key)).toEqual(['2026-12-26 10:00 홈'])
  expect(all[0]!.merged).toHaveLength(2)
})

it.each(['나중에', '거절', '보류'])('처음 항목이 「%s」면 다시 받은 항목을 따로 두고 에이전트가 맡는다', (state) => {
  expect(turns(twice(`  state: ${state}\n  note: 까닭\n  ask: 할까요?\n`))).toContain(AGAIN)
})

it('사용자가 말을 남긴 항목과 다른 보고의 항목은 붙이지 않는다', () => {
  const dir = twice('  state: 반영\n')
  addFeedbackComment(dir, AGAIN, '이번에는 다른 곳이다')
  expect(keys(dir)).toEqual([AGAIN, FIRST])
  const other = twice('  state: 반영\n')
  appendFeedback(other, { kind: '수정', target: '노트', text: '다른 보고' }, new Date(2026, 11, 27, 2, 0), { report: 'r-20261224-000000-aaaaaa' })
  expect(keys(other)).toEqual(['2026-12-27 02:00 노트', FIRST])
})

it('두 번 받은 제안의 「피드백 열기」는 목록에 있는 처음 항목을 연다', async () => {
  const dir = twice('  state: 반영\n')
  fs.mkdirSync(path.join(dir, 'reports')); fs.mkdirSync(path.join(dir, 'report-answers'))
  fs.writeFileSync(path.join(dir, 'reports', '2026-12-23.md'), `## 2026-12-23 18:11:30 · 보고 · ${ID}\n- 분야: 버그\n- 유형: 수정\n- 무엇: 같은 보고\n- 중요도: 중간\n- 긴급: 이번 주\n- 대화: c-1\n`)
  fs.writeFileSync(path.join(dir, 'report-answers', '2026-12-25.md'), `## 2026-12-25 13:21:00 · 받음 · ${ID} · aaaaaa\n- 피드백: ${FIRST}\n\n## 2026-12-27 01:21:00 · 받음 · ${ID} · bbbbbb\n- 피드백: ${AGAIN}\n`)
  const app = buildApp({ configDir: path.join(tmp, 'config-same-report'), feedbackDir: dir })
  const { reports } = (await app.inject({ method: 'GET', url: '/api/proposals/reports' })).json() as Reports
  expect(reports[0]).toMatchObject({ state: '받음', key: FIRST })
  await app.close()
})

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import { addFeedbackComment, appendFeedback, editFeedback, feedbackStatusError, listAllFeedback, setFeedbackReview, writeFeedbackAnswer } from './feedback.js'

// 목록은 바뀌지 않은 파일을 다시 풀지 않는다(12/26). 바뀐 것은 앱이 썼든 밖에서 썼든 바로 보여야 한다
let dir: string
const DAY = '2026-10-01.md'
const old = () => { for (const f of fs.readdirSync(dir)) fs.utimesSync(path.join(dir, f), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000)) }
/** 파일을 오래된 것으로 만들고(막 바뀐 파일은 기억하지 않는다) 한 번 읽어 기억시킨다 */
const warm = () => { old(); vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ['Date'] }); listAllFeedback(dir); listAllFeedback(dir) }

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-fb-cache-'))
  fs.writeFileSync(path.join(dir, DAY), '# 피드백 2026-10-01\n\n## 10:00 · 수정 · 홈 › 제목\n\n첫 글\n')
  fs.writeFileSync(path.join(dir, 'status.yaml'), '"2026-10-01 10:00 홈 › 제목":\n  state: 반영\n  note: 고침\n  pictures: [a.png]\n')
  fs.writeFileSync(path.join(dir, 'reviews.yaml'), '"2026-10-01 10:00 홈 › 제목":\n  comments:\n    - { at: 2026-10-01T11:00, note: 코멘트 }\n')
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }) })

it('does not parse unchanged files again', () => {
  warm()
  const parse = vi.spyOn(YAML, 'parse')
  const read = vi.spyOn(fs, 'readFileSync')
  expect(listAllFeedback(dir)[0]).toMatchObject({ text: '첫 글', status: { state: '반영' }, comments: [{ note: '코멘트' }] })
  expect(feedbackStatusError(dir)).toBeNull()
  expect(parse).not.toHaveBeenCalled()
  expect(read).not.toHaveBeenCalled()
})

it('shows what the app writes at once', () => {
  warm()
  const key = '2026-10-01 10:00 홈 › 제목'
  setFeedbackReview(dir, key, '승인')
  expect(listAllFeedback(dir)[0]!.review?.verdict).toBe('승인')
  addFeedbackComment(dir, key, '하나 더')
  expect(listAllFeedback(dir)[0]!.comments).toHaveLength(2)
  writeFeedbackAnswer(dir, key, { replies: [{ to: '2026-10-01T11:00', note: '답' }] })
  expect(listAllFeedback(dir)[0]!.status?.replies).toHaveLength(1)
  editFeedback(dir, { date: '2026-10-01', time: '10:00', target: '홈 › 제목' }, '고친 글')
  expect(listAllFeedback(dir)[0]!.text).toBe('고친 글')
  appendFeedback(dir, { kind: '수정', target: '새 부위', text: '새 글' })
  expect(listAllFeedback(dir)).toHaveLength(2)
})

it('shows edits made outside the app, a broken file and a removed file', () => {
  warm()
  const day = path.join(dir, DAY)
  // 크기가 같은 글로 바꿔도 보인다
  fs.writeFileSync(day, fs.readFileSync(day, 'utf8').replace('첫 글', '둘 글'))
  expect(listAllFeedback(dir)[0]!.text).toBe('둘 글')
  fs.writeFileSync(path.join(dir, 'status.yaml'), '"a": [')
  expect(feedbackStatusError(dir)).toBeTruthy()
  expect(listAllFeedback(dir)[0]!.status).toBeUndefined()
  fs.rmSync(path.join(dir, 'reviews.yaml'))
  expect(listAllFeedback(dir)[0]!.comments).toBeUndefined()
  fs.rmSync(day)
  expect(listAllFeedback(dir)).toEqual([])
})

it('gives each caller its own items: changing one does not change the next list', () => {
  warm()
  const e = listAllFeedback(dir)[0]!
  const before = structuredClone(e)
  e.text = 'x'
  e.inApp = true
  e.status!.note = 'x'
  e.status!.pictures!.push('b.png')
  e.comments!.push({ at: 'x', note: 'x' })
  expect(listAllFeedback(dir)[0]).toEqual(before)
})

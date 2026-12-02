// 보고서를 작업 명세로 (12/2 PR1b): 처리 기록의 명세 칸(완료 조건 · 범위 · 대상 · 확인 방법)과 사용자가 고친 보고서(코멘트 edit)
import fs from 'node:fs'
import path from 'node:path'
import { agentTurns } from '@rw/core'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { buildApp } from './app.js'
import { addFeedbackComment, listAllFeedback, readFeedbackComments, setFeedbackReview, writeFeedbackAnswer } from './feedback.js'
import { readSpec, reportEditNote } from './feedbackSpec.js'
import { tmp, useSampleApp } from './testkit.js'

useSampleApp()

const KEY = '2026-10-04 13:54 홈'
function folder(name: string): string {
  const dir = path.join(tmp, name)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, '2026-10-04.md'), '## 13:54 · 수정 · 홈\n\n기록 칸이 느리다\n')
  return dir
}
const statusOf = (dir: string) => YAML.parse(fs.readFileSync(path.join(dir, 'status.yaml'), 'utf8')) as Record<string, Record<string, unknown>>
const item = (dir: string) => listAllFeedback(dir).find((e) => e.key === KEY)!
const SPEC = {
  done_when: [{ text: '칸이 0.3초 안에 열린다.' }, { text: '기록 파일을 한 번만 읽는다.', pr: true }],
  scope: { change: ['읽기 캐시'], keep: ['기록 파일 형식', '칸의 모양'] },
  target: '오른쪽 사이드바 › 기록 (data-ui 기록 칸)',
  verify: 'pnpm test:browser',
}

describe('처리 기록의 명세 칸', () => {
  it('새 처리와 함께 적고 읽는다. app: true는 앱이 지금 시각을 적는다', () => {
    const dir = folder('spec-write')
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요', understood: '기록 칸을 빨리 연다', ...SPEC }, 'claude', new Date(2026, 9, 4, 14, 0))
    expect(item(dir).status).toMatchObject({ state: '확인 필요', handled_at: '2026-10-04T14:00', ...SPEC })
    // 명세 칸만: 지금 판을 고친다 (처리 시각 · 판 번호 그대로)
    writeFeedbackAnswer(dir, KEY, { done_when: [{ text: '칸이 0.3초 안에 열린다.', app: true }, { text: '기록 파일을 한 번만 읽는다.', pr: true }] }, 'claude', new Date(2026, 9, 5, 9, 30))
    const st = item(dir).status!
    expect(st.handled_at).toBe('2026-10-04T14:00')
    expect(st.revised).toBeUndefined()
    expect(st.done_when).toEqual([{ text: '칸이 0.3초 안에 열린다.', app: '2026-10-05T09:30' }, { text: '기록 파일을 한 번만 읽는다.', pr: true }])
    expect(st.scope).toEqual(SPEC.scope)
  })

  it('처리가 없는데 명세 칸만 보내면 거절한다', () => {
    const dir = folder('spec-none')
    expect(() => writeFeedbackAnswer(dir, KEY, { target: 'x' })).toThrow(/state/)
  })

  it('꼴이 틀린 줄은 읽지 않는다 (app은 시각 꼴만)', () => {
    expect(readSpec({ done_when: ['글만', { text: '' }, { text: '확인', app: true, pr: 'yes' }, { text: '앱', app: '2026-10-05T09:30' }], scope: { change: [], keep: [] }, target: ' ' }))
      .toEqual({ done_when: [{ text: '글만' }, { text: '확인' }, { text: '앱', app: '2026-10-05T09:30' }] })
  })

  it('수정 요청을 다시 처리하면 명세도 revised로 옮기고, 새 판은 보내지 않은 칸을 글만 잇는다', () => {
    const dir = folder('spec-rework')
    writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#1)', commit: '#1', ...SPEC, done_when: [{ text: '칸이 0.3초 안에 열린다.', pr: true, app: '2026-10-04T14:30' }] }, 'claude', new Date(2026, 9, 4, 14, 0))
    setFeedbackReview(dir, KEY, '반려', '여전히 느리다', new Date(2026, 9, 4, 15, 0))
    writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#2)', commit: '#2', miss: '덜 고침', lesson: '큰 프로젝트로 잰다.' }, 'claude', new Date(2026, 9, 4, 16, 0))
    const st = item(dir).status!
    expect(st.revised).toHaveLength(1)
    expect(st.revised![0]).toMatchObject({ at: '2026-10-04T15:00', done_when: [{ text: '칸이 0.3초 안에 열린다.', pr: true, app: '2026-10-04T14:30' }], scope: SPEC.scope, target: SPEC.target })
    // 돌려받은 판의 확인은 새 판의 확인이 아니다: 글만 잇는다
    expect(st.done_when).toEqual([{ text: '칸이 0.3초 안에 열린다.' }])
    expect(st.scope).toEqual(SPEC.scope)
  })
})

describe('사용자가 고친 보고서 (코멘트 edit)', () => {
  it('API로 적고 읽는다. 답 없는 코멘트라 에이전트 차례, 새 판이 생겼으면 409', async () => {
    const dir = folder('spec-edit')
    const fb = buildApp({ configDir: path.join(tmp, 'config-spec-edit'), feedbackDir: dir })
    const post = (payload: object) => fb.inject({ method: 'POST', url: '/api/feedback/report-edit', payload })
    // 보고서가 없으면 고칠 것이 없다
    expect((await post({ key: KEY, edit: { title: '새 제목' } })).statusCode).toBe(400)
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요', ...SPEC }, 'claude', new Date(2026, 9, 4, 14, 0))
    expect((await post({ key: KEY, edit: {} })).statusCode).toBe(400)
    expect((await post({ key: '없음', edit: { title: 'x' } })).statusCode).toBe(404)
    expect((await post({ key: KEY, base: '2026-10-04T13:00', edit: { title: 'x' } })).statusCode).toBe(409)
    const edit = { done_when: ['칸이 0.3초 안에 열린다.', '고친 기록이 1초 안에 보인다.'], decided: '캐시는 서버에만' }
    const r = await post({ key: KEY, base: '2026-10-04T14:00', edit })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json().comment).toMatchObject({ note: '보고서를 고침 — 완료 조건 · 정한 것', edit })
    const e = item(dir)
    expect(e.comments!.at(-1)!.edit).toEqual(edit)
    expect(agentTurns(e)).toEqual(['comment'])
    // 판정을 적어도 코멘트의 edit은 남는다 (setFeedbackReview가 코멘트를 다시 적는다)
    setFeedbackReview(dir, KEY, '논의', '두 안으로')
    expect(readFeedbackComments(dir).get(KEY)!.at(-1)!.edit).toEqual(edit)
    await fb.close()
  })

  it('고친 것을 받아 적는 새 처리는 새 판: 지금 판을 그 코멘트 시각으로 revised에 옮긴다 (rework는 적지 않는다)', () => {
    const dir = folder('spec-edit-next')
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요', understood: '빨리 연다', ...SPEC }, 'claude', new Date(2026, 9, 4, 14, 0))
    const c = addFeedbackComment(dir, KEY, reportEditNote({ title: '0.3초 안에 연다' }), new Date(2026, 9, 4, 14, 30), { title: '0.3초 안에 연다' })
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요 (2판)', understood: '0.3초 안에 연다', replies: [{ to: c.at, note: '2판에 적었습니다.' }] }, 'claude', new Date(2026, 9, 4, 15, 0))
    const st = statusOf(dir)[KEY]!
    expect(st.rework).toBeUndefined()
    expect(st.revised).toEqual([expect.objectContaining({ at: '2026-10-04T14:30', understood: '빨리 연다', handled_at: '2026-10-04T14:00' })])
    expect(st.done_when).toEqual(SPEC.done_when.map((d) => ({ ...d })))
    expect(agentTurns(item(dir))).toEqual([])
  })

  it('reviews.yaml의 모르는 edit 칸은 그 edit만 버리고 코멘트는 남긴다', () => {
    const dir = folder('spec-edit-unknown')
    fs.writeFileSync(path.join(dir, 'reviews.yaml'), YAML.stringify({ [KEY]: { comments: [{ at: '2026-10-04T15:00', note: '보고서를 고침 — 무엇', edit: { color: 'red' } }] } }))
    expect(readFeedbackComments(dir).get(KEY)).toEqual([{ at: '2026-10-04T15:00', note: '보고서를 고침 — 무엇' }])
  })
})

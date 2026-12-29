// 보고서를 작업 명세로 (12/2 PR1b): 처리 기록의 명세 칸(완료 조건 · 범위 · 대상 · 확인 방법)과 사용자가 고친 보고서(코멘트 edit)
import fs from 'node:fs'
import path from 'node:path'
import { agentTurns, feedbackLessons } from '@rw/core'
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
    writeFeedbackAnswer(dir, KEY, { done_when: [{ text: '칸이 0.3초 안에 열린다.', app: true }, { text: '기록 파일을 한 번만 읽는다.', pr: true }], appChecked: true }, 'claude', new Date(2026, 9, 5, 9, 30))
    const st = item(dir).status!
    expect(st.handled_at).toBe('2026-10-04T14:00')
    expect(st.revised).toBeUndefined()
    expect(st.done_when).toEqual([{ text: '칸이 0.3초 안에 열린다.', app: '2026-10-05T09:30' }, { text: '기록 파일을 한 번만 읽는다.', pr: true }])
    expect(st.scope).toEqual(SPEC.scope)
  })

  it('app(✓): state와 함께면 거절, 명세만 보내기는 앱이 확인했을 때만 새 표시를 받는다 (있던 시각은 그대로 둘 수 있다)', () => {
    const dir = folder('spec-app')
    expect(() => writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#1)', done_when: [{ text: '열린다.', app: true }] })).toThrow(/app/)
    writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#1)', commit: '#1', done_when: [{ text: '열린다.', pr: true }, { text: '읽는다.' }] }, 'claude', new Date(2026, 9, 4, 14, 0))
    expect(() => writeFeedbackAnswer(dir, KEY, { done_when: [{ text: '열린다.', pr: true, app: true }, { text: '읽는다.' }] })).toThrow(/app/)
    expect(() => writeFeedbackAnswer(dir, KEY, { done_when: [{ text: '열린다.', pr: true, app: '2026-10-05T09:00' }, { text: '읽는다.' }] })).toThrow(/app/)
    writeFeedbackAnswer(dir, KEY, { done_when: [{ text: '열린다.', pr: true, app: true }, { text: '읽는다.' }], appChecked: true }, 'claude', new Date(2026, 9, 5, 9, 30))
    // 있던 ✓는 그 시각 그대로 보내면 새 표시가 아니다: 확인 없이 다른 줄의 pr만 단다
    writeFeedbackAnswer(dir, KEY, { done_when: [{ text: '열린다.', pr: true, app: '2026-10-05T09:30' }, { text: '읽는다.', pr: true }] }, 'claude', new Date(2026, 9, 5, 10, 0))
    expect(item(dir).status!.done_when).toEqual([{ text: '열린다.', pr: true, app: '2026-10-05T09:30' }, { text: '읽는다.', pr: true }])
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
    writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#1)', commit: '#1', ...SPEC, done_when: [{ text: '칸이 0.3초 안에 열린다.', pr: true }] }, 'claude', new Date(2026, 9, 4, 14, 0))
    writeFeedbackAnswer(dir, KEY, { done_when: [{ text: '칸이 0.3초 안에 열린다.', pr: true, app: true }], appChecked: true }, 'claude', new Date(2026, 9, 4, 14, 30))
    setFeedbackReview(dir, KEY, '반려', '여전히 느리다', new Date(2026, 9, 4, 15, 0))
    writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#2)', commit: '#2', miss: '덜 고침', lesson: '큰 프로젝트로 잰다.' }, 'claude', new Date(2026, 9, 4, 16, 0))
    const st = item(dir).status!
    expect(st.revised).toHaveLength(1)
    expect(st.rework).toBe('2026-10-04T15:00')
    expect(st.revised![0]).toMatchObject({ at: '2026-10-04T15:00', miss: '덜 고침', done_when: [{ text: '칸이 0.3초 안에 열린다.', pr: true, app: '2026-10-04T14:30' }], scope: SPEC.scope, target: SPEC.target })
    // 돌려받은 판의 확인은 새 판의 확인이 아니다: 글만 잇는다
    expect(st.done_when).toEqual([{ text: '칸이 0.3초 안에 열린다.' }])
    expect(st.scope).toEqual(SPEC.scope)
  })

  it('새 판은 통과 표시가 떨어진 수를 알리고, 「내가 확인」 표시는 잇는다 (12/28)', () => {
    const dir = folder('spec-dropped')
    const done = [{ text: 'ㄱ', pr: true }, { text: 'ㄴ', pr: true }, { text: 'ㄷ', user: true }]
    expect(writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#1)', commit: '#1', done_when: done }, 'claude', new Date(2026, 9, 4, 14, 0)).dropped).toBeUndefined()
    // 완료 조건을 빼고 보냄: 두 줄의 표시가 떨어진다
    expect(writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#2)', commit: '#2' }, 'claude', new Date(2026, 9, 4, 15, 0)).dropped).toBe(2)
    expect(item(dir).status!.done_when).toEqual([{ text: 'ㄱ' }, { text: 'ㄴ' }, { text: 'ㄷ', user: true }])
    // state 없이 표시를 다시 달고, 새 판에 표시째 보내면 떨어진 것이 없다
    writeFeedbackAnswer(dir, KEY, { done_when: done }, 'claude', new Date(2026, 9, 4, 15, 10))
    expect(writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#3)', commit: '#3', done_when: done }, 'claude', new Date(2026, 9, 4, 16, 0)).dropped).toBeUndefined()
  })

  it('지난 처리가 있으면 새 처리는 언제나 새 판: 판 번호가 늘고, 이어받는 완료 조건은 표시를 뗀다 (rework는 다시 처리에만)', () => {
    const dir = folder('spec-always-new')
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요', ask: '어느 쪽?', ...SPEC }, 'claude', new Date(2026, 9, 4, 14, 0))
    // 사용자 글 없이 다시 적어도 덮지 않는다: at = 지난 처리 시각
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요 (고침)', ask: '어느 쪽?' }, 'claude', new Date(2026, 9, 4, 14, 10))
    let st = statusOf(dir)[KEY]!
    expect((st.revised as unknown[]).length).toBe(1)
    expect(st.revised).toEqual([expect.objectContaining({ at: '2026-10-04T14:00', handled_at: '2026-10-04T14:00', note: '확인 필요' })])
    expect(st.rework).toBeUndefined()
    expect(st.done_when).toEqual([{ text: '칸이 0.3초 안에 열린다.' }, { text: '기록 파일을 한 번만 읽는다.' }])
    // 코멘트가 부른 새 판: at = 그 코멘트 시각
    addFeedbackComment(dir, KEY, '하나 더', new Date(2026, 9, 4, 14, 20))
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요 (3판)', ask: '어느 쪽?' }, 'claude', new Date(2026, 9, 4, 14, 30))
    st = statusOf(dir)[KEY]!
    expect((st.revised as { at: string }[]).map((r) => r.at)).toEqual(['2026-10-04T14:00', '2026-10-04T14:20'])
  })
})

describe('사용자가 고친 보고서 (코멘트 edit)', () => {
  it('API로 적고 읽는다. 답 없는 코멘트라 에이전트 차례, 새 판이 생겼으면 409', async () => {
    const dir = folder('spec-edit')
    const fb = buildApp({ configDir: path.join(tmp, 'config-spec-edit'), feedbackDir: dir })
    const post = (payload: object) => fb.inject({ method: 'POST', url: '/api/feedback/report-edit', payload })
    // 보고서가 없으면 고칠 것이 없다
    expect((await post({ key: KEY, base: '2026-10-04T14:00', edit: { title: '새 제목' } })).statusCode).toBe(400)
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요', ...SPEC }, 'claude', new Date(2026, 9, 4, 14, 0))
    expect((await post({ key: KEY, base: '2026-10-04T14:00', edit: {} })).statusCode).toBe(400)
    // base는 필수, 빈 완료 조건 · 빈 범위 · 줄바꿈 있는 제목은 거절
    expect((await post({ key: KEY, edit: { title: 'x' } })).statusCode).toBe(400)
    expect((await post({ key: KEY, base: '2026-10-04T14:00', edit: { done_when: [] } })).statusCode).toBe(400)
    expect((await post({ key: KEY, base: '2026-10-04T14:00', edit: { scope: { change: [], keep: [] } } })).statusCode).toBe(400)
    expect((await post({ key: KEY, base: '2026-10-04T14:00', edit: { title: '두\n줄' } })).statusCode).toBe(400)
    expect((await post({ key: '없음', base: '2026-10-04T14:00', edit: { title: 'x' } })).statusCode).toBe(404)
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
    // 끝난 항목(승인)은 고치지 않는다
    writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#3)', commit: '#3', replies: [{ to: r.json().comment.at, note: '반영했습니다.' }] }, 'claude', new Date(2026, 9, 4, 16, 0))
    setFeedbackReview(dir, KEY, '승인')
    expect((await post({ key: KEY, base: '2026-10-04T16:00', edit: { title: 'x' } })).statusCode).toBe(400)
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
    // 이어받는 완료 조건은 통과 표시를 떼고 글만
    expect(st.done_when).toEqual(SPEC.done_when.map((d) => ({ text: d.text })))
    expect(agentTurns(item(dir))).toEqual([])
  })

  it('한 번 판을 부른 시각은 다시 쓰지 않는다: 같은 분의 반려 뒤 사용자 글 없이 다시 적어도 반려가 두 판에 짝지어지지 않는다 (12/2 재검토)', () => {
    const dir = folder('spec-used-at')
    writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#1)', commit: '#1' }, 'claude', new Date(2026, 9, 4, 14, 0))
    // 대화에서 반려와 새 처리를 한 호출로: 반려 시각 = 새 처리 시각 (같은 분)
    setFeedbackReview(dir, KEY, '반려', '덜 고쳤다', new Date(2026, 9, 4, 15, 0))
    writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#2)', commit: '#2', miss: '덜 고침' }, 'claude', new Date(2026, 9, 4, 15, 0, 30))
    writeFeedbackAnswer(dir, KEY, { state: '반영', note: '수정 완료 (#3)', commit: '#3' }, 'claude', new Date(2026, 9, 4, 15, 10))
    const at = (statusOf(dir)[KEY]!.revised as { at: string }[]).map((r) => r.at)
    expect(at).toHaveLength(2)
    expect(at[0]).toBe('2026-10-04T15:00')
    expect(at[1]).not.toBe('2026-10-04T15:00')
    expect(new Set(at).size).toBe(2)
    expect(feedbackLessons([item(dir)], new Date(2026, 9, 5).getTime()).reworks).toBe(1)
  })

  it('답을 먼저 보내고 처리를 나중에 적어도 새 판이다. 같은 분에 고친 것도 센다', () => {
    const dir = folder('spec-edit-reply-first')
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요', understood: '빨리 연다', ...SPEC }, 'claude', new Date(2026, 9, 4, 14, 0))
    // 처리와 같은 분에 고침
    const c = addFeedbackComment(dir, KEY, reportEditNote({ title: '0.3초' }), new Date(2026, 9, 4, 14, 0, 40), { title: '0.3초' })
    writeFeedbackAnswer(dir, KEY, { replies: [{ to: c.at, note: '다음 판에 넣습니다.' }] }, 'claude', new Date(2026, 9, 4, 14, 5))
    writeFeedbackAnswer(dir, KEY, { state: '확인 필요', note: '확인 필요 (2판)', understood: '0.3초' }, 'claude', new Date(2026, 9, 4, 14, 10))
    const st = item(dir).status!
    expect(st.revised).toEqual([expect.objectContaining({ at: '2026-10-04T14:00', understood: '빨리 연다' })])
    expect(st.understood).toBe('0.3초')
  })

  it('코멘트를 더하거나 판정을 적어도 파일의 코멘트는 그대로 둔다 (모르는 칸 포함)', () => {
    const dir = folder('spec-edit-keep')
    const odd = { at: '2026-10-04T15:00', note: '보고서를 고침 — 무엇', edit: { color: 'red' }, extra: 1 }
    fs.writeFileSync(path.join(dir, 'reviews.yaml'), YAML.stringify({ [KEY]: { comments: [odd] } }))
    addFeedbackComment(dir, KEY, '진행 전에 하나 더', new Date(2026, 9, 4, 15, 10))
    setFeedbackReview(dir, KEY, '진행', '좋아요', new Date(2026, 9, 4, 15, 20))
    setFeedbackReview(dir, KEY, null)
    const raw = YAML.parse(fs.readFileSync(path.join(dir, 'reviews.yaml'), 'utf8')) as Record<string, { comments: unknown[] }>
    expect(raw[KEY]!.comments).toEqual([odd, { at: '2026-10-04T15:10', note: '진행 전에 하나 더' }])
  })

  it('reviews.yaml의 모르는 edit 칸은 그 edit만 버리고 코멘트는 남긴다', () => {
    const dir = folder('spec-edit-unknown')
    fs.writeFileSync(path.join(dir, 'reviews.yaml'), YAML.stringify({ [KEY]: { comments: [{ at: '2026-10-04T15:00', note: '보고서를 고침 — 무엇', edit: { color: 'red' } }] } }))
    expect(readFeedbackComments(dir).get(KEY)).toEqual([{ at: '2026-10-04T15:00', note: '보고서를 고침 — 무엇' }])
  })
})

describe('두 컴퓨터가 함께 고쳐 겹친 명세 줄 (12/2 「중첩은 분리」)', () => {
  it('같은 글의 완료 조건은 처음 자리에 하나로 모으고, pr과 가장 늦은 app을 남긴다', () => {
    const spec = readSpec({
      done_when: [
        { text: 'a', pr: true }, { text: 'b' }, { text: 'a', app: '2026-12-02T10:00' }, { text: 'a', app: '2026-12-01T09:00' }, { text: 'b', pr: true },
      ],
    })
    expect(spec.done_when).toEqual([{ text: 'a', pr: true, app: '2026-12-02T10:00' }, { text: 'b', pr: true }])
  })
  it('범위의 같은 줄도 하나로', () => {
    expect(readSpec({ scope: { change: ['x', 'y', 'x'], keep: ['z', 'z'] } }).scope).toEqual({ change: ['x', 'y'], keep: ['z'] })
  })
})

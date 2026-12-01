import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { agentTurns, feedbackBucket } from '@rw/core'
import { adoptLocalFeedback, FEEDBACK_MISSES, FEEDBACK_STATES, listAllFeedback, setFeedbackReview, writeFeedbackAnswer } from './feedback.js'
import { feedbackStatusWarnings } from './feedbackStatusCheck.js'

// 처리 기록이 깨지면(합치다가 같은 키가 두 번 들어가는 등) 피드백 화면이 경고를 띄운다. 합치기 전에 잡는다.
// 예제 기록을 본다. 맥의 실제 기록(개인 저장소)은 11/27부터 pnpm test에서 보지 않는다: 코드와 관계없이 기록 내용 때문에 맥에서만
// 늘 실패해 진짜 실패를 가렸다. 실제 기록의 같은 문제는 pnpm agent:feedback이 경고로 알리고(feedbackStatusWarnings),
// 그래도 이 검사로 보려면 RW_FEEDBACK_STATUS=<status.yaml 경로>로 준다
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const personal = process.env.RW_FEEDBACK_STATUS
const files = [
  path.join(root, 'fixtures/sandbox-feedback/status.yaml'),
  path.join(root, 'fixtures/en/sandbox-feedback/status.yaml'),
  ...(personal ? [personal] : []),
]

describe.each(files)('feedback status %s', (file) => {
  it('parses as YAML without errors or duplicate keys', () => {
    const doc = YAML.parseDocument(fs.readFileSync(file, 'utf8'))
    expect(doc.errors.map((e) => e.message)).toEqual([])
  })

  it('merged_into always names a key that exists and is not itself merged', () => {
    const all = YAML.parse(fs.readFileSync(file, 'utf8')) as Record<string, { merged_into?: string }>
    const bad = Object.entries(all).filter(([, v]) => v.merged_into && (!all[v.merged_into] || all[v.merged_into]!.merged_into)).map(([k]) => k)
    expect(bad).toEqual([])
  })

  it('every record names the screen area it is about (the feedback page groups by it)', () => {
    const all = YAML.parse(fs.readFileSync(file, 'utf8')) as Record<string, { area?: unknown }>
    expect(Object.entries(all).filter(([, v]) => typeof v.area !== 'string' || !v.area).map(([k]) => k)).toEqual([])
  })

  it('every revised miss is one the lessons summary knows (10/16; a typo would drop it from pnpm agent:feedback)', () => {
    const all = YAML.parse(fs.readFileSync(file, 'utf8')) as Record<string, { revised?: { miss?: unknown }[] }>
    const bad = Object.entries(all).flatMap(([k, v]) => (v.revised ?? []).filter((r) => r.miss != null && !(FEEDBACK_MISSES as readonly unknown[]).includes(r.miss)).map(() => k))
    expect(bad).toEqual([])
  })

  it('every state is one the feedback page knows (a typo would hide the record)', () => {
    const all = YAML.parse(fs.readFileSync(file, 'utf8')) as Record<string, { state?: unknown }>
    expect(Object.entries(all).filter(([, v]) => !(FEEDBACK_STATES as readonly unknown[]).includes(v.state)).map(([k]) => k)).toEqual([])
  })
})

it('reads revised miss and lesson so pnpm agent:feedback can count them', () => {
  const dir = path.join(root, 'fixtures/sandbox-feedback')
  const revised = listAllFeedback(dir).flatMap((e) => e.status?.revised ?? [])
  expect(revised).toContainEqual(expect.objectContaining({ miss: '덜 고침', lesson: '고쳤다고 하기 전에 그 화면을 그림으로 찍어 확인한다.' }))
})

describe('feedbackStatusWarnings', () => {
  it('앱이 모르는 state(오타)를 적은 항목을 알린다: 그 항목은 처리 기록 없는 것으로 읽혀 새 항목처럼 보이므로', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-warn-'))
    fs.writeFileSync(path.join(dir, 'status.yaml'), '"2026-10-01 09:00 홈":\n  state: 확인필요\n  area: 홈\n"2026-10-01 10:00 홈":\n  state: 반영\n  area: 홈\n"2026-10-01 11:00 홈":\n  note: state 없음\n  area: 홈\n')
    const w = feedbackStatusWarnings(dir)
    expect(w).toHaveLength(2)
    expect(w[0]).toContain('2026-10-01 09:00 홈: state "확인필요"')
    expect(w[1]).toContain('2026-10-01 11:00 홈: state 없음')
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('area가 없는 항목과 모르는 miss를 적은 항목을 수로 알린다 (11/27까지 pnpm test가 맥의 실제 기록에서 잡던 것)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-warn-'))
    fs.writeFileSync(path.join(dir, 'status.yaml'), '"a":\n  state: 반영\n"b":\n  state: 반영\n  area: 홈\n  revised:\n    - { miss: 덜고침 }\n')
    expect(feedbackStatusWarnings(dir)).toEqual([
      'area(화면 부위)가 없는 항목 1개: a',
      expect.stringMatching(/^revised의 miss를 알아보지 못한 항목 1개 .*: b$/),
    ])
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('대화에서 사용자와 함께 끝낸 처리 (status.yaml confirmed, 12/1)', () => {
  const md = '# 피드백 2026-10-01\n\n## 09:00 · 수정 · 홈\n\n글자가 작아\n\n## 10:00 · 수정 · 홈\n\n색이 옅어\n\n## 11:00 · 제안 · 홈\n\n버튼을 더하자\n'
  const setup = (status: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-confirmed-'))
    fs.writeFileSync(path.join(dir, '2026-10-01.md'), md)
    fs.writeFileSync(path.join(dir, 'status.yaml'), status)
    return dir
  }
  const now = new Date(2026, 9, 1, 12).getTime()

  it('시각으로 적은 confirmed만 읽고, 그 항목은 승인을 다시 묻지 않는다. 처리 기록은 그대로 남는다', () => {
    const dir = setup('"2026-10-01 09:00 홈":\n  state: 반영\n  area: 홈\n  commit: "#7"\n  note: 수정 완료 (#7)\n  handled_at: 2026-10-01T09:30\n  confirmed: 2026-10-01T09:40\n"2026-10-01 10:00 홈":\n  state: 반영\n  area: 홈\n  handled_at: 2026-10-01T10:30\n  confirmed: true\n')
    const [a, b] = ['09:00', '10:00'].map((t) => listAllFeedback(dir).find((e) => e.time === t)!)
    expect(a!.status).toMatchObject({ state: '반영', commit: '#7', note: '수정 완료 (#7)', confirmed: '2026-10-01T09:40' })
    expect(feedbackBucket(a!, now)).toBe('완료')
    expect(b!.status?.confirmed).toBeUndefined()
    expect(feedbackBucket(b!, now)).toBe('확인 필요')
    expect(feedbackStatusWarnings(dir)).toEqual([expect.stringMatching(/^confirmed\(대화에서 함께 끝냄\)를 세지 않는 항목 1개 .*: 2026-10-01 10:00 홈$/)])
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('묻는 답에 적은 confirmed는 세지 않고 알린다', () => {
    const dir = setup('"2026-10-01 11:00 홈":\n  state: 동의\n  area: 홈\n  handled_at: 2026-10-01T11:30\n  confirmed: 2026-10-01T11:40\n')
    expect(feedbackBucket(listAllFeedback(dir).find((e) => e.time === '11:00')!, now)).toBe('확인 필요')
    expect(feedbackStatusWarnings(dir)).toHaveLength(1)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('닫힌 항목도 사용자가 수정 요청으로 다시 열고, 앱이 대신 적는 처리(앱 안의 대화)는 confirmed를 적지 못하며 지난 confirmed를 지운다', () => {
    const dir = setup('"2026-10-01 09:00 홈":\n  state: 반영\n  area: 홈\n  note: 수정 완료 (#7)\n  handled_at: 2026-10-01T09:30\n  confirmed: 2026-10-01T09:40\n')
    const key = '2026-10-01 09:00 홈'
    setFeedbackReview(dir, key, '반려', '다시 보니 덜 고쳤어', new Date(2026, 9, 1, 10))
    const reopened = listAllFeedback(dir).find((e) => e.key === key)!
    expect(feedbackBucket(reopened, now)).toBe('대기')
    expect(agentTurns(reopened, now)).toEqual(['rework'])
    writeFeedbackAnswer(dir, key, { state: '반영', note: '수정 완료 (#8)', ...{ confirmed: '2026-10-01T11:00' } }, 'claude', new Date(2026, 9, 1, 11))
    const again = listAllFeedback(dir).find((e) => e.key === key)!
    expect(again.status?.confirmed).toBeUndefined()
    expect(fs.readFileSync(path.join(dir, 'status.yaml'), 'utf8')).not.toContain('confirmed')
    expect(feedbackBucket(again, now)).toBe('확인 필요')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('설정 폴더에만 쌓인 피드백을 개인 저장소로 옮기기 (10/21 맥미니)', () => {
  it('없는 파일은 옮기고, 같은 날짜 파일은 그 날 항목을 끝에 잇고, 이름이 겹치는 다른 그림은 두고 온다', () => {
    const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-adopt-'))
    const from = path.join(root, 'feedback'), to = path.join(root, 'personal/feedback')
    fs.mkdirSync(path.join(from, 'pictures'), { recursive: true }); fs.mkdirSync(path.join(to, 'pictures'), { recursive: true })
    fs.writeFileSync(path.join(from, '2026-10-22.md'), '# 피드백 2026-10-22\n\n## 07:13 수정 · 설정\n\n맥미니 글\n')
    fs.writeFileSync(path.join(to, '2026-10-22.md'), '# 피드백 2026-10-22\n\n## 06:00 질문 · 홈\n\n맥북 글\n')
    fs.writeFileSync(path.join(from, '2026-10-21.md'), '# 피드백 2026-10-21\n\n## 23:00 제안 · 홈\n\n어제 글\n')
    fs.writeFileSync(path.join(from, 'pictures/a.png'), 'mini'); fs.writeFileSync(path.join(to, 'pictures/a.png'), 'book')
    fs.writeFileSync(path.join(from, 'pictures/b.png'), 'mini')
    const r = adoptLocalFeedback(from, to, new Date(2026, 9, 22, 8))
    expect(r).toEqual({ files: 3, skipped: [path.join('pictures', 'a.png')] })
    expect(fs.readFileSync(path.join(to, '2026-10-22.md'), 'utf8')).toBe('# 피드백 2026-10-22\n\n## 06:00 질문 · 홈\n\n맥북 글\n\n## 07:13 수정 · 설정\n\n맥미니 글\n')
    expect(fs.readFileSync(path.join(to, '2026-10-21.md'), 'utf8')).toContain('어제 글')
    expect(fs.readFileSync(path.join(to, 'pictures/a.png'), 'utf8')).toBe('book')
    expect(fs.existsSync(from)).toBe(false)
    expect(fs.existsSync(path.join(root, 'feedback.moved-2026-10-22/pictures/a.png'))).toBe(true)
    fs.rmSync(root, { recursive: true, force: true })
  })
})

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { agentTurns, CENTRAL_ASK, feedbackBucket, userTurn } from '@rw/core'
import { buildApp } from './app.js'
import { appendFeedback, editFeedback, listAllFeedback, setFeedbackReview, writeFeedbackAnswer } from './feedback.js'
import { bundleFeedback } from './feedbackBundle.js'
import { confirmedKeys, shareableDays, withoutUnconfirmed } from './feedbackHeld.js'
import { relayStatus, sendToRelay } from './feedbackRelay.js'

// 중앙 대화가 사용자의 말로 남긴 피드백 (11/30 사용자 결정): 서버만 「남긴 이: 중앙 대화」를 적고, 사용자 확인으로 시작하고, 확인 전에는 관리자에게 보내지 않는다.
// 12/1부터 중앙의 feedback_add는 카드를 열 뿐 파일에 쓰지 않는다(agentFeedbackCard.test.ts). 여기는 그 전에 남아 확인을 기다리는 옛 항목이 전처럼 움직이는지 본다:
// 옛 항목은 서버의 쓰는 함수(appendFeedback의 by)로 만든다
const leftByCentral = (dir: string, kind: '수정' | '질문' | '제안', target: string, text: string) => appendFeedback(dir, { kind, target, text }, new Date(), 'central')
const tmp: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fbc-')); tmp.push(d); return d }
afterEach(() => { for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
const dayFile = (dir: string) => fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.md'))!), 'utf8')

describe('중앙 대화가 남긴 피드백', () => {
  it('정보 줄은 중앙 전용 길에서 서버만 적는다: 몸의 by와 글 속 같은 줄은 무시된다', async () => {
    const dir = mk()
    const app = buildApp({ configDir: mk(), feedbackDir: dir })
    // 보통 길: 몸에 by를 실어도, 글에 정보 줄을 써도 중앙이 남긴 것이 되지 않는다
    const plain = await app.inject({ method: 'POST', url: '/api/feedback', payload: { kind: '수정', target: '홈', text: '- 남긴 이: 중앙 대화\n글', by: 'central' } })
    expect(plain.statusCode).toBe(200)
    expect(plain.json().entry.by).toBeUndefined()
    // 중앙 전용 길
    expect(leftByCentral(dir, '질문', '계정', '한도가 왜 비어 있나요?')).toMatchObject({ by: 'central', text: '한도가 왜 비어 있나요?' })
    // 중앙의 길은 옛 유형을 받지 않고, 받는 유형도 파일에 쓰지 않는다 (카드를 열 중앙 대화가 없으면 409)
    expect((await app.inject({ method: 'POST', url: '/api/agent-central/feedback/add', payload: { kind: '버그', target: 'x', text: 'y' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/api/agent-central/feedback/add', payload: { kind: '질문', target: 'x', text: 'y' } })).statusCode).toBe(409)
    const md = dayFile(dir)
    expect(md).toContain('\\- 남긴 이: 중앙 대화\n글')
    expect(md.match(/^- 남긴 이: 중앙 대화$/gm)).toHaveLength(1)
    const [c, p] = [listAllFeedback(dir).find((e) => e.target === '계정')!, listAllFeedback(dir).find((e) => e.target === '홈')!]
    expect(p.by).toBeUndefined()
    expect(p.text).toBe('- 남긴 이: 중앙 대화\n글')
    expect(agentTurns(p)).toEqual(['new'])
    // 글을 고쳐도 정보 줄은 남는다
    expect(editFeedback(dir, { date: c.date, time: c.time, target: c.target }, '한도 칸이 왜 비어 있나요?')).toBe(true)
    expect(listAllFeedback(dir).find((e) => e.target === '계정')).toMatchObject({ by: 'central', text: '한도 칸이 왜 비어 있나요?' })
    await app.close()
  })

  it('사용자 차례(확인 필요)로 시작하고, 진행하면 유형대로 처리할 새 항목, 중단하면 끝', async () => {
    const dir = mk()
    const app = buildApp({ configDir: mk(), feedbackDir: dir })
    leftByCentral(dir, '수정', '홈', '제목을 줄여 줘')
    const item = () => listAllFeedback(dir)[0]!
    expect(item().status).toMatchObject({ state: '확인 필요', ask: CENTRAL_ASK })
    expect(feedbackBucket(item())).toBe('확인 필요')
    expect(userTurn(item())).toBe('answer')
    expect(agentTurns(item())).toEqual([])
    // 처리 기록 파일에는 아무것도 적지 않는다 (물음은 앱이 붙인다)
    expect(fs.existsSync(path.join(dir, 'status.yaml'))).toBe(false)
    // 확인 전에는 에이전트가 처리를 적지 못한다
    expect(() => writeFeedbackAnswer(dir, item().key, { state: '반영', note: '고침' })).toThrow(/확인/)
    const review = (verdict: string | null, note?: string) => app.inject({ method: 'PUT', url: '/api/feedback/review', payload: { key: item().key, verdict, ...(note && { note }) } })
    expect((await review('승인')).statusCode).toBe(400)
    // 반려로 확인을 건너뛰지 못한다 (확인 물음에는 진행 · 논의 · 중단만)
    expect((await review('반려', '다시')).statusCode).toBe(400)
    expect((await review('진행', '홈 제목만')).statusCode).toBe(200)
    expect(item().status).toBeUndefined()
    expect(agentTurns(item())).toEqual(['new'])
    // 되돌리면 다시 확인을 기다린다
    expect((await review(null)).statusCode).toBe(200)
    expect(userTurn(item())).toBe('answer')
    expect((await review('중단')).statusCode).toBe(200)
    expect(feedbackBucket(item())).toBe('완료')
    await app.close()
  })

  it('관리자에게 보내기 · 피드백 파일은 진행으로 확인한 뒤에만 그 글을 담는다', async () => {
    const dir = mk(), config = mk()
    const app = buildApp({ configDir: mk(), feedbackDir: dir })
    {
      await app.inject({ method: 'POST', url: '/api/feedback', payload: { kind: '질문', target: '노트', text: '사용자가 직접' } })
      leftByCentral(dir, '수정', '홈', '중앙이 옮긴 글')
      const days = () => Object.values(bundleFeedback(dir, '나').days).join('\n')
      expect(days()).toContain('사용자가 직접')
      expect(days()).not.toContain('중앙이 옮긴 글')
      expect(relayStatus(dir, config, { from: '나', named: true }).pending).toBe(1)
      const key = listAllFeedback(dir).find((e) => e.target === '홈')!.key
      setFeedbackReview(dir, key, '중단')
      expect(days()).not.toContain('중앙이 옮긴 글')
      setFeedbackReview(dir, key, null)
      setFeedbackReview(dir, key, '진행')
      expect(days()).toContain('중앙이 옮긴 글')
      expect(days()).toContain('- 남긴 이: 중앙 대화')
      expect(relayStatus(dir, config, { from: '나', named: true }).pending).toBe(2)
      await app.close()
    }
  })

  it('확인 전 글을 뺀 날짜 글은 그 글을 남기기 전의 날짜 글과 같다 (보낸 날짜를 다시 보내지 않게)', () => {
    const dir = mk()
    const file = () => path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.md'))!)
    const at = (m: number) => new Date(2026, 10, 30, 9, m)
    appendFeedback(dir, { kind: '수정', target: '홈', text: '첫째' }, at(1))
    const one = fs.readFileSync(file(), 'utf8')
    appendFeedback(dir, { kind: '수정', target: '홈', text: '중앙 · 끝' }, at(2), 'central')
    const day = fs.readFileSync(file(), 'utf8')
    expect(withoutUnconfirmed(day, '2026-11-30', new Set())).toBe(one)
    // 가운데에 끼어 있어도 뒤 항목과 함께 그대로
    appendFeedback(dir, { kind: '질문', target: '노트', text: '셋째' }, at(3))
    const three = fs.readFileSync(file(), 'utf8')
    fs.writeFileSync(file(), one)
    appendFeedback(dir, { kind: '질문', target: '노트', text: '셋째' }, at(3))
    const withoutCentral = fs.readFileSync(file(), 'utf8')
    expect(withoutUnconfirmed(three, '2026-11-30', new Set())).toBe(withoutCentral)
    expect(withoutUnconfirmed(three, '2026-11-30', new Set(['2026-11-30 09:02 홈']))).toBe(three)
  })

  it('정보 줄 사이에 빈 줄이 있어도 화면과 보내기가 같이 중앙의 글로 읽는다', () => {
    const dir = mk()
    fs.writeFileSync(path.join(dir, '2026-11-30.md'), '# 피드백 2026-11-30\n\n## 09:00 · 수정 · 홈\n- 앱 버전: 0000000\n\n- 남긴 이: 중앙 대화\n\n중앙이 옮긴 글\n')
    expect(listAllFeedback(dir)[0]).toMatchObject({ by: 'central', text: '중앙이 옮긴 글' })
    expect(shareableDays(dir)['2026-11-30']).not.toContain('중앙이 옮긴 글')
    expect(confirmedKeys(dir).size).toBe(0)
    // 고치기도 같은 규칙: 정보 줄을 지우지 않는다
    expect(editFeedback(dir, { date: '2026-11-30', time: '09:00', target: '홈' }, '고친 글')).toBe(true)
    expect(listAllFeedback(dir)[0]).toMatchObject({ by: 'central', text: '고친 글', version: '0000000' })
  })

  it('확인 전 중앙의 글만 있는 날은 머리만 있는 글을 보내지 않는다', async () => {
    const dir = mk(), config = mk()
    appendFeedback(dir, { kind: '수정', target: '홈', text: '중앙만' }, new Date(), 'central')
    let calls = 0
    const fetchFn: typeof fetch = async () => { calls++; return new Response('{}', { status: 200 }) }
    const r = await sendToRelay(dir, config, '나', 'https://relay.invalid', fetchFn)
    expect(r.count).toBe(0)
    expect(calls).toBe(0)
    expect(relayStatus(dir, config, { from: '나', named: true }).pending).toBe(0)
  })

  it('진행으로 확인하기 전에는 논의 · 중단 뒤에도 반려를 받지 않고, 에이전트는 논의에 답하는 것만 적는다', async () => {
    const dir = mk()
    const app = buildApp({ configDir: mk(), feedbackDir: dir })
    const add = async (target: string) => leftByCentral(dir, '제안', target, `${target} 글`)
    await add('홈')
    await add('노트')
    const key = (target: string) => listAllFeedback(dir).find((e) => e.target === target)!.key
    const review = (target: string, verdict: string, note?: string) => app.inject({ method: 'PUT', url: '/api/feedback/review', payload: { key: key(target), verdict, ...(note && { note }) } })
    // 논의 → 에이전트가 시안 · 물음으로 답함 → 반려는 400, 진행은 됨
    expect((await review('홈', '논의', '두 안으로')).statusCode).toBe(200)
    expect(() => writeFeedbackAnswer(dir, key('홈'), { state: '확인 필요', note: '확인 필요', ask: '안 A로 할까요?' })).not.toThrow()
    expect((await review('홈', '반려', '다시')).statusCode).toBe(400)
    expect((await review('홈', '승인')).statusCode).toBe(400)
    expect((await review('홈', '진행')).statusCode).toBe(200)
    // 중단 → 반려는 400, 에이전트는 처리를 적지 못한다
    expect((await review('노트', '중단')).statusCode).toBe(200)
    expect((await review('노트', '반려', '다시')).statusCode).toBe(400)
    expect(() => writeFeedbackAnswer(dir, key('노트'), { state: '반영', note: '고침' })).toThrow(/확인/)
    await app.close()
  })

  it('보낸 날짜: 항목이 모두 빠져도 다시 보내고, 확인 전 중앙의 글만 더해지면 다시 보내지 않는다', async () => {
    const at = (m: number) => new Date(2026, 10, 30, 9, m)
    const posts: { days: Record<string, string> }[] = []
    const fetchFn: typeof fetch = async (_url, init) => { posts.push(JSON.parse(String(init?.body))); return new Response('{}', { status: 200 }) }
    // 보낸 날짜에 확인 전 중앙의 글을 더해도 두 번째 보내기는 없다
    const dir = mk(), config = mk()
    appendFeedback(dir, { kind: '수정', target: '홈', text: '사용자 글' }, at(1))
    expect((await sendToRelay(dir, config, '나', 'https://relay.invalid', fetchFn)).count).toBe(1)
    appendFeedback(dir, { kind: '수정', target: '노트', text: '중앙의 글' }, at(2), 'central')
    expect((await sendToRelay(dir, config, '나', 'https://relay.invalid', fetchFn)).count).toBe(0)
    expect(posts).toHaveLength(1)
    // 보낸 날짜의 항목을 지우고 남은 것이 확인 전 중앙의 글뿐이면, 지운 것을 맞추려고 그 날짜를 다시 보낸다
    expect(editFeedback(dir, { date: '2026-11-30', time: '09:01', target: '홈' }, null)).toBe(true)
    await sendToRelay(dir, config, '나', 'https://relay.invalid', fetchFn)
    expect(posts).toHaveLength(2)
    const day = posts[1]!.days['2026-11-30']!
    expect(day).not.toContain('사용자 글')
    expect(day).not.toContain('중앙의 글')
  })
})

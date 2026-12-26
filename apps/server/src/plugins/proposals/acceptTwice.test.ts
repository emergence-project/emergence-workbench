// 같은 에이전트 제안을 두 컴퓨터에서 두 번 받지 않는다 (12/27 피드백: 뒤처진 사본에서 끝난 보고를 다시 받아 새 피드백이 생겼다)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Report, ReportBody } from '@rw/core/contract/proposals'
import { buildApp } from '../../app.js'
import { appendFeedback, listAllFeedback } from '../../feedback.js'
import { gitTest } from '../../gitSyncTestkit.js'
import { ensurePersonalClone, pullPersonal } from '../../personalRepo.js'
import { tmp, useSampleApp } from '../../testkit.js'
import { addReport, answerReport, listReports, screenReports } from './store.js'

useSampleApp()

const body: ReportBody = {
  kind: '버그', type: '수정', what: '저장 실패 알림이 두 번 뜬다', evidence: [{ kind: '재현', text: '서버를 끈 뒤 저장한다' }],
  importance: '중간', urgency: '이번 주', chat: 'c-1', target: '노트 › 본문',
}
const at = (day: number, h: number) => new Date(2026, 11, day, h)
/** 검수가 올린 보고 하나 */
const raised = (dir: string) => {
  const { id } = addReport(dir, body, at(23, 10))
  screenReports(dir, 's', [{ id, verdict: '올림', reasons: ['재현됨'] }], at(23, 22))
  return id
}
const ofReport = (dir: string, id: string) => listAllFeedback(dir).filter((e) => e.report === id)
const commit = (dir: string) => { gitTest(dir, 'add', '-A'); gitTest(dir, 'commit', '-qm', 'feedback') }

/** 올린 보고가 든 개인 저장소와 두 컴퓨터의 사본. a가 먼저 받아 GitHub에 올렸고 b는 아직 모른다 */
async function acceptedOnA(name: string) {
  const remote = path.join(tmp, `${name}.git`), seed = path.join(tmp, `${name}-seed`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
  execFileSync('git', ['clone', '-q', remote, seed], { stdio: 'ignore' })
  const user = (dir: string) => { gitTest(dir, 'config', 'user.name', 'Test'); gitTest(dir, 'config', 'user.email', 'test@example.com') }
  user(seed)
  const id = raised(path.join(seed, 'feedback'))
  fs.writeFileSync(path.join(seed, 'feedback', 'status.yaml'), 'x:\n  state: 반영\n')
  commit(seed)
  gitTest(seed, 'push', '-q', 'origin', 'HEAD:main')
  const clone = async (who: string) => { const dir = path.join(tmp, `${name}-${who}`, 'personal'); await ensurePersonalClone(dir, remote); user(dir); return dir }
  const [a, b] = [await clone('a'), await clone('b')]
  const key = answerReport(path.join(a, 'feedback'), id, { answer: '받음' }, at(25, 13)).key!
  return { id, key, a, b, fb: path.join(b, 'feedback') }
}
const accept = async (name: string, fb: string, id: string, feedbackSync: () => Promise<{ ok: boolean; error?: string }>) => {
  const app = buildApp({ configDir: path.join(tmp, `config-${name}`), feedbackDir: fb, feedbackSync })
  const res = await app.inject({ method: 'POST', url: `/api/proposals/reports/${id}/answer`, payload: { answer: '받음' } })
  await app.close()
  return res
}

describe('이미 받은 보고를 다시 받지 않는다', () => {
  it('이 보고로 만든 피드백이 있는데 받음 기록만 없으면, 새 항목을 만들지 않고 그 항목을 잇는다', () => {
    const dir = path.join(tmp, 'accept-link')
    fs.mkdirSync(dir)
    const id = raised(dir)
    appendFeedback(dir, { kind: '수정', target: '노트 › 본문', text: '먼저 받은 글' }, at(25, 13), { report: id })
    expect(answerReport(dir, id, { answer: '받음' }, at(27, 1))).toMatchObject({ state: '받음', key: '2026-12-25 13:00 노트 › 본문' })
    expect(ofReport(dir, id)).toHaveLength(1)
  })

  it('뒤처진 컴퓨터에서 받으면 먼저 GitHub의 답을 받아 오고, 처음 만든 피드백을 돌려준다', async () => {
    const { id, key, a, b, fb } = await acceptedOnA('accept-stale')
    commit(a); gitTest(a, 'push', '-q', 'origin', 'HEAD:main')
    expect(listReports(fb)[0]!.state).toBe('올림')
    const res = await accept('accept-stale', fb, id, () => pullPersonal(b))
    expect(res.statusCode, res.body).toBe(200)
    expect((res.json() as { report: Report }).report).toMatchObject({ state: '받음', key })
    expect(ofReport(fb, id).map((e) => e.key)).toEqual([key])
  })

  it('받아 온 것을 합치지 못하면, 이미 받은 보고라고 알리고 아무것도 쓰지 않는다', async () => {
    const { id, key, a, b, fb } = await acceptedOnA('accept-stuck')
    // 처리 기록의 같은 칸을 두 컴퓨터가 다르게 적어 합치기가 멈춘다
    fs.writeFileSync(path.join(a, 'feedback', 'status.yaml'), 'x:\n  state: 답변\n')
    commit(a); gitTest(a, 'push', '-q', 'origin', 'HEAD:main')
    fs.writeFileSync(path.join(fb, 'status.yaml'), 'x:\n  state: 거절\n')
    commit(b)
    const res = await accept('accept-stuck', fb, id, () => pullPersonal(b))
    expect(res.statusCode).toBe(409)
    expect(res.body).toContain(key)
    expect(ofReport(fb, id)).toEqual([])
    expect(gitTest(b, 'status', '--porcelain')).toBe('')
  })

  it('GitHub에 닿지 못하면 이 컴퓨터의 파일만 보고 받는다', async () => {
    const { id, fb } = await acceptedOnA('accept-offline')
    const res = await accept('accept-offline', fb, id, async () => ({ ok: false, error: 'offline' }))
    expect(res.statusCode, res.body).toBe(200)
    expect(ofReport(fb, id)).toHaveLength(1)
  })
})

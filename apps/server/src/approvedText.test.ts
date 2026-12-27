// 새 양식의 명세에서 승인한 때의 글을 찾는다: 승인한 뒤 새 번호로 더한 물음은 승인을 풀지 않고, 승인한 물음이 바뀌면 푼다 (#1811 독립 검토)
import { approvalWords, approveDoc, changedAfterApproval, REPORT_PARTS } from '@rw/core'
import { describe, expect, it } from 'vitest'
import { approvedLine, approvedTexts, pressedApproval, savedLine, sectionsSum, type ApprovalGit } from './approvedText.mjs'

const FILE = '.agents/specs/200-x.md', DAY = '2026-12-27', ASK = '- Q1. 무엇으로 할까요?\n  - 선택: 가 — 하나', MORE = '- Q2. 하나 더?\n  - 선택: 나'
const body = (ask = ASK) => `# 200 보기\n\n${REPORT_PARTS.slice(0, -1).map((n, i) => `## ${i + 1}. ${n}\n\n${n === '정할 것' ? ask : `${n}의 글.`}\n`).join('\n')}\n## 12. 승인\n\n승인 전.\n`
/** 초안에서 누른 승인: 적힌 커밋은 합치며 사라졌다 */
const pressed = (ask = ASK, now = ask) => approveDoc(body(ask), approvalWords(DAY, 'c'.repeat(12), sectionsSum(body(ask)))).replace(ask, now)
/** main의 커밋들 (옛것부터: 글, 커밋의 말) */
const git = (...commits: [text: string, message: string][]): ApprovalGit => {
  const all = commits.map(([text, message], i) => ({ sha: `m${i}`, text, message })).reverse()
  return {
    main: 'main', blobAt: async (c) => all.find((x) => x.sha === c)?.text ?? null,
    read: async (args) => args.some((a) => a.startsWith('--grep')) ? '' : args.some((a) => a.includes('%B')) ? all.map((x) => `\x01${x.sha}\0${x.message}`).join('') : all.map((x) => x.sha).join('\n'),
  }
}
const TITLE = '앱 문서: 「200 보기」 승인함 (#9)', did = (ask = ASK) => `${TITLE}\n\n${approvedLine(FILE, sectionsSum(body(ask)))}`

describe('합치기 전에 물음이 더해진 승인', () => {
  const lost = async (text: string) => changedAfterApproval((await approvedTexts(git([text, '명세 200']))(FILE, text, DAY))!, text)
  it.each([['그대로', ASK], ['답함', `${ASK}\n  - 답: ${DAY} · 가`], ['새 물음', `${ASK}\n${MORE}`], ['새 물음 둘과 답', `${ASK}\n${MORE}\n  - 답: ${DAY} · 나\n- Q3. 셋?`]])('%s: 승인이 남는다', async (_n, now) => {
    expect(await lost(pressed(ASK, now))).toEqual([])
  })
  it.each([['물음의 글', ASK.replace('무엇으로', '얼마나')], ['선택', ASK.replace('하나', '모두')], ['아래의 줄', `${ASK}\n  - 참고: 다른 화면도`], ['번호만 바꿈', ASK.replace('Q1', 'Q2')], ['물음을 지움', '없음']])('%s: 다시 승인을 기다린다', async (_n, now) => {
    expect(await lost(pressed(ASK, now))).toContain('승인할 내용')
  })
})

describe('앱에서 누른 승인이 main에 그대로 있나', () => {
  const ok = pressed(), at = (now: string) => pressed(ASK, now), still = (...later: [string, string][]) => pressedApproval(git([body(), '명세 200'], [ok, did()], ...later), FILE)
  it('누른 뒤 답하거나 새 물음을 더하고 그 물음을 고쳐도 그렇다', async () => {
    expect(await still()).toBe(true)
    expect(await still([at(`${ASK}\n${MORE}`), '일 (#10)'], [at(`${ASK}\n${MORE.replace('더', '더하기')}\n  - 답: ${DAY} · 나`), '일 (#11)'])).toBe(true)
    // 같은 PR이 합치기 전에 물음을 더했다
    expect(await pressedApproval(git([at(`${ASK}\n${MORE}`), did()]), FILE)).toBe(true)
  })
  it('승인한 물음이 바뀌었거나, 바꿨다 되돌렸으면 아니다', async () => {
    const other = at(ASK.replace('하나', '모두'))
    expect(await still([other, '일 (#10)'])).toBe(false)
    expect(await still([other, '일 (#10)'], [ok, '일 (#11)'])).toBe(false)
    expect(await pressedApproval(git([other, did()]), FILE)).toBe(false)
    expect(await pressedApproval(git([ok, did().replace(TITLE, '일 (#9)')]), FILE)).toBe(false)
  })
  it('사용자가 앱에서 저장한 글은 그 앞의 승인에 잇는다', async () => {
    const saved = at(ASK.replace('하나', '둘')), did = `앱 문서: 「200 보기」 고침 (#10)\n\n${savedLine(FILE, saved)}`
    expect(await still([saved, did])).toBe(true)
    expect(await still([saved, did], [saved.replace(ASK.replace('하나', '둘'), `${ASK.replace('하나', '둘')}\n${MORE}`), '일 (#11)'])).toBe(true)
    expect(await still([saved, did], [ok, '일 (#11)'])).toBe(false)
  })
})

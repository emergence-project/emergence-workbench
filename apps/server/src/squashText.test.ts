import { describe, expect, it } from 'vitest'
import { squashText } from './squashText.js'

const CLAUDE = 'Co-Authored-By: Claude <noreply@anthropic.com>', ME = 'person@example.com'
const commit = (message: string, merge = false) => ({ message, emails: [ME, ME], merge })
/** 가짜 gh: 커밋 목록과 PR 설명만 답한다 */
const textOf = (body: string | null, commits: object[]) => squashText(async (_dir, args) => {
  if (args[0] === 'api' && args.some((a) => a.includes('/pulls/7/commits'))) return commits.map((c) => JSON.stringify(c)).join('\n')
  if (args.join(' ') === 'pr view 7 --json body') return JSON.stringify({ body })
  throw new Error(`unexpected gh ${args.join(' ')}`)
}, '/none', 7)

describe('합친 커밋의 글 (1/2 피드백 「app_merge」)', () => {
  it('지금의 PR 설명이 본문이다: 앞 커밋에만 남은 뺀 문장이 없고 되풀이되지 않는다', async () => {
    const commits = [commit(`고침\n\n이유\n\n뺀 문장\n\n${CLAUDE}`), commit('소개 이력: #7에서 고친 절'), commit("Merge branch 'main'", true), commit(`고침\n\n이유\n\n${CLAUDE}`)]
    expect(await textOf('이유', commits)).toBe(`이유\n\n${CLAUDE}`)
  })

  it('설명에서도 커밋한 이의 이메일을 가리고, 공동 작성자는 noreply 주소만 끝에 한 번 남긴다', async () => {
    expect(await textOf(`이유\r\n\r\nPerson@example.com 을 씀\r\n${CLAUDE}\r\nCo-authored-by: Q <q@example.org>`, [commit(`고침\n\n${CLAUDE}`)])).toBe(`이유\n\n(이메일) 을 씀\n\n${CLAUDE}`)
  })

  it('커밋 글에 적은 「소개: 그대로」 줄은 남는다: 업데이트 이력이 main의 커밋에서 읽는다', async () => {
    const commits = [commit('고침\n\n소개: 그대로 — 앞 이유'), commit('또 고침\n\n소개: 그대로 — 동작이 같음')]
    expect(await textOf('이유', commits)).toBe('이유\n\n소개: 그대로 — 동작이 같음')
    expect(await textOf('이유\n\n소개: 그대로 — 설명의 것', commits)).toBe('이유\n\n소개: 그대로 — 설명의 것')
  })

  it('설명이 빈 PR은 전처럼 커밋 글로 적는다', async () => {
    for (const body of ['', null]) {
      expect(await textOf(body, [commit('고침\n\n설명')])).toBe('설명')
      expect(await textOf(body, [commit('하나'), commit(`둘\n\n${CLAUDE}`)])).toBe(`* 하나\n\n* 둘\n\n---------\n\n${CLAUDE}`)
    }
  })

  it('PR 설명을 읽지 못하면 던진다: 커밋 글로 대신하지 않는다', async () => {
    await expect(squashText(async (_d, args) => { if (args[0] === 'api') return JSON.stringify(commit('고침\n\n뺀 문장')); throw new Error('HTTP 502') }, '/none', 7)).rejects.toThrow('HTTP 502')
  })
})

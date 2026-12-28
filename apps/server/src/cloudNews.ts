/**
 * 클라우드가 일하는 동안의 소식 (명세 154): 초안 PR의 설명에 있는 「## 진행」 칸을 읽는다. 클라우드의 대화를 읽는 공식 길이 없어 PR을 거친다.
 * 바깥에서 온 글이다: 정해 둔 줄만 짧게 잘라 글자 그대로 보이고, 지시로 다루지 않는다. 이 컴퓨터의 에이전트에게도 주지 않는다
 */
import type { CloudNews } from '@rw/core/contract/agentCloud'

export const NEWS_HEAD = '## 진행'
const MAX = 300
/** 머리와 그 바로 아래의 목록 줄 · 빈 줄까지: 그 뒤의 PR 설명은 칸이 아니다 */
const SECTION = /(?:^|\n)## 진행[ \t]*(?:\n[ \t]*(?:[-*][^\n]*)?(?=\n|$))*/
const LINES = { done: '한 일', next: '다음', ask: '물어볼 것' } as const
const NONE = /^(?:없음|없습니다|-|—)?\.?$/

/** 그 이름의 줄 하나. 줄이 없거나 「없음」이면 undefined */
const lineOf = (section: string, name: string): string | undefined => {
  const got = new RegExp(`^[ \\t]*[-*][ \\t]*(?:\\*\\*)?${name}(?:\\*\\*)?[ \\t]*:(?:\\*\\*)?(.*)$`, 'm').exec(section)?.[1]?.replace(/\s+/g, ' ').trim()
  return !got || NONE.test(got) ? undefined : got.length > MAX ? `${got.slice(0, MAX)}…` : got
}

/** 진행 칸의 소식. over = 초안을 풀 수 없어 「상태: 끝」으로 알린 것 */
export function newsOf(body: string): { news: CloudNews; over: boolean } {
  const section = SECTION.exec(body.replaceAll('\r\n', '\n'))?.[0] ?? ''
  const news: CloudNews = {}
  for (const k of ['done', 'next', 'ask'] as const) { const v = lineOf(section, LINES[k]); if (v) news[k] = v }
  return { news, over: lineOf(section, '상태') === '끝' }
}

/** 결과로 보일 PR 설명: 진행 칸은 뺀다 */
export const withoutNews = (body: string): string => body.replaceAll('\r\n', '\n').replace(SECTION, '\n').trim()

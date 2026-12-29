// 목표 글의 칸 (명세 143): 배경과 이유, 이룬 것으로 볼 조건, 끝낼 때의 이유. 설치 없이 도는 `pnpm agent:dev-status`도 읽는다. 빈 칸이 승인을 막는지는 고위험 파일인 spec-doc.mjs가 정한다 (goalGaps)
import { lineKinds, seenLines } from './spec-lines.mjs'

/** 목표를 정한 까닭의 칸. 옛 목표는 「이유」를 「까닭」으로 적었다 */
export const GOAL_WHY = ['배경', '이유', '고르지 않은 방향', '다시 볼 때']
/** 목표를 바꾸거나 그만둘 때 적는 칸 */
export const GOAL_ENDED = ['바꾼 이유', '배운 것', '다시 하지 않을 것']
export const GOAL_CONDITIONS = '이룬 것으로 볼 조건'

const NAMES = [...GOAL_WHY, ...GOAL_ENDED, GOAL_CONDITIONS]
/** 칸의 머리: `**이름.** 글` · `**이름**: 글` · `## 이름`. 이름 뒤의 괄호 말은 글의 앞에 남긴다: 화면에서 사라지지 않게 */
const headOf = (l) => {
  const m = /^\*\*([^*]+?)(?:[.:]\*\*|\*\*[.:])[ \t]*(.*)$/.exec(l) ?? /^#{2,6}[ \t]+(?:\d+\.[ \t]*)?([^#]+?)\.?[ \t]*#*()$/.exec(l)
  if (!m) return null
  const [, name, note] = /^(.*?)[ \t]*(\([^)]*\))?$/.exec(m[1])
  return { name: name === '까닭' ? '이유' : name, rest: [note, m[2]].filter(Boolean).join(' ') }
}

/**
 * 목표의 본문을 위의 칸과 나머지로 나눈다. 칸은 다음 칸의 머리(`**이름.**`) · 제목 · `---` · `끝:` 같은 줄 앞에서 끝난다.
 * before = 첫 칸 앞의 글, after = 나머지 글. 두 번 적은 칸은 이어 붙인다: 글이 화면에서 사라지지 않게
 */
export function goalParts(body) {
  // 줄 전체가 주석인 글은 화면에 보이지 않는다: 적은 칸으로 세지 않게 여기서 비운다
  const kinds = lineKinds(body), hidden = (l, i) => (kinds[i] === 'comment' || kinds[i] === 'part' ? '' : l)
  const raw = body.split(/\r?\n/).map(hidden), seen = seenLines(body).map(hidden), parts = {}, before = [], after = []
  let cur = null, found = false
  seen.forEach((l, i) => {
    const head = headOf(l)
    if (head || /^#{1,6}[ \t]/.test(l) || /^(?:(?:끝|고침|옮김|상위 목표):|---+[ \t]*$)/.test(l)) cur = head && NAMES.includes(head.name) ? head.name : null
    if (!cur) { (found ? after : before).push(raw[i]); return }
    found = true
    ;(parts[cur] ??= []).push(head ? head.rest : raw[i])
  })
  const text = (ls) => ls.join('\n').trim()
  return { parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, text(v)])), before: text(before), after: text(after) }
}

/**
 * 이룬 것으로 볼 조건: `- G1. 조건 (확인하는 방법)`. 끝의 괄호가 확인하는 방법이다.
 * rest = 조건으로 읽지 못한 줄: 화면이 그대로 보인다. 사용자가 보지 못한 조건을 승인하지 않게
 */
export function goalConditions(section) {
  const list = [], rest = []
  for (const l of (section ?? '').split('\n')) {
    const m = /^[-*][ \t]+(?:\*\*)?(G\d+)\.(?:\*\*)?[ \t]*(.+?)[ \t]*$/.exec(l), how = m && /^(.*\S)[ \t]*\(([^()]+)\)\.?$/.exec(m[2])
    if (m) list.push({ id: m[1], text: how ? how[1] : m[2], how: how ? how[2] : null })
    else rest.push(l)
  }
  return { list, rest: rest.join('\n').trim() }
}

/** 명세의 머리말 `meets: G1, G3` */
export const goalIds = (v) => [...new Set((v ?? '').match(/\bG\d+\b/g) ?? [])]

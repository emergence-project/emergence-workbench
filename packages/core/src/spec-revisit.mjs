/**
 * 나중에 다시 볼 명세 (명세 142): 「하려는 것 · 이유 · 다시 볼 때」 세 줄만 적어 남긴 명세와, 그것을 다시 볼 때가 되었는가.
 * 앱 문서의 내 차례와 개발 현황이 이 함수 하나로 센다. 글의 꼴은 .agents/specs/README.md에 있다.
 * 스크립트가 설치 없이 돌아야 해서 .mjs로 두고 옆의 두 .mjs만 import한다. 타입은 spec-revisit.d.mts.
 */
import { specFrontMatter } from './spec-doc.mjs'
import { seenLines } from './spec-lines.mjs'

const SPEC = /^\.agents\/specs\/(?!README\.md$)[^/]+\.md$/

/** 날짜나 PR 번호로 시작하는 말만 앱이 안다. 그 밖의 말은 중앙 대화가 읽고 판단한다 */
function dueOf(when, { today, merged }) {
  const day = /^(\d{4}-\d{2}-\d{2})(?!\d)/.exec(when)?.[1]
  if (day) return !Number.isNaN(Date.parse(day)) && day <= today
  const pr = /^(?:PR[ \t]*)?#(\d+)/.exec(when)?.[1]
  return pr !== undefined && merged.has(Number(pr))
}

/** 칸(`##`)을 더해 일을 시작한 명세는 나중에 볼 명세가 아니다: 알림도 저절로 없어진다. 아니면 null */
export function revisitOf(text, { file, today, merged }) {
  if (!SPEC.test(file)) return null
  const { fields, body } = specFrontMatter(text), lines = seenLines(body)
  if (fields.status !== '작성 중' || lines.some((l) => /^##[ \t]/.test(l))) return null
  const when = lines.map((l) => /^\*\*다시 볼 때\.\*\*[ \t]*(.+)$/.exec(l)?.[1]).find(Boolean)?.replaceAll('`', '').trim()
  return when ? { when, due: dueOf(when, { today, merged }) } : null
}

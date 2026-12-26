// 에이전트에게 보내는 「지금 화면」 한 줄 (11/19 사용자 "에이전트가 사용자가 보는 화면이 무엇인지 알 수 있게").
// 지시를 보낼 때마다 함께 보내고, 서버는 대화마다 앞의 것과 다를 때만 지시에 붙인다 (agentPrompts.promptFor). 여러 기기면 마지막으로 보낸 기기의 화면이 된다
import { parseRoute } from './router'

/** 제목줄 위치 표시의 이름들 (프로젝트 › 주제 › 노트 …): App.tsx가 창 제목에 거꾸로 둔 것 */
export const placeOf = (title: string) => title.replace(/ — Emergence Workbench$/, '').split(' ‹ ').reverse().filter((x) => x && x !== 'Emergence Workbench')

const VIEW_MAX = 400

/**
 * 에이전트에게 보내는 주소: 한글을 %EA…로 적지 않고 글자로 (12/26). 한 글자가 아홉 자로 늘어 긴 피드백 키가 400자에서 잘렸다.
 * parseRoute로 다시 읽으면 같은 곳이다 (%2F · %25는 그대로 둔다)
 */
export function readableHash(hash = location.hash): string {
  try { return decodeURI(hash.replace(/%25/g, '%2525')).slice(0, VIEW_MAX) || '#/' } catch { return hash.slice(0, VIEW_MAX) }
}

/** 화면 이름 · 프로젝트 id · 노트나 파일 경로 (주소). 길면 주소가 아니라 앞의 이름을 줄인다 */
export function screenLine(hash = location.hash, title = document.title): string {
  const r = parseRoute(hash)
  const place = placeOf(title)
  const rid = 'rid' in r ? r.rid : undefined
  const file = r.page === 'part' ? r.file : r.page === 'file' ? r.path : r.page === 'doc' ? r.name : undefined
  const name = place.join(' › ') || r.page
  const at = ` (${readableHash(hash)})`
  return `${[name, rid && `project ${rid}`, file].filter(Boolean).join(' · ').slice(0, Math.max(0, VIEW_MAX - at.length))}${at}`.slice(0, VIEW_MAX)
}

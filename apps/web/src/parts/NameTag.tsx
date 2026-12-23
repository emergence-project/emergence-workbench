import { useQuery } from '@tanstack/react-query'
import type { AgentKind } from '../api'
import { accountApi, googleApi, networkApi } from '../api'
import { isCustomAgent } from '../agentKind'
import { AgentLogo } from '../agentLogos'
import { t } from '../i18n'
import { meOf } from '../network/people'
import { qk } from '../queries'
import { agentName } from '../taskView'

/**
 * 이름 태그 (12/1 사용자 결정 「카드 통일」 › 이름 태그): 에이전트는 로고 + 이름, 사용자는 계정 사진 + 「나」. 어느 화면에서나 같은 모양.
 * 모델 이름(「Claude Opus 5.5 (1M context)」)은 이름 뒤에 붙이지 않고 툴팁으로 보인다.
 */
const FAMILY: [RegExp, AgentKind, string][] = [
  [/^claude/i, 'claude-code', 'Claude'],
  [/^codex/i, 'codex', 'Codex'],
  [/^(chatgpt|gpt|openai)/i, 'codex', 'ChatGPT'],
  [/^gemini/i, 'gemini', 'Gemini'],
]

/** 이름의 앞부분으로 에이전트를 알아본다: 로고 종류, 보일 이름(집안 이름), 툴팁에 둘 긴 이름. 모르는 이름이면 로고 없이 그대로 */
export function agentFace(by: string): { kind: AgentKind | null; name: string; full?: string } {
  const raw = by.trim()
  if (isCustomAgent(raw)) return { kind: raw, name: agentName(raw) }
  const family = FAMILY.find(([re]) => re.test(raw))
  if (!family) return { kind: null, name: agentName(raw) }
  // 파일에 적힌 값(claude-code · codex)은 화면 이름(Claude Code · Codex)으로 (11/29), 그 밖의 긴 이름은 집안 이름만 남긴다
  const known = agentName(raw)
  if (known !== raw) return { kind: family[1], name: known }
  return { kind: family[1], name: family[2], ...(raw.toLowerCase() !== family[2].toLowerCase() && { full: raw }) }
}

/** 에이전트 이름 태그: 로고 + 이름. 에이전트가 아닌 이름(MCP · 앱)은 글만 */
export function AgentTag({ by, tip }: { by: string; tip?: string }) {
  const face = agentFace(by)
  const title = [face.full, tip].filter(Boolean).join(' · ') || undefined
  return <span className="name-tag" data-ui="에이전트 이름" title={title}>{face.kind && <AgentLogo agent={face.kind} />}{face.name}</span>
}

const STALE = 5 * 60_000
const letterOf = (name: string) => [...name.replace(/[^\p{L}]/gu, '')][0]?.toUpperCase() ?? ''

/**
 * 사용자 이름 태그: 계정 사진 + 「나」. 사진은 GitHub 아바타 → 구글 계정 사진(연결할 때 내 사람 정보에 채운 것) → 이름 머리글자 동그라미.
 * 계정 · 사람 목록은 화면 캐시에서 읽고, 아직 받지 못했으면 머리글자 자리를 비운 동그라미만
 */
export function UserTag({ name }: { name?: string }) {
  // 카드마다 그리므로 화면을 열 때마다 다시 받지 않는다: 캐시에 있으면 그것을 쓴다
  const github = useQuery({ queryKey: qk.account, queryFn: accountApi.get, staleTime: STALE }).data?.github
  const people = useQuery({ queryKey: qk.people, queryFn: () => networkApi.list().then((v) => v.people), staleTime: STALE }).data
  const email = useQuery({ queryKey: qk.googleStatus, queryFn: googleApi.status, staleTime: STALE }).data?.email
  const me = meOf(people, email)
  const full = github?.name || me?.name || github?.login || ''
  const src = github?.avatar || (me?.photo ? networkApi.photoUrl(me.id, me.photo) : '')
  return <span className="name-tag" data-ui="사용자 이름" title={full || undefined}>
    <span className="name-tag-face" aria-hidden>{src ? <img src={src} alt="" /> : letterOf(full)}</span>{name ?? t('나', 'Me')}
  </span>
}

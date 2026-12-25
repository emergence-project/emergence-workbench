import type { ChatRow, SpecClaims } from '../api'
import { t } from '../i18n'
import { TextButton } from '../parts/Button'
import { go } from '../router'
import { claimsOn, outsideName } from './claims'
import { Boxes, Sec, SpecBox } from './docParts'
import type { DocsModel, SpecRow } from './model'

/** 「맡은 에이전트」 정렬 (명세 133): 에이전트마다 한 묶음. 받은 차례를 지키고, 맡은 이가 없는 글은 끝에 모은다 */
export interface AgentGroup { key: string; /** 앱 안 대화의 이름이나 앱 밖 에이전트. 맡은 이가 없으면 null */ name: string | null; /** 이 컴퓨터의 앱 안 대화 */ chat?: string; rows: SpecRow[] }
export function agentGroups(rows: readonly SpecRow[], claims: SpecClaims | undefined): AgentGroup[] {
  const out = new Map<string, AgentGroup>(), free: SpecRow[] = []
  for (const r of rows) {
    const c = claimsOn(claims, r.path)[0], h = c?.holder
    if (!c || !h) { free.push(r); continue }
    const outside = outsideName(c.branch) ?? c.branch, key = h.kind === 'chat' ? `chat:${h.id}` : `outside:${outside}`, had = out.get(key)
    if (had) had.rows.push(r)
    else out.set(key, { key, name: h.kind === 'chat' ? h.title : `${t('앱 밖', 'Outside the app')} · ${outside}`, ...(h.kind === 'chat' && !h.machine && { chat: h.id }), rows: [r] })
  }
  return [...out.values(), ...(free.length ? [{ key: 'none', name: null, rows: free }] : [])]
}

export function AgentGroups({ model, tab, groups, chats, first, onMore }: { model: DocsModel; tab: string; groups: AgentGroup[]; chats: ChatRow[] | undefined; /** 맡은 이가 없는 글을 처음에 보일 수 */ first: number; onMore(): void }) {
  return <>{groups.map((g) => {
    const shown = g.name === null ? g.rows.slice(0, first) : g.rows, chat = chats?.some((c) => c.id === g.chat) ? g.chat : undefined
    return <Sec key={g.key} ui="맡은 에이전트 묶음" name={g.name ?? t('지금 맡은 에이전트 없음', 'No agent now')} n={g.rows.length}
      act={chat ? <TextButton sm className="muted info-more" onClick={() => go({ page: 'agent', id: chat })}>{t('대화 ›', 'Conversation ›')}</TextButton>
        : g.key.startsWith('outside:') && <TextButton sm className="muted info-more" onClick={() => go({ page: 'agent' })}>{t('앱 밖 ›', 'Outside the app ›')}</TextButton>}>
      <Boxes>{shown.map((r) => <SpecBox key={r.key} model={model} row={r} tab={tab} chats={chats} agent={false} />)}</Boxes>
      {g.rows.length > shown.length && <TextButton className="muted" data-ui="더 보기" onClick={onMore}>{t(`더 보기 ${g.rows.length - shown.length}`, `Show ${g.rows.length - shown.length} more`)}</TextButton>}
    </Sec>
  })}</>
}

// 오른쪽 에이전트 칸의 대화 목록 (12/28 사용자 결정): 모든 대화에서 찾기 → 중앙 → 보는 것과 관련된 대화 → 접힌 「다른 대화」 · 「보관한 대화」.
// 프로젝트 · 지식 · 앱 문서의 칸(AgentPanel)과 그 밖 화면의 칸(GlobalAgentPanel)이 함께 쓴다. 차례는 sideChats.ts가 정한다
import { useState, type ReactNode } from 'react'
import { ChatLine, useBulkChats, useChatList, useProjects } from './AgentChatParts'
import { CENTRAL_RID, type ChatRow } from './api'
import { CentralLine, ChatListError } from './CentralChat'
import { t } from './i18n'
import { Icon } from './icons'
import { useOutputs, usePickedAny } from './outputsView'
import { Button } from './parts/Button'
import { EmptyBox } from './parts/Empty'
import { FindBox } from './parts/FindBox'
import { sideChats, sideOrder, type Seen } from './sideChats'
import { useChatFind } from './useChatFind'

export function SideChatList({ rid, first, limit, seen, except, onOpen }: {
  /** 이 칸의 프로젝트 (없으면 프로젝트 밖 화면) */
  rid?: string
  /** 프로젝트 밖 화면에서 먼저 둘 곳 */
  first?: string
  /** 먼저 둘 곳의 대화를 몇 개까지 (나머지는 「다른 대화」) */
  limit?: number
  seen?: Seen
  /** 가운데에 이미 연 대화 */
  except?: string
  onOpen(id: string): void
}) {
  const everywhere = useChatList(), own = useChatList(rid, !!rid)
  const all = everywhere.data?.chats ?? [], mine = rid ? own.data?.chats : undefined
  const projects = useProjects()
  const picked = usePickedAny()
  const at = seen?.k === 'output' ? seen : undefined
  const outId = at ? at.id ?? (picked?.rid === at.rid ? picked.id : undefined) : undefined
  const output = useOutputs(at?.rid ?? '', !!outId).data?.outputs.find((o) => o.id === outId)
  const [text, setText] = useState('')
  const find = useChatFind(text)
  const place = rid ?? (outId ? at?.rid : undefined) ?? first
  const project = rid ? undefined : projects?.find((p) => p.id === place)?.title
  const central = all.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.local)
  const row = (c: ChatRow) => <ChatLine key={c.id} c={c} on={false} withRid={mine?.includes(c) ? rid : undefined} hit={find.hitOf(c)} onOpen={() => onOpen(c.id)} />
  const group = (key: string, name: string, chats: ChatRow[]) => !!chats.length && <div key={key} className="set-side-group" data-ui="대화 묶음" data-ui-item={name}>
    <div className="ac-sub-h">{name}<span className="n">{chats.length}</span></div>{chats.map(row)}
  </div>

  // 이 칸의 목록을 읽기 전에는 이 프로젝트의 대화가 「다른 대화」로 잠깐 보이지 않게 나머지를 두지 않는다
  const waiting = !!rid && !mine
  const { groups, others } = sideChats({ all: waiting ? [] : all, rid: place, mine, limit, project, library: seen?.k === 'library', output, except })

  /** 찾은 것: 이 칸의 곳 → 다른 대화 → 보관함. 옛 중앙은 보관함에서 읽기만 */
  const results = (): ReactNode => {
    const ids = new Set(mine?.map((c) => c.id))
    const hit = [...(mine ?? []), ...all.filter((c) => !ids.has(c.id))]
      .filter((c) => (c.rid !== CENTRAL_RID || (c.archived && !c.machine)) && c.id !== except && find.found(c)).sort(sideOrder)
    const live = hit.filter((c) => !c.archived), here = (c: ChatRow) => (rid ? ids.has(c.id) : c.rid === place)
    // 보관한 대화를 받는 중이면 아직 다 찾은 것이 아니다. 받지 못했으면 위의 오류 줄(ChatListError)이 까닭을 말한다
    const unread = everywhere.data?.partial || (!!rid && own.data?.partial), failed = everywhere.data?.failed !== undefined
    if (!hit.length) return unread && failed && !find.busy ? null : <EmptyBox>{find.busy || unread ?t('찾는 중…', 'Searching…') : t('맞는 대화가 없습니다', 'No matching conversations')}</EmptyBox>
    const name = groups.find((g) => g.key === 'place')?.name ?? t('이 프로젝트', 'This project')
    return <>
      {place ? <>{group('here', name, live.filter(here))}{group('others', t('다른 대화', 'Other conversations'), live.filter((c) => !here(c)))}</> : group('all', t('대화', 'Conversations'), live)}
      {group('archive', t('보관함', 'Archive'), hit.filter((c) => c.archived))}
    </>
  }

  return <>
    {/* 「/」는 가운데 화면의 찾기 칸이 쓴다 */}
    <FindBox slash={false} value={text} placeholder={t('모든 대화에서 찾기', 'Find in all conversations')} aria-label={t('모든 대화에서 찾기', 'Find in all conversations')} data-ui="대화 찾기" onChange={(e) => setText(e.target.value)} />
    <div className="set-side">
      <ChatListError rid={rid} />
      {find.finding ? <>
        {find.error && <p className="ac-place error-text" role="alert">{t(`제목에서만 찾았습니다. 대화 내용은 찾지 못했습니다: ${find.error.message}`, `Searched titles only. Could not search the text: ${find.error.message}`)}</p>}
        {results()}
      </> : <>
        {!(except && central?.id === except) && <CentralLine row={central} on={false} onOpen={central || !rid ? onOpen : undefined} />}
        {groups.map((g) => group(g.key, g.name, g.chats))}
      </>}
    </div>
    {!find.finding && <>
      <FoldedChats ui="다른 대화" name={t('다른 대화', 'Other conversations')} list={others} row={row} />
      <FoldedChats ui="보관한 대화" name={t('보관한 대화', 'Archived conversations')} list={(mine ?? []).filter((c) => c.archived).sort((a, b) => b.updated.localeCompare(a.updated))} row={row} restore />
    </>}
  </>
}

/** 목록 아래의 접은 묶음: 「다른 대화」(12/28)와 「보관한 대화」(명세 59). 처음은 접고, 펼치면 줄을 눌러 연다. restore면 「복원」으로 목록에 돌려놓는다 (보관함 화면과 같은 말) */
function FoldedChats({ ui, name, list, row, restore }: { ui: string; name: string; list: ChatRow[]; row(c: ChatRow): ReactNode; restore?: boolean }) {
  const [open, setOpen] = useState(false)
  const bulk = useBulkChats()
  if (!list.length) return null
  return (
    <div className="ac-archived" data-ui={ui}>
      <button className={`ctx-fold${open ? ' open' : ''}`} data-ui={`${ui} 펼치기`} aria-expanded={open} onClick={() => setOpen(!open)}>{Icon.caret}{name} <span className="muted">{list.length}</span></button>
      {open && <div className="set-side">{restore ? list.map((c) => (
        <div key={c.id} className="ac-line-wrap">
          {row(c)}
          <span className="ac-line-actions hover-actions" data-ui="보관한 대화 복원">
            <Button sm disabled={bulk.busy} onClick={() => void bulk.restore([c.id])}>{t('복원', 'Restore')}</Button>
          </span>
        </div>
      )) : list.map(row)}</div>}
    </div>
  )
}

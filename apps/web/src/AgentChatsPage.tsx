// 에이전트 › 대화 목록 (12/16 사용자 결정, 시안 UtbqaiiHgj9Amy6wKR2H1K 정할 것 1–4): 모든 대화를 가운데 큰 화면에서 보고 고르고 정리한다.
// 사이드바 「대화 목록」 줄(작업물 줄 아래)로 연다. 머리줄은 목록 페이지 부품(PageHead): 왼쪽 「에이전트 대화 n」, 오른쪽 필터(대상) · 묶기와 정렬 · 보관함 · 여럿 고르기.
// 보관함 버튼을 켜면 같은 자리에 「보관함 n」. 고르면 머리줄이 「n개 선택」과 보관(진행 중) 또는 복원 · 지우기(보관함)로 바뀐다 (작업물 쪽과 같은 고르기).
// 예전(10/28–12/15)에는 사이드바 안에서 고르고(⋯ 「여러 개 보관」), 보관함도 사이드바 맨 아래 아이콘으로 열었다
import { Fragment, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { agentChatsApi, CENTRAL_RID, type ChatRow } from './api'
import { ChatLine, useBulkChats, useChatList, useProjects } from './AgentChats'
import { GroupPick } from './AgentGroupPick'
import { ALL, ARCHIVE_KEY, CHATS_PAGE, STATE_GROUP, STATES, stateOf, targetName, useChatTarget } from './agentChatGroups'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { FindBox } from './parts/FindBox'
import { PageHead } from './parts/PageHead'
import { qk } from './queries'
import { EmptyBox } from './parts/Empty'
import { IconButton, TextButton } from './parts/Button'
import { go } from './router'
import { openChatInSidebar } from './agentPanelOpen'
import { useChatTasks } from './chatTasks'
import { oneOf, store, strings } from './store'

/** 에이전트 화면의 대화 목록 주소: #/agent/chats (중앙 'central' · 작업물 'outputs'처럼 대화 id 자리에 둔다) */
export { CHATS_PAGE }

type GroupBy = 'state' | 'project' | 'time'
type SortBy = 'recent' | 'name'
const GROUPS = oneOf(['state', 'project', 'time'] as const)
const GROUP_KEY = 'rw-agent-page-group'
const SORT_KEY = 'rw-agent-page-sort'
const FOLD_KEY = 'rw-agent-page-fold'
const DAY = 86_400_000
/** 묶음 하나: 열쇠 · 이름 · 대화들 */
type Group = [string, string, ChatRow[]]

/** 보관함에 든 대화 수: 이 컴퓨터의 보관한 대화와 물러난 옛 중앙 (사이드바 줄과 쪽 머리줄이 같은 셈) */
const archivedOf = (chats: ChatRow[]) => chats.filter((c) => c.archived && (c.rid !== CENTRAL_RID || !c.machine))

/** 사이드바 「작업물」 줄 아래 줄: 이름 오른쪽에 회색 「보관 n」(0이면 숨김), 아래 줄은 늘 설명글 (작업물 줄과 같은 모양) */
export function ChatsLine({ on }: { on: boolean }) {
  const n = archivedOf(useChatList().data?.chats ?? []).length
  return (
    <button className={`nav ac-line ac-central ac-outputs-line${on ? ' on' : ''}`} data-ui="대화 목록 줄" aria-current={on ? 'page' : undefined} onClick={() => go({ page: 'agent', id: CHATS_PAGE })}>
      <span className="ac-line-top">
        <span className="ac-line-mark ac-outputs-mark" aria-hidden>{Icon.list}</span><span className="label">{t('대화 목록', 'Conversations')}</span>
        {n > 0 && <span className="acp-line-n" data-ui="보관 수" title={t(`보관한 대화 ${n}개`, `${plural(n, 'archived conversation')}`)}>{t(`보관 ${n}`, `Archived ${n}`)}</span>}
      </span>
      <span className="ac-line-meta">{t('모든 대화 보기 · 여러 개 보관 · 삭제', 'See every conversation, archive or delete several')}</span>
    </button>
  )
}

export const AgentChatsPage = () => <main className="stage full acp" data-ui="대화 목록 쪽"><ChatsPane /></main>

/** 프로젝트의 「에이전트 › 대화 목록」 (명세 114): 이 프로젝트의 대화만. 대화는 오른쪽 에이전트 칸에 열고, 맡은 작업이 있으면 그 상태와 「작업 열기」를 단다 */
export const ProjectChatsPage = ({ rid }: { rid: string }) => <div className="ws-doc acp" data-ui="프로젝트 대화 목록"><ChatsPane rid={rid} /></div>

/** 글자를 치는 동안은 묻지 않는다: 0.25초 멈추면 찾고, 그 앞에 다음 글자가 오면 그만둔다 */
const typed = (signal: AbortSignal) => new Promise<void>((ok, no) => {
  const timer = setTimeout(ok, 250)
  signal.addEventListener('abort', () => { clearTimeout(timer); no(new DOMException('Superseded', 'AbortError')) }, { once: true })
})

function ChatsPane({ rid }: { rid?: string }) {
  const listQuery = useChatList(rid, !!rid)
  const listed = listQuery.data
  const chats = listed?.chats ?? []
  const taskOf = useChatTasks(rid)
  const list = chats.filter((c) => c.rid !== CENTRAL_RID)
  // 보관함의 옛 중앙 (새로 시작으로 물러난 것): 보관함 「전체」에 「중앙」 묶음으로 읽기만 (꺼내지 않음, 12/1)
  const oldCentrals = chats.filter((c) => !rid && c.rid === CENTRAL_RID && c.archived && !c.machine)
  const projects = useProjects()
  const target = useChatTarget(list, listed?.app, projects)
  const { targets, setTarget } = target, at = rid ? ALL : target.at, inTarget = rid ? () => true : target.inTarget
  const [archive, setArchiveState] = useState(() => store.get<string>(ARCHIVE_KEY, 'all') === 'archived')
  const tab = archive ? 'archive' : 'live'
  const [groupBy, setGroupByState] = useState<Record<string, GroupBy>>(() => ({ live: store.get(`${GROUP_KEY}-live`, 'state', GROUPS), archive: store.get(`${GROUP_KEY}-archive`, 'project', GROUPS) }))
  // 프로젝트 하나의 목록은 프로젝트로 묶지 않는다
  const by: GroupBy = rid ? (archive ? 'time' : 'state') : groupBy[tab] === 'state' && archive ? 'project' : groupBy[tab] ?? 'state'
  const setBy = (v: GroupBy) => { setGroupByState({ ...groupBy, [tab]: v }); store.set(`${GROUP_KEY}-${tab}`, v) }
  const [sort, setSortState] = useState<SortBy>(() => store.get(SORT_KEY, 'recent', oneOf(['recent', 'name'] as const)))
  const setSort = (v: SortBy) => { setSortState(v); store.set(SORT_KEY, v) }
  const [fold, setFoldState] = useState<string[]>(() => store.get<string[]>(FOLD_KEY, [], strings))
  const toggle = (k: string) => { const v = fold.includes(k) ? fold.filter((x) => x !== k) : [...fold, k]; setFoldState(v); store.set(FOLD_KEY, v) }

  const [picked, setPicked] = useState<string[] | null>(null)
  const picking = picked !== null
  const stopPicking = () => setPicked(null)
  const setArchive = (v: boolean) => { setArchiveState(v); store.set(ARCHIVE_KEY, v ? 'archived' : 'all'); stopPicking() }
  const bulk = useBulkChats()
  // 고르는 동안 Esc는 그만두기 (입력란 · 열린 메뉴 · 창이 먼저 받은 Esc는 건드리지 않는다)
  useEffect(() => {
    if (!picking) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null
      if (e.key !== 'Escape' || e.defaultPrevented || el?.closest('input, textarea, [contenteditable="true"], [role="menu"], [role="dialog"]')) return
      setPicked(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [picking])

  // 찾기: 이름과 글을 함께, 보관함까지. 찾는 동안은 묶기 대신 「대화」 · 「보관함」 둘로 보인다
  const [find, setFind] = useState(''), term = useDeferredValue(find.trim()), finding = term !== ''
  const said = useQuery({ queryKey: qk.agentChatFind(term), queryFn: async ({ signal }) => { await typed(signal); return agentChatsApi.find(term.slice(0, 200), signal) }, enabled: finding, retry: false, staleTime: 30_000, placeholderData: keepPreviousData })
  const hits = useMemo(() => new Map(said.data?.map((h) => [h.id, h.text])), [said.data])
  const hitOf = (id: string) => finding ? hits.get(id) : undefined
  const named = (c: ChatRow) => c.title.toLowerCase().includes(term.toLowerCase())
  const found = (c: ChatRow) => named(c) || !!hitOf(c.id)
  const shown = finding ? [...list, ...(at === ALL ? oldCentrals : [])].filter((c) => inTarget(c) && found(c))
    : [...list.filter((c) => c.archived === archive && inTarget(c)), ...(archive && at === ALL ? oldCentrals : [])]
  const liveN = list.filter((c) => !c.archived && inTarget(c)).length
  const archivedN = list.filter((c) => c.archived && inTarget(c)).length + (at === ALL ? oldCentrals.length : 0)

  /** 고를 수 없는 까닭 (없으면 고를 수 있음) */
  const cannot = (c: ChatRow): string | undefined => c.machine ? t('다른 컴퓨터의 대화는 그 컴퓨터에서 고칩니다', 'Change it on the computer where it ran')
    : c.rid === CENTRAL_RID ? t('옛 중앙 대화는 꺼내지 않습니다. 지우려면 그 대화의 ⋯에서', 'An earlier Central is not restored. Delete it from its ⋯ menu')
      // 주 대화 (12/15): 보관하면 다음에 프로젝트를 열 때 다시 만들어진다. 새로 시작은 그 대화의 ⋯에서
      : !archive && c.main ? t('주 대화는 고르지 않습니다. 새로 시작은 그 대화의 ⋯에서', 'The main conversation is not picked here. Start it fresh from its ⋯ menu') : undefined
  const pickable = shown.filter((c) => !cannot(c))
  const pickOf = (c: ChatRow) => picked ? {
    on: picked.includes(c.id), disabled: cannot(c),
    toggle: () => setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id) : [...picked, c.id]),
  } : undefined
  const line = (c: ChatRow) => <ChatLine key={c.id} c={c} on={false} actions pick={pickOf(c)} withRid={rid} task={taskOf(c.id)} hit={named(c) ? undefined : hitOf(c.id)} onOpen={() => (rid ? openChatInSidebar(rid, c.id) : go({ page: 'agent', id: c.id }))} />

  // 묶기 · 정렬
  const order = (a: ChatRow, b: ChatRow) => (sort === 'name' ? a.title.localeCompare(b.title) : b.updated.localeCompare(a.updated))
  const groups: Group[] = ((): Group[] => {
    if (finding) return [['find:live', t('대화', 'Conversations'), shown.filter((c) => !c.archived)], ['find:archive', t('보관함', 'Archive'), shown.filter((c) => c.archived)]]
    if (by === 'time') {
      const now = Date.now()
      const age = (c: ChatRow) => now - Date.parse(c.updated)
      return [['time:week', t('이번 주', 'This week'), shown.filter((c) => age(c) < 7 * DAY)], ['time:month', t('이번 달', 'This month'), shown.filter((c) => age(c) >= 7 * DAY && age(c) < 30 * DAY)],
        ['time:older', t('그 전', 'Earlier'), shown.filter((c) => age(c) >= 30 * DAY)]]
    }
    if (by === 'project') {
      const machines = [...new Set(shown.map((c) => c.machine).filter((m): m is string => !!m))].sort()
      return [['place:_central', t('중앙', 'Central'), shown.filter((c) => c.rid === CENTRAL_RID && !c.machine)],
        ...targets.filter((r) => r !== ALL).map((r): Group => [`place:${r}`, targetName(r, projects), shown.filter((c) => c.rid === r && !c.machine)]),
        ...machines.map((m): Group => [`machine:${m}`, t(`${m}에서`, `On ${m}`), shown.filter((c) => c.machine === m)])]
    }
    // 상태 (진행 중의 처음 값, 사이드바와 같은 묶음 · 순서): 주 대화 묶음이 맨 위, 그 아래 내 차례 · 작업 중 · 대기 · 합치기 전 · 종료
    const mains = shown.filter((c) => c.main && !c.machine)
    return [['main', t('주 대화', 'Main'), mains],
      ...STATES.map((s): Group => [`state:${s}`, STATE_GROUP[s], shown.filter((c) => stateOf(c) === s && !mains.includes(c))])]
  })().filter(([, , cs]) => cs.length).map(([k, n, cs]): Group => [k, n, k === 'state:queued' ? [...cs].sort((a, b) => (a.queue ?? 99) - (b.queue ?? 99)) : [...cs].sort(order)])

  const group = ([key, name, cs]: Group) => {
    const open = !fold.includes(key)
    return (
      <div key={key} className="ac-group" data-ui={archive ? '보관함 묶음' : '대화 묶음'} data-ui-item={name}>
        <div className={`ac-group-h${open ? ' open' : ''}`}>
          {picked && <GroupPick name={name} ids={cs.filter((c) => !cannot(c)).map((c) => c.id)} picked={picked} onPick={setPicked} />}
          <button className="ac-group-name" aria-expanded={open} onClick={() => toggle(key)} title={name}>
            <span className="tree-chev" aria-hidden><span>›</span></span>
            <span className="label">{name}</span>
            <span className="n">{cs.length}</span>
          </button>
        </div>
        {open && cs.map(line)}
      </div>
    )
  }

  // 정리해도 될 것 (보관함만): 마지막 활동이 30일 넘은 대화. 진행 중은 앱이 7일 지난 종료 대화를 스스로 보관하므로 두지 않는다
  const monthAgo = new Date(Date.now() - 30 * DAY).toISOString()
  const stale = archive && !finding ? pickable.filter((c) => c.updated < monthAgo).map((c) => c.id) : []
  const pickedRows = picked ? shown.filter((c) => picked.includes(c.id)) : []

  const targetItems: MoreItem[] = targets.map((r, i) => ({ label: targetName(r, projects), radio: { group: 'target', ui: '대상 메뉴' }, checked: r === at, divider: i === 1,
    note: String(list.filter((c) => c.archived === archive && (r === ALL || c.rid === r)).length), ui: '대화 대상', onClick: () => { setTarget(r); if (picked) setPicked([]) } }))
  const groupChoices: [GroupBy, string][] = rid ? [] : archive ? [['project', t('프로젝트', 'Project')], ['time', t('끝난 때', 'When it ended')]] : [['state', t('상태', 'State')], ['project', t('프로젝트', 'Project')]]
  const sortItems: MoreItem[] = [
    ...groupChoices.map(([k, label]): MoreItem => ({ label, radio: { group: 'group', ui: '묶기' }, checked: by === k, onClick: () => setBy(k) })),
    ...([['recent', archive ? t('최근 끝난 것부터', 'Most recently ended') : t('최근 활동부터', 'Most recent')], ['name', t('이름', 'Name')]] as const).map(([k, label], i): MoreItem => ({ label, heading: i === 0 ? t('정렬', 'Sort') : undefined, divider: i === 0, radio: { group: 'sort', ui: '정렬' }, checked: sort === k, onClick: () => setSort(k) })),
  ]

  return (
      <section className="pane">
        <PageHead find={!picked && <FindBox value={find} placeholder={t('대화 찾기', 'Find a conversation')} aria-label={t('대화 찾기', 'Find a conversation')} data-ui="대화 찾기" onChange={(e) => setFind(e.target.value)} />} ui="대화 목록 머리줄" titleClass="acp-title" title={picked ? t(`${picked.length}개 선택`, `${picked.length} selected`)
          : <>{finding ? t('찾은 대화', 'Found') : archive ? t('보관함', 'Archive') : t('에이전트 대화', 'Agent conversations')} <span className="acp-n">{finding ? shown.length : archive ? archivedN : liveN}</span></>}>
          {picked ? <>
            {archive ? <>
              <IconButton sm data-ui="선택 복원" data-tip={t('복원', 'Restore')} aria-label={t('복원', 'Restore')} disabled={!picked.length || bulk.busy} onClick={() => void bulk.restore(picked).then(stopPicking)}>{Icon.revert}</IconButton>
              <IconButton sm data-ui="대화 지우기" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} disabled={!picked.length || bulk.busy} onClick={() => void bulk.remove(pickedRows).then((ok) => { if (ok) stopPicking() })}>{Icon.trash}</IconButton>
            </> : <IconButton sm data-ui="선택 보관" data-tip={t('보관', 'Archive')} aria-label={t('보관', 'Archive')} disabled={!picked.length || bulk.busy} onClick={() => void bulk.archive(picked).then(stopPicking)}>{Icon.archive}</IconButton>}
            <IconButton sm className="tip-end" data-ui="선택 취소" data-tip={t('선택 취소', 'Cancel selection')} aria-label={t('선택 취소', 'Cancel selection')} onClick={stopPicking}>{Icon.x}</IconButton>
          </> : <>
            {!rid && <MoreMenu small icon={Icon.filter} tip={t('필터 — 대상', 'Filter: place')} ui="대화 필터" on={at !== ALL} items={targetItems} />}
            <MoreMenu small icon={Icon.sort} tip={rid ? t('정렬', 'Sort') : t('묶기 · 정렬', 'Group and sort')} ui="대화 정렬" title={rid ? undefined : t('묶기', 'Group')} items={sortItems} />
            <IconButton sm on={archive} data-ui="보관함 아이콘" aria-pressed={archive} data-tip={archive ? t('보관함 닫기', 'Close archive') : t(`보관함 ${archivedN}`, `Archive ${archivedN}`)} aria-label={archive ? t('보관함 닫기', 'Close archive') : t('보관함 열기', 'Open archive')} onClick={() => setArchive(!archive)}>{Icon.archive}</IconButton>
            <IconButton sm className="tip-end" data-ui="대화 여러 개 고르기" data-tip={t('여럿 고르기', 'Select several')} aria-label={t('여럿 고르기', 'Select several')} disabled={!pickable.length || finding} onClick={() => setPicked([])}>{Icon.pick}</IconButton>
          </>}
        </PageHead>
        <div className="acp-body">
          {stale.length > 0 && <div className="outputs-tidy acp-tidy" data-ui="정리해도 될 것">
            {t(`정리해도 될 것 ${stale.length}개 — 마지막 활동이 30일 넘음`, `${stale.length} could be cleaned up: idle for over 30 days`)}
            <TextButton sm data-ui="오래된 대화 고르기" onClick={() => setPicked(stale)}>{t('고르기', 'Select them')}</TextButton>
          </div>}
          {finding && said.error && <p className="acp-list error-text" role="alert">{t(`제목에서만 찾았습니다. 대화 내용은 찾지 못했습니다: ${said.error.message}`, `Searched titles only. Could not search the text: ${said.error.message}`)}</p>}
          {listQuery.error && !listed ? <div className="acp-list"><EmptyBox>{t(`대화 목록을 불러오지 못했습니다: ${listQuery.error.message}`, `Could not load conversations: ${listQuery.error.message}`)}</EmptyBox></div>
            : !listed ? null
              : groups.length ? <div className="acp-list">{groups.map((g) => <Fragment key={g[0]}>{group(g)}</Fragment>)}</div>
                : <div className="acp-list"><EmptyBox>{finding ? said.isFetching ? t('찾는 중…', 'Searching…') : t('맞는 대화가 없습니다', 'No matching conversations') : archive ? t('보관한 대화가 없습니다', 'Nothing archived') : at === ALL ? t('아직 대화가 없습니다', 'No conversations yet') : t(`${targetName(at, projects)}의 대화가 없습니다`, `No conversations in ${targetName(at, projects)}`)}</EmptyBox></div>}
        </div>
      </section>
  )
}

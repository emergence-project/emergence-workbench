import { useEffect, useMemo, useState } from 'react'
import { LIBRARY_RID } from '@rw/core'
import { APP_RID, CENTRAL_RID, type ChatRow } from './api'
import { ChatLine, isLive, newChatIn, useBulkChats, useChatList, useProjects } from './AgentChats'
import { GroupPick } from './AgentGroupPick'
import { inBackground, myTurn } from './agentSeen'
import { CENTRAL_PAGE, CentralLine } from './CentralChat'
import { OUTPUTS_PAGE, OutputsLine } from './OutputsInbox'
import { t } from './i18n'
import { Icon } from './icons'
import type { MoreItem } from './parts/MoreMenu'
import { chatPlaceName } from './PlaceMark'
import { go } from './router'
import { SideTabs } from './SectionToc'
import { store, strings } from './store'
import { EmptyBox } from './parts/Empty'
import { Button, IconButton, TextButton } from './parts/Button'

/**
 * 에이전트 화면 사이드바의 대화 목록 (11/20 시안 1절 추천안, 피드백 09:23 · 00:30):
 * 맨 위 머리줄(11/29 사용자 결정 안 A: 다른 사이드바와 같은 부품)에 「에이전트」와 새 대화 · 목록 · 목차 · ⋯(대상 · 여러 개 고르기). 고르는 동안은 머리줄이 「n개 고름 · 보관 · 취소」(12/1),
 * 그 아래 중앙과 작업물(받은편지함, 12/8), 그 아래는 「다음에 누가 움직여야 하나」로 묶은 상태 묶음(내 차례 · 작업 중 · 대기 · 종료, 머리에 수와 접기. 종료는 처음에 접힘. 빈 묶음은 숨김, 11/29),
 * 맨 아래에 붙은 보관함 아이콘(다시 누르면 닫힘). 예전(10/22–11/19)의 걸러 보기 칸(내 차례 · 일하는 중 · 모두)과 「＋ 새 대화」 줄, 11/20–11/29의 「☰ 대상」 줄은 없앴다.
 */

type State = 'mine' | 'live' | 'queued' | 'done'
const STATES: State[] = ['mine', 'live', 'queued', 'done']
const STATE_GROUP: Record<State, string> = { mine: t('내 차례', 'Your turn'), live: t('작업 중', 'Working'), queued: t('대기', 'Queued'), done: t('종료', 'Done') }
/** 사용자 차례(허락 · 계획 · 오류 · 열어 보지 않은 끝) → 도는 것 → 줄 선 것 → 나머지 */
export const stateOf = (c: ChatRow): State => (myTurn(c) ? 'mine' : c.state === 'running' || c.state === 'waiting' || inBackground(c) ? 'live' : c.state === 'queued' ? 'queued' : 'done')

const ALL = 'all'
const TARGET_KEY = 'rw-agent-target'
const FOLD_KEY = 'rw-agent-fold-state'
/** 보관함을 열었는지 (예전 걸러 보기 값과 같은 열쇠: 'archived'면 연 것) */
const ARCHIVE_KEY = 'rw-agent-filter'

/** 대상 이름: 앱 고치기 대화는 「앱 개발」, 개념노트 기록은 「지식」 (대화 줄 표지의 툴팁과 같은 이름, PlaceMark.tsx) */
const targetName = (rid: string, projects?: { id: string; title: string }[]) => (rid === ALL ? t('전체', 'All') : chatPlaceName(rid, projects))

export function AgentSide({ id }: { id?: string }) {
  const listQuery = useChatList()
  const listed = listQuery.data
  const list = useMemo(() => (listed?.chats ?? []).filter((c) => c.rid !== CENTRAL_RID), [listed])
  // 보관함의 옛 중앙 (새로 시작으로 물러난 것, 12/1 전에 보관한 것): 보관함 「전체」에 「중앙」 묶음으로 읽기만 (꺼내지 않음, 12/1)
  const oldCentrals = useMemo(() => (listed?.chats ?? []).filter((c) => c.rid === CENTRAL_RID && c.archived && !c.machine), [listed])
  const projects = useProjects()
  const [target, setTargetState] = useState<string>(() => store.get<string>(TARGET_KEY, ALL))
  const setTarget = (v: string) => { setTargetState(v); store.set(TARGET_KEY, v) }
  const [archive, setArchiveState] = useState(() => store.get<string>(ARCHIVE_KEY, 'all') === 'archived')
  const setArchive = (v: boolean) => { setArchiveState(v); store.set(ARCHIVE_KEY, v ? 'archived' : 'all') }
  const [fold, setFoldState] = useState<string[]>(() => store.get<string[]>(FOLD_KEY, ['done'], strings))
  const toggle = (k: string) => { const v = fold.includes(k) ? fold.filter((x) => x !== k) : [...fold, k]; setFoldState(v); store.set(FOLD_KEY, v) }

  // 대상: 전체 · 앱 개발(앱 저장소가 있거나 대화가 있으면) · 등록한 프로젝트 · 등록에서 빠졌지만 대화가 있는 프로젝트 · 지식(대화가 있으면)
  // 다른 컴퓨터의 대화(machine)는 보관함에서 컴퓨터마다 묶어 읽기만 한다 (11/20). 대상은 이 컴퓨터의 대화로 정한다
  const mine = list.filter((c) => !c.machine)
  const live = mine.filter((c) => !c.archived)
  const has = (rid: string) => mine.some((c) => c.rid === rid)
  const targets = [ALL, ...(listed?.app || has(APP_RID) ? [APP_RID] : []), ...(projects ?? []).map((p) => p.id),
    ...[...new Set(mine.map((c) => c.rid))].filter((r) => r !== APP_RID && r !== LIBRARY_RID && !projects?.some((p) => p.id === r)), ...(has(LIBRARY_RID) ? [LIBRARY_RID] : [])]
  const at = targets.includes(target) ? target : ALL
  const inTarget = (c: ChatRow) => at === ALL || c.rid === at
  const shown = list.filter((c) => c.archived === archive && inTarget(c))
  const olds = at === ALL ? oldCentrals : []
  const archived = list.filter((c) => c.archived && inTarget(c)).length + olds.length

  const newChat = () => { if (at === ALL || at === LIBRARY_RID || (at === APP_RID && !listed?.app)) go({ page: 'agent' }); else newChatIn(at) }

  // 여러 개 고르기 (10/28 시안 4절): 목록에서는 보관만, 보관함에서는 복원 · 지우기
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const bulk = useBulkChats()
  const stopPicking = () => { setPicking(false); setPicked([]) }
  // 고르는 동안 Esc는 그만두기 (입력란 · 열린 메뉴가 먼저 받은 Esc는 건드리지 않는다)
  useEffect(() => {
    if (!picking) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null
      if (e.key !== 'Escape' || e.defaultPrevented || el?.closest('input, textarea, [contenteditable="true"], [role="menu"]')) return
      setPicking(false); setPicked([])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [picking])
  const pickOf = (c: ChatRow) => picking ? {
    on: picked.includes(c.id),
    disabled: c.machine ? t('다른 컴퓨터의 대화는 그 컴퓨터에서 고칩니다', 'Change it on the computer where it ran') : c.rid === CENTRAL_RID ? t('옛 중앙 대화는 꺼내지 않습니다. 지우려면 그 대화의 ⋯에서', 'An earlier Central is not restored. Delete it from its ⋯ menu') : !archive && isLive(c.state) ? t('도는 대화는 멈춘 뒤 보관합니다', 'Stop it before archiving') : undefined,
    toggle: () => setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id) : [...picked, c.id]),
  } : undefined
  const line = (c: ChatRow) => <ChatLine key={c.id} c={c} on={c.id === id} actions pick={pickOf(c)} onOpen={() => go({ page: 'agent', id: c.id })} />

  /** 접는 묶음 하나: 머리(접기 › · 이름 · 수), 고르는 중이면 묶음 전체 고르기 */
  const group = (key: string, name: string, chats: ChatRow[], ui: string) => {
    const open = !fold.includes(key)
    return (
      <div key={key} className="ac-group" data-ui={ui} data-ui-item={name}>
        <div className={`ac-group-h${open ? ' open' : ''}`}>
          {picking && <GroupPick name={name} ids={chats.filter((c) => !pickOf(c)?.disabled).map((c) => c.id)} picked={picked} onPick={setPicked} />}
          <button className="ac-group-name" aria-expanded={open} onClick={() => toggle(key)} title={name}>
            <span className="tree-chev" aria-hidden><span>›</span></span>
            <span className="label">{name}</span>
            <span className="n">{chats.length}</span>
          </button>
        </div>
        {(open ? chats : chats.filter((c) => c.id === id)).map(line) /* 접혀도 연 대화 줄은 보인다 */}
      </div>
    )
  }

  // 프로젝트의 주 대화 (12/15 사용자): 상태 묶음 위 「주 대화」 묶음에 고정한다. 상태는 줄의 점으로 보인다
  const mains = archive ? [] : shown.filter((c) => c.main && !c.machine).sort((a, b) => a.title.localeCompare(b.title))
  const byState = (s: State) => shown.filter((c) => stateOf(c) === s && !mains.includes(c)).sort(s === 'queued' ? (a, b) => (a.queue ?? 99) - (b.queue ?? 99) : (a, b) => b.updated.localeCompare(a.updated))
  // 보관함은 대상마다 묶는다 (11/20 시안 1절 「보관함을 연 때」)
  const newest = (a: ChatRow, b: ChatRow) => b.updated.localeCompare(a.updated)
  const archiveGroups = [...(archive && olds.length ? [['archive:_central', t('중앙', 'Central'), [...olds].sort(newest)] as const] : []), ...targets.filter((r) => r !== ALL).map((r) => [`archive:${r}`, targetName(r, projects), shown.filter((c) => c.rid === r && !c.machine).sort(newest)] as const),
    ...[...new Set(shown.map((c) => c.machine).filter((m): m is string => !!m))].sort().map((m) => [`machine:${m}`, t(`${m}에서`, `On ${m}`), shown.filter((c) => c.machine === m).sort(newest)] as const)].filter(([, , cs]) => cs.length)

  const atName = targetName(at, projects)
  // 머리줄 (11/30 피드백 08:51 시안 2절 안 B): 주 행동 「새 대화」 하나만 보이고, 대상(거르기) · 여러 개 고르기는 맨 끝 ⋯ 안 (아이콘 + 이름).
  // 대상으로 거르는 중이면 ⋯에 불. 그 전(11/29 안 A)에는 필터 · 고르기 · 새 대화 단추가 나란히 있었다
  const actions = <IconButton sm className="tip-end" data-ui="새 대화 아이콘" data-tip={t('새 대화', 'New conversation')} aria-label={at === ALL ? t('새 대화', 'New conversation') : t(`${atName}에서 새 대화`, `New conversation in ${atName}`)} aria-current={!id ? 'page' : undefined} onClick={newChat}>{Icon.compose}</IconButton>
  const more: MoreItem[] = [
    ...targets.map((r, i): MoreItem => ({
      label: targetName(r, projects), radio: { group: 'target', ui: '대상 메뉴' }, checked: r === at, note: String(((pool) => r === ALL ? pool : pool.filter((c) => c.rid === r))(archive ? mine.filter((c) => c.archived) : live).length), /* 보관함을 열었으면 보관한 대화 수 (12/14 피드백 23:49: 보관함에서 모두 0으로 보였다) */
      divider: i === 1 || r === LIBRARY_RID || (i > 1 && targets[i - 1] === APP_RID), ui: '대화 대상', onClick: () => { setTarget(r); setPicked([]) },
    })),
    // 보관함의 여러 개 복원 · 삭제는 머리줄 ⋯가 아니라 보관함 제목 줄 오른쪽에 둔다 (12/14 피드백 22:28 반려)
    ...(shown.length && !picking && !archive ? [{ label: archive ? t('여러 개 복원 · 삭제', 'Restore or delete several') : t('여러 개 보관', 'Archive several'), lead: Icon.pick, divider: true, ui: '대화 여러 개 고르기', onClick: () => setPicking(true) }] : []),
  ]
  const states = STATES.filter((s) => byState(s).length)
  // 여러 개 고르기 (12/1 사용자 결정): 고르는 동안 머리줄이 「n개 고름 · 보관 · 취소」로 바뀌고(보관함은 보관함 제목 줄이 바뀐다, 12/14), 끝나면 원래 머리줄로. 예전에는 목록 위에 따로 뜬 줄이었다
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const stale = archive && picking ? [...shown, ...olds].filter((c) => c.updated < monthAgo && !pickOf(c)?.disabled).map((c) => c.id) : []
  const pickHead = !!shown.length && picking && !archive ? {
    ui: '대화 고르기 머리줄',
    content: <>
      <span className="side-head-name ac-pick-n">{t(`${picked.length}개 고름`, `${picked.length} picked`)}</span>
      <span className="sp" />
      <Button sm disabled={!picked.length || bulk.busy} onClick={() => void bulk.archive(picked, true).then(stopPicking)}>{t('보관', 'Archive')}</Button>
      <Button sm onClick={stopPicking}>{t('취소', 'Cancel')}</Button>
    </>,
  } : undefined

  return (
    <SideTabs label={t('에이전트', 'Agents')} actions={actions} more={more} moreOn={at !== ALL} swap={pickHead}>
      <div className="set-side ac-list" data-ui="대화 목록">
        {(listed?.app || listed?.chats.some((c) => c.rid === CENTRAL_RID)) && <CentralLine row={listed?.chats.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.local)} on={id === CENTRAL_PAGE || listed?.chats.some((c) => c.id === id && c.rid === CENTRAL_RID) === true} />}
        {/* 작업물 받은편지함 (12/8, 12/2 시안 F 안 A): 중앙 바로 아래. 모든 프로젝트의 기다림 수 */}
        <OutputsLine on={id === OUTPUTS_PAGE} />
        {/* 보관함 제목 줄 (12/14 피드백 22:28 반려): 여러 개 복원 · 삭제와 「30일 지난 것」은 사이드바 머리줄이 아니라 이 줄 오른쪽에 둔다. 고르는 동안 이 줄이 「n개 고름 · 30일 지난 것 · 복원 · 삭제 · 취소」로 바뀐다 */}
        {archive && <div className="ac-archive-h" data-ui="보관함 머리">
          {picking && shown.length ? <>
            <span className="ac-pick-n">{t(`${picked.length}개 고름`, `${picked.length} picked`)}</span>
            <TextButton sm data-ui="오래된 대화 고르기" disabled={!stale.length} title={t('마지막 활동이 30일 넘은 대화를 모두 고릅니다', 'Pick every conversation idle for over 30 days')} onClick={() => setPicked(stale)}>{t('30일 지난 것', 'Older than 30 days')}</TextButton>
            <span className="ac-archive-acts">
            <Button sm disabled={!picked.length || bulk.busy} onClick={() => void bulk.archive(picked, false).then(stopPicking)}>{t('복원', 'Restore')}</Button>
            <Button sm danger data-ui="대화 지우기" disabled={!picked.length || bulk.busy} onClick={() => void bulk.remove(picked).then((ok) => { if (ok) { if (id && picked.includes(id)) go({ page: 'agent' }); stopPicking() } })}>{t('삭제', 'Delete')}</Button>
            <Button sm onClick={stopPicking}>{t('취소', 'Cancel')}</Button>
            </span>
          </> : <>
            <span className="ac-archive-title">{t('보관함', 'Archive')} {archived}</span>
            {shown.length > 0 && <IconButton sm className="tip-end ac-archive-pick" data-ui="대화 여러 개 고르기" data-tip={t('여러 개 복원 · 삭제', 'Restore or delete several')} aria-label={t('여러 개 복원 · 삭제', 'Restore or delete several')} onClick={() => setPicking(true)}>{Icon.pick}</IconButton>}
          </>}
        </div>}
        {/* 목록을 받지 못했으면 빈 묶음("답할 대화가 없습니다") 대신 이유를 보인다 (11/21) */}
        {listQuery.error && !listed ? <EmptyBox>{t(`대화 목록을 불러오지 못했습니다: ${listQuery.error.message}`, `Could not load conversations: ${listQuery.error.message}`)}</EmptyBox>
          : archive
          ? (archiveGroups.length ? archiveGroups.map(([k, name, cs]) => group(k, name, cs, '보관함 묶음')) : <EmptyBox>{t('보관한 대화가 없습니다', 'Nothing archived')}</EmptyBox>)
          /* 빈 묶음은 숨긴다 (11/29 안 A): 대화가 생기면 그 묶음이 나타난다 */
          : states.length || mains.length ? <>{mains.length > 0 && group('main', t('주 대화', 'Main'), mains, '주 대화 묶음')}{states.filter((s) => byState(s).length).map((s) => group(s, STATE_GROUP[s], byState(s), '상태 묶음'))}</> : listed && <EmptyBox>{at === ALL ? t('아직 대화가 없습니다', 'No conversations yet') : t(`${atName}의 대화가 없습니다`, `No conversations in ${atName}`)}</EmptyBox>}
        {/* 보관함은 맨 아래 아이콘 하나로 열고 닫는다 (11/19 피드백 09:23) */}
        {(archive || archived > 0) && <div className="ac-side-foot"><IconButton on={archive} className="ac-archive-btn" data-ui="보관함 아이콘" aria-pressed={archive} data-tip={archive ? t('보관함 닫기', 'Close archive') : t(`보관함 ${archived}`, `Archive ${archived}`)} aria-label={archive ? t('보관함 닫기', 'Close archive') : t(`보관함 열기 (${archived})`, `Open archive (${archived})`)} onClick={() => { stopPicking(); setArchive(!archive) }}>{Icon.archive}{archived > 0 && <span className="n">{archived}</span>}</IconButton></div>}
      </div>
    </SideTabs>
  )
}

// 작업물 화면 (12/2 사용자 결정 「작업물 · Outputs」, docs/repo-format.md §17): 프로젝트 › 자료 › 작업물.
// 작업물은 노트와 원고를 뺀 파일(계산 결과 · 데이터 · 그림 · 보고서 · 시안)이고, 대화가 output_add로 건넨다.
// 정사각 여는 카드의 격자 · 접힌 보관 칸 · 고르기와 삭제 확인 창. 고른 것의 판 · 근거는 오른쪽 정보 칸(OutputInfo.tsx)
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { archiveLock, deleteLock } from '@rw/core'
import { OutputGroupHead, OutputName } from './OutputGroup'
import { highlight } from './highlight'
import { groupByTask, homeTasks, type OutputGroupRow } from './outputGroups'
import { StatusDot } from './parts/StatusDot'
import { useTasks } from './WorkTasks'
import { Card, CardActions, CardTurn } from './parts/Card'
import { CardGrid } from './parts/CardGrid'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Icon } from './icons'
import { plural, t } from './i18n'
import { go } from './router'
import { openChatInSidebar } from './agentPanelOpen'
import { wantRepoFile } from './noteScreen'
import { qk } from './queries'
import { OutputPreview, VersionWho } from './OutputPreview'
import { askDelete, OutputDeleteDialog, outputMenu, outputPress, OutputsReadBanner, OutputsReadFailed, pickedLockNote, useAskingDelete, useOutputActions } from './outputActions'
import { bytes, changedNotes, filterOutputs, formatLabel, GROUP_LABEL, keepOutputOrder, NO_FILTER, OUTPUT_GROUPS_UI, OUTPUT_STATES_UI, pickOutput, repoFigures, sortOutputs, splitArchived, STATE_LABEL, STATE_TIP, stateCounts, keptState, useKeptScroll, useOutputs, usePickedOutput, whenShort, type OutputFilter, type OutputSort, type Press } from './outputsView'
import { usePhone } from './phoneLayout'
import { api, type OutputRow } from './api'
import { Empty, EmptyBox } from './parts/Empty'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { cx } from './parts/cx'

/** 왼쪽 사이드바 자료 › 작업물 줄: 기다리는 것의 수(주황) */
export function OutputsRow({ rid, on }: { rid: string; on: boolean }) {
  const waiting = useOutputs(rid).data?.outputs.filter((o) => o.state === 'waiting').length ?? 0
  return <button className={`nav side-row${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} data-ui="작업물 블록" title={t('대화가 건넨 결과 · 데이터 · 그림 · 보고서 (노트와 원고를 뺀 파일)', 'Results, data, figures and reports handed over by conversations (files other than notes and manuscripts)')} onClick={() => go({ page: 'outputs', rid })}>
    <span className="q-ico" aria-hidden>{Icon.outputs}</span><span className="label">{t('작업물', 'Outputs')}</span>
    {waiting > 0 && <span className="rail-count" title={t(`아직 보지 않은 작업물 ${waiting}개`, `${plural(waiting, 'output')} not looked at yet`)}>{waiting}</span>}</button>
}

/**
 * 작업물 카드 하나 (프로젝트 작업물 화면 · 에이전트 › 작업물 · 대화 안이 함께 쓴다, 12/2 시안 F 4차).
 * 하단줄: 형식(확장자) · 크기 · 건넨 이 · 시각. place가 있으면(받은편지함) 크기 · 건넨 이 대신 곳, who가 false면(대화 안: 이 대화가 건넴) 건넨 이를 뺀다. menu가 없으면 ⋯도 없다.
 * 누르기 · Enter · Space는 모두 onPress다. 무엇을 하는지는 부르는 쪽이 정한다 (작업물 화면 · 받은편지함은 outputPress: 가운데 탭). at은 마우스로 누른 자리
 */
export function OutputCard({ rid, o, on, picking = false, chosen = false, menu, place, who = true, tasks, pic, onPress }: { rid: string; o: OutputRow; on: boolean; picking?: boolean; chosen?: boolean; menu?: MoreItem[]; place?: string; who?: boolean; /** 공통 묶음의 카드: 쓰는 작업들의 이름 */ tasks?: string[]; /** 대화 안 카드: 파일 경로 (chatOpen.tsx가 같은 답의 것을 모은다) */ pic?: string; onPress(el: HTMLElement, at?: Press): void }) {
  const last = o.versions[o.versions.length - 1], changed = changedNotes(o)
  return (
    <Card link on={on || chosen} className="ocard" data-ui="작업물 카드" data-ui-item={o.name} data-pic={pic} data-pic-rid={pic && rid} tabIndex={0} role="button" aria-pressed={picking ? chosen : undefined}
      onClick={(e) => onPress(e.currentTarget, e)}
      onKeyDown={(e) => { if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); onPress(e.currentTarget) }}
      preview={<>
        <OutputPreview rid={rid} o={o} />
        {picking && <input type="checkbox" className="out-cb" checked={chosen} readOnly tabIndex={-1} aria-label={o.name} />}
        {(o.versions.length > 1 || o.outsideGit || tasks) && <span className="out-tags">
          {tasks && <Tag line plain title={tasks.join('\n')}>{t(`작업 ${tasks.length}개`, plural(tasks.length, 'task'))}</Tag>}
          {o.outsideGit && <Tag line plain title={t('10MB가 넘어 git에 올리지 않음: 다른 컴퓨터에는 없습니다', 'Over 10 MB and kept out of git: not on your other computers')}>{t('이 컴퓨터에만', 'This computer only')}</Tag>}
          {o.versions.length > 1 && <Tag line plain>{t(`판 ${o.versions.length}`, `v${o.versions.length}`)}</Tag>}
        </span>}
        <span className="out-state"><Tag plain title={STATE_TIP[o.state]()}>{STATE_LABEL[o.state]()}</Tag>
          {changed && <Tag plain title={t('이 작업물을 쓰는 노트도 새 버전을 보입니다. 정보 패널의 사용처에서 엽니다', 'The notes that use this output now show the new version. Open them from Used in, in the info panel')}>{changed}</Tag>}</span>
      </>}
      top={<>
        {o.state === 'waiting' && <CardTurn tip={t('기다림: 아직 보지 않음', 'Waiting: not looked at yet')} />}
        <OutputName name={o.name} tip={o.description ? `${o.name}\n${o.description}` : o.name} />
        {!picking && menu && <CardActions onClick={(e) => e.stopPropagation()}><MoreMenu small items={menu} ui="작업물 메뉴" tip={t('보관 · 삭제 · 폴더에서 보기', 'Archive, delete, show in folder')} /></CardActions>}
      </>}
      bottom={<>
        <span title={GROUP_LABEL[o.group]()}>{formatLabel(o)}</span>
        {place ? <span className="kcard-fill out-place" title={place}>{place}</span> : <span className="out-size">{bytes(o.size)}</span>}
        {!place && who && last && <span className="kcard-fill"><VersionWho v={last} compact /></span>}
        <span className="kcard-when">{whenShort(o.updated)}</span>
      </>} />
  )
}

/** 빈 작업물 화면: 이 프로젝트의 저장소(폴더 이름)에 이미 있는 그림을 여는 단추 (12/18 02:05, 시안 b2). 그림이 없거나 목록을 읽지 못하면 보이지 않는다 */
function RepoFiguresButton({ rid }: { rid: string }) {
  const tree = useQuery({ queryKey: qk.repoTree(rid), queryFn: () => api.research(rid).repoTree() }).data
  const root = useQuery({ queryKey: qk.summary(rid), queryFn: () => api.research(rid).summary() }).data?.root
  const { count, first } = useMemo(() => repoFigures(tree?.files ?? []), [tree])
  if (!first || !root) return null
  // summary.root는 workbench/ 폴더다. 이름은 그 위의 저장소 폴더 (저장소 화면의 「폴더」와 같게)
  const folder = root.replace(/\/workbench\/?$/, ''), more = tree?.truncated ? '+' : ''
  return <Button sm title={folder} onClick={() => { wantRepoFile(rid, first); go({ page: 'repo', rid }) }}>
    <span>{t('', `View ${more ? `${count}+ figures` : plural(count, 'figure')} in `)}<span className="outputs-repo">{folder.split('/').pop()}</span>{t(` 저장소의 그림 ${count}${more}개 보기`, '')}</span>
  </Button>
}

/** 공통 묶음의 접기 열쇠 (작업은 t:…, 대화는 c:…) */
const SHARED = 'shared'
const useFilter = keptState<OutputFilter>(NO_FILTER)
const useSort = keptState<OutputSort>('recent')
const useGrouped = keptState<boolean>(true)
const useFolded = keptState<ReadonlySet<string>>(new Set())
const useArchiveOpen = keptState<boolean>(false)

export function OutputsPage({ rid }: { rid: string }) {
  const q = useOutputs(rid)
  const a = useOutputActions(rid)
  const current = usePickedOutput(rid)
  const asking = useAskingDelete()
  // 카드를 누르면 탭으로 옮겨 가므로, 거르고 접은 것과 스크롤은 돌아왔을 때 그대로다
  const [filter, setFilter] = useFilter(rid)
  const [sort, setSort] = useSort(rid)
  const [grouped, setGrouped] = useGrouped(rid)
  const [folded, setFolded] = useFolded(rid)
  const { tasks } = useTasks(rid)
  const [picked, setPicked] = useState<Set<string> | null>(null)
  // 고른 것을 보관하는 동안: 끝나야 무엇이 남았는지 안다
  const [working, setWorking] = useState(false)
  const [archiveOpen, setArchiveOpen] = useArchiveOpen(rid)
  const phone = usePhone()
  const all = q.data?.outputs
  const scroll = useKeptScroll(`${rid}/outputs`, !!all)
  const shown = useMemo(() => sortOutputs(filterOutputs(all ?? [], filter), sort), [all, filter, sort])
  const { live, archived } = splitArchived(shown)
  const groups = grouped ? groupByTask(live, tasks) : null
  const inOrder = groups ? [...groups.tasks.flatMap((g) => g.outputs), ...groups.shared, ...groups.rest.flatMap((g) => g.outputs)] : live
  const n = stateCounts(all ?? [])
  // 탭의 ← →가 이 차례로 넘긴다. 상태만 바뀐 때는 다시 적지 않는다 (outputOrder)
  const ids = inOrder.map((o) => o.id), members = [...ids].sort().join('\n')
  useEffect(() => { if (members) keepOutputOrder(rid, ids) }, [rid, filter, sort, grouped, members]) // eslint-disable-line react-hooks/exhaustive-deps
  // 다른 프로젝트로 가거나 이 화면을 떠나면 고름을 푼다
  useEffect(() => () => { pickOutput(rid, null); askDelete(null) }, [rid])
  // 받아 둔 목록이 있으면 다시 받기가 실패해도 그대로 그린다 (오류는 머리줄 아래의 띠로). 없을 때만 화면 전체가 오류 글이다
  const retry = () => void q.refetch()
  if (!all) return <div className="outputs-page">{q.error ? <OutputsReadFailed error={q.error} onRetry={retry} /> : <Empty>{t('불러오는 중…', 'Loading…')}</Empty>}</div>
  const outside = all.filter((o) => o.outsideGit).length
  const tidy = q.data?.tidy
  const toggle = (id: string) => setPicked((s) => { const next = new Set(s); if (next.has(id)) next.delete(id); else next.add(id); return next })
  const pickedRows = picked ? all.filter((o) => picked.has(o.id)) : []
  const lockNote = pickedLockNote(pickedRows)
  const card = (o: OutputRow, tasks?: string[]) => {
    const { press, others } = outputPress(rid, o, phone, a)
    return <OutputCard key={o.id} rid={rid} o={o} tasks={tasks} on={current === o.id} picking={!!picked} chosen={!!picked?.has(o.id)} menu={outputMenu(o, a, others)} onPress={(_, at) => (picked ? toggle(o.id) : press(at))} />
  }
  const groupItems: MoreItem[] = OUTPUT_GROUPS_UI.map((g) => ({ label: GROUP_LABEL[g](), checked: filter.groups.includes(g), onClick: () => setFilter((f) => ({ ...f, groups: f.groups.includes(g) ? f.groups.filter((x) => x !== g) : [...f.groups, g] })) }))
  const stateItems: MoreItem[] = OUTPUT_STATES_UI.map((s, i) => ({ label: STATE_LABEL[s](), divider: i === 0, checked: filter.states.includes(s), onClick: () => setFilter((f) => ({ ...f, states: f.states.includes(s) ? f.states.filter((x) => x !== s) : [...f.states, s] })) }))
  const sortItems: MoreItem[] = ([['recent', t('최근 판부터', 'Most recent')], ['name', t('이름', 'Name')], ['size', t('크기', 'Size')]] as const).map(([k, label]) => ({ label, checked: sort === k, radio: { group: 'sort' }, onClick: () => setSort(() => k) }))
  sortItems.push(...[true, false].map((on): MoreItem => ({ label: on ? t('작업별로 묶기', 'Group by task') : t('묶지 않음', 'No grouping'), divider: on, checked: grouped === on, radio: { group: 'group' }, onClick: () => setGrouped(() => on) })))
  const rest = groups?.rest.reduce((sum, g) => sum + g.outputs.length, 0) ?? 0
  const fold = (key: string) => setFolded((s) => { const next = new Set(s); if (!next.delete(key)) next.add(key); return next })
  const many = (n: number) => t(`${n}개`, `${n}`)
  // 작업 머리의 「공통 n개」: 공통 묶음을 펴고 그 작업이 쓰는 카드로 내려가 칠한다. 맨 앞 것이 보이게 뒤에서부터
  const toShared = (ids: string[]) => {
    setFolded((s) => new Set([...s].filter((k) => k !== SHARED)))
    requestAnimationFrame(() => {
      const cards = document.querySelectorAll('[data-ui="작업물 공통 묶음"] [data-ui="작업물 카드"]')
      groups?.shared.map((o, i) => (ids.includes(o.id) ? cards[i] : undefined)).reverse().forEach((el) => { if (el) highlight(el) })
    })
  }
  const section = (g: OutputGroupRow) => {
    // 공통만 쓰는 작업의 묶음은 자기 카드가 없다: 「0개」와 펼 것이 없는 접기 단추를 보이지 않고, 「공통 n개」로 간다
    const { task, chat, common } = g, bare = !g.outputs.length, open = !folded.has(g.key), count = bare ? '' : many(g.outputs.length)
    return <section key={g.key} className="outputs-group" data-ui={task ? '작업물 작업 묶음' : '작업물 대화 묶음'} data-ui-item={g.title}>
      <OutputGroupHead open={open} onToggle={bare ? undefined : () => fold(g.key)} title={g.title} mark={task?.row && <StatusDot s={task.row.dot} name={task.row.text} />} note={[count, task?.row?.text].filter(Boolean).join(' · ')}>
        {common && <TextButton sm data-ui="작업물 공통으로 가기" title={t('다른 작업과 함께 쓰는 작업물', 'Outputs shared with other tasks')} onClick={() => toShared(common)}>{t(`공통 ${common.length}개 ›`, `${common.length} shared ›`)}</TextButton>}
        {task ? <TextButton sm data-ui="작업물 작업 열기" onClick={() => go({ page: 'task', rid, task: task.id })}>{t('작업 열기 ›', 'Open task ›')}</TextButton>
          : chat && <TextButton sm data-ui="작업물 대화 열기" onClick={() => openChatInSidebar(rid, chat)}>{t('대화 열기 ›', 'Open conversation ›')}</TextButton>}
      </OutputGroupHead>
      {open && g.outputs.length > 0 && <CardGrid min="150px" className="outputs-grid">{g.outputs.map((o) => card(o))}</CardGrid>}
    </section>
  }
  const sharedSection = (list: OutputRow[]) => <section className="outputs-group" data-ui="작업물 공통 묶음">
    <OutputGroupHead open={!folded.has(SHARED)} onToggle={() => fold(SHARED)} title={t('여러 작업이 함께 씀', 'Shared by several tasks')} note={many(list.length)} />
    {!folded.has(SHARED) && <CardGrid min="150px" className="outputs-grid">{list.map((o) => card(o, homeTasks(o).map((u) => u.label)))}</CardGrid>}
  </section>
  const filtered = filter.groups.length > 0 || filter.states.length > 0
  return (
    <div className={cx('outputs-page', !all.length && 'blank')} data-ui="작업물 화면" {...scroll}>
      <div className="outputs-head" data-ui="작업물 머리줄">
        <h2>{t('작업물', 'Outputs')}</h2>
        {all.length > 0 && <span className="outputs-sum">{t(`${all.length}개`, `${all.length}`)} · {bytes(q.data?.size ?? 0)}
          {outside > 0 && <Tag label line title={t('10MB가 넘어 git에 올리지 않은 것', 'Over 10 MB, kept out of git')}>{t(`git 밖 ${outside}개`, `${outside} outside git`)}</Tag>}</span>}
        {all.length > 0 && <TextButton sm muted className="outputs-new" data-ui="새 슬라이드" title={t('빈 HTML 슬라이드를 만들어 바로 고칩니다', 'Make an empty HTML deck and start editing it')} onClick={() => void a.newSlides()}>{t('＋ 슬라이드 만들기', '＋ New slides')}</TextButton>}
      </div>
      {q.error && <OutputsReadBanner error={q.error} onRetry={retry} />}
      {!all.length ? null : picked ?<div className="outputs-second picking" data-ui="작업물 여럿 선택" role="toolbar" aria-label={t('고른 작업물에 할 일', 'Actions for the selected outputs')}>
        <span className="outputs-count">{t(`${picked.size}개 선택`, `${picked.size} selected`)}</span>
        {lockNote && <span className="outputs-note" data-ui="선택 잠금 알림">{lockNote}</span>}
        <span className="sp" />
        <IconButton sm data-ui="선택 보관" data-tip={t('보관', 'Archive')} aria-label={t('보관', 'Archive')} disabled={working || !pickedRows.some((o) => o.state !== 'archived' && !archiveLock(o.uses))} onClick={() => { setWorking(true); void a.archive(pickedRows).then(({ failed }) => setPicked((s) => (s && failed.length ? new Set(failed.map((f) => f.o.id)) : null))).finally(() => setWorking(false)) }}>{Icon.archive}</IconButton>
        <IconButton sm data-ui="선택 삭제" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} disabled={working || !pickedRows.some((o) => !deleteLock(o.uses))} onClick={() => askDelete(pickedRows.map((o) => o.id))}>{Icon.trash}</IconButton>
        <IconButton sm className="tip-end" data-ui="선택 취소" data-tip={t('선택 취소', 'Cancel selection')} aria-label={t('선택 취소', 'Cancel selection')} onClick={() => setPicked(null)}>{Icon.x}</IconButton>
      </div> : <div className="outputs-second" data-ui="작업물 둘째 줄">
        <span className="outputs-count" data-ui="작업물 상태 요약">
          {n.waiting > 0 && <><b className="turn">{t(`기다림 ${n.waiting}`, `Waiting ${n.waiting}`)}</b> · </>}
          {[t(`쓰임 ${n.used}`, `Used ${n.used}`), t(`확인함 ${n.checked}`, `Checked ${n.checked}`), t(`보관 ${n.archived}`, `Archived ${n.archived}`)].join(' · ')}
        </span>
        <span className="sp" />
        <MoreMenu small icon={Icon.filter} tip={t('필터 — 파일 · 데이터 · 상태', 'Filter: file, data, state')} ui="작업물 필터" on={filtered} items={[...groupItems, ...stateItems]} />
        <MoreMenu small icon={Icon.sort} tip={t('정렬 · 묶기', 'Sort and group')} ui="작업물 정렬" items={sortItems} />
        <IconButton sm className="tip-end" data-ui="작업물 선택" data-tip={t('여럿 고르기', 'Select several')} aria-label={t('여럿 고르기', 'Select several')} onClick={() => setPicked(new Set())}>{Icon.pick}</IconButton>
      </div>}
      {!all.length ? <EmptyBox center>
        <p>{t('아직 작업물이 없습니다.', 'No outputs yet.')}<br />{t('에이전트가 건넨 파일이 여기에 보입니다.', 'Files that agents hand over appear here.')}</p>
        <Button sm data-ui="새 슬라이드" onClick={() => void a.newSlides()}>{t('＋ 슬라이드 만들기', '＋ New slides')}</Button>
        <RepoFiguresButton rid={rid} />
      </EmptyBox> : <>
        {live.length > 0 ? groups ? <>
          {groups.tasks.map(section)}
          {groups.shared.length > 0 && sharedSection(groups.shared)}
          {groups.rest.length > 0 && <h3 className="outputs-rest" data-ui="작업에 적히지 않은 작업물">{t(`작업에 적히지 않음 · ${rest}개`, `Not listed in a task · ${rest}`)}</h3>}
          {groups.rest.map(section)}
        </> : <CardGrid min="150px" className="outputs-grid">{live.map((o) => card(o))}</CardGrid> : <p className="muted outputs-none">{filtered ? t('필터에 맞는 작업물이 없습니다.', 'No outputs match the filter.') : t('보관하지 않은 작업물이 없습니다.', 'Every output is archived.')}</p>}
        {archived.length > 0 && <div className="outputs-fold" data-ui="작업물 보관 칸">
          <button className="outputs-fold-head" aria-expanded={archiveOpen} onClick={() => setArchiveOpen((v) => !v)}><span className="tree-chev" aria-hidden><span>›</span></span>{t('보관', 'Archived')}<span className="c">{archived.length} · {bytes(archived.reduce((s, o) => s + o.total, 0))}</span></button>
          {archiveOpen && <CardGrid min="150px" className="outputs-grid">{archived.map((o) => card(o))}</CardGrid>}
        </div>}
        {tidy && tidy.ids.length > 0 && <div className="outputs-tidy" data-ui="정리해도 될 것">
          {t(`정리해도 될 것 ${tidy.ids.length}개 — 보관한 지 ${tidy.days}일이 넘고 근거로 쓰이지 않음 (${bytes(tidy.size)})`, `${tidy.ids.length} could be cleaned up: archived over ${tidy.days} days ago and not used as evidence (${bytes(tidy.size)})`)}
          <TextButton sm onClick={() => { setPicked(new Set(tidy.ids)); setArchiveOpen(() => true) }}>{t('고르기', 'Select them')}</TextButton>
        </div>}
      </>}
      {asking && <OutputDeleteDialog list={all.filter((o) => asking.includes(o.id))} onDone={() => askDelete(null)} onDelete={async (ok) => { const { done, failed } = await a.remove(ok); setPicked((s) => (s && failed.length ? new Set(failed.map((f) => f.o.id)) : null)); if (current && done.some((o) => o.id === current)) pickOutput(rid, null) }} />}
    </div>
  )
}

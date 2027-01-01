import { useQuery } from '@tanstack/react-query'
import { frontMatterEnd } from '@rw/core'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { agentChatsApi, api, conceptsApi, type EditTarget } from './api'
import { openChatInSidebar } from './agentPanelOpen'
import { BodyEdit } from './BodyEdit'
import { InfoText } from './ConceptInfoDiff'
import { useConceptRender } from './conceptRender'
import { onlySpacing } from './diffPaint'
import { editAsset } from './editRender'
import { useHunkDraft } from './hunkEdit'
import { t } from './i18n'
import { Icon } from './icons'
import { useNoteRender } from './noteReading'
import { pieceRenderer } from './noteRender'
import type { RenderOptions } from './ObsidianMarkdown'
import { Button, IconButton, TextButton } from './parts/Button'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { useReviewActions, useReviewItems } from './reviewData'
import { ReviewItemRow, type PageRow } from './ReviewItemRow'
import { byChat, groupsOf, hunkAt, inOrder, seenKey, type NoteToReview, type ReviewItem } from './reviewItems'
import { useReviewList } from './reviewList'
import { drawer, flowOf, rawDraw, showBlocks, showWoven, sourceFlow, spotsOf, type Draw, type Spot } from './reviewPlace'
import { groupMenu } from './ReviewPane'
import { go } from './router'
import { beginBodyEdit, routeOfTarget, showSuggestionSpot } from './suggestionView'
import { useTasks } from './WorkTasks'

/** 그린 글로 볼 수 있는 대상: 개념노트와 .md 노트. LaTeX 노트는 원문 그대로 */
const isMarkdown = (tg: EditTarget) => tg.kind !== 'note' || tg.file.endsWith('.md')
/** 옛 배치(notes/)와 주제 폴더 경로가 섞여도 노트 폴더 이름으로 맞춘다 */
const folder = (f: string) => f.split('/').slice(-2).join('/')

interface NoteProps { note: NoteToReview; scope: string; topic?: string; open: boolean; onToggle(): void }

/**
 * 왼쪽 「수정 검토」 화면의 노트 하나 (12/28, 명세 156 PR 4). 머리 한 줄(접기 · 제목 · 주제 … 제안 n개 · ⋯ · 모두 승인)과, 펼치면 노트 전체 글.
 * 바뀌지 않은 문단은 노트 본문과 같은 글씨이고, 바뀐 문단은 그 자리에 색을 겹쳐 보인다. 바뀐 문단의 오른쪽에 이유 · 댓글 · 단추가 있다 (ReviewItemRow, 오른쪽 「수정 검토」 칸과 같은 부품).
 * 「모두 승인」은 펼친 노트에만 있고, 화면을 연 뒤 새로 온 제안은 함께 승인하지 않는다
 */
export function ReviewNote(p: NoteProps) {
  if (!p.open) return <section className="rvn is-closed" data-ui="검토할 노트" data-ui-item={p.note.title} data-note={p.note.key}><NoteHead {...p} /></section>
  const tg = p.note.target
  return tg.kind === 'note' ? <OfNote {...p} rid={tg.rid} file={tg.file} /> : tg.kind === 'task' ? <OfTask {...p} rid={tg.rid} id={tg.id} /> : <OfConcept {...p} id={tg.id} />
}

/** 노트의 본문: 문단을 여기서 떼어 보인다 (수식 · 인용 번호가 노트와 같게). 받지 못하면 바뀐 문단만 따로 그린다 */
function OfNote({ rid, file, ...p }: NoteProps & { rid: string; file: string }) {
  const rapi = useMemo(() => api.research(rid), [rid])
  const text = useQuery({ queryKey: qk.agentEditText(p.scope, p.note.key), queryFn: () => rapi.readPart(file).then((r) => r.content.slice(frontMatterEnd(r.content))) }).data
  return <OpenNote {...p} text={text} options={useNoteRender(text ?? '', rapi, rid)} />
}
function OfConcept({ id, ...p }: NoteProps & { id: string }) {
  const text = useQuery({ queryKey: qk.agentEditText(p.scope, p.note.key), queryFn: () => conceptsApi.read(id).then((r) => r.body) }).data
  return <OpenNote {...p} text={text} options={useConceptRender()} />
}

/** 작업의 글 (명세 156 PR 5): 사용자가 쓴 문단을 보고가 바꾸려 한 제안. 다섯 절의 전체 글을 보인다 */
function OfTask({ rid, id, ...p }: NoteProps & { rid: string; id: string }) {
  const text = useTasks(rid).tasks.find((x) => x.id === id)?.body
  return <OpenNote {...p} text={text} options={useConceptRender(rid)} />
}

function OpenNote({ text = '', options, ...p }: NoteProps & { text?: string; options: RenderOptions }) {
  const { note, scope } = p, { target } = note, md = isMarkdown(target)
  const { items, reviews, loading } = useReviewItems(scope, note.rows, note.held)
  const acts = useReviewActions(scope)
  const [raw, setRaw] = useState(false), [focus, setFocus] = useState<string | null>(null)
  const asset = useMemo(() => editAsset(target), [note.key]) // eslint-disable-line react-hooks/exhaustive-deps -- key가 target을 대신한다
  const draw = useMemo(() => (md ? drawer(pieceRenderer(text, options, asset)) : rawDraw), [md, text, options, asset])
  const { flow, spots, items: shown } = useMemo(() => layOut({ items, text, draw, md, raw }), [items, text, draw, md, raw])
  const chatsOf = useMemo(() => byChat(groupsOf(shown)), [shown])
  const one = useMemo(() => [{ id: 'note', items: shown, bundles: [] }], [shown])
  const list = useReviewList({ groups: one, reviews, focus, acts, onPick: (x) => setFocus(x.id) })
  // 처음 다 받은 때 보인 제안: 그 뒤에 새로 왔거나 다시 쓴 것은 「모두 승인」에 들지 않는다
  const [seen, setSeen] = useState<ReadonlySet<string> | null>(null)
  useEffect(() => { if (!seen && !loading && items.length) setSeen(new Set(items.map(seenKey))) }, [seen, loading, items])
  const ready = shown.filter((x) => seen?.has(seenKey(x)) && !x.s?.revising), fresh = shown.length - ready.length
  const approveAll = () => void list.settle(ready.map((x) => x.id), async () => fresh + await acts.acceptSeen(ready), leftLine)
  const listed = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list(), enabled: chatsOf.length > 0 }).data, chats = listed?.chats
  const before = target.kind === 'note' && reviews.some((rv) => rv.bundles.some((b) => b.kind === 'before'))
  // 차례를 적기 전의 고침은 묶음으로 대화를 알 수 없다: 이 노트를 고친 대화들을 ⋯에 둔다
  const from = before && target.kind === 'note' ? chats?.filter((c) => c.rid === target.rid && c.changed.some((f) => f === target.file || folder(f) === folder(target.file))) ?? [] : []
  const menu: MoreItem[] = [
    ...(md ? [{ label: t('원문', 'Source'), ui: '원문 보기', checked: raw, onClick: () => setRaw(!raw) }] : []),
    // 대화마다: 대화 보기 · 기록 보기 · 모두 거절
    ...chatsOf.flatMap((g, k) => {
      const m = groupMenu(g, chats?.find((c) => c.id === g.chat), () => void list.decideAll(g, false), listed?.partial)
      return m.menu.map((it, i): MoreItem => ({ ...it, id: `${g.id}|${i}`, disabled: list.busy, ...(!i && { heading: m.about, divider: md || k > 0 }) }))
    }),
    ...from.map((c, i) => ({ id: c.id, label: c.title, lead: <span className="ico">{Icon.bot}</span>, ui: '대화 보기', ...(!i && { heading: t('이 노트를 고친 대화', 'Conversations that changed this note'), divider: true }), onClick: () => openChatInSidebar(c.rid, c.id) })),
  ]
  const groupOf = (x: ReviewItem) => chatsOf.find((g) => g.items.includes(x)), all = shown.length > 0 && shown.every((x) => x.edit)
  const item = (x: ReviewItem, above: ReviewItem | undefined) => {
    const g = groupOf(x), chat = chats?.find((c) => c.id === g?.chat), turn = g?.bundles.find((v) => x.edit && v.rv.key === x.edit.rv.key && v.b.hunks.includes(x.edit.h.id))
    return <PageItem key={x.id} x={x} above={above} at={x.at ?? turn?.b.at} by={g?.chat ? g.items.find((y) => y.by)?.by : undefined} scope={scope} on={x.id === focus} applied={!!x.edit && !all} busy={list.busy} placed={flow.some((p) => 'id' in p && p.id === x.id)}
      chat={chat && { rid: chat.rid, id: chat.id }} spot={spots.get(x.id)} draw={raw ? rawDraw : draw} raw={raw || !md} text={text} options={options} asset={asset}
      onPick={() => list.pick(x)} onDecide={(take, written) => list.decide(x, take, written)} onSent={() => void acts.refresh()} itemRef={list.refOf(x.id)} />
  }
  const inFlow = new Set(flow.flatMap((p) => ('id' in p ? [p.id] : []))), at = new Map(shown.map((x, i) => [x.id, i]))
  const row = (x: ReviewItem) => item(x, shown[at.get(x.id)! - 1])
  const outside = shown.filter((x) => !inFlow.has(x.id)), info = (x: ReviewItem) => isInfo(x.before) || isInfo(x.after)
  return (
    <section className="rvn" data-ui="검토할 노트" data-ui-item={note.title} data-note={note.key} onKeyDown={list.press}>
      <NoteHead {...p} menu={menu} applied={all} action={shown.length > 1 && <Button sm data-ui="승인 버튼" disabled={list.busy || !ready.length} data-tip={t('이 노트에 보이는 제안을 모두 승인합니다', 'Approve every suggestion shown in this note')} onClick={approveAll}>{Icon.approve}{t('모두 승인', 'Approve all')}</Button>} />
      {list.fail && <p className="error-text rvp-fail" role="alert">{list.fail}</p>}
      {loading && !items.length && <p className="muted rvn-wait">{t('읽는 중…', 'Loading…')}</p>}
      {outside.filter(info).map(row)}
      {shown.length > 0 && flow.map((piece, i) => {
        if ('id' in piece) { const x = shown[at.get(piece.id)!]; return x && row(x) }
        return 'els' in piece ? <Plain key={`t${i}`} els={piece.els} /> : <div key={`t${i}`} className="rvn-plain" data-ui="바뀌지 않은 글"><p className="is-raw">{piece.text}</p></div>
      })}
      {outside.filter((x) => !info(x)).map(row)}
    </section>
  )
}

/** 「모두 승인」에서 남은 제안을 알린다 */
const leftLine = (n: number) => t(`제안 ${n}개는 승인하지 않았습니다. 화면을 연 뒤 새로 왔거나 바뀐 제안입니다. 읽고 정해 주세요.`, `${n === 1 ? '1 suggestion was' : `${n} suggestions were`} not approved: new or changed since you opened this screen. Read and decide.`)

/** 노트 전체를 읽는 차례의 조각으로. 자리를 찾지 못한 제안은 조각에 없다. items = 화면의 차례 */
function layOut({ items, text, draw, md, raw }: { items: ReviewItem[]; text: string; draw: Draw; md: boolean; raw: boolean }) {
  const none = new Map<string, Spot>()
  if (!text || typeof document === 'undefined') return { flow: [], spots: none, items }
  if (raw || !md) {
    const flow = sourceFlow(text, items)
    return { flow, spots: none, items: infoFirst(inOrder(items, flow.flatMap((p) => ('id' in p ? [p.id] : [])))) }
  }
  const root = draw(text), { spots, order } = spotsOf(root, items, draw)
  return { flow: flowOf(root, spots, order), spots, items: infoFirst(inOrder(items, order)) }
}
/** 노트 정보의 고침은 글보다 먼저 */
const infoFirst = (items: ReviewItem[]) => { const info = (x: ReviewItem) => isInfo(x.before) || isInfo(x.after); return [...items.filter(info), ...items.filter((x) => !info(x))] }

/** 바뀌지 않은 덩어리들: 노트 본문과 같은 글씨 */
function Plain({ els }: { els: Element[] }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (box.current) showBlocks(box.current, els) }, [els])
  return <div ref={box} className="ob-md rvn-plain" data-ui="바뀌지 않은 글" />
}

/** 노트의 머리 한 줄. 제목은 노트를 연다 */
function NoteHead({ note, topic, open, onToggle, menu = [], applied, action }: NoteProps & { menu?: MoreItem[]; /** 모든 제안이 이미 노트에 들어가 있다 */ applied?: boolean; action?: ReactNode }) {
  const fold = open ? t('노트 접기', 'Collapse note') : t('노트 펼치기', 'Expand note')
  return (
    <div className="rvn-head" onClick={(e) => { if (!open && !(e.target instanceof Element && e.target.closest('button'))) onToggle() }}>
      <IconButton sm className="tip-start" data-ui="펼치기 버튼" aria-expanded={open} data-tip={fold} aria-label={`${fold} — ${note.title}`} onClick={onToggle}>{open ? Icon.collapse : Icon.expand}</IconButton>
      <h2><TextButton inherit data-ui="노트 열기" title={note.target.kind !== 'concept' ? note.target.file : undefined} aria-label={note.target.kind === 'task' ? t(`작업 열기 — ${note.title}`, `Open task: ${note.title}`) : t(`노트 열기 — ${note.title}`, `Open note: ${note.title}`)} onClick={() => go(routeOfTarget(note.target))}>{note.title}</TextButton></h2>
      {topic && <span className="rvn-topic">{topic}</span>}
      <span className="sp" />
      <span className="rvn-n">{t(`제안 ${note.count}개`, note.count === 1 ? '1 suggestion' : `${note.count} suggestions`)}</span>
      {applied && <Tag line>{t('노트에 반영됨', 'In the note')}</Tag>}
      {menu.length > 0 && <MoreMenu small items={menu} />}
      {action}
    </div>
  )
}

/** 제안 하나: 바뀐 문단. 오른쪽 칸은 ReviewItemRow가 맡는다. 노트에서 자리를 찾지 못한 제안(placed = false)에만 절 이름을 단다 */
function PageItem({ x, above, at, by, spot, draw, raw, placed, text, options, asset, ...row }: {
  /** by: 같은 대화의 다른 제안에 적힌 에이전트 */
  x: ReviewItem; above?: ReviewItem; at?: string; by?: string; spot?: Spot; draw: Draw; raw: boolean; placed: boolean; text: string; options: RenderOptions; asset(name: string): string
} & Pick<Parameters<typeof ReviewItemRow>[0], 'scope' | 'on' | 'applied' | 'busy' | 'chat' | 'onPick' | 'onDecide' | 'onSent' | 'itemRef'>) {
  const { rv, h } = hunkAt(x), edit = useHunkDraft(rv, h, 'edit')
  const info = isInfo(x.before) || isInfo(x.after)
  // 그린 글로 볼 때만 그 자리에서 고친다. 원문 보기 · LaTeX · 정보는 아래에 원문 칸이 열린다
  const inPlace = !raw && !info, editing = inPlace && edit.text !== null
  const place = t('노트에서 이 자리로', 'Go to this spot in the note'), section = x.section?.split(' › ').pop() ?? t('제목 앞', 'Before the first heading')
  const agents = x.edit?.rv.agents, agent = by ?? (agents?.length === 1 ? agents[0] : undefined)
  const page: PageRow = {
    ...(!placed && { head: <TextButton inherit data-ui="노트에서 이 자리로" title={x.section ? `${x.section}\n${place}` : place} aria-label={`${place} — ${section}`} onClick={() => showSuggestionSpot(x.id, x.target, x.edit ? x.after : x.before)}>{info ? t('정보', 'Info') : section}</TextButton> }),
    body: info ? <div className="rvp-info"><InfoText text={x.before} other={x.after} side="del" /><InfoText text={x.after} other={x.before} side="add" /></div> : <>
      {(!editing || edit.moved) && <Woven x={x} spot={raw ? undefined : spot} draw={draw} onEdit={inPlace ? (e) => { beginBodyEdit(x.id, { x: e.clientX, y: e.clientY }); edit.write(x.after) } : undefined} />}
      {editing && <div className="ob-md rvn-edit"><BodyEdit x={x} text={text} options={options} asset={asset} save={(written) => row.onDecide(true, written)} /></div>}
    </>,
    sameReason: !!x.reason && !!above && above.reason === x.reason && above.by === x.by && !x.s?.talk,
    ...(agent && { by: agent }), ...(at && { at }),
  }
  return <ReviewItemRow {...row} x={x} page={page} draw={draw} inBody={inPlace} bodyShown={false} />
}

/** 바뀐 문단 하나. 두 번 누르면 그 자리에서 고친다 (본문과 같다) */
function Woven({ x, spot, draw, onEdit }: { x: ReviewItem; spot?: Spot; draw: Draw; onEdit?(e: React.MouseEvent): void }) {
  const box = useRef<HTMLDivElement>(null)
  /** 보이는 글에는 바뀐 것이 없다 */
  const [plain, setPlain] = useState(false)
  useLayoutEffect(() => { if (box.current) setPlain(!showWoven(box.current, x, spot?.place, draw)) }, [x, spot, draw])
  return <>
    <div ref={box} className="ob-md" onDoubleClick={onEdit && ((e) => { if (e.target instanceof Element && e.target.closest('a, button')) return; window.getSelection()?.removeAllRanges(); onEdit(e) })} />
    {plain && <p className="ae-none">{onlySpacing(x.before, x.after) ? t('띄어쓰기 · 줄바꿈만 바뀜', 'Only spacing or line breaks changed') : t('글은 같고 모양만 바뀜', 'Same text, only the formatting changed')}</p>}
  </>
}

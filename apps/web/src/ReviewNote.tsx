import { useQuery } from '@tanstack/react-query'
import { frontMatterEnd } from '@rw/core'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import { IconButton, TextButton } from './parts/Button'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { qk } from './queries'
import { useReviewActions, useReviewItems } from './reviewData'
import { ReviewItemRow, type PageRow } from './ReviewItemRow'
import { groupsOf, hunkAt, inOrder, type NoteToReview, type ReviewItem } from './reviewItems'
import { useReviewList } from './reviewList'
import { drawer, rawDraw, showParagraph, showWoven, spotsOf, type Draw, type Spot } from './reviewPlace'
import { GroupHead } from './ReviewPane'
import { go } from './router'
import { beginBodyEdit, routeOfTarget, showSuggestionSpot } from './suggestionView'

/** 그린 글로 볼 수 있는 대상: 개념노트와 .md 노트. LaTeX 노트는 원문 그대로 */
const isMarkdown = (tg: EditTarget) => tg.kind === 'concept' || tg.file.endsWith('.md')
/** 옛 배치(notes/)와 주제 폴더 경로가 섞여도 노트 폴더 이름으로 맞춘다 */
const folder = (f: string) => f.split('/').slice(-2).join('/')

interface NoteProps { note: NoteToReview; scope: string; topic?: string; open: boolean; onToggle(): void }

/**
 * 왼쪽 「수정 검토」 화면의 노트 하나 (12/28 사용자가 고른 시안). 머리 한 줄(접기 · 제목 · 주제 … 제안 n개 · ⋯)과, 펼치면 그 노트의 제안들.
 * 바뀐 문단을 본문과 같은 모양으로 한 번만 보이고, 오른쪽에 이유 · 댓글 · 단추를 둔다. 오른쪽 「수정 검토」 칸과 같은 부품(ReviewItemRow · GroupHead)이다.
 * 「모두 승인」은 대화의 한 차례마다 있는 묶음 머리에만 있고, 접은 노트와 접은 묶음에는 없다
 */
export function ReviewNote(p: NoteProps) {
  if (!p.open) return <section className="rvn is-closed" data-ui="검토할 노트" data-ui-item={p.note.title} data-note={p.note.key}><NoteHead {...p} /></section>
  return p.note.target.kind === 'note' ? <OfNote {...p} rid={p.note.target.rid} file={p.note.target.file} /> : <OfConcept {...p} id={p.note.target.id} />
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

function OpenNote({ text = '', options, ...p }: NoteProps & { text?: string; options: RenderOptions }) {
  const { note, scope } = p, { target } = note, md = isMarkdown(target)
  const { items, reviews, loading } = useReviewItems(scope, note.rows, note.held)
  const acts = useReviewActions(scope)
  const [raw, setRaw] = useState(false), [focus, setFocus] = useState<string | null>(null)
  const asset = useMemo(() => editAsset(target), [note.key]) // eslint-disable-line react-hooks/exhaustive-deps -- key가 target을 대신한다
  const draw = useMemo(() => (md ? drawer(pieceRenderer(text, options, asset)) : rawDraw), [md, text, options, asset])
  const { spots, order } = useMemo(() => (md && text && typeof document !== 'undefined' ? spotsOf(draw(text), items, draw) : { spots: new Map<string, Spot>(), order: [] }), [draw, md, text, items])
  const groups = useMemo(() => groupsOf(inOrder(items, order)), [items, order])
  const list = useReviewList({ groups, reviews, focus, acts, onPick: (x) => setFocus(x.id) })
  const before = target.kind === 'note' && reviews.some((rv) => rv.bundles.some((b) => b.kind === 'before'))
  const chats = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list(), enabled: before || groups.some((g) => g.chat) }).data?.chats
  // 차례를 적기 전의 고침은 묶음으로 대화를 알 수 없다: 이 노트를 고친 대화들을 ⋯에 둔다
  const from = before && target.kind === 'note' ? chats?.filter((c) => c.rid === target.rid && c.changed.some((f) => f === target.file || folder(f) === folder(target.file))) ?? [] : []
  const menu: MoreItem[] = [
    ...(md ? [{ label: t('원문', 'Source'), ui: '원문 보기', checked: raw, onClick: () => setRaw(!raw) }] : []),
    ...from.map((c, i) => ({ id: c.id, label: c.title, lead: <span className="ico">{Icon.bot}</span>, ui: '대화 보기', ...(!i && { heading: t('이 노트를 고친 대화', 'Conversations that changed this note'), divider: md }), onClick: () => openChatInSidebar(c.rid, c.id) })),
  ]
  return (
    <section className="rvn" data-ui="검토할 노트" data-ui-item={note.title} data-note={note.key} onKeyDown={list.press}>
      <NoteHead {...p} menu={menu} />
      {list.fail && <p className="error-text rvp-fail" role="alert">{list.fail}</p>}
      {loading && !items.length && <p className="muted rvn-wait">{t('읽는 중…', 'Loading…')}</p>}
      {groups.map((g) => {
        const many = g.items.length > 1, open = list.isOpen(g), all = g.items.every((x) => x.edit), chat = chats?.find((c) => c.id === g.chat)
        return (
          <section key={g.id} className="rvp-group" data-ui="제안 묶음">
            {many && <GroupHead g={g} open={open} applied={all} chat={chat} busy={list.busy} onToggle={() => list.toggle(g)} onAll={(take) => void list.decideAll(g, take)} />}
            {open && g.items.map((x, i) => <PageItem key={x.id} x={x} above={g.items[i - 1]} at={x.at ?? g.bundles[0]?.b.at} by={g.chat ? g.items.find((y) => y.by)?.by : undefined} scope={scope} on={x.id === focus} applied={!!x.edit && !(many && all)} busy={list.busy}
              chat={many || !chat ? undefined : { rid: chat.rid, id: chat.id }} spot={spots.get(x.id)} draw={raw ? rawDraw : draw} raw={raw || !md} text={text} options={options} asset={asset}
              onPick={() => list.pick(x)} onDecide={(take, written) => list.decide(x, take, written)} onSent={() => void acts.refresh()} itemRef={list.refOf(x.id)} />)}
          </section>
        )
      })}
    </section>
  )
}

/** 노트의 머리 한 줄. 제목은 노트를 연다 */
function NoteHead({ note, topic, open, onToggle, menu = [] }: NoteProps & { menu?: MoreItem[] }) {
  const fold = open ? t('노트 접기', 'Collapse note') : t('노트 펼치기', 'Expand note')
  return (
    <div className="rvn-head" onClick={(e) => { if (!open && !(e.target instanceof Element && e.target.closest('button'))) onToggle() }}>
      <IconButton sm className="tip-start" data-ui="펼치기 버튼" aria-expanded={open} data-tip={fold} aria-label={`${fold} — ${note.title}`} onClick={onToggle}>{open ? Icon.collapse : Icon.expand}</IconButton>
      <h2><TextButton inherit data-ui="노트 열기" title={note.target.kind === 'note' ? note.target.file : undefined} aria-label={t(`노트 열기 — ${note.title}`, `Open note: ${note.title}`)} onClick={() => go(routeOfTarget(note.target))}>{note.title}</TextButton></h2>
      {topic && <span className="rvn-topic">{topic}</span>}
      <span className="sp" />
      <span className="rvn-n">{t(`제안 ${note.count}개`, note.count === 1 ? '1 suggestion' : `${note.count} suggestions`)}</span>
      {menu.length > 0 && <MoreMenu small items={menu} />}
    </div>
  )
}

/** 제안 하나: 절 이름(누르면 노트의 그 자리로) · 앞뒤 문단 펼치기 · 바뀐 문단. 오른쪽 칸은 ReviewItemRow가 맡는다 */
function PageItem({ x, above, at, by, spot, draw, raw, text, options, asset, ...row }: {
  /** by: 같은 차례의 다른 제안에 적힌 에이전트 */
  x: ReviewItem; above?: ReviewItem; at?: string; by?: string; spot?: Spot; draw: Draw; raw: boolean; text: string; options: RenderOptions; asset(name: string): string
} & Pick<Parameters<typeof ReviewItemRow>[0], 'scope' | 'on' | 'applied' | 'busy' | 'chat' | 'onPick' | 'onDecide' | 'onSent' | 'itemRef'>) {
  const { rv, h } = hunkAt(x), edit = useHunkDraft(rv, h, 'edit')
  const [around, setAround] = useState(false)
  const info = isInfo(x.before) || isInfo(x.after)
  // 그린 글로 볼 때만 그 자리에서 고친다. 원문 보기 · LaTeX · 정보는 아래에 원문 칸이 열린다
  const inPlace = !raw && !info, editing = inPlace && edit.text !== null
  // 원문 보기에서는 노트에서 떼어 오지 않고 서버가 준 앞뒤 문단의 글을 쓴다
  const can = !info && !!(raw ? h.prev || h.next : spot?.prev || spot?.next), wide = around && can
  const [prev, next] = !wide ? [] : raw ? [h.prev, h.next].map((s) => (s ? draw(s).firstElementChild : null)) : [spot?.prev, spot?.next]
  const tip = !can ? t('앞뒤에 펼칠 문단이 없습니다', 'No paragraph to show around this one') : wide ? t('앞뒤 문단 접기', 'Hide the paragraphs around') : t('앞뒤 문단 펼치기', 'Show the paragraphs around')
  const place = t('노트에서 이 자리로', 'Go to this spot in the note'), section = x.section?.split(' › ').pop() ?? t('제목 앞', 'Before the first heading')
  const agents = x.edit?.rv.agents, agent = by ?? (agents?.length === 1 ? agents[0] : undefined)
  const page: PageRow = {
    head: <>
      <TextButton inherit data-ui="노트에서 이 자리로" title={x.section ? `${x.section}\n${place}` : place} aria-label={`${place} — ${section}`} onClick={() => showSuggestionSpot(x.id, x.target, x.edit ? x.after : x.before)}>{info ? t('정보', 'Info') : section}</TextButton>
      {!info && <IconButton type="button" sm className="rvn-around" data-ui="앞뒤 문단 버튼" aria-expanded={wide} aria-disabled={!can} data-tip={tip} aria-label={tip} onClick={can ? () => setAround(!around) : undefined}>{wide ? Icon.collapse : Icon.expand}</IconButton>}
    </>,
    body: info ? <div className="rvp-info"><InfoText text={x.before} other={x.after} side="del" /><InfoText text={x.after} other={x.before} side="add" /></div> : <>
      {wide && prev && <Paragraph el={prev} />}
      {(!editing || edit.moved) && <Woven x={x} spot={raw ? undefined : spot} draw={draw} onEdit={inPlace && !x.s?.revising ? (e) => { beginBodyEdit(x.id, { x: e.clientX, y: e.clientY }); edit.write(x.after) } : undefined} />}
      {editing && <div className="ob-md rvn-edit"><BodyEdit x={x} text={text} options={options} asset={asset} save={(written) => row.onDecide(true, written)} /></div>}
      {wide && next && <Paragraph el={next} />}
    </>,
    sameReason: !!x.reason && !!above && above.reason === x.reason && above.by === x.by && !x.s?.talk,
    ...(agent && { by: agent }), ...(at && { at }),
  }
  return <ReviewItemRow {...row} x={x} page={page} draw={draw} inBody={inPlace} bodyShown={false} />
}

/** 앞뒤 문단: 옅게 */
function Paragraph({ el }: { el: Element }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (box.current) showParagraph(box.current, el) }, [el])
  return <div ref={box} className="ob-md rvn-around-text" data-ui="앞뒤 문단" />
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

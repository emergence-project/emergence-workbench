// 대화 입력란의 첨부: 칩을 눌러 펼쳐 보는 칸과 다른 화면에서 첨부를 보내는 통로 (11/30). 칩을 눌러 펼쳐 보는 칸 (11/30 피드백 09:23 「첨부를 눌러도 볼 수 없다」, 시안 1절 안 B). 칩 자체는 아래 AttachTile · ImageCard
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import type { Attach, AttachKind, ImageIn } from './api'
import { useCmdEnter } from './cmdEnter'
import { Icon } from './icons'
import { t } from './i18n'
import { uiShown } from './uiNames'
import { addOpenChat, receives } from './openChats'
import { TextButton } from './parts/Button'
import { ComposeBox } from './parts/Conversation'

/** 입력란에 붙인 첨부 하나의 열쇠 (딸린 그림을 찾고 같은 첨부를 거를 때). 같은 글에 다른 말을 적어 붙이면 다른 첨부다.
 * 말을 고치면 열쇠도 바뀌니, 펼친 칩은 열쇠가 아니라 차례로 가리킨다 (ChatComposer openChip) */
export const attachKey = (a: Attach) => `${a.kind}\u0000${a.ref}\u0000${a.text ?? a.label}${a.note ? `\u0000${a.note}` : ''}`

/** 고른 글에 적은 말을 바꾼 첨부. 말을 모두 지우면 고른 글만 남는다 */
export function withNote(a: Attach, note: string): Attach {
  const { note: _, ...rest } = a
  return note.trim() ? { ...rest, note } : rest
}

export const imageSrc = (im: ImageIn) => `data:${im.type};base64,${im.data}`

/** 펼친 칩을 열 쪽과 높이. above · below: 입력란 위 · 아래에 남은 자리. 위가 처음이고, 위가 좁고 아래가 더 넓으면(새 대화는 입력란이 화면 위쪽) 아래로 연다 (12/28 피드백).
 * 내용의 높이가 아니라 자리로 정한다: 말을 치는 동안 칸이 위아래로 옮겨 다니지 않는다. 320은 / · @ 메뉴(CaretMenu.tsx)와 같은 값, 16은 입력란과의 틈과 모서리의 × */
export function peekPlace(above: number, below: number, view: number): { down: boolean; maxHeight: number } {
  const down = above < 320 && below > above
  return { down, maxHeight: Math.max(96, Math.min(view / 2, (down ? below : above) - 16)) }
}

/** 펼친 첨부 칩: 그림 · 경로 · 전문, × 는 칩과 같은 단추로 오른쪽 위 (12/28, 그 전에는 아래 글 단추).
 * onNote: 고른 글에 적은 말을 여기서 고친다. 치는 대로 첨부에 들어가고, ⌘↵는 메시지를 보내지 않고 칸을 닫는다(onDone) */
export function ChipPeek({ a, im, crop, onNote, onDone, onDropImage, onRemove }: {
  a?: Attach; im?: ImageIn & { name: string }; /** 댓글로 고른 영역의 그림 주소 (attachCrop.ts) */ crop?: string; onNote?(note: string): void; onDone(): void; onDropImage(): void; onRemove(): void
}) {
  const done = useCmdEnter(onDone)
  const inner = useRef<HTMLDivElement>(null)
  // 넘친 것을 자르는 패널 안에 × 까지 들어오게 여는 쪽과 높이를 정한다 (peekPlace). 말을 고칠 때마다 다시 잰다
  useLayoutEffect(() => {
    const el = inner.current, pop = el?.parentElement, composer = pop?.offsetParent
    if (!el || !pop || !composer) return
    let clip = pop.parentElement
    while (clip && getComputedStyle(clip).overflowY === 'visible') clip = clip.parentElement
    const box = composer.getBoundingClientRect(), area = clip?.getBoundingClientRect()
    const at = peekPlace(box.top - Math.max(0, area?.top ?? 0), Math.min(window.innerHeight, area?.bottom ?? window.innerHeight) - box.bottom, window.innerHeight)
    pop.classList.toggle('down', at.down)
    el.style.maxHeight = `${at.maxHeight}px`
  })
  if (!a && !im) return null
  const [head, ...rest] = (a?.text ?? '').split('\n')
  return (
    <div className="ac-chip-pop" role="dialog" data-ui="첨부 펼침" aria-label={a ? ATTACH_NAME[a.kind] : t('그림', 'Image')}>
      <div className="ac-chip-pop-in" ref={inner}>
        {im ? <img src={imageSrc(im)} alt={im.name} /> : crop && <img src={crop} alt={a?.label ?? ''} />}
        {a && <div className="ac-chip-pop-path">{a.kind === 'element' ? uiShown(head ?? a.label) : a.kind === 'upload' ? a.label : a.ref}</div>}
        {a && (a.kind === 'element' ? rest.join('\n') : a.text) && <div className="ac-chip-pop-text">{a.kind === 'element' ? rest.join('\n') : a.text}</div>}
        {a && onNote ? (
          <div onKeyDown={(e) => { if (done.onKeyDown(e)) e.stopPropagation() }} onCompositionEnd={done.onCompositionEnd}>
            <ComposeBox focus ui="첨부에 적은 말" maxLength={4000} value={a.note ?? ''} onChange={onNote} placeholder={t('이 글에 대해 할 말', 'What to say about this text')} />
          </div>
        ) : a?.note && <div className="ac-chip-pop-text ac-chip-pop-note">{a.note}</div>}
        {a && im && <div className="ac-chip-pop-bar"><span className="sp" /><TextButton type="button" onClick={onDropImage}>{t('그림 제거', 'Remove picture')}</TextButton></div>}
      </div>
      <button type="button" className="ac-thumb-x tip-end" data-tip={t('첨부 제거', 'Remove attachment')} aria-label={t('첨부 제거', 'Remove attachment')} onClick={onRemove}>{Icon.x}</button>
    </div>
  )
}

/** 그림만 붙인 첨부는 작은 그림 카드 (12/2 피드백 18:59 「그림 첨부가 너무 작다」, Claude 데스크톱처럼): 그림 비율대로, 이름은 툴팁, × 는 오른쪽 위. 누르면 위에 펼쳐 보기(ChipPeek).
 * 높이는 글 첨부 타일과 같은 --attach-thumb (12/25 시안 attach A). n: 모은 댓글의 번호 ①② (12/28, 고른 영역의 그림) */
export function ImageCard({ src, name, n, open, onOpen, onRemove }: { src: string; name: string; n?: string; open: boolean; onOpen(): void; onRemove(): void }) {
  return (
    <span className={`ac-thumb${open ? ' on' : ''}`} data-ui="첨부 칩">
      {n && <b className="pc-mark-n ac-thumb-n" aria-hidden>{n}</b>}
      <button type="button" className="ac-thumb-open tip-wrap" data-tip={name} aria-label={t(`그림 · ${name}`, `Image · ${name}`)} aria-expanded={open} onClick={onOpen}>
        <img src={src} alt="" />
      </button>
      <button type="button" className="ac-thumb-x" aria-label={t('제거', 'Remove')} onClick={onRemove}>{Icon.x}</button>
    </span>
  )
}

/** 글 첨부 타일 (12/25 사용자가 고른 시안 attach A): 그림 카드와 같은 높이(--attach-thumb)의 타일 하나에 종류 기호 · 종류 이름, 그 아래 이름 두 줄.
 * 딸린 그림(화면 요소)이 있으면 종류 기호 자리에 작은 그림. × 는 그림 카드처럼 오른쪽 위. 누르면 위에 펼쳐 보기(ChipPeek).
 * note: 고른 글에 적은 말 (12/26). 고른 글은 한 줄로 흐리게, 그 아래 적은 말 */
export function AttachTile({ kind, head = ATTACH_NAME[kind], label, title, note, im, open, onOpen, onRemove }: {
  kind: AttachKind; /** 종류 이름 대신 적을 것: 올린 파일의 종류와 크기 */ head?: string; label: string; title: string; note?: string; im?: ImageIn; open: boolean; onOpen(): void; onRemove(): void
}) {
  return (
    <span className={`ac-tile${note ? ' has-note' : ''}${open ? ' on' : ''}`} data-ui="첨부 칩">
      <button type="button" className="ac-tile-open" title={title} aria-label={`${head} · ${label}`} aria-expanded={open} onClick={onOpen}>
        <span className="ac-tile-head">
          {im ? <img className="ac-tile-pic" src={imageSrc(im)} alt="" /> : <span className="ac-tile-ico" aria-hidden>{ATTACH_ICON[kind]}</span>}
          <span className="ac-tile-kind">{head}</span>
        </span>
        <span className="ac-tile-name">{label}</span>
        {note && <span className="ac-tile-note">{note}</span>}
      </button>
      <button type="button" className="ac-thumb-x" aria-label={t('제거', 'Remove')} onClick={onRemove}>{Icon.x}</button>
    </span>
  )
}

// ---------- 다른 화면에서 에이전트 입력란으로 보내기 (노트의 「에이전트에게」 · 터미널 · 피드백 모드의 화면 고르기) ----------

/** 상단바 패널을 열라는 알림 (App.tsx가 듣는다) */
export const AGENT_OPEN = 'rw-agent-open'
type Inbound = { a: Attach; im?: ImageIn & { name: string } }
const inbox = new Map<string, Inbound[]>()
let inboxTick = 0
const inboxListeners = new Set<() => void>()
/** 고른 글 · 노트 · 화면 요소(그림과 함께, 피드백 모드의 「열린 대화에 붙이기」 11/30)를 rid의 에이전트 입력란(지금 프로젝트, 프로젝트 밖 화면이면 열린 대화의 것)에 붙이고 패널을 연다 */
export function sendToAgent(rid: string, a: Attach, im?: ImageIn & { name: string }) {
  post(rid, { a, ...(im && { im }) })
  window.dispatchEvent(new CustomEvent(AGENT_OPEN))
}
function post(to: string, x: Inbound) {
  inbox.set(to, [...(inbox.get(to) ?? []), x])
  inboxTick++
  inboxListeners.forEach((f) => f())
}
/** 대화 하나의 입력란에 붙인다 (작업 현황의 물어보기, 12/23). 그 대화가 아직 열리지 않았으면 열릴 때 가져간다. 보내지는 않는다 */
export const sendToChat = (id: string, a: Attach) => post(chatInbox(id), { a })
/** 대화 하나의 받는 곳 (프로젝트 id와 섞이지 않게) */
export const chatInbox = (id: string) => `chat:${id}`
/** rid의 입력란이 받을 것을 가져간다. el(입력란 전체)을 주면 열린 입력란으로 적어 프로젝트 밖 화면의 「열린 대화에 붙이기」가 찾고(openChats.ts, 12/2), 같은 rid의 입력란이 여럿이면 보이는 것 중 마지막에 연 것만 가져간다(receives, 12/31) */
export function useInbox(rid: string, take: (a: Inbound[]) => void, el?: RefObject<Element | null>) {
  const tick = useSyncExternalStore((f) => { inboxListeners.add(f); return () => { inboxListeners.delete(f) } }, () => inboxTick)
  const ref = useRef(take)
  ref.current = take
  useEffect(() => (el ? addOpenChat(rid, () => el.current) : undefined), [rid, el])
  useEffect(() => {
    const got = inbox.get(rid)
    if (got?.length && (!el || receives(rid, el.current))) { inbox.delete(rid); ref.current(got) }
  }, [rid, tick, el])
}

/** 지금 보는 문서: 입력란에 저절로 붙는다. 노트, 작업물의 파일(kind 'file', 12/22), 논문(kind 'paper', file은 논문의 열쇠. 2027-01-02). 이름과 경로만 가고, 에이전트는 필요할 때만 읽는다(onScreen, 12/25) */
export interface AutoDoc { file: string; title: string; kind?: 'file' | 'paper'; /** 글 대신 붙일 말 (PR 하나에 대해 물을 때) */ text?: string; /** 새 대화의 첫 말에만 함께 보낼 글 (공부 주제의 설명, 명세 181). 연 대화에는 이름과 경로만 붙는다 */ brief?: string }
export const docAttach = (d: AutoDoc): Attach => d.text ? { kind: 'selection', ref: d.file, label: d.title, text: d.text } : ({ kind: d.kind ?? 'note', ref: d.file, label: d.title, onScreen: true })
/** 새 대화의 입력란에 붙일 것: 먼저 줄 글이 있으면 그 글을 */
export const newChatAttach = (d: AutoDoc): Attach => docAttach(d.brief ? { ...d, text: d.brief.slice(0, 4000) } : d)

/** 첨부 종류의 기호 (첨부 타일의 머리) */
export const ATTACH_ICON: Record<AttachKind, ReactNode> = { note: Icon.memo, topic: Icon.card, file: Icon.clip, selection: Icon.quote, paper: Icon.paper, record: Icon.comment, connector: Icon.link, element: Icon.inspect, terminal: Icon.terminal, screen: Icon.screen, upload: Icon.clip }
export const ATTACH_NAME: Record<AttachKind, string> = { note: t('노트', 'Note'), topic: t('주제', 'Topic'), file: t('파일', 'File'), selection: t('고른 글', 'Selection'), paper: t('문헌', 'Paper'), record: t('기록', 'Record'), connector: t('커넥터', 'Connector'), element: t('화면 요소', 'Screen element'), terminal: t('터미널', 'Terminal'), screen: t('지금 화면', 'Current screen'), upload: t('파일', 'File') }

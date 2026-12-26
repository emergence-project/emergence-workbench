// 대화 입력란의 첨부: 칩을 눌러 펼쳐 보는 칸과 다른 화면에서 첨부를 보내는 통로 (11/30). 칩을 눌러 펼쳐 보는 칸 (11/30 피드백 09:23 「첨부를 눌러도 볼 수 없다」, 시안 1절 안 B). 칩 자체는 아래 AttachTile · ImageCard
import { useEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import type { Attach, AttachKind, ImageIn } from './api'
import { Icon } from './icons'
import { t } from './i18n'
import { uiShown } from './uiNames'
import { addOpenChat } from './openChats'
import { TextButton } from './parts/Button'

/** 입력란에 붙인 첨부 하나의 열쇠 (딸린 그림을 찾고 칩을 펼칠 때). 같은 글에 다른 말을 적어 붙이면 다른 첨부다 */
export const attachKey = (a: Attach) => `${a.kind}\u0000${a.ref}\u0000${a.text ?? a.label}${a.note ? `\u0000${a.note}` : ''}`

/** 펼친 첨부 칩: 그림 · 경로 · 전문과 「그림 빼기 · 첨부 지우기」 (11/30 시안 1절 안 B) */
export function ChipPeek({ id, auto, attach, images, onDropImage, onRemove }: {
  id: string; auto?: Attach; attach: Attach[]; images: (ImageIn & { name: string; of?: string })[]; onDropImage(of: string): void; onRemove(): void
}) {
  const a = id === 'auto' ? auto : id.startsWith('a:') ? attach.find((x) => attachKey(x) === id.slice(2)) : undefined
  const im = id.startsWith('i:') ? images[Number(id.slice(2))] : a ? images.find((x) => x.of === attachKey(a)) : undefined
  if (!a && !im) return null
  const [head, ...rest] = (a?.text ?? '').split('\n')
  return (
    <div className="ac-chip-pop" role="dialog" data-ui="첨부 펼침" aria-label={a ? ATTACH_NAME[a.kind] : t('그림', 'Image')}>
      {im && <img src={`data:${im.type};base64,${im.data}`} alt={im.name} />}
      {a && <div className="ac-chip-pop-path">{a.kind === 'element' ? uiShown(head ?? a.label) : a.kind === 'upload' ? a.label : a.ref}</div>}
      {a && (a.kind === 'element' ? rest.join('\n') : a.text) && <div className="ac-chip-pop-text">{a.kind === 'element' ? rest.join('\n') : a.text}</div>}
      {a?.note && <div className="ac-chip-pop-text ac-chip-pop-note">{a.note}</div>}
      <div className="ac-chip-pop-bar"><span className="sp" />
        {a && im && <TextButton type="button" onClick={() => onDropImage(attachKey(a))}>{t('그림 제거', 'Remove picture')}</TextButton>}
        <TextButton type="button" onClick={onRemove}>{t('첨부 제거', 'Remove attachment')}</TextButton>
      </div>
    </div>
  )
}

/** 그림만 붙인 첨부는 작은 그림 카드 (12/2 피드백 18:59 「그림 첨부가 너무 작다」, Claude 데스크톱처럼): 그림 비율대로, 이름은 툴팁, × 는 오른쪽 위. 누르면 위에 펼쳐 보기(ChipPeek).
 * 높이는 글 첨부 타일과 같은 --attach-thumb (12/25 시안 attach A) */
export function ImageCard({ im, open, onOpen, onRemove }: { im: ImageIn & { name: string }; open: boolean; onOpen(): void; onRemove(): void }) {
  return (
    <span className={`ac-thumb${open ? ' on' : ''}`} data-ui="첨부 칩">
      <button type="button" className="ac-thumb-open tip-wrap" data-tip={im.name} aria-label={t(`그림 · ${im.name}`, `Image · ${im.name}`)} aria-expanded={open} onClick={onOpen}>
        <img src={`data:${im.type};base64,${im.data}`} alt="" />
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
          {im ? <img className="ac-tile-pic" src={`data:${im.type};base64,${im.data}`} alt="" /> : <span className="ac-tile-ico" aria-hidden>{ATTACH_ICON[kind]}</span>}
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
/** rid의 입력란이 받을 것을 가져간다. el(입력란 전체)을 주면 열린 입력란으로 적어 프로젝트 밖 화면의 「열린 대화에 붙이기」가 찾는다 (openChats.ts, 12/2) */
export function useInbox(rid: string, take: (a: Inbound[]) => void, el?: RefObject<Element | null>) {
  const tick = useSyncExternalStore((f) => { inboxListeners.add(f); return () => { inboxListeners.delete(f) } }, () => inboxTick)
  const ref = useRef(take)
  ref.current = take
  useEffect(() => (el ? addOpenChat(rid, () => el.current) : undefined), [rid, el])
  useEffect(() => {
    const got = inbox.get(rid)
    if (got?.length) { inbox.delete(rid); ref.current(got) }
  }, [rid, tick])
}

/** 지금 보는 문서: 입력란에 저절로 붙는다. 노트, 또는 작업물의 파일(kind 'file', 12/22). 이름과 경로만 가고, 에이전트는 필요할 때만 읽는다(onScreen, 12/25) */
export interface AutoDoc { file: string; title: string; kind?: 'file'; /** 글 대신 붙일 말 (PR 하나에 대해 물을 때) */ text?: string }
export const docAttach = (d: AutoDoc): Attach => d.text ? { kind: 'selection', ref: d.file, label: d.title, text: d.text } : ({ kind: d.kind ?? 'note', ref: d.file, label: d.title, onScreen: true })

/** 첨부 종류의 기호 (첨부 타일의 머리) */
export const ATTACH_ICON: Record<AttachKind, ReactNode> = { note: Icon.memo, topic: Icon.card, file: Icon.clip, selection: Icon.quote, paper: Icon.paper, record: Icon.comment, connector: Icon.link, element: Icon.inspect, terminal: Icon.terminal, screen: Icon.screen, upload: Icon.clip }
export const ATTACH_NAME: Record<AttachKind, string> = { note: t('노트', 'Note'), topic: t('주제', 'Topic'), file: t('파일', 'File'), selection: t('고른 글', 'Selection'), paper: t('문헌', 'Paper'), record: t('기록', 'Record'), connector: t('커넥터', 'Connector'), element: t('화면 요소', 'Screen element'), terminal: t('터미널', 'Terminal'), screen: t('지금 화면', 'Current screen'), upload: t('파일', 'File') }

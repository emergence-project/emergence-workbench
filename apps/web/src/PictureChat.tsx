import { createContext, useContext, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { askNotify, useChat } from './AgentChatParts'
import { agentChatsApi, CENTRAL_RID, type Attach, type Chat } from './api'
import type { GalleryChat } from './AgentChats'
import { MarkLayer } from './MarkLayer'
import { syncDraft, type Fill } from './ChatComposer'
import { uploadFiles } from './chatFiles'
import { AutosaveGroup } from './autosave'
import { GalleryHoldContext, leaveEdits, PictureGallery, type GalleryFold, type GalleryPicture } from './PictureGallery'
import type { MarkKit } from './MarkChips'
import { t } from './i18n'
import { qk } from './queries'
import { CommentBox, useViewComments, type CommentTo } from './ViewComments'
import { chatItemBody, useChatItem, wholeOnly } from './ChatItemBody'
import { circled } from './pictureMarks'
import { commentMessage, markSpot, type CommentFile, type ViewComment } from './viewSpots'

/**
 * 그림 + 대화 (12/18 사용자 「시안 그림 + 채팅 도구 자체를 만들고 공통으로」): 왼쪽에 그림(넘기기 · 찍은 위치), 오른쪽에 쓰는 곳의 대화.
 * 막대의 「댓글」을 켜고 그림을 누르면 점, 끌면 영역에 댓글 칸이 열린다(명세 122): 바로 보내거나, 「모으기」로 옆 입력란에 ①②로 붙인다.
 * PictureTalk가 그림 칸과 댓글을 맡고, 쓰는 곳은 오른쪽 대화(side)와 댓글을 받는 곳(to)만 준다. to가 없으면 댓글 자리도 없다:
 * 에이전트 대화(PictureChat: 대화에서 연 작업물 · 파일 chatOpen.tsx · 대화 시안 Mockups.tsx)와 피드백(FeedbackViewer.tsx)
 */

/** 창 안의 대화에서 다른 그림 링크를 누르면 창을 겹쳐 열지 않고 그 그림으로 바꾼다 */
export const PictureChatContext = createContext<{ show(pictures: GalleryPicture[], start: number): void } | null>(null)

/**
 * 그림 옆에 그릴 대화 화면. ChatView(AgentChats.tsx)가 자기를 감싼 GalleryChat을 넣는다: 대화가 그림 링크를 그리고, 그 링크가 여는 이 창이 다시 대화를 그려서
 * 바로 불러오면 서로 물린다. 그림 링크(RepoPathContext의 chat · Mockups)는 늘 ChatView 안에 있다
 */
export const ChatViewContext = createContext<typeof GalleryChat | null>(null)

/** 입력란에 모은 댓글: 어느 그림의 것인지와 함께 */
type Placed = ViewComment & { src: string; attach: Attach }

const fileOf = (p: GalleryPicture, v?: number): CommentFile => ({ ref: p.path ?? p.src, name: p.alt, ...(v && { v }) })
const NOWHERE: CommentTo = { name: '', send: () => Promise.resolve() }

/** 창 안에서 연 것이 처음 연 그림들 중 하나면 그 그림들로 돌아간다: 고른 영역을 크게 본 뒤 이름 칩을 누르면 고르는 줄과 html이 그대로 있다 */
export function backTo(first: GalleryPicture[], pictures: GalleryPicture[], start: number): { pictures: GalleryPicture[]; start: number } {
  const k = pictures.length === 1 ? first.findIndex((x) => x.src === pictures[0]?.src) : -1
  return k < 0 ? { pictures, start } : { pictures: first, start: k }
}

export function PictureTalk({ pictures, start, onClose, tools, sideTools, fold, to, onCollect, side }: {
  /** 위 줄의 「대화」 옆 단추 (대화의 도구) */
  sideTools?: ReactNode
  pictures: GalleryPicture[]; start: number; onClose(): void; tools?(p: GalleryPicture): ReactNode; fold?: GalleryFold
  /** 댓글을 받는 곳. 없으면(지난 처리 · 읽기만 하는 대화) 댓글 자리를 뺀다 */
  to?(p: GalleryPicture): CommentTo
  /** 댓글을 하나 모을 때마다 (에이전트 입력란에 붙임) */
  onCollect?(c: ViewComment, a: Attach): void
  side(p: GalleryPicture, kit: MarkKit, at: string | undefined): ReactNode
}) {
  const [edits] = useState(() => new AutosaveGroup())
  const [shown, setShown] = useState({ pictures, start, n: 0 })
  const [placed, setPlaced] = useState<Placed[]>([])
  // 댓글 칸을 연 그림: 고른 뒤 보낼 때까지 그 그림의 것
  const [on, setOn] = useState<GalleryPicture | undefined>(pictures[start])
  const item = useChatItem(on)
  const add = (c: ViewComment) => {
    const attach = on && commentMessage(fileOf(on, item.v), [c]).attach[0]
    if (!attach) return
    setPlaced((xs) => [...xs, { ...c, src: on.src, attach }])
    onCollect?.(c, attach)
  }
  const c = useViewComments({ into: { list: placed, add }, file: on ? fileOf(on, item.v) : { ref: '', name: '' }, whole: wholeOnly(on), to: (on && to?.(on)) ?? NOWHERE })
  const kit: MarkKit = {
    marks: placed.map((x) => ({ ...x.attach, text: `${x.attach.text ?? ''} — ${x.note}` })),
    drop: (i) => setPlaced((xs) => xs.filter((_, k) => k !== i)),
    // 보내면 모은 댓글은 그 말과 함께 갔다: 지우고 번호도 처음부터
    clear: () => setPlaced([]),
  }
  // 그린 자리: 모은 것과 지금 댓글 칸이 가리키는 곳
  const marks = (p: GalleryPicture) => [
    ...placed.flatMap((x) => (x.src === p.src && x.spot?.mark ? [{ ...x.spot.mark, n: x.n }] : [])),
    ...(on?.src === p.src && c.open?.spot?.mark ? [{ ...c.open.spot.mark, n: Math.max(0, ...placed.map((x) => x.n)) + 1 }] : []),
  ]
  const at = shown.pictures[shown.start]?.path
  const show = (ps: GalleryPicture[], s: number) => leaveEdits(edits, () => { c.close(); setShown((o) => ({ ...backTo(pictures, ps, s), n: o.n + 1 })) })
  return (
    <PictureChatContext.Provider value={{ show }}>
      <PictureGallery key={shown.n} pictures={shown.pictures} start={shown.start} onClose={onClose} tools={tools} footTools={sideTools} fold={fold} edits={edits} comment={to && !on?.crop && !on?.body ? c.pill : undefined}
        layer={(p) => <MarkLayer key={p.src} marks={marks(p)} on={!!to && !p.crop && c.on} still={p.html && p.src} onAdd={(m, size, box, crop) => { setOn(p); c.place(markSpot(m, size, crop), box) }} />}
        own={(p) => p.body ?? chatItemBody(p, { ...c, kept: placed.filter((x) => x.src === p.src), place: (spot, box) => { setOn(p); c.place(spot, box) } }, to && c.pill)}
        onShow={(p) => { if (p.src === on?.src) return; if (wholeOnly(p) || wholeOnly(on)) c.off(); else c.close(); setOn(p) }}
        foot={(p) => side(p, kit, at)} />
      <CommentBox c={c} />
    </PictureChatContext.Provider>
  )
}

/** 접은 띠에 적을, 주고받은 글 수 */
export const saidIn = (c: Chat | undefined): number => c?.items.filter((x) => x.kind === 'user' || x.kind === 'text').length ?? 0

/** 에이전트 대화를 옆에 둔 그림 + 대화: 대화 그대로(앞 글 전체 · 입력란), 입력란에 지금 그림과 모은 댓글이 붙는다 */
/** fold: 대화 칸을 접을 수 있게 (피드백의 그림 창, FeedbackViewer.tsx). 접은 띠에는 주고받은 글 수 */
export function PictureChat({ pictures, start, chat, onClose, tools, fold }: { pictures: GalleryPicture[]; start: number; chat: string; onClose(): void; tools?(p: GalleryPicture): ReactNode; fold?: boolean }) {
  const [fill, setFill] = useState<Fill>()
  const View = useContext(ChatViewContext)
  const client = useQueryClient()
  const { data } = useChat(chat)
  // 위 줄에서 대화의 도구 단추가 놓일 자리 (대화 쪽이 그린다)
  const [toolsAt, setToolsAt] = useState<HTMLElement | null>(null)
  const [held, setHeld] = useState<Attach>()
  if (!View) throw new Error('PictureChat must be opened inside ChatView')
  const close = () => { syncDraft(chat); onClose() }
  // 입력란이 없는 대화(다른 컴퓨터의 대화 · 끝낸 중앙 대화)는 댓글도 받지 않는다
  const takes = !!data && !data.machine && !data.oldMain && !(data.rid === CENTRAL_RID && data.archived)
  const to: CommentTo = {
    name: t('이 대화', 'this conversation'),
    send: async (m) => { askNotify(); client.setQueryData(qk.agentChat(chat), await agentChatsApi.send(chat, { ...m, attach: await uploadFiles(m.attach ?? [], { chat }) })) },
  }
  return (
    <GalleryHoldContext.Provider value={setHeld}><PictureTalk pictures={pictures} start={start} onClose={close} tools={tools} sideTools={<span ref={setToolsAt} />} fold={fold ? { count: saidIn(data) } : undefined} to={takes ? () => to : undefined}
      onCollect={(c, a) => setFill({ text: `${circled(c.n)} ${c.note}`, attach: [a], n: Date.now() })}
      side={(p, kit, at) => (
        <View id={chat} toolsAt={toolsAt} at={at} fillIn={fill} onSent={kit.clear} onDeleted={close}
          auto={held ?? (p.crop || (p.body && !p.path) ? undefined : { kind: 'file', ref: p.path ?? p.src, label: p.alt })} />
      )} /></GalleryHoldContext.Provider>
  )
}

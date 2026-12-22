import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import type { Attach } from './api'
import type { ChatView } from './AgentChats'
import { markAttach, type PicMark, type PicSize } from './pictureMarks'
import { MarkLayer } from './MarkLayer'
import { syncDraft, type Fill } from './ChatComposer'
import { PictureGallery, type GalleryFold, type GalleryPicture } from './PictureGallery'
import { Button } from './parts/Button'
import type { MarkKit } from './MarkChips'
import { t } from './i18n'

/**
 * 그림 + 대화 (12/18 사용자 「시안 그림 + 채팅 도구 자체를 만들고 공통으로」): 왼쪽에 그림(넘기기 · 찍은 위치), 오른쪽에 쓰는 곳의 대화.
 * 「위치 찍기」로 그림을 누르면 점, 끌면 영역이 ①②로 찍혀 그 위치가 입력란에 붙는다.
 * PictureTalk가 그림 칸과 위치 찍기를 맡고, 쓰는 곳은 오른쪽 대화(side)만 준다:
 * 에이전트 대화(PictureChat: 대화 속 파일 링크 repoPaths.tsx · 대화 시안 Mockups.tsx)와 피드백(FeedbackViewer.tsx)
 */

type Size = PicSize

/** 창 안의 대화에서 다른 그림 링크를 누르면 창을 겹쳐 열지 않고 그 그림으로 바꾼다 */
export const PictureChatContext = createContext<{ show(pictures: GalleryPicture[], start: number): void } | null>(null)

/**
 * 그림 옆에 그릴 대화 화면. ChatView(AgentChats.tsx)가 자기 자신을 넣는다: 대화가 그림 링크를 그리고, 그 링크가 여는 이 창이 다시 대화를 그려서
 * 바로 불러오면 서로 물린다. 그림 링크(RepoPathContext의 chat · Mockups)는 늘 ChatView 안에 있다
 */
export const ChatViewContext = createContext<typeof ChatView | null>(null)

type Placed = { src: string; mark: PicMark; attach: Attach }

export function PictureTalk({ pictures, start, onClose, tools, fold, onMark, side }: {
  pictures: GalleryPicture[]; start: number; onClose(): void; tools?(p: GalleryPicture): ReactNode; fold?: GalleryFold
  /** 위치를 하나 찍을 때마다 (에이전트 입력란에 붙임) */
  onMark?(a: Attach): void
  side(p: GalleryPicture, kit: MarkKit, at: string | undefined): ReactNode
}) {
  const [shown, setShown] = useState({ pictures, start, n: 0 })
  const [placed, setPlaced] = useState<Placed[]>([])
  const [marking, setMarking] = useState(false)
  const count = useRef(0)
  const add = (p: GalleryPicture, m: Omit<PicMark, 'n'>, size?: Size) => {
    const mark = { ...m, n: ++count.current }
    const attach = markAttach(p, mark, size)
    setPlaced((xs) => [...xs, { src: p.src, mark, attach }])
    onMark?.(attach)
  }
  const markTip = marking ? t('위치 찍기 끄기', 'Stop marking') : t('그림을 누르면 점, 끌면 영역을 찍어 붙입니다', 'Click the picture for a point, drag for an area')
  const kit: MarkKit = {
    button: <Button sm on={marking} type="button" data-ui="위치 찍기" aria-pressed={marking} data-tip={markTip} onClick={() => setMarking(!marking)}>{t('위치 찍기', 'Mark a spot')}</Button>,
    marks: placed.map((x) => x.attach),
    drop: (i) => setPlaced((xs) => xs.filter((_, k) => k !== i)),
    // 보내면 찍은 위치는 그 말과 함께 갔다: 지우고 번호도 처음부터
    clear: () => { setPlaced([]); count.current = 0; setMarking(false) },
  }
  const at = shown.pictures[shown.start]?.path
  return (
    <PictureChatContext.Provider value={{ show: (ps, s) => setShown((o) => ({ pictures: ps, start: s, n: o.n + 1 })) }}>
      <PictureGallery key={shown.n} pictures={shown.pictures} start={shown.start} onClose={onClose} tools={tools} fold={fold}
        layer={(p) => <MarkLayer marks={placed.filter((x) => x.src === p.src).map((x) => x.mark)} on={marking} onAdd={(m, size) => add(p, m, size)} />}
        foot={(p) => side(p, kit, at)} />
    </PictureChatContext.Provider>
  )
}

/** 에이전트 대화를 옆에 둔 그림 + 대화: 대화 그대로(앞 글 전체 · 입력란), 입력란에 지금 그림과 찍은 위치가 붙는다 */
export function PictureChat({ pictures, start, chat, onClose, tools }: { pictures: GalleryPicture[]; start: number; chat: string; onClose(): void; tools?(p: GalleryPicture): ReactNode }) {
  const [fill, setFill] = useState<Fill>()
  const View = useContext(ChatViewContext)
  if (!View) throw new Error('PictureChat must be opened inside ChatView')
  const close = () => { syncDraft(chat); onClose() }
  return (
    <PictureTalk pictures={pictures} start={start} onClose={close} tools={tools} onMark={(a) => setFill({ attach: [a], n: Date.now() })}
      side={(p, kit, at) => (
        <div className="pc-chat" data-ui="그림 대화">
          <View id={chat} head={false} at={at} fillIn={fill} onSent={kit.clear} onDeleted={close} onSaved={() => undefined}
            auto={{ kind: 'file', ref: p.path ?? p.src, label: p.alt }} lead={kit.button} />
        </div>
      )} />
  )
}

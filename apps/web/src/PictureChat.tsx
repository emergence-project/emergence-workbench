import { createContext, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { ChatView } from './AgentChats'
import { circled, markAttach, type PicMark, type PicSize } from './pictureMarks'
import { syncDraft, type Fill } from './ChatComposer'
import { PictureGallery, type GalleryPicture } from './PictureGallery'
import { Button } from './parts/Button'
import { t } from './i18n'

/**
 * 그림 + 대화 (12/18 사용자 「시안 그림 + 채팅 도구 자체를 만들고 공통으로」): 왼쪽에 그림(넘기기), 오른쪽에 그 에이전트 대화 그대로(앞 글 전체 · 입력란).
 * 입력란에는 지금 그림이 붙고, 「위치 찍기」로 그림을 누르면 점, 끌면 영역이 ①②로 찍혀 그 위치가 붙임으로 간다.
 * 쓰는 곳은 그림과 대화만 준다: 대화 속 파일 링크(repoPaths.tsx) · 대화 시안(Mockups.tsx). 피드백 창은 다음 PR
 */

type Size = PicSize

/** 창 안의 대화에서 다른 그림 링크를 누르면 창을 겹쳐 열지 않고 그 그림으로 바꾼다 */
export const PictureChatContext = createContext<{ show(pictures: GalleryPicture[], start: number): void } | null>(null)

export function PictureChat({ pictures, start, chat, onClose, tools }: { pictures: GalleryPicture[]; start: number; chat: string; onClose(): void; tools?(p: GalleryPicture): ReactNode }) {
  const [shown, setShown] = useState({ pictures, start, n: 0 })
  const [marks, setMarks] = useState<Record<string, PicMark[]>>({})
  const [marking, setMarking] = useState(false)
  const [fill, setFill] = useState<Fill>()
  const count = useRef(0)
  const add = (p: GalleryPicture, m: Omit<PicMark, 'n'>, size?: Size) => {
    const mark = { ...m, n: ++count.current }
    setMarks((all) => ({ ...all, [p.src]: [...(all[p.src] ?? []), mark] }))
    setFill({ attach: [markAttach(p, mark, size)], n: Date.now() })
  }
  // 보내면 찍은 위치는 그 말과 함께 갔다: 지우고 번호도 처음부터
  const sent = () => { setMarks({}); count.current = 0; setMarking(false) }
  const close = () => { syncDraft(chat); onClose() }
  const at = shown.pictures[shown.start]?.path
  const markTip = marking ? t('위치 찍기 끄기', 'Stop marking') : t('그림을 누르면 점, 끌면 영역을 찍어 붙입니다', 'Click the picture for a point, drag for an area')
  return (
    <PictureChatContext.Provider value={{ show: (ps, s) => setShown((o) => ({ pictures: ps, start: s, n: o.n + 1 })) }}>
      <PictureGallery key={shown.n} pictures={shown.pictures} start={shown.start} onClose={close} tools={tools}
        layer={(p) => <MarkLayer marks={marks[p.src] ?? []} on={marking} onAdd={(m, size) => add(p, m, size)} />}
        foot={(p) => (
          <div className="pc-chat" data-ui="그림 대화">
            <ChatView id={chat} head={false} at={at} fillIn={fill} onSent={sent} onDeleted={close} onSaved={() => undefined}
              auto={{ kind: 'file', ref: p.path ?? p.src, label: p.alt }}
              lead={<Button sm on={marking} type="button" data-ui="위치 찍기" aria-pressed={marking} data-tip={markTip} onClick={() => setMarking(!marking)}>{t('위치 찍기', 'Mark a spot')}</Button>} />
          </div>
        )} />
    </PictureChatContext.Provider>
  )
}

/** 그림 위 층: 찍은 위치를 그리고, 켜져 있으면 누르기(점) · 끌기(영역)를 받는다. 꺼져 있으면 그림(시안 html)을 그대로 누른다 */
function MarkLayer({ marks, on, onAdd }: { marks: PicMark[]; on: boolean; onAdd(m: Omit<PicMark, 'n'>, size?: Size): void }) {
  const [drag, setDrag] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null)
  const frac = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const clamp = (v: number) => Math.min(1, Math.max(0, v))
    return { x: clamp((e.clientX - r.left) / (r.width || 1)), y: clamp((e.clientY - r.top) / (r.height || 1)) }
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return
    const img = e.currentTarget.parentElement?.querySelector('img')
    const size = img?.naturalWidth ? { w: img.naturalWidth, h: img.naturalHeight } : undefined
    const w = Math.abs(drag.x - drag.x0), h = Math.abs(drag.y - drag.y0)
    // 1%보다 작게 끌면 점
    onAdd(w < 0.01 && h < 0.01 ? { x: drag.x0, y: drag.y0, w: 0, h: 0 } : { x: Math.min(drag.x, drag.x0), y: Math.min(drag.y, drag.y0), w, h }, size)
    setDrag(null)
  }
  const box = (m: { x: number; y: number; w: number; h: number }) => ({ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` })
  return (
    <div className={`pc-marks${on ? ' on' : ''}`} data-ui="찍은 위치"
      onPointerDown={on ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); const f = frac(e); setDrag({ x0: f.x, y0: f.y, ...f }) } : undefined}
      onPointerMove={on && drag ? (e) => { const f = frac(e); setDrag((d) => d && { ...d, ...f }) } : undefined}
      onPointerUp={on ? up : undefined}>
      {marks.map((m) => (
        <span key={m.n} className={`pc-mark${m.w || m.h ? ' area' : ''}`} style={box(m)}>
          <b className="pc-mark-n">{circled(m.n)}</b>
        </span>
      ))}
      {drag && <span className="pc-mark area drawing" style={box({ x: Math.min(drag.x, drag.x0), y: Math.min(drag.y, drag.y0), w: Math.abs(drag.x - drag.x0), h: Math.abs(drag.y - drag.y0) })} />}
    </div>
  )
}

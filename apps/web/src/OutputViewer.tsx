// 크게 보기 창 안의 작업물: 가운데 탭(OutputTab.tsx)과 같은 막대 · 본문 · 수정 (12/27 피드백 「크게보기 창에서도 바로 편집」).
// 저장하지 않은 고침은 창(PictureGallery)이 닫거나 넘기기 전에 묻는다
import { useState } from 'react'
import type { OutputRow } from './api'
import { canLook, OutputBody, viewOf, type BodyPick } from './OutputBody'
import { canEditText, editsInPlace, useOutputEdit } from './outputEdit'
import { RemakeButtons, RemakeDialog } from './outputHand'
import { OutputEditButtons, OutputEditor } from './OutputEditor'
import { HeadBar } from './parts/HeadBar'
import type { PillComment } from './parts/PillBar'
import { outputPicture } from './chatOpen'
import { useOutputCommentTo } from './outputComments'
import { PictureGallery } from './PictureGallery'
import { SlideTools, type SlideNow } from './SlideEditor'
import { CommentBox, useViewComments, type ViewComments } from './ViewComments'
import { pillZoom } from './viewZoom'

export function OutputViewer({ rid, o, comment, pick, ask }: { rid: string; o: OutputRow; /** 댓글을 받는 곳이 있을 때만 */ comment?: PillComment; pick?: BodyPick; ask?: ViewComments }) {
  const [zoom, setZoom] = useState(1)
  const [slide, setSlide] = useState<SlideNow | null>(null)
  const [remake, setRemake] = useState(false)
  const e = useOutputEdit(rid, o), view = viewOf(o.ext)
  return <>
    {/* PDF의 막대는 제 도구 줄 안에 있다 */}
    {canLook(o) && view !== 'pdf' && <HeadBar comment={e.on ? undefined : comment} zoom={!e.on || view === 'table' ? pillZoom(zoom, setZoom) : undefined} tools={e.on && editsInPlace(o) ? <SlideTools now={slide} page={o.page === 'mockup'} /> : undefined}>
      {o.beamer && !e.on ? <RemakeButtons onAsk={() => setRemake(true)} /> : canEditText(o) && (o.page !== 'mockup' || e.on) && <OutputEditButtons o={o} e={e} onStart={() => ask?.off()} />}
    </HeadBar>}
    {e.on ? <OutputEditor inGallery rid={rid} o={o} e={e} zoom={zoom} onSlide={setSlide} /> : <OutputBody rid={rid} o={o} zoom={zoom} pick={pick} ask={ask} />}
    {remake && <RemakeDialog rid={rid} o={o} onSource={canEditText(o) ? () => { ask?.off(); e.start() } : undefined} onClose={() => setRemake(false)} />}
  </>
}

/** 대화 밖(정보 칸)에서 연 크게 보기 창: 탭과 같은 「댓글」로 고칠 곳을 골라, 그 작업물을 건넨 대화에 보낸다 (12/28 피드백). 모은 댓글도 탭과 같은 것이다 */
export function OutputGallery({ rid, o, onClose }: { rid: string; o: OutputRow; onClose(): void }) {
  const p = outputPicture(rid, o)
  const c = useViewComments({ keep: p.src, file: { ref: `${o.folder}${o.name}`, name: o.name, v: o.versions.at(-1)?.n }, to: useOutputCommentTo(rid, o), whole: viewOf(o.ext) === 'html' })
  return <>
    <PictureGallery pictures={[p]} start={0} onClose={onClose}
      own={() => <OutputViewer rid={rid} o={o} comment={c.pill} pick={{ on: c.on, now: c.open?.spot, kept: c.kept, place: c.place }} ask={c} />} />
    <CommentBox c={c} />
  </>
}

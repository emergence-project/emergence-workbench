// 작업물 탭 (12/22 사용자 「중앙탭을 보이는 것은 사이드바 및 작업을 같이 하고 싶은 것」): 작업물 하나를 노트처럼 가운데 탭에서 전부 본다.
// 머리줄 하나(이름 · 상태 · 판 · 할 일)와 본문(OutputBody.tsx). 판 · 근거는 오른쪽 정보 칸(OutputInfo.tsx)
import { useEffect, useRef, useState } from 'react'
import { openOutputTab, outputOrder, useOutputs, STATE_LABEL, STATE_TIP, whenLong } from './outputsView'
import { askDelete, openElsewhereLabel, OutputCheck, OutputDeleteDialog, outputBarMenu, OutputsReadFailed, useAskingDelete, useOutputActions } from './outputActions'
import { canLook, OutputBody, stampOf, viewOf } from './OutputBody'
import type { OutputRow } from './api'
import { Icon } from './icons'
import { t } from './i18n'
import { go } from './router'
import { useOutputCommentTo } from './outputComments'
import { askOutputName, canEditText, canRename, editsInPlace, takeWantedEdit, useNaming, useOutputEdit, useWantsEdit } from './outputEdit'
import { RemakeButtons, RemakeDialog, useSlideExports } from './outputHand'
import { MergeGallery } from './MergeGallery'
import { OutputEditButtons, OutputEditor } from './OutputEditor'
import { SlideTools, type SlideNow } from './SlideEditor'
import { studyOfPlace, studyOutputUrl } from '@rw/core'
import { OutputToNote,putInOpenNote } from './OutputToNote'
import { AddToStudyDialog } from './StudyAddTo'
import { CommentBox, useViewComments } from './ViewComments'
import { useOutputLook } from './outputLook'
import { pillZoom } from './viewZoom'
import { Banner } from './parts/Banner'
import { Button, IconButton, TextButton } from './parts/Button'
import { CardTurn } from './parts/Card'
import { Empty, EmptyBox } from './parts/Empty'
import { PaneHead } from './parts/PageHead'
import { HeadBar, HeadBarAt, useHeadBar } from './parts/HeadBar'
import { Tag } from './parts/Tag'
import { useScreenBar } from './phone/screen'
import { usePhone } from './phoneLayout'

/** focused: 지금 칸의 탭. 삭제 확인 창은 지금 칸의 탭만 그린다 (작업물 화면이 옆 칸에 있어도 두 번 뜨지 않게) */
export function OutputTab({ rid, id, focused }: { rid: string; id: string; focused: boolean }) {
  const q = useOutputs(rid), book = studyOfPlace(rid)
  const o =q.data?.outputs.find((x) => x.id === id)
  if (o) return <OutputSheet rid={rid} o={o} focused={focused} />
  return <div className="ws-doc output-tab" data-ui="작업물 탭">
    {q.error ? <OutputsReadFailed center error={q.error} onRetry={() => void q.refetch()} />
      : !q.data ? <Empty center>{t('불러오는 중…', 'Loading…')}</Empty>
        : <EmptyBox center data-ui="없는 작업물"><p>{t('이 작업물이 없습니다. 삭제했거나 이 컴퓨터에 아직 오지 않았습니다.', 'This output does not exist. It was deleted or has not reached this computer yet.')}</p>
          {book ? <TextButton onClick={() => go({ page: 'study', book })}>{t('공부 주제로', 'Go to the study topic')}</TextButton>
            : <TextButton onClick={() => go({ page: 'outputs', rid })}>{t('작업물 화면으로', 'Go to Outputs')}</TextButton>}</EmptyBox>}
  </div>
}

/** 작업물 하나의 탭 (테스트가 바로 그린다). 머리줄에 막대까지 한 줄: 좁으면 시각 → 판 → 이름 차례로 줄고, 그래도 막대가 들어가지 않으면 막대만 둘째 줄로 (parts/HeadBar.tsx). 단추는 줄지 않는다 (styles/output-tab.css) */
export function OutputSheet({ rid, o, focused }: { rid: string; o: OutputRow; focused: boolean }) {
  const a = useOutputActions(rid)
  const asking = useAskingDelete()
  const naming = useNaming(rid, o.id) && canRename(o)
  const head = useHeadBar()
  const n = o.versions.at(-1)?.n ?? 1
  const all = useOutputs(rid).data?.outputs
  const order = all ? outputOrder(rid, all, o.id) : [], at = order.indexOf(o.id)
  const to = (d: number) => order[(at + d + order.length) % order.length]
  const step = at >= 0 && order.length > 1 ? (d: number) => { const id = to(d); if (id) openOutputTab(rid, id) } : undefined
  const phone = usePhone()
  // 폰은 이름이 머리줄에 있다: 상태와 몇째인지만 옅은 한 줄로, 할 일은 모두 ⋯에 (2027-01-02 사용자 승인 시안 phone-first-top)
  return <div className="ws-doc output-tab" data-ui="작업물 탭" data-ui-item={o.name}>
    {phone && !naming ? <p className="ph-state" data-ui="작업물 상태 줄">{o.state === 'waiting' && <CardTurn tip={t('기다림: 아직 보지 않음', 'Waiting: not looked at yet')} />}{[STATE_LABEL[o.state](), step && `${at + 1}/${order.length}`].filter(Boolean).join(' · ')}</p> : <PaneHead ui="작업물 탭 머리줄" className={head.className}>
      {o.state === 'waiting' && <CardTurn tip={t('기다림: 아직 보지 않음', 'Waiting: not looked at yet')} />}
      {naming ? <OutputNameInput name={o.name} onDone={(name) => { askOutputName(rid, null); if (name && name !== o.name) void a.rename(o, name) }} /> : <b className="output-name" data-fit="name" title={o.name}>{o.name}</b>}
      {/* 거꾸로 놓은 줄이라 좁으면 상태 태그가 먼저 가려진다: 기다림은 앞의 점도 알린다 */}
      <span className="output-tags">
        {viewOf(o.ext) === 'html' && !o.missing && <Tag line title={t('가둔 틀에서 그립니다. 바깥 주소의 그림 · 글꼴 · 자료는 불러오지 않고, 앱의 자료도 읽지 못합니다', 'Drawn in a closed frame: pictures, fonts and data from outside are not loaded, and the page cannot read the app')}>{t('바깥 연결 막음', 'Outside blocked')}</Tag>}
        <Tag title={STATE_TIP[o.state]()}>{STATE_LABEL[o.state]()}</Tag>
      </span>
      <span className="output-when" data-fit="drop" title={`${t(`판 ${n}`, `v${n}`)} · ${whenLong(o.updated)}`}><span>{t(`판 ${n}`, `v${n}`)}</span><span>&nbsp;· {whenLong(o.updated)}</span></span>
      <span className="sp" />
      {head.slot()}
      {step && <>
        <span className="muted output-at">{at + 1}/{order.length}</span>
        <IconButton data-tip={t('이전 작업물 (←)', 'Previous output (←)')} aria-label={t('이전 작업물', 'Previous output')} onClick={() => step(-1)}>{Icon.back}</IconButton>
        <IconButton data-tip={t('다음 작업물 (→)', 'Next output (→)')} aria-label={t('다음 작업물', 'Next output')} onClick={() => step(1)}>{Icon.forward}</IconButton>
      </>}
      <OutputCheck rid={rid} o={o} />
      <IconButton sm className="tip-end" data-ui="작업물 열기" disabled={!!o.missing} data-tip={openElsewhereLabel()} aria-label={openElsewhereLabel()} onClick={() => void a.open(o)}>{Icon.external}</IconButton>
    </PaneHead>}
    <HeadBarAt value={phone ? null : head.at}><OutputView key={o.id} rid={rid} o={o} focused={focused} step={step} /></HeadBarAt>
    {focused && asking?.includes(o.id) && <OutputDeleteDialog list={[o]} onDone={() => askDelete(null)} onDelete={a.remove} />}
  </div>
}

/** 이름 칸 (12/28 시안 A): 새 슬라이드는 이 칸이 골라진 채 열린다. 확장자는 적지 않고 그대로 붙는다. Enter나 다른 곳을 누르면 정하고, Esc면 그대로 둔다 */
function OutputNameInput({ name, onDone }: { name: string; onDone(name: string | null): void }) {
  const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = name.slice(base.length)
  const [value, setValue] = useState(base)
  const input = useRef<HTMLInputElement>(null), done = useRef(false)
  const end = (v: string | null) => { if (done.current) return; done.current = true; onDone(v?.trim() ? `${v.trim()}${ext}` : null) }
  useEffect(() => { input.current?.focus(); input.current?.select() }, [])
  return <input ref={input} className="output-name-input" data-fit="name" data-ui="작업물 이름" aria-label={t('작업물 이름', 'Output name')} maxLength={100} value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => end(value)}
    onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); end(value) } else if (e.key === 'Escape') { e.preventDefault(); end(null) } }} />
}

/** 키보드 ← →로 앞뒤 작업물. 글을 쓰는 중 · 메뉴와 탭 줄 안 · 창이 떠 있을 때는 그쪽의 키다 */
function useStepKeys(step: ((d: number) => void) | undefined) {
  const now = useRef(step)
  now.current = step
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
      if (!d || !now.current || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], [role="tablist"], [role="separator"]')) return
      if (document.querySelector('.overlay')) return
      e.preventDefault()
      now.current(d)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
}

/** 막대와 본문 (명세 122). PDF의 막대는 제 도구 줄 안에 있다 (PdfView.tsx) */
function OutputView({ rid, o, focused, step }: { rid: string; o: OutputRow; focused: boolean; step?(d: number): void }) {
  const [zoom, setZoom] = useState(1)
  const [seen, setSeen] = useState<number>()
  const [toNote, setToNote] = useState(false), [toStudy, setToStudy] = useState(false)
  const [slide, setSlide] = useState<SlideNow | null>(null)
  const [remake, setRemake] = useState(false)
  const a = useOutputActions(rid)
  const e = useOutputEdit(rid, o)
  useStepKeys(focused && !e.on ? step : undefined)
  const last = o.versions.at(-1)?.n
  const v = seen === last ? undefined : seen
  const c = useViewComments({ keep: `output:${rid}/${o.id}`, file: { ref: `${o.folder}${o.name}`, name: o.name, v: v ?? last }, to: useOutputCommentTo(rid, o), whole: viewOf(o.ext) === 'html' })
  const view = viewOf(o.ext), look = canLook(o)
  const l = useOutputLook(rid, o, { v, on: look && !e.on, focused })
  const exports = useSlideExports(rid, o, v, stampOf(o), e.stop)
  const more = outputBarMenu(o, a, { v, top: l.items, exports, ...(o.page === 'mockup' && canEditText(o) && !v && !e.on && { onEdit: () => { c.off(); e.start() } }), onRename: () => askOutputName(rid, o.id), onVersion: (x) => void e.stop().then((ok) => { if (ok) { c.off(); setSeen(x) } }), ...(!studyOfPlace(rid) && { onNote: () => { if (!putInOpenNote(rid, o)) setToNote(true) } }), onStudy: () => setToStudy(true) })
  const phone = usePhone(), zooms = look ? pillZoom(zoom, setZoom) : undefined
  // 폰은 고치는 동안에만 막대를 둔다 (보기 · 저장과 글 도구). 읽는 동안의 일은 머리줄의 ⋯ 하나에
  const bar = (view !== 'pdf' || o.missing) && (!phone || e.on)
  const write = phone && !v && !e.on && (o.beamer || (canEditText(o) && o.page !== 'mockup'))
  useScreenBar(phone ? { items: [
    write && { label: t('수정', 'Edit'), ui: '작업물 편집', lead: Icon.pencil, onClick: () => { if (o.beamer) setRemake(true); else { c.off(); e.start() } } },
    bar || !look || view === 'pdf' ? null : { label: c.pill.count ? t(`댓글 ${c.pill.count}`, `Ask ${c.pill.count}`) : t('댓글', 'Ask'), ui: '댓글', lead: Icon.comment, checked: c.on, desc: c.pill.tip, onClick: () => c.pill.onToggle(document.querySelector('.ph-bar') ?? document.body) },
    ...(bar || !zooms || view === 'pdf' ? [] : [
      { label: t('확대', 'Zoom in'), ui: '확대', lead: Icon.plus, disabled: !zooms.canIn, onClick: () => zooms.onStep(1) },
      { label: t('축소', 'Zoom out'), ui: '축소', lead: Icon.minus, disabled: !zooms.canOut, onClick: () => zooms.onStep(-1) },
    ]),
    step && !e.on && { label: t('이전 작업물', 'Previous output'), lead: Icon.back, onClick: () => step(-1) },
    step && !e.on && { label: t('다음 작업물', 'Next output'), lead: Icon.forward, onClick: () => step(1) },
    ...more,
  ] } : null)
  // 정보 칸의 「수정」: 앞 판을 보고 있었으면 지금 판으로 돌아와 고친다
  const wants = useWantsEdit(rid, o.id)
  useEffect(() => {
    if (!wants || !focused || !takeWantedEdit(rid, o.id)) return
    if (o.beamer) { setRemake(true); return }
    if (!canEditText(o)) return
    c.off(); setSeen(undefined); e.start()
  }, [wants, focused]) // eslint-disable-line react-hooks/exhaustive-deps -- 부탁이 온 때만
  return <>
    {bar && <HeadBar comment={look && !e.on ? c.pill : undefined} more={phone ? undefined : more} moreTip={t('노트에 넣기 · 판 · 보관 · 삭제', 'Add to a note, versions, archive, delete')}
      zoom={look && (!e.on || view === 'table') ? pillZoom(zoom, setZoom) : undefined}
      tools={e.on && editsInPlace(o) ? <SlideTools now={slide} page={o.page === 'mockup'} /> : undefined}>
      {!v && (o.beamer && !e.on ? <RemakeButtons onAsk={() => setRemake(true)} /> : canEditText(o) && (o.page !== 'mockup' || e.on) && <OutputEditButtons o={o} e={e} onStart={c.off} />)}
    </HeadBar>}
    {v !== undefined && <Banner data-ui="작업물 앞 판 알림"><span>{t(`앞 판(판 ${v})을 보고 있습니다`, `You are looking at an earlier version (v${v})`)}</span><Button sm onClick={() => { c.off(); setSeen(undefined) }}>{t('지금 판으로', 'Go to the current version')}</Button></Banner>}
    <section className="pane" data-ui="본문" ref={l.pane}>{l.bar}{e.on ? <OutputEditor merger={MergeGallery} rid={rid} o={o} e={e} zoom={zoom} onSlide={setSlide} />
      : <OutputBody rid={rid} o={o} v={v} zoom={zoom} pick={{ on: c.on, now: c.open?.spot, kept: v ? [] : c.kept, place: c.place }} look={l.look} ask={c} more={phone ? undefined : more} />}</section>
    <CommentBox c={c} />
    {remake && <RemakeDialog rid={rid} o={o} onSource={canEditText(o) ? () => { c.off(); e.start() } : undefined} onClose={() => setRemake(false)} />}
    {toNote && <OutputToNote rid={rid} o={o} onClose={() => setToNote(false)} />}
    {toStudy && <AddToStudyDialog name={o.name} url={studyOutputUrl(rid, o.id)} onClose={() => setToStudy(false)} />}
  </>
}

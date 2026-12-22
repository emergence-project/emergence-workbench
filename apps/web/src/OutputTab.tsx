// 작업물 탭 (12/22 사용자 「중앙탭을 보이는 것은 사이드바 및 작업을 같이 하고 싶은 것」): 작업물 하나를 노트처럼 가운데 탭에서 전부 본다.
// 머리줄 하나(이름 · 상태 · 판 · 할 일)와 본문(OutputBody.tsx). 판 · 근거는 오른쪽 정보 칸(OutputInfo.tsx)
import { useState } from 'react'
import { useOutputs, STATE_LABEL, STATE_TIP, whenLong } from './outputsView'
import { askDelete, OutputDeleteDialog, outputBarMenu, useAskingDelete, useOutputActions } from './outputActions'
import { OutputBody, READ_MAX, viewOf } from './OutputBody'
import type { OutputRow } from './api'
import { Icon } from './icons'
import { t } from './i18n'
import { go } from './router'
import { canEditText } from './OutputTextEdit'
import { useOutputCommentTo } from './outputComments'
import { useOutputEdit } from './outputEdit'
import { OutputEditor } from './OutputEditor'
import { OutputToNote, putInOpenNote } from './OutputToNote'
import { CommentBox, useViewComments } from './ViewComments'
import { useOutputLook } from './outputLook'
import { stepZoom, ZOOM_MAX, ZOOM_MIN } from './viewZoom'
import { Banner } from './parts/Banner'
import { Button, IconButton, TextButton } from './parts/Button'
import { CardTurn } from './parts/Card'
import { Empty, EmptyBox } from './parts/Empty'
import { PaneHead } from './parts/PageHead'
import { PillBar, PillButton } from './parts/PillBar'
import { Tag } from './parts/Tag'

/** focused: 지금 칸의 탭. 삭제 확인 창은 지금 칸의 탭만 그린다 (작업물 화면이 옆 칸에 있어도 두 번 뜨지 않게) */
export function OutputTab({ rid, id, focused }: { rid: string; id: string; focused: boolean }) {
  const q = useOutputs(rid)
  const o = q.data?.outputs.find((x) => x.id === id)
  if (o) return <OutputSheet rid={rid} o={o} focused={focused} />
  return <div className="ws-doc output-tab" data-ui="작업물 탭">
    {q.error ? <Empty center>{t('작업물을 읽지 못했습니다.', 'Could not read the outputs.')} {q.error.message}</Empty>
      : !q.data ? <Empty center>{t('불러오는 중…', 'Loading…')}</Empty>
        : <EmptyBox center data-ui="없는 작업물"><p>{t('이 작업물이 없습니다. 삭제했거나 이 컴퓨터에 아직 오지 않았습니다.', 'This output does not exist. It was deleted or has not reached this computer yet.')}</p>
          <TextButton onClick={() => go({ page: 'outputs', rid })}>{t('작업물 화면으로', 'Go to Outputs')}</TextButton></EmptyBox>}
  </div>
}

/** 작업물 하나의 탭 (테스트가 바로 그린다). 머리줄은 늘 한 줄: 좁으면 시각 → 판 → 이름 → 상태 태그 차례로 줄고, 단추는 줄지 않는다 (styles/output-tab.css) */
export function OutputSheet({ rid, o, focused }: { rid: string; o: OutputRow; focused: boolean }) {
  const a = useOutputActions(rid)
  const asking = useAskingDelete()
  const n = o.versions.at(-1)?.n ?? 1
  return <div className="ws-doc output-tab" data-ui="작업물 탭" data-ui-item={o.name}>
    <PaneHead ui="작업물 탭 머리줄">
      {o.state === 'waiting' && <CardTurn tip={t('기다림: 아직 보지 않음', 'Waiting: not looked at yet')} />}
      <b className="output-name" title={o.name}>{o.name}</b>
      {/* 거꾸로 놓은 줄이라 좁으면 상태 태그가 먼저 가려진다: 기다림은 앞의 점도 알린다 */}
      <span className="output-tags">
        {viewOf(o.ext) === 'html' && !o.missing && <Tag line title={t('가둔 틀에서 그립니다. 바깥 주소의 그림 · 글꼴 · 자료는 불러오지 않고, 앱의 자료도 읽지 못합니다', 'Drawn in a closed frame: pictures, fonts and data from outside are not loaded, and the page cannot read the app')}>{t('바깥 연결 막음', 'Outside blocked')}</Tag>}
        <Tag title={STATE_TIP[o.state]()}>{STATE_LABEL[o.state]()}</Tag>
      </span>
      <span className="output-when" title={`${t(`판 ${n}`, `v${n}`)} · ${whenLong(o.updated)}`}><span>{t(`판 ${n}`, `v${n}`)}</span><span>&nbsp;· {whenLong(o.updated)}</span></span>
      <span className="sp" />
      {o.state === 'waiting' && <Button sm data-ui="작업물 확인함" onClick={() => void a.check([o])}>{t('확인함으로', 'Mark checked')}</Button>}
      <IconButton sm className="tip-end" data-ui="작업물 열기" disabled={!!o.missing} data-tip={t('기본 앱으로 열기', 'Open in the default app')} aria-label={t('기본 앱으로 열기', 'Open in the default app')} onClick={() => void a.open(o)}>{Icon.external}</IconButton>
    </PaneHead>
    <OutputView key={o.id} rid={rid} o={o} focused={focused} />
    {focused && asking?.includes(o.id) && <OutputDeleteDialog list={[o]} onDone={() => askDelete(null)} onDelete={a.remove} />}
  </div>
}

/** 고르거나 키울 것이 있는지: 그리지 못하는 형식 · 너무 큰 파일 · 없는 파일의 막대에는 ⋯만 있다 */
export function canLook(o: OutputRow): boolean {
  const view = viewOf(o.ext)
  return !o.missing && view !== 'none' && (view === 'image' || view === 'pdf' || o.size <= READ_MAX)
}

/** 막대와 본문 (명세 122). PDF의 막대는 제 도구 줄 안에 있다 (PdfView.tsx) */
function OutputView({ rid, o, focused }: { rid: string; o: OutputRow; focused: boolean }) {
  const [zoom, setZoom] = useState(1)
  const [seen, setSeen] = useState<number>()
  const [toNote, setToNote] = useState(false)
  const a = useOutputActions(rid)
  const e = useOutputEdit(rid, o)
  const last = o.versions.at(-1)?.n
  const v = seen === last ? undefined : seen
  const c = useViewComments({ keep: `output:${rid}/${o.id}`, file: { ref: `${o.folder}${o.name}`, name: o.name, v: v ?? last }, to: useOutputCommentTo(rid, o), whole: viewOf(o.ext) === 'html' })
  const view = viewOf(o.ext), look = canLook(o)
  const l = useOutputLook(rid, o, { v, on: look && !e.on, focused })
  const more = outputBarMenu(o, a, { v, top: l.items, onVersion: (x) => void e.stop().then((ok) => { if (ok) { c.off(); setSeen(x) } }), onNote: () => { if (!putInOpenNote(rid, o)) setToNote(true) } })
  const bar = view !== 'pdf' || o.missing
  return <>
    {bar && <PillBar comment={look && !e.on ? c.pill : undefined} more={more} moreTip={t('노트에 넣기 · 판 · 보관 · 삭제', 'Add to a note, versions, archive, delete')}
      zoom={look && (!e.on || view === 'table') ? { label: `${Math.round(zoom * 100)}%`, canOut: zoom > ZOOM_MIN, canIn: zoom < ZOOM_MAX, onStep: (d) => setZoom(stepZoom(zoom, d)), onFit: () => setZoom(1) } : undefined}>
      {canEditText(o) && !v && <>
        <PillButton ui="작업물 보기" on={!e.on} tip={t('보기만 합니다. 손으로 고쳐지지 않습니다', 'Look only: nothing changes by hand')} onClick={() => void e.stop()}>{t('보기', 'View')}</PillButton>
        <PillButton ui="작업물 편집" on={e.on} tip={t('내용을 고칩니다. 저장하면 「나」의 새 버전이 됩니다', 'Change the content. Saving makes a new version by you')} disabled={e.busy && !e.on} onClick={() => { c.off(); e.start() }}>{t('편집', 'Edit')}</PillButton>
        {e.on && <PillButton ui="작업물 저장" strong tip={t('「나」의 새 버전으로 저장 (⌘S)', 'Save as a new version by you (⌘S)')} disabled={!e.dirty || e.busy || e.stale} onClick={() => void e.save()}>{e.busy ? t('저장 중…', 'Saving…') : t('저장', 'Save')}</PillButton>}
      </>}
    </PillBar>}
    {v !== undefined && <Banner data-ui="작업물 앞 판 알림"><span>{t(`앞 판(판 ${v})을 보고 있습니다`, `You are looking at an earlier version (v${v})`)}</span><Button sm onClick={() => { c.off(); setSeen(undefined) }}>{t('지금 판으로', 'Go to the current version')}</Button></Banner>}
    <section className="pane" data-ui="본문" ref={l.pane}>{l.bar}{e.on ? <OutputEditor rid={rid} o={o} e={e} zoom={zoom} />
      : <OutputBody rid={rid} o={o} v={v} zoom={zoom} pick={{ on: c.on, now: c.open?.spot, kept: v ? [] : c.kept, place: c.place }} look={l.look} ask={c} more={more} />}</section>
    <CommentBox c={c} />
    {toNote && <OutputToNote rid={rid} o={o} onClose={() => setToNote(false)} />}
  </>
}

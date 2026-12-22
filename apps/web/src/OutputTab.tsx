// 작업물 탭 (12/22 사용자 「중앙탭을 보이는 것은 사이드바 및 작업을 같이 하고 싶은 것」): 작업물 하나를 노트처럼 가운데 탭에서 전부 본다.
// 머리줄 하나(이름 · 상태 · 판 · 할 일)와 본문(OutputBody.tsx). 판 · 근거는 오른쪽 정보 칸(OutputInfo.tsx)
import { useState } from 'react'
import { useOutputs, STATE_LABEL, STATE_TIP, whenLong } from './outputsView'
import { askDelete, OutputDeleteDialog, outputMenu, useAskingDelete, useOutputActions } from './outputActions'
import { OutputBody, READ_MAX, viewOf } from './OutputBody'
import type { OutputRow } from './api'
import { Icon } from './icons'
import { t } from './i18n'
import { go } from './router'
import { useOutputCommentTo } from './outputComments'
import { CommentBox, useViewComments } from './ViewComments'
import { stepZoom, ZOOM_MAX, ZOOM_MIN } from './viewZoom'
import { Button, IconButton, TextButton } from './parts/Button'
import { CardTurn } from './parts/Card'
import { Empty, EmptyBox } from './parts/Empty'
import { MoreMenu } from './parts/MoreMenu'
import { PaneHead } from './parts/PageHead'
import { PillBar } from './parts/PillBar'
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
      <MoreMenu small items={outputMenu(o, a)} ui="작업물 메뉴" tip={t('보관 · 삭제 · 폴더에서 보기', 'Archive, delete, show in folder')} />
    </PaneHead>
    <OutputView key={o.id} rid={rid} o={o} />
    {focused && asking?.includes(o.id) && <OutputDeleteDialog list={[o]} onDone={() => askDelete(null)} onDelete={a.remove} />}
  </div>
}

/** 막대를 따로 둘지: PDF의 막대는 제 도구 줄 안에 있고(PdfView.tsx), 그리지 못하는 형식과 없는 파일에는 고르거나 키울 것이 없다 */
export function hasBar(o: OutputRow): boolean {
  const view = viewOf(o.ext)
  return !o.missing && view !== 'none' && view !== 'pdf' && (view === 'image' || o.size <= READ_MAX)
}

/** 막대와 본문 (명세 122) */
function OutputView({ rid, o }: { rid: string; o: OutputRow }) {
  const [zoom, setZoom] = useState(1)
  const c = useViewComments({ keep: `output:${rid}/${o.id}`, file: { ref: `${o.folder}${o.name}`, name: o.name, v: o.versions.at(-1)?.n }, to: useOutputCommentTo(rid, o), whole: viewOf(o.ext) === 'html' })
  return <>
    {hasBar(o) && <PillBar comment={c.pill} zoom={{ label: `${Math.round(zoom * 100)}%`, canOut: zoom > ZOOM_MIN, canIn: zoom < ZOOM_MAX, onStep: (d) => setZoom(stepZoom(zoom, d)), onFit: () => setZoom(1) }} />}
    <section className="pane" data-ui="본문"><OutputBody rid={rid} o={o} zoom={zoom} pick={{ on: c.on, now: c.open?.spot, kept: c.kept, place: c.place }} ask={c} /></section>
    <CommentBox c={c} />
  </>
}

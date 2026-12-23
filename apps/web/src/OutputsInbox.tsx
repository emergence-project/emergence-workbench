// 에이전트 › 작업물 (12/8, 12/2 시안 F 안 A 「목록의 자리: 중앙 바로 아래」): 대화 목록의 「작업물」 줄과 그 받은편지함 화면.
// 모든 프로젝트에서 기다림인 작업물만 모으고(서버 GET /api/outputs/inbox), 관리(판 · 근거 · 보관 · 정리)는 그 프로젝트의 자료 › 작업물에서 한다.
// 받은편지함은 프로젝트 → 건넨 대화 두 단계로 묶는다 (12/20 시안 A2)
// 카드는 프로젝트 작업물 화면과 같은 OutputCard, 고른 것은 오른쪽 정보 칸(OutputInfo)에
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { outputsInboxApi, type OutputInbox, type OutputRow } from './api'
import { InfoOrAgent } from './AgentSide'
import { OutputCard } from './OutputsPage'
import { OutputInfo } from './OutputInfo'
import { askDelete, OutputDeleteDialog, outputMenu, useAskingDelete, useOutputActions } from './outputActions'
import { bytes, openOutputTab, pickOutput, useOutputs, usePickedAny, whenShort } from './outputsView'
import { store } from './store'
import { openRight } from './noteScreen'
import { qk } from './queries'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { go } from './router'
import { CardGrid } from './parts/CardGrid'
import { Empty, EmptyBox } from './parts/Empty'
import { Button, TextButton } from './parts/Button'

/** 에이전트 화면의 받은편지함 주소: #/agent/outputs (중앙 'central'처럼 대화 id 자리에 둔다) */
export const OUTPUTS_PAGE = 'outputs'

export function useOutputInbox() {
  return useQuery({ queryKey: qk.outputsInbox, queryFn: () => outputsInboxApi.list() })
}

/** 대화 목록 「중앙」 바로 아래 줄: 이름 오른쪽에 주황 「기다림 n」(0이면 숨김), 아래 줄은 늘 설명글 (중앙 줄과 같은 모양) */
export function OutputsLine({ on }: { on: boolean }) {
  const n = useOutputInbox().data?.waiting.length ?? 0
  return (
    <button className={`nav ac-line ac-central ac-outputs-line${on ? ' on' : ''}`} data-ui="작업물 받은편지함 줄" aria-current={on ? 'page' : undefined} onClick={() => go({ page: 'agent', id: OUTPUTS_PAGE })}>
      <span className="ac-line-top">
        <span className="ac-line-mark ac-outputs-mark" aria-hidden>{Icon.outputs}</span><span className="label">{t('작업물', 'Outputs')}</span>
        {n > 0 && <span className="ac-central-need" data-ui="작업물 기다림 수" title={t(`모든 프로젝트에서 아직 보지 않은 작업물 ${n}개`, `${plural(n, 'output')} not looked at yet across all projects`)}>{t(`기다림 ${n}`, `Waiting ${n}`)}</span>}
      </span>
      <span className="ac-line-meta">{t('대화가 건넨 파일 · 관리는 프로젝트마다', 'Files handed over by conversations, managed per project')}</span>
    </button>
  )
}

/** 받은편지함의 대화 묶음: 지금 판을 건넨 대화 하나가 건넨 기다림 작업물 (최근 판부터) */
export type InboxChat = { key: string; by: string; title: string; chat: string | null; outputs: OutputRow[] }
/** 받은편지함의 프로젝트 묶음: 곳의 수 · 크기와 그 안의 대화 묶음 */
export type InboxPlace = OutputInbox['places'][number] & { chats: InboxChat[] }

/**
 * 받은편지함을 프로젝트 → 대화로 묶는다 (12/20 시안 A2). 기다림이 있는 곳이 먼저(가장 최근 판의 곳부터), 대화도 최근 판부터.
 * 대화는 지금 판을 건넨 이(판의 by)로 가른다: 다시 건네 기다림이 된 판의 대화가 그 작업물을 맡는다
 */
export function groupInbox(inbox: OutputInbox): InboxPlace[] {
  const byRid = new Map<string, Map<string, InboxChat>>()
  for (const w of inbox.waiting) {
    const v = w.output.versions.at(-1)
    const by = v?.by ?? w.output.chat ?? ''
    let chats = byRid.get(w.rid)
    if (!chats) byRid.set(w.rid, (chats = new Map()))
    let g = chats.get(by)
    if (!g) {
      // 대화가 건넨 판에만 대화 이름(title)이 적힌다: 그때 by가 대화 id라 「대화 열기」로 간다
      const title = v?.title ?? (by === 'me' ? t('나', 'Me') : by || t('이름 없는 대화', 'Untitled conversation'))
      chats.set(by, (g = { key: `${w.rid}/${by}`, by, title, chat: v?.title && by ? by : null, outputs: [] }))
    }
    g.outputs.push(w.output)
  }
  const order = [...byRid.keys()]
  const rank = (rid: string) => { const i = order.indexOf(rid); return i < 0 ? order.length : i }
  return inbox.places.map((p) => ({ ...p, chats: [...(byRid.get(p.rid)?.values() ?? [])] }))
    .map((p, i) => ({ p, i })).sort((a, b) => rank(a.p.rid) - rank(b.p.rid) || a.i - b.i).map((x) => x.p)
}

/** 접고 편 것 (이 브라우저에 기억). 처음은 맨 위 프로젝트와 그 안 맨 위 대화만 편다 */
const FOLD_KEY = 'rw-outputs-inbox-open'
const foldParse = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, boolean] => typeof e[1] === 'boolean')) : undefined)
function useFolds(first: { place?: string; chat?: string }) {
  const [open, setOpen] = useState<Record<string, boolean>>(() => store.get(FOLD_KEY, {}, foldParse))
  useEffect(() => store.set(FOLD_KEY, open), [open])
  const isOpen = (key: string) => open[key] ?? (key === first.place || key === first.chat)
  return { isOpen, toggle: (key: string) => setOpen((o) => ({ ...o, [key]: !isOpen(key) })) }
}
/** 대화 묶음이 처음 보이는 카드 수: 넘치면 「n개 더 보기」 */
const CHAT_CARDS = 4

/** 받은편지함 화면: 머리 「작업물 기다림 n」 · 한 줄 설명 · 프로젝트 묶음(머리에 수 · 크기 · 자료 › 작업물) 안에 대화 묶음 */
export function OutputsInbox({ rightOpen, onSaved }: { rightOpen: boolean; onSaved(m: string): void }) {
  const q = useOutputInbox()
  const picked = usePickedAny()
  // 이 화면을 떠나면 고름을 푼다 (프로젝트 작업물 화면과 같게)
  useEffect(() => () => { pickOutput('', null); askDelete(null) }, [])
  const titleOf = (rid: string) => q.data?.places.find((p) => p.rid === rid)?.title ?? rid
  const n = q.data?.waiting.length ?? 0
  const places = useMemo(() => (q.data ? groupInbox(q.data) : []), [q.data])
  const top = places[0]
  const folds = useFolds({ place: top?.chats.length ? `p:${top.rid}` : undefined, chat: top?.chats[0] && `c:${top.chats[0].key}` })
  return (
    <main className={`stage full ob${rightOpen ? ' with-side' : ''}`} data-ui="작업물 받은편지함">
      <section className="pane">
        <div className="outputs-page">
          <div className="outputs-head" data-ui="작업물 머리줄">
            <h2>{t('작업물', 'Outputs')}</h2>
            {n > 0 && <b className="ob-turn">{t(`기다림 ${n}`, `Waiting ${n}`)}</b>}
          </div>
          <p className="ob-desc">{t('모든 프로젝트에서 확인을 기다리는 작업물입니다. 판 · 근거 · 보관과 정리는 그 프로젝트의 자료 › 작업물에서 합니다.', 'Outputs waiting for you in every project. Versions, evidence, archiving and tidying are in each project\'s Materials › Outputs.')}</p>
          {q.error ? <Empty>{t('작업물을 읽지 못했습니다.', 'Could not read the outputs.')} {q.error.message}</Empty>
            : !q.data ? <Empty>{t('불러오는 중…', 'Loading…')}</Empty>
              : <>
                {!n && <EmptyBox className="outputs-empty"><p>{t('기다리는 작업물이 없습니다.', 'No outputs are waiting.')}</p></EmptyBox>}
                {places.map((p) => <PlaceGroup key={p.rid} p={p} folds={folds} picked={picked} />)}
              </>}
        </div>
      </section>
      {rightOpen && <InfoOrAgent ui="작업물 정보 사이드바" onSaved={onSaved}>
        <div className="rs-scroll">{picked ? <OutputInfo key={`${picked.rid}/${picked.id}`} rid={picked.rid} place={titleOf(picked.rid)} />
          : <EmptyBox className="out-info" data-ui="작업물 정보"><p className="muted">{t('작업물을 고르면 판과 근거 사용처가 여기 보입니다.', 'Pick an output to see its versions and where it is used.')}</p></EmptyBox>}</div>
      </InfoOrAgent>}
      {picked && <InboxDialogs rid={picked.rid} />}
    </main>
  )
}

type Folds = ReturnType<typeof useFolds>
type Picked = ReturnType<typeof usePickedAny>

/** 프로젝트 묶음: 머리(이름 · 기다림 · 대화 수 · 전체 개수 · 크기 · 자료 › 작업물) 아래 대화 묶음. 기다림이 없으면 머리 한 줄만 */
function PlaceGroup({ p, folds, picked }: { p: InboxPlace; folds: Folds; picked: Picked }) {
  const key = `p:${p.rid}`
  const open = p.chats.length > 0 && folds.isOpen(key)
  const a = useOutputActions(p.rid)
  return (
    <section className="ob-proj" data-ui="작업물 프로젝트 묶음" data-ui-item={p.title}>
      <div className="ob-proj-head">
        <button className="outputs-fold-head ob-proj-toggle" aria-expanded={open} disabled={!p.chats.length} onClick={() => folds.toggle(key)}>
          <span className="tree-chev" aria-hidden><span>›</span></span><span className="ob-proj-name" title={p.title}>{p.title}</span>
        </button>
        {p.waiting > 0 ? <span className="ob-turn">{t(`기다림 ${p.waiting}`, `Waiting ${p.waiting}`)}</span> : <span className="ob-place-sum">{t('기다림 없음', 'Nothing waiting')}</span>}
        <span className="ob-place-sum">{p.chats.length > 0 && <>{t(`대화 ${p.chats.length}`, plural(p.chats.length, 'conversation'))} · </>}{t(`전체 ${p.count}개`, `${p.count} in all`)} · {bytes(p.size)}</span>
        <span className="ob-sp" />
        <TextButton sm data-ui="작업물 곳으로" onClick={() => go({ page: 'outputs', rid: p.rid })}>{t('자료 › 작업물 ›', 'Materials › Outputs ›')}</TextButton>
      </div>
      {open && <div className="ob-proj-body">{p.chats.map((c) => <ChatGroup key={c.key} rid={p.rid} place={p.title} c={c} folds={folds} picked={picked} onCheckAll={() => void a.checkAll(c.outputs)} />)}</div>}
    </section>
  )
}

/** 대화 묶음: 머리(대화 이름 · 개수 · 최근 판 시각 · 대화 열기 · 모두 확인함) 아래 카드 4개, 넘치면 「n개 더 보기」 */
function ChatGroup({ rid, place, c, folds, picked, onCheckAll }: { rid: string; place: string; c: InboxChat; folds: Folds; picked: Picked; onCheckAll(): void }) {
  const key = `c:${c.key}`
  const open = folds.isOpen(key)
  const [all, setAll] = useState(false)
  const shown = all ? c.outputs : c.outputs.slice(0, CHAT_CARDS)
  const last = c.outputs[0]?.updated
  return (
    <div className="ob-chat" data-ui="작업물 대화 묶음" data-ui-item={c.title}>
      <div className="ob-chat-head">
        <button className="outputs-fold-head ob-chat-toggle" aria-expanded={open} onClick={() => folds.toggle(key)}>
          <span className="tree-chev" aria-hidden><span>›</span></span><span className="ob-chat-name" title={c.title}>{c.title}</span>
          <span className="c">{t(`${c.outputs.length}개`, `${c.outputs.length}`)}{last && <> · {whenShort(last)}</>}</span>
        </button>
        <span className="ob-sp" />
        {c.chat && <TextButton sm data-ui="작업물 대화 열기" onClick={() => go({ page: 'agent', id: c.chat! })}>{t('대화 열기 ›', 'Open conversation ›')}</TextButton>}
        <Button sm data-ui="작업물 대화 모두 확인함" onClick={onCheckAll}>{t('모두 확인함', 'Mark all checked')}</Button>
      </div>
      {open && <>
        <CardGrid min="150px" className="outputs-grid">{shown.map((o) => <InboxCard key={o.id} rid={rid} o={o} place={place} on={picked?.rid === rid && picked.id === o.id} />)}</CardGrid>
        {c.outputs.length > shown.length && <TextButton sm className="ob-more" data-ui="작업물 더 보기" onClick={() => setAll(true)}>{t(`${c.outputs.length - shown.length}개 더 보기`, `Show ${c.outputs.length - shown.length} more`)}</TextButton>}
      </>}
    </div>
  )
}

/** 받은편지함의 카드: 그 프로젝트의 행동(⋯)을 쓰고, 메뉴를 누르면 먼저 그 카드를 고른다(삭제 창이 고른 프로젝트에서 열린다) */
function InboxCard({ rid, o, place, on }: { rid: string; o: OutputRow; place: string; on: boolean }) {
  const a = useOutputActions(rid)
  const menu = outputMenu(o, a, () => openOutputTab(rid, o.id)).map((it) => ({ ...it, onClick: () => { pickOutput(rid, o.id); it.onClick() } }))
  return <OutputCard rid={rid} o={o} on={on} menu={menu} place={place} onPick={() => { pickOutput(rid, o.id); openRight('info') }} onOpen={() => openOutputTab(rid, o.id)} />
}

/** 고른 프로젝트의 삭제 확인 창 (프로젝트 작업물 화면과 같은 창) */
function InboxDialogs({ rid }: { rid: string }) {
  const all = useOutputs(rid).data?.outputs
  const a = useOutputActions(rid)
  const asking = useAskingDelete()
  if (!all) return null
  return <>
    {asking && <OutputDeleteDialog list={all.filter((x) => asking.includes(x.id))} onDone={() => askDelete(null)} onDelete={async (ok) => { await a.remove(ok); if (ok.length) pickOutput(rid, null) }} />}
  </>
}

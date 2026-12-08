// 에이전트 › 작업물 (12/8, 12/2 시안 F 안 A 「목록의 자리: 중앙 바로 아래」): 대화 목록의 「작업물」 줄과 그 받은편지함 화면.
// 모든 프로젝트에서 기다림인 작업물만 모으고(서버 GET /api/outputs/inbox), 관리(판 · 근거 · 보관 · 정리)는 그 프로젝트의 자료 › 작업물에서 한다.
// 카드는 프로젝트 작업물 화면과 같은 OutputCard, 고른 것은 오른쪽 정보 칸(OutputInfo)에
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { outputsInboxApi, type OutputRow } from './api'
import { InfoOrAgent } from './AgentSide'
import { OutputCard } from './OutputsPage'
import { OutputInfo } from './OutputInfo'
import { askPromote, OutputPromoteDialog, useAskingPromote } from './OutputPromote'
import { askDelete, OutputDeleteDialog, outputMenu, useAskingDelete, useOutputActions } from './outputActions'
import { bytes, pickOutput, useOutputs, usePickedAny } from './outputsView'
import { openRight } from './noteScreen'
import { qk } from './queries'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { go } from './router'
import { CardGrid } from './parts/CardGrid'
import { Empty, EmptyBox } from './parts/Empty'
import { TextButton } from './parts/Button'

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

/** 받은편지함 화면: 머리 「작업물 기다림 n」 · 한 줄 설명 · 기다림 카드 격자(최근 판부터) · 「곳마다 관리」 */
export function OutputsInbox({ rightOpen, onSaved }: { rightOpen: boolean; onSaved(m: string): void }) {
  const q = useOutputInbox()
  const picked = usePickedAny()
  // 이 화면을 떠나면 고름을 푼다 (프로젝트 작업물 화면과 같게)
  useEffect(() => () => { pickOutput('', null); askDelete(null); askPromote(null) }, [])
  const titleOf = (rid: string) => q.data?.places.find((p) => p.rid === rid)?.title ?? rid
  const waiting = q.data?.waiting ?? []
  const n = waiting.length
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
                {n ? <CardGrid min="150px" className="outputs-grid">{waiting.map((w) => <InboxCard key={`${w.rid}/${w.output.id}`} rid={w.rid} o={w.output} place={titleOf(w.rid)} on={picked?.rid === w.rid && picked.id === w.output.id} />)}</CardGrid>
                  : <EmptyBox className="outputs-empty"><p>{t('기다리는 작업물이 없습니다.', 'No outputs are waiting.')}</p></EmptyBox>}
                {q.data.places.length > 0 && <div className="ob-places" data-ui="곳마다 관리">
                  <h3>{t('곳마다 관리', 'Manage per place')}</h3>
                  {q.data.places.map((p) => <div key={p.rid} className="ob-place" data-ui="작업물 곳" data-ui-item={p.title}>
                    <span className="ob-place-name" title={p.title}>{p.title}</span>
                    {p.waiting > 0 && <span className="ob-turn">{t(`기다림 ${p.waiting}`, `Waiting ${p.waiting}`)}</span>}
                    <span className="ob-place-sum">{t(`${p.count}개`, `${p.count}`)} · {bytes(p.size)}</span>
                    <TextButton sm data-ui="작업물 곳으로" onClick={() => go({ page: 'outputs', rid: p.rid })}>{t('자료 › 작업물 ›', 'Materials › Outputs ›')}</TextButton>
                  </div>)}
                </div>}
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

/** 받은편지함의 카드: 그 프로젝트의 행동(⋯)을 쓰고, 메뉴를 누르면 먼저 그 카드를 고른다(삭제 · 올리기 창이 고른 프로젝트에서 열린다) */
function InboxCard({ rid, o, place, on }: { rid: string; o: OutputRow; place: string; on: boolean }) {
  const a = useOutputActions(rid)
  const menu = outputMenu(o, a).map((it) => ({ ...it, onClick: () => { pickOutput(rid, o.id); it.onClick() } }))
  return <OutputCard rid={rid} o={o} on={on} menu={menu} place={place} onPick={() => { pickOutput(rid, o.id); openRight('info') }} />
}

/** 고른 프로젝트의 삭제 확인 · 라이브러리로 올리기 창 (프로젝트 작업물 화면과 같은 창) */
function InboxDialogs({ rid }: { rid: string }) {
  const all = useOutputs(rid).data?.outputs
  const a = useOutputActions(rid)
  const asking = useAskingDelete()
  const promoting = useAskingPromote()
  if (!all) return null
  const o = promoting ? all.find((x) => x.id === promoting) : undefined
  return <>
    {o && <OutputPromoteDialog rid={rid} o={o} onDone={() => askPromote(null)} onChecked={() => a.check([o])} />}
    {asking && <OutputDeleteDialog list={all.filter((x) => asking.includes(x.id))} onDone={() => askDelete(null)} onDelete={async (ok) => { await a.remove(ok); if (ok.length) pickOutput(rid, null) }} />}
  </>
}

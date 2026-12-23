import { useState, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { problemsApi, type Claim, type ProblemDoc } from './api/problems'
import { Icon } from './icons'
import { t } from './i18n'
import { AttemptDot, AttemptRow, attemptNote, dayShown, errorOf, when, who } from './ProblemAttempt'
import { claimTally, ROOT_ID, TreeChart } from './ProblemChart'
import { nearOf } from './problemLayout'
import { ATTEMPT_NAME, SideTag, ReadOnlyNote } from './problemNames'
import { qk } from './queries'
import { RepoPathContext } from './repoPaths'
import { go } from './router'
import { ClaimPeek as PeekFrame, Facts } from './parts/Facts'
import { Empty } from './parts/Empty'
import { Tag } from './parts/Tag'
import { Button, TextButton } from './parts/Button'
import { Banner } from './parts/Banner'

/**
 * 주장을 보여 주는 부품과 주장 화면 (11/13 사용자 결정 "점 = 주장, 시도는 근거").
 * 차트의 점 하나는 판단할 수 있는 주장 하나이고, 근거는 두 가지다: 그 주장을 겨눈 시도(해 본 방법과 결과)와 그 아래의 주장.
 * 점은 두 단계로 읽는다 (11/12 "메인 창에서는 미리보기, 자세히 볼 때 세부 창으로"): 흐름 화면에서 점을 누르면 차트 아래에 미리보기(ClaimPeek: 진술과 근거 한 줄씩),
 * 「열기」가 주장 화면(ClaimView: 경로 · 진술 · 조건 · 근거마다의 전부 · 판정)으로 간다. 질문도 점이다: 번호 0으로 열고, 근거는 질문을 바로 겨눈 시도와 질문 바로 아래의 주장이다.
 */

/** 번호 고리: 차트의 점과 같은 모양. 주장은 번호, 시도는 글자라 한눈에 갈린다 */
export function ClaimNum({ c }: { c: Claim }) {
  return <span className="pb-num" aria-label={t(`주장 ${c.id}`, `Claim ${c.id}`)}>{c.id}</span>
}

/** 줄 끝 태그: 근거 대기 · 승인 · 기각 · 확인 전 · 판정 후 변경 */
export function ClaimTags({ c }: { c: Claim }) {
  if (!c.waiting && !c.accepted && !c.rejected && !c.stale && !c.unconfirmed) return null
  return (
    <span className="pb-tags">
      {c.waiting && <Tag title={t('시도는 성립했고, 아래 주장이 성립하면 이 주장도 성립합니다', 'An attempt holds; this claim holds once the claims below it hold')}>{t('근거 대기', 'Awaiting grounds')}</Tag>}
      {c.accepted && <Tag className="pb-accepted" title={t(`사용자 승인 ${when(c.accepted.at)}`, `Accepted by you ${when(c.accepted.at)}`)}><span className="ico" aria-hidden>{Icon.check}</span>{t('승인', 'Accepted')}</Tag>}
      {c.rejected && <Tag title={c.rejected.note}>{t('기각', 'Rejected')}</Tag>}
      {c.unconfirmed && <Tag className="pb-stale" data-ui="확인 전" title={t('에이전트가 적고 사용자가 확인하지 않은 지난 일입니다. 근거로 세지 않습니다', 'Past work written by an agent that the user did not check. It is not counted as a ground')}>{t('확인 전', 'Unchecked')}</Tag>}
      {c.stale && <Tag className="pb-stale" data-ui="판정 후 변경" title={t('성립으로 판정한 뒤 진술이나 파일이 바뀌었습니다', 'The statement or a file changed after the holds verdict')}>{t('판정 후 변경', 'Changed after verdict')}</Tag>}
    </span>
  )
}

/** 근거 목록 · 목록 보기의 주장 한 줄. 누르면 그 주장을 연다 */
export function ClaimRow({ c, style, onOpen }: { c: Claim; style?: CSSProperties; onOpen(): void }) {
  return (
    <div className={`pb-node pb-claim-row s-${c.state}`} style={style} data-ui="주장" data-ui-item={`${c.id} ${c.statement}`}>
      <div className="pb-node-row">
        <button className="pb-node-main" onClick={onOpen}>
          <span className="pb-state"><AttemptDot s={c.state} label /></span>
          <ClaimNum c={c} />
          <span className="pb-method">{c.statement}<SideTag side={c.side} /></span>
          <ClaimTags c={c} />
        </button>
      </div>
      {c.condition && <div className="pb-sub">{t(`조건: ${c.condition}`, `Condition: ${c.condition}`)}</div>}
    </div>
  )
}

/** 그 점(주장, 없으면 질문)의 근거: 겨눈 시도와 바로 아래 주장 */
export const groundsOf = (p: ProblemDoc, claim: Claim | undefined) => ({
  tries: p.attempts.filter((a) => a.claim === claim?.id),
  subs: p.claims.filter((c) => c.under === claim?.id),
})

/**
 * 미리보기: 차트에서 고른 점의 요점만. 첫 줄은 상태 · 번호 · 진술 · 태그와 「열기」, 그 아래에 조건과 근거(시도 한 줄씩, 아래 주장 한 줄씩).
 * 시도의 전부(작업 내용 · 파일 · 판정)는 주장 화면에 있다. claim이 없으면 질문 점이다
 */
/** onGo: 근거 한 줄을 누르면 그 시도(글자, 주장 화면에서 펼친다)나 그 주장(번호)으로 */
export function ClaimPeek({ p, claim, onOpen, onGo }: { p: ProblemDoc; claim?: Claim; onOpen(): void; onGo(at: string): void }) {
  const { tries, subs } = groundsOf(p, claim)
  const none = <span className="muted">{t('없음', 'None')}</span>
  return (
    <PeekFrame className={claim && `s-${claim.state}`} data-ui="점 미리보기" data-ui-item={claim ? `${claim.id} ${claim.statement}` : p.question}
      head={<>
        {claim ? <><span className="pb-state"><AttemptDot s={claim.state} label /></span><ClaimNum c={claim} /></> : <span className="pb-state">{t('질문', 'Question')}</span>}
        <span className="pb-method">{claim ? <>{claim.statement}<SideTag side={claim.side} /></> : p.question}</span>
        {claim && <ClaimTags c={claim} />}
        <Button sm data-ui="주장 열기" onClick={onOpen}>{t('열기', 'Open')}</Button>
      </>}>
        {claim?.condition && <><dt>{t('조건', 'Condition')}</dt><dd>{claim.condition}</dd></>}
        <dt>{t('시도', 'Attempts')}</dt>
        <dd className="pb-grounds-cell">{tries.length ? <ul className="pb-grounds" data-ui="근거 시도">{tries.map((a) => {
          const note = attemptNote(a)
          return <li key={a.id} className={`s-${a.state}`} title={ATTEMPT_NAME[a.state]}><button className="pb-ground-go" onClick={() => onGo(a.id)}><AttemptDot s={a.state} turn={a.turn} /><b>{a.label}</b><span>{a.method}{a.next && !p.stop && <Tag className="pb-next">{t('다음', 'Next')}</Tag>}{note && <small>{note}</small>}</span></button></li>
        })}</ul> : none}</dd>
        {(subs.length > 0 || claim) && <><dt>{t('주장', 'Claims')}</dt>
          <dd className="pb-grounds-cell">{subs.length ? <ul className="pb-grounds" data-ui="근거 주장">{subs.map((c) => (
            <li key={c.id} className={`s-${c.state}`}><button className="pb-ground-go" onClick={() => onGo(c.id)}><AttemptDot s={c.state} /><b>{c.id}</b><span>{c.statement}<small>{claimTally(c)}</small></span></button></li>
          ))}</ul> : none}</dd></>}
    </PeekFrame>
  )
}

/**
 * 주장 화면: 점 하나의 전부. 위에서부터 돌아가는 링크(질문), 경로 차트(질문 ─ 위 주장 ─ 이 주장 ─ 바로 아래 주장. 점을 누르면 그 주장으로),
 * 진술과 조건, 근거(시도마다 한 줄, 누르면 단계 · 보고 · 판정이 펼쳐진다. 아래 주장마다 한 줄).
 * at은 주소의 셋째 칸: 주장 번호, 0(질문), 또는 시도 글자(그 시도가 겨눈 주장을 열고 그 시도를 펼친다)
 */
export function ClaimView({ rid, id, at }: { rid: string; id: string; at: string }) {
  const q = useQuery({ queryKey: qk.problem(rid, id), queryFn: (): Promise<ProblemDoc> => problemsApi(rid).get(id) })
  const [shown, setShown] = useState<string | null>(/^[a-z]/.test(at) ? at : null)
  if (q.error) return <Banner danger>{t(`읽지 못했습니다: ${errorOf(q.error)}`, `Could not read: ${errorOf(q.error)}`)}</Banner>
  const p = q.data
  if (!p) return <p className="muted">{t('읽는 중…', 'Reading…')}</p>
  const via = p.attempts.find((a) => a.id === at)
  const cid = via ? via.claim ?? ROOT_ID : at
  const claim = p.claims.find((c) => c.id === cid)
  const back = (sel?: string) => go({ page: 'problems', rid, id, ...(sel && { at: sel }) })
  const crumb = (<>
    <header className="pb-head bar3" data-ui="주장 머리">
      <span className="pb-crumb"><TextButton className="pb-back" onClick={() => go({ page: 'problems', rid })}>{t('흐름', 'Flows')}</TextButton><span aria-hidden>›</span><TextButton className="pb-back pb-crumb-q" title={p.question} onClick={() => back(claim ? cid : ROOT_ID)}>{p.question}</TextButton></span>
      <span />
      <span className="pb-head-acts" />
    </header>
    <ReadOnlyNote />
  </>)
  if (!claim && cid !== ROOT_ID) return <>{crumb}<Empty>{t('이 흐름에 그 주장이 없습니다.', 'This flow has no such claim.')}</Empty></>
  const { tries, subs } = groundsOf(p, claim)
  const open = (c: Claim) => go({ page: 'problems', rid, id, attempt: c.id })
  const near = claim ? nearOf(p.claims.map((c) => ({ ...c, parent: c.under })), claim.id) : subs
  const posed = claim && [who(claim.by), when(claim.created), claim.when && claim.when !== claim.created?.slice(0, 10) && t(`근거의 날 ${dayShown(claim.when)}`, `Grounds from ${dayShown(claim.when)}`), claim.from && t(`시도 ${claim.from.toUpperCase()}의 보고에서`, `from the report of attempt ${claim.from.toUpperCase()}`)].filter(Boolean).join(' · ')
  return <>
    {crumb}
    <div className="pb-chart pb-near" data-ui="주장 경로">
      <TreeChart flow={{ ...p, claims: near }} selected={cid} rootName={t('질문', 'Question')} onRoot={() => { if (claim) go({ page: 'problems', rid, id, attempt: ROOT_ID }) }} onPick={(c) => { if (c.id !== cid) open(c) }} />
    </div>
    <h2 className="pb-title pb-attempt-title" data-ui="주장 진술">{claim ? <><ClaimNum c={claim} /><span>{claim.statement}<SideTag side={claim.side} /></span></> : <span>{p.question}</span>}</h2>
    {claim && <div className="pb-meta" data-ui="주장 정보">
      <span className="pb-state"><AttemptDot s={claim.state} label /></span>
      <ClaimTags c={claim} />
      {posed && <span>{posed}</span>}
    </div>}
    {claim && (claim.condition || claim.rejected) && <Facts>
      {claim.condition && <><dt>{t('조건', 'Condition')}</dt><dd>{claim.condition}</dd></>}
      {claim.rejected && <><dt>{t('기각 사유', 'Why rejected')}</dt><dd>{claim.rejected.note}</dd></>}
    </Facts>}
    <RepoPathContext.Provider value={{ rid }}>
      <section className="pb-sec" data-ui="근거">
        <h3 className="pb-h3">{t('근거', 'Grounds')} <span className="muted">{t(`시도 ${tries.length} · 주장 ${subs.length}`, `${tries.length} attempts · ${subs.length} claims`)}</span></h3>
        {tries.length + subs.length === 0 && <Empty>{t('근거가 없습니다.', 'No grounds.')}</Empty>}
        {tries.length + subs.length > 0 && <div className="pb-tree">
          {tries.map((a) => <AttemptRow key={a.id} a={a} open={shown === a.id} next={!!a.next && !p.stop} onToggle={() => setShown(shown === a.id ? null : a.id)} />)}
          {subs.map((c) => <ClaimRow key={c.id} c={c} onOpen={() => open(c)} />)}
        </div>}
      </section>
    </RepoPathContext.Provider>
  </>
}

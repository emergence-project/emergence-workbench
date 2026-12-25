import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useConceptRender } from './conceptRender'
import { onlySpacing, paintDiff } from './diffPaint'
import { ObsidianMarkdown, type RenderOptions } from './ObsidianMarkdown'
import { claimLinks, splitNoteFixes } from '@rw/core'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { ClaimSources } from './ClaimSources'
import { InfoEdit, InfoText } from './ConceptInfoDiff'
import { agentChatsApi, agentEditsApi, commentsApi, ConflictError, type CommentEntry, type EditAction, type EditAsk, type EditAttempt, type EditHunk, type EditReview, type EditTarget } from './api'
import { ComposeBox, SayCard } from './parts/Conversation'
import { talksOf, talkTurn, talkWhen } from './editTalk'
import { MemoText } from './memo'
import { plural, t } from './i18n'
import { MoreMenu } from './parts/MoreMenu'
import { Icon } from './icons'
import { useAgentEdits, useTopicsOverview } from './projectQueries'
import { LOOSE_NOTES_LABEL } from './noteKinds'
import { qk } from './queries'
import { go, type Route } from './router'
import { BundleHead, keptLine, useBundles } from './EditBundles'
import { hunkKeys, useHunkDraft, useSettledDrafts } from './hunkEdit'
import { LeftDrafts } from './LeftDrafts'
import { agentName, localStamp, shortStamp } from './taskView'
import { AgentTag } from './parts/NameTag'
import { chooseRecordFilter, chooseRecordPlace } from './workRecords'
import { openChatInSidebar } from './agentPanelOpen'
import { noteToc, openRight } from './noteScreen'
import { SuggestionsSection } from './NoteSuggestions'
import { Segmented } from './parts/Segmented'
import { Button, IconButton, TextButton } from './parts/Button'
import { Banner } from './parts/Banner'

/**
 * 에이전트 고침 검토 (10/8 사용자 결정, 첫 판): 에이전트가 고친 노트 · 개념노트를 고치기 전 글(기준판)과 문단 단위로 비교한다.
 * 바뀐 곳마다 승인(기준판에 받아들임, 파일은 그대로) · 되돌리기(그 문단만 기준판 글로) · 고치기(사용자 글로 바꾸고 승인).
 * 위에는 확인된 노트에 대한 쓰기 시도(에이전트가 대화에서 허락을 받아야 하는 것)를 한 줄씩 보인다.
 * "지시"(에이전트에게 다시 맡기기)는 다음 판.
 * 10/13 시안: 바뀐 곳은 문단 하나씩 전 · 후 · 검토 세 칸의 표 줄이고, 든 절마다 헤더 줄로 묶는다. 바뀐 낱말은 칠하고(diffPaint),
 * 줄을 누르면 앞뒤 문단 펼치기 단추가 보인다. 노트 이름은 고르는 탭에만 둔다.
 * 10/14 사용자 결정: 연구노트의 고침은 프로젝트마다 "고침 검토" 갈래 화면(#/r/<연구>/edits, rid를 넘김)에서 그 프로젝트 것만 본다.
 * 모든 프로젝트를 모은 화면은 없다. 전역 #/review는 개념노트(scope=library)만 보인다.
 */
export function AgentEditsPage({ selected, rid, version, onSaved }: { selected?: string; rid?: string; version: number; onSaved(msg: string): void }) {
  const scope = rid ?? 'library'
  // 목록은 화면 캐시(사이드바 · 첫 화면의 수와 같은 키). 고친 뒤 다시 받으면 그 수도 함께 바뀐다
  const client = useQueryClient()
  const query = useAgentEdits(scope)
  const list = query.data ?? null
  const error = query.error ? query.error.message : null
  const [raw, setRaw] = useState(false)
  const load = useCallback(() => { void client.invalidateQueries({ queryKey: qk.agentEdits(scope) }) }, [client, scope])
  const key = selected ?? list?.reviews[0]?.key
  const row = list?.reviews.find((r) => r.key === key)
  const open = (k: string) => go(rid ? { page: 'edits', rid, key: k } : { page: 'review', key: k, scope })
  // 주제 칸: 노트 폴더(workbench/topics/<주제>/…)의 주제 이름, 주제가 없으면 "노트들", 개념노트는 "개념노트"
  const topics = useTopicsOverview(rid ?? '', !!rid).data?.topics
  const topicOf = (tg: EditTarget) => {
    if (tg.kind === 'concept') return t('개념노트', 'Concept note')
    const tid = /^workbench\/topics\/([^/]+)\//.exec(tg.file)?.[1]
    return tid ? topics?.find((x) => x.id === tid)?.title ?? tid : LOOSE_NOTES_LABEL
  }
  const dismiss = async (a: EditAttempt) => {
    try { await agentEditsApi.dismissAttempt(a.key); load() } catch (e) { onSaved((e as Error).message) }
  }

  return (
    <Frame inProject={!!rid}>
      <section className="pane">
        <div className="scroll ae-page">
          {error && <Banner danger>{error}</Banner>}
          {list && list.attempts.length > 0 && (
            <section className="ae-sec" data-ui="쓰기 요청">
              <h2 className="ae-h">{t('확인된 노트 수정 요청', 'Requests to edit reviewed notes')} <span className="rail-count">{list.attempts.length}</span></h2>
              <p className="muted ae-hint">{t('사용자가 확인한 노트라 에이전트가 쓰지 않았습니다. 그 대화에서 허락하면 에이전트가 다시 씁니다.', 'The agent did not write because you reviewed this note. If you agree in that conversation, the agent writes again.')}</p>
              <ul className="ae-rows">
                {list.attempts.map((a) => (
                  <li key={a.key} className="ae-row" data-ui="쓰기 요청 줄" data-ui-item={a.title}>
                    <span className="turn-dot" aria-hidden />
                    <TextButton className="ae-title" onClick={() => openTargetOf(a.target)}>{a.title}</TextButton>
                    <span className="ae-where">{whereOf(a.target)}</span>
                    {a.summary && <span className="ae-sum" title={a.summary}>{a.summary}</span>}
                    <span className="ae-when">{a.agent && <><AgentTag by={a.agent} /> · </>}{when(a.at)}</span>
                    <IconButton data-tip={t('목록에서 제거', 'Remove from list')} aria-label={t(`목록에서 제거 — ${a.title}`, `Remove from list: ${a.title}`)} onClick={() => void dismiss(a)}>{Icon.x}</IconButton>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {/* 내 문단에 대한 제안: 프로젝트의 노트, 지식의 수정 검토에서는 개념노트 (12/1) */}
          {list && <SuggestionsSection list={list.suggestions} rid={rid} />}
          {list && (
            <section className="ae-sec" data-ui="검토할 노트">
              <h2 className="ae-h">{t('검토할 노트', 'Notes to review')} {list.reviews.length > 0 && <span className="rail-count">{list.reviews.length}</span>}</h2>
              {list.reviews.length === 0 && <p className="muted">{t('지금 검토할 수정이 없습니다.', 'No edits to review right now.')}</p>}
              {/* 10/19 결정 "수정 검토 두 표": 위 표는 노트마다 한 줄, 줄을 누르면 아래 표가 그 노트의 바뀐 곳 */}
              {list.reviews.length > 0 && (
                <div className="ae-notes-wrap">
                  <table className="ae-notes-table" data-ui="검토할 노트 표">
                    <thead><tr>
                      <th>{t('노트', 'Note')}</th><th className="ae-col-topic">{t('주제', 'Topic')}</th>{rid && <th className="ae-col-topic">{t('출처', 'Source')}</th>}<th>{t('에이전트', 'Agent')}</th><th className="ae-col-when">{t('고친 때', 'Edited')}</th><th className="num">{t('변경사항', 'Changes')}</th>
                    </tr></thead>
                    <tbody>
                      {list.reviews.map((r) => (
                        <tr key={r.key} className={r.key === key ? 'on' : ''} aria-selected={r.key === key} tabIndex={0} data-ui="검토할 노트 줄" data-ui-item={r.title}
                          onClick={(e) => { if (!(e.target as Element).closest('button')) open(r.key) }}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(r.key) } }}>
                          <td className="ae-note-cell"><span className="ae-note-name" title={whereOf(r.target)}>
                            {/* 앱 안에서 가는 길은 대상 이름 (11/30 사용자 결정: 상자 밖 화살표는 앱 밖으로만) */}
                            <TextButton inherit className="ae-note-label" data-ui="노트 열기" aria-label={t(`노트 열기 — ${r.title}`, `Open note: ${r.title}`)} onClick={() => openTargetOf(r.target)}>{r.title}</TextButton></span></td>
                          <td className="ae-col-topic">{topicOf(r.target)}</td>
                          {rid && <td className="ae-col-topic ae-col-source" data-ui="출처 칸">{r.sources && <ClaimSources rid={rid} refs={r.sources} max={1} />}</td>}
                          <td>{r.agents.map(agentName).join(', ')}</td>
                          <td className="num ae-col-when">{when(r.updated)}</td>
                          <td className="num">{r.changes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <LeftDrafts match={(tg) => (tg.kind === 'note' ? tg.rid === rid : !rid)} open={list.reviews.map((r) => r.key)} />
              {key && row && <ReviewOf key={key} k={key} raw={raw} version={version} stamp={`${row.updated}|${row.changes}`} onChanged={load} onSaved={onSaved}
                view={isMarkdown(row.target) && (
                  <Segmented className="ae-view" role="radiogroup" aria-label={t('보기', 'View')} data-ui="고침 보기 고르기">
                    <button type="button" role="radio" aria-checked={!raw} className={raw ? '' : 'on'} onClick={() => setRaw(false)}>{t('보기', 'Rendered')}</button>
                    <button type="button" role="radio" aria-checked={raw} className={raw ? 'on' : ''} onClick={() => setRaw(true)}>{t('원문', 'Source')}</button>
                  </Segmented>
                )} />}
            </section>
          )}
        </div>
      </section>
    </Frame>
  )
}

/** 프로젝트 안에서는 작업 화면 칸 하나(갈래 화면), 지식의 개념노트 검토는 따로 된 전체 화면 */
function Frame({ inProject, children }: { inProject: boolean; children: ReactNode }) {
  return inProject ? <div className="ws-doc" data-ui="고침 검토">{children}</div> : <main className="stage full" data-ui="고침 검토">{children}</main>
}

/** 바뀐 곳을 든 절마다 묶는다 (문서 순서 그대로, 같은 절이 이어진 동안 한 묶음) */
function groupsOf(hunks: EditHunk[]): { section?: string; hunks: EditHunk[] }[] {
  const out: { section?: string; hunks: EditHunk[] }[] = []
  for (const h of hunks) {
    const last = out[out.length - 1]
    if (last && last.section === h.section) last.hunks.push(h)
    else out.push({ ...(h.section !== undefined && { section: h.section }), hunks: [h] })
  }
  return out
}

/**
 * 이 노트를 고친 대화 (10/28 시안 QHNCb6oYYUN4FtFLkqh2bJ 1절): 기록의 질문 · 지시나 직접 연 대화에서 왔는지 한 줄씩,
 * 오른쪽에 기록 보기(말풍선) · 대화 보기(봇). 노트 고침은 모두 여기서 고쳐 승인한다(「노트에 적용」은 없앴다)
 */
function EditSources({ rid, file }: { rid: string; file: string }) {
  const chats = useQuery({ queryKey: qk.agentChatList(rid), queryFn: () => agentChatsApi.list(rid) }).data?.chats ?? []
  // 옛 배치(notes/)와 주제 폴더(topics/<주제>/) 경로가 섞여도 노트 폴더 이름으로 맞춘다 (기록도 폴더 이름으로 이어진다)
  const folder = (f: string) => f.split('/').slice(-2).join('/')
  const from = chats.filter((c) => c.changed.includes(file) || c.changed.some((f) => folder(f) === folder(file)))
  if (!from.length) return null
  return (
    <div className="ae-sources" data-ui="고친 대화">
      {from.map((c) => (
        <div key={c.id} className="ae-source">
          <span className="muted">{c.record ? t('기록의 질문 · 지시에서', 'From a record question or instruction') : t('직접 연 대화에서', 'From a conversation you opened')}</span>
          <span className="ae-source-title" title={c.title}>{c.title}</span>
          <span className="muted">{when(c.updated)}</span>
          <span className="sp" />
          {c.record && <IconButton sm data-ui="기록 보기" data-tip={t('기록 보기', 'Show the record')} aria-label={t('기록 보기', 'Show the record')}
            onClick={() => { chooseRecordFilter('전체'); chooseRecordPlace(c.record!.target); openRight('records') }}>{Icon.comment}</IconButton>}
          <IconButton sm data-ui="대화 보기" data-tip={t('대화 보기', 'Show the conversation')} aria-label={t('대화 보기', 'Show the conversation')} onClick={() => openChatInSidebar(rid, c.id)}>{Icon.bot}</IconButton>
        </div>
      ))}
    </div>
  )
}

/** stamp: 목록의 줄이 바뀐 표시. 오른쪽 사이드바에서 승인하면 여기서도 다시 읽는다 */
function ReviewOf({ k, raw, version, stamp, view, onChanged, onSaved }: { k: string; raw: boolean; version: number; stamp: string; view?: ReactNode; onChanged(): void; onSaved(msg: string): void }) {
  const [rv, setRv] = useState<EditReview | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  // 바뀐 곳에서 묻기 (10/14): 그 노트의 기록 가운데 바뀐 곳에서 물은 것, 대화를 연 바뀐 곳
  const [records, setRecords] = useState<CommentEntry[]>([])
  const [talking, setTalking] = useState<string | null>(null)
  const render = useConceptRender(rv?.target.kind === 'note' ? rv.target.rid : undefined)
  const rid = rv?.target.kind === 'note' ? rv.target.rid : undefined
  const recordTarget = rv?.record?.target
  const load = useCallback(() => { agentEditsApi.review(k).then((r) => setRv(r.review)).catch((e: Error) => onSaved(e.message)) }, [k, onSaved])
  useEffect(() => { if (!busy) load() }, [load, version, stamp]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!rid || !recordTarget) { setRecords([]); return }
    // 기록 파일이 아직 없으면(404) 물은 것이 없다
    commentsApi(rid).read(recordTarget).then((f) => setRecords(f.comments.filter((c) => c.edit))).catch(() => setRecords([]))
  }, [rid, recordTarget, version])
  const ask = async (h: EditHunk, kind: EditAsk, text: string): Promise<boolean> => {
    if (!rv) return false
    try {
      const r = await agentEditsApi.discuss(k, rv.hash, h.id, kind, text)
      setRv(r.review)
      setRecords(r.file.comments.filter((c) => c.edit))
      return true
    } catch (e) {
      onSaved(e instanceof ConflictError || /409|바뀌었|changed/.test((e as Error).message) ? t('그사이 노트가 바뀌었습니다. 다시 읽었습니다.', 'The note changed in the meantime. Read it again.') : (e as Error).message)
      load()
      return false
    }
  }
  const bundles = useBundles(rv)
  // 줄 · 펼침 · 묻기는 자리 번호(h.id)가 아니라 글로 잇는다. 적던 글은 hunkEdit.ts가 따로 쥔다
  const hunks = rv?.hunks ?? [], scopes = hunkKeys(hunks), scopeOf = (h: EditHunk) => scopes[hunks.findIndex((x) => x.id === h.id)] ?? h.id
  useSettledDrafts(k, rv)
  const act = (h: EditHunk, action: EditAction, text?: string) => run((v) => agentEditsApi.decide(k, v.hash, h.id, action, text))
  const run = async (decide: (rv: EditReview) => Promise<{ review: EditReview | null; kept?: number }>): Promise<boolean> => {
    if (!rv) return false
    setBusy(true)
    try {
      const r = await decide(rv)
      setRv(r.review)
      if (r.kept) onSaved(keptLine(r.kept))
      onChanged()
      return true
    } catch (e) {
      onSaved(e instanceof ConflictError || /409|바뀌었|changed/.test((e as Error).message) ? t('그사이 노트가 바뀌었습니다. 다시 읽었습니다.', 'The note changed in the meantime. Read it again.') : (e as Error).message)
      load()
      return false
    } finally { setBusy(false) }
  }
  const toggle = (id: string) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  if (rv === undefined) return null
  if (rv === null) return <p className="muted">{t('이 노트의 고침은 모두 검토했습니다.', 'All edits to this note are reviewed.')}</p>
  const md = isMarkdown(rv.target) && !raw ? render : undefined
  return (
    <div className="ae-review">
      {/* 아래 표의 머리: 이 자리가 무엇인지 · 바뀐 곳 수 · 보기 | 원문. 노트 이름은 위 표의 고른 줄에 있어 되풀이하지 않는다 (10/20 피드백) */}
      <div className="ae-review-head" data-ui="바뀐 곳 머리">
        <b>{t('이 노트에서 변경사항', 'Changes in this note')}</b>
        <span className="muted">{t(`묶음 ${bundles.length} · 변경사항 ${rv.hunks.length}`, `${plural(bundles.length, 'group')} · ${rv.hunks.length} changed`)}</span>
        <span className="sp" />
        {view}
      </div>
      {/* 고친 대화는 묶음 머리에 있다. 차례를 적기 전의 고침이 남은 노트만 여기 모아 보인다 (12/23) */}
      {rv.target.kind === 'note' && rv.bundles.some((b) => b.kind === 'before') && <EditSources rid={rv.target.rid} file={rv.target.file} />}
      {bundles.map((x) => (
      <section key={x.b.id} className="ae-table" data-ui="고침 비교" data-ui-item={rv.title}>
      <BundleHead x={x} busy={busy} onAct={(b, action) => void run((v) => agentEditsApi.decideBundle(k, v.hash, b.id, action))} />
      {x.open && <div className="ae-rows-table" role="table" aria-label={t('변경사항', 'Changes')}>
        <div className="ae-head" role="row">
          <span />
          <span role="columnheader">{t('전', 'Before')}</span>
          <span role="columnheader">{t('후', 'After')}</span>
          <span role="columnheader">{t('검토', 'Review')}</span>
        </div>
        {groupsOf(x.hunks).map((g, gi) => {
          const sources = rid ? g.hunks.flatMap((h) => claimLinks(h.current)) : []
          return (
          <Fragment key={`${gi}:${g.section ?? ''}`}>
            <div className="ae-sec-head" role="row" data-ui="바뀐 절" title={t('이 고침들이 든 절', 'The section these edits are in')}>
              <SectionName section={g.section} />
              {rid && sources.length > 0 && <span className="muted">· {t('출처 링크', 'Source link')}: <ClaimSources rid={rid} refs={sources} /></span>}
              <span className="ae-count">{g.hunks.length}</span>
            </div>
            {g.hunks.map((h) => (
              <HunkRow key={scopeOf(h)} rv={rv} h={h} onGoto={() => revealHunk(rv.target, h)} picked={picked === scopeOf(h)} expanded={expanded.has(scopeOf(h))} busy={busy} render={md} raw={raw}
                talks={rv.record ? talksOf(h, records) : null} talking={talking === scopeOf(h)} onTalk={() => setTalking((x) => (x === scopeOf(h) ? null : scopeOf(h)))}
                onPick={() => setPicked(scopeOf(h))} onToggle={() => toggle(scopeOf(h))} onAct={act} onAsk={ask} />
            ))}
          </Fragment>
          )
        })}
      </div>}
      </section>
      ))}
    </div>
  )
}

/** 절 헤더: 「위 절 › 이 절」(위 절은 옅게), 맨 위 절이면 이름만. 첫 제목 앞이면 "제목 앞" */
function SectionName({ section }: { section?: string }) {
  if (section === undefined) return <span className="ae-crumbs muted">{t('제목 앞', 'Before the first heading')}</span>
  const parts = section.split(' › ')
  const last = parts.pop()!
  return <span className="ae-crumbs">{parts.length > 0 && <span className="ae-up">{parts.join(' › ')} › </span>}<b>{last}</b></span>
}

/** render가 있으면 Markdown을 그린 글로(\label{…}은 문단만 떼어 그리면 번호를 붙일 데가 없어 뺀다), 없으면 원문 그대로 */
function HunkText({ text, render }: { text: string; render?: RenderOptions }) {
  return render ? <div className="ae-text ae-md"><ObsidianMarkdown text={text.replace(/\s*\\label\{[^}]*\}/g, '')} options={render} /></div> : <pre className="ae-text">{text}</pre>
}

function HunkRow({ rv, h, onGoto, picked, expanded, busy, render, raw, talks, talking, onTalk, onPick, onToggle, onAct, onAsk }: {
  rv: EditReview; h: EditHunk; onGoto(): void; picked: boolean; expanded: boolean; busy: boolean; render?: RenderOptions; raw: boolean
  /** 이 바뀐 곳에서 물은 것. null이면 물을 수 없는 노트(개념노트 등) */
  talks: CommentEntry[] | null; talking: boolean; onTalk(): void
  onPick(): void; onToggle(): void; onAct(h: EditHunk, a: EditAction, text?: string): Promise<boolean>; onAsk(h: EditHunk, kind: EditAsk, text: string): Promise<boolean>
}) {
  const edit = useHunkDraft(rv, h, 'edit'), editing = edit.text
  /** 문단이 아니라 개념노트의 정보(머리말 네 칸)가 바뀐 곳 (12/23) */
  const info = isInfo(h.current)
  // 고치기를 닫으면 전 · 후 칸을 새로 그려 다시 칠한다
  const [epoch, setEpoch] = useState(0)
  const baseRef = useRef<HTMLDivElement>(null)
  const curRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (baseRef.current && curRef.current && h.base && h.current && !(info && !raw)) paintDiff(baseRef.current, curRef.current)
  }, [h.base, h.current, render, raw, editing === null, epoch]) // eslint-disable-line react-hooks/exhaustive-deps
  const closeEdit = () => { edit.close(); setEpoch((n) => n + 1) }
  const hasContext = Boolean(h.prev || h.next)
  const pick = (e: React.MouseEvent | React.KeyboardEvent) => {
    if ((e.target as Element).closest('button, textarea, a')) return
    if ('key' in e && e.key !== 'Enter' && e.key !== ' ') return
    if (!('key' in e) && window.getSelection()?.toString()) return
    if ('key' in e) e.preventDefault()
    onPick()
    // 줄을 누르면 바로 앞뒤 문단을 펼치고 접는다 (단추만 누르는 길은 잘 안 보였다, 10/13 피드백)
    if (hasContext) onToggle()
  }
  const k = `${epoch}:${raw ? 'raw' : 'md'}`
  return (
    <>
      {expanded && h.prev && <div className="ae-ctx" role="row"><div><HunkText text={h.prev} render={render} /></div></div>}
      <div className={`ae-hunk${picked ? ' picked' : ''}`} role="row" tabIndex={0} data-ui="바뀐 곳" onClick={pick} onKeyDown={pick}>
        {(() => {
          // 단추는 줄 맨 앞 칸(전 왼쪽)에 줄마다 늘 둔다. 펼칠 문단이 없으면(제목 · 다른 바뀐 곳에 붙음 · 노트 끝) 흐리게 두고 이유를 툴팁에 (시안 그대로)
          const tip = !hasContext ? t('앞뒤에 펼칠 문단이 없습니다 (제목이나 다른 변경사항에 붙어 있음)', 'No unchanged paragraph around (next to a heading or another change)')
            : expanded ? t('접기', 'Collapse') : t('앞뒤 문단 펼치기', 'Show the paragraphs around')
          return <div className="ae-tg" role="cell"><IconButton type="button" sm className="ae-expand tip-start" data-ui="펼치기 버튼" aria-expanded={expanded} aria-disabled={!hasContext}
            data-tip={tip} aria-label={tip} onClick={hasContext ? onToggle : undefined}>{expanded ? Icon.collapse : Icon.expand}</IconButton></div>
        })()}
        <div className="ae-cell base" role="cell" ref={baseRef}>
          {info && !raw ? <InfoText text={h.base} other={h.current} side="del" /> : h.base ? <HunkText key={`${k}:${h.base}`} text={h.base} render={render} /> : <p className="ae-none">{t('새 문단', 'New paragraph')}</p>}
        </div>
        <div className="ae-cell" role="cell">
          {/* 이유 줄은 칠하지 않게 바뀐 글만 감싼다 */}
          <div ref={editing === null ? curRef : undefined}>
            {info && editing !== null ? <InfoEdit value={editing} onChange={edit.write} />
              : info && !raw ? <InfoText text={h.current} other={h.base} side="add" />
              : editing !== null
              ? <textarea className="ae-edit" aria-label={t('고칠 글', 'Text to edit')} value={editing} readOnly={busy} rows={Math.min(16, Math.max(3, editing.split('\n').length + 1))} onChange={(e) => edit.write(e.target.value)} autoFocus />
              : h.current ? <HunkText key={`${k}:${h.current}`} text={h.current} render={render} /> : <p className="ae-none">{t('지운 문단', 'Removed paragraph')}</p>}
            {edit.moved && <><p className="error-text" role="alert">{t('적는 사이 이 문단이 바뀌었습니다. 저장하면 아래의 지금 글을 덮어씁니다.', 'This paragraph changed while you were writing. Saving overwrites the current text below.')}</p>{h.current ? <HunkText text={h.current} render={render} /> : <p className="ae-none">{t('지운 문단', 'Removed paragraph')}</p>}</>}
            {editing === null && onlySpacing(h.base, h.current) && <p className="ae-none">{t('띄어쓰기 · 줄바꿈만 바뀜', 'Only spacing or line breaks changed')}</p>}
          </div>
        </div>
        <div className="ae-cell ae-acts" role="cell">
          {editing !== null ? <>
            <Button disabled={busy} onClick={closeEdit}>{t('취소', 'Cancel')}</Button>
            <Button primary disabled={busy} onClick={() => void onAct(h, 'edit', editing).then((ok) => { if (ok) closeEdit() })}>{t('저장', 'Save')}</Button>
          </> : <>
            {/* 10/14 시안: 밖에는 묻기 · ⋯ · 승인만, 고치기 · 되돌리기는 ⋯ 메뉴 */}
            {/* 노트에서 이 자리로 (10/19 결정): 노트를 열고 이 문단으로, 못 찾으면 든 절로 */}
            <IconButton data-ui="노트에서 이 자리로" data-tip={t('노트에서 이 자리로', 'Go to this spot in the note')} aria-label={t('노트에서 이 자리로', 'Go to this spot in the note')} onClick={onGoto}>{Icon.gotoSpot}</IconButton>
            {talks && <TalkButton talks={talks} on={talking} onClick={onTalk} />}
            <MoreMenu disabled={busy} items={[
              { label: t('수정', 'Edit'), lead: <span className="ico">{Icon.pencil}</span>, ui: '고치기 버튼', onClick: () => edit.write(h.current) },
              { label: t('되돌리기', 'Revert'), lead: <span className="ico">{Icon.revert}</span>, ui: '되돌리기 버튼', tip: t('이 부분만 수정 전 글로', 'Put back the text from before the edit, for this part only'), onClick: () => void onAct(h, 'revert') },
            ]} />
            <IconButton disabled={busy} data-ui="승인 버튼" data-tip={t('승인', 'Approve')} aria-label={t('승인: 이 고침을 받아들입니다 (파일은 그대로)', 'Approve: accept this edit (the file stays as it is)')} onClick={() => void onAct(h, 'accept')}>{Icon.approve}</IconButton>
          </>}
        </div>
        {/* 이유는 「후」 글이 아니라 이 바뀐 곳 전체에 대한 것이라 전 · 후 · 검토를 가로지르는 줄로 (10/30 17:01, 시안 5절) */}
        {editing === null && h.reason && <p className="ae-reason" role="cell" data-ui="고친 이유">{t('이유', 'Why')} · {h.reason.by && <><AgentTag by={h.reason.by} /> · </>}{h.reason.reason}</p>}
      </div>
      {talks && talking && <Talk rv={rv} h={h} talks={talks} busy={busy} onAct={onAct} onAsk={onAsk} />}
      {expanded && h.next && <div className="ae-ctx" role="row"><div><HunkText text={h.next} render={render} /></div></div>}
    </>
  )
}

/** 묻기 단추: 말풍선과 물은 수. 사용자가 볼 답이 왔으면 수가 주황(사용자 차례) */
function TalkButton({ talks, on, onClick }: { talks: CommentEntry[]; on: boolean; onClick(): void }) {
  const turn = talkTurn(talks)
  const tip = turn === 'user' ? t('묻기 — 답이 왔습니다', 'Ask: an answer arrived') : turn === 'agent' ? t('묻기 — 에이전트의 답을 기다립니다', 'Ask: waiting for the agent') : t('묻기 — 왜 바꾸었는지 묻거나 다시 고쳐 달라고 합니다', 'Ask why it changed, or ask for another revision')
  return (
    <IconButton on={on} className="ae-talk-btn" data-ui="묻기 버튼" data-tip={tip} aria-label={tip} aria-expanded={on} onClick={onClick}>
      {Icon.comment}{talks.length > 0 && <span className={`ae-talk-n${turn === 'user' ? ' rail-count' : ''}`}>{talks.length}</span>}
    </IconButton>
  )
}

/** ⋯ 메뉴: 고치기 · 되돌리기 */

/**
 * 바뀐 곳 아래의 대화 (10/14 시안, 피드백과 같은 부품): 내 질문 · 수정은 오른쪽, 에이전트의 답은 왼쪽.
 * 질문은 답만 받고, 수정은 에이전트가 그 문단을 다시 고치게 하며, 승인은 줄의 승인과 같다. 에이전트 차례에는 입력란 대신 기다림 한 줄.
 */
function Talk({ rv, h, talks, busy, onAct, onAsk }: { rv: EditReview; h: EditHunk; talks: CommentEntry[]; busy: boolean; onAct(h: EditHunk, a: EditAction): Promise<boolean>; onAsk(h: EditHunk, kind: EditAsk, text: string): Promise<boolean> }) {
  const draft = useHunkDraft(rv, h, 'ask'), text = draft.text ?? ''
  const [sending, setSending] = useState(false)
  const typed = !!text.trim()
  const send = (kind: EditAsk) => {
    setSending(true)
    void onAsk(h, kind, text).then((ok) => { if (ok) draft.close() }).finally(() => setSending(false))
  }
  let revision = 0
  return (
    <div className="ae-talk" role="row" data-ui="고침 대화">
      {talks.length > 0 && (
        <ul className="fbp-thread">
          {talks.map((c) => {
            if (c.edit === '수정') revision++
            return (
              <Fragment key={c.id}>
                <SayCard me ui="사용자 글" name={t('사용자', 'User')} tag={c.edit === '수정' ? t(`${revision}번째 수정`, `Revision ${revision}`) : t('질문', 'Question')} when={talkWhen(c.id)}>
                  <MemoText text={c.body} />
                </SayCard>
                {c.answers.map((a, i) => a.by === '앱'
                  ? <li key={i} className="fbp-say-wait muted">{a.body}</li>
                  : a.by === '사용자'
                    // 기록 탭에서 이어 쓴 글 (10/15)
                    ? <SayCard key={i} me ui="사용자 글" name={t('사용자', 'User')} when={talkWhen(a.at)}><MemoText text={a.body} /></SayCard>
                  : (
                    <SayCard key={i} me={false} ui="에이전트 글" name={<AgentTag by={a.by} />} tag={c.edit === '수정' ? t('다시 고침', 'Revised') : t('답만 함', 'Answered only')} when={talkWhen(a.at)}>
                      <MemoText text={answerText(a.body)} />
                    </SayCard>
                  ))}
              </Fragment>
            )
          })}
        </ul>
      )}
      <ComposeBox value={text} onChange={draft.write} placeholder={t('질문이나 고칠 점', 'Question or what to change')}
        waiting={talkTurn(talks) === 'agent' ? t('에이전트의 답을 기다립니다', 'Waiting for the agent to answer') : undefined}>
        <Button disabled={busy || sending || !typed} onClick={() => send('질문')}>{t('질문', 'Ask')}</Button>
        <Button disabled={busy || sending || !typed} onClick={() => send('수정')}>{t('의견 보내기', 'Send comment')}</Button>
        <Button primary disabled={busy || sending || typed} onClick={() => void onAct(h, 'accept')}>{t('승인', 'Approve')}</Button>
      </ComposeBox>
    </div>
  )
}

/** 수정의 답은 before/after 고침을 빼고 설명만 (고친 글은 위 후 칸에 보인다) */
function answerText(body: string): string {
  const { text, fixes } = splitNoteFixes(body)
  return fixes.length ? `${text.trim()}\n\n${t(`(고침 ${fixes.length}곳은 위 후 칸에 반영)`, `(${plural(fixes.length, 'change')} shown in the After column above)`)}`.trim() : body
}

/** 서버는 세계 표준시로 적는다. 이 컴퓨터의 시각으로 보인다 */
const when = (iso: string) => shortStamp(localStamp(Date.parse(iso)))
/** 그린 글로 볼 수 있는 대상: 개념노트(Markdown 본문)와 .md 노트. LaTeX 노트는 원문 그대로 */
const isMarkdown = (tg: EditTarget) => tg.kind === 'concept' || tg.file.endsWith('.md')
// 연구노트는 그 프로젝트의 화면에서만 보이므로 프로젝트 이름 없이 파일만 (10/14)
const whereOf = (tg: EditTarget) => (tg.kind === 'concept' ? t('개념노트', 'Concept note') : tg.file)
export function routeOfTarget(tg: EditTarget): Route {
  if (tg.kind === 'concept') return { page: 'library', topic: tg.id }
  return { page: 'part', rid: tg.rid, file: tg.file }
}
const openTargetOf = (tg: EditTarget) => go(routeOfTarget(tg))

/** 바뀐 글에서 찾기용 한 조각: 수식 · 꾸밈 기호를 빼고 앞의 낱말 몇 개 */
export function hunkSnippet(text: string): string {
  const plain = text.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g, ' ').replace(/\\[a-zA-Z]+\*?(\{[^}]*\})?/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[\s>#*+-]+|[*_`~]/gm, '').replace(/\s+/g, ' ').trim()
  const words = plain.split(' ').filter(Boolean)
  let out = ''
  for (const w of words) { if ((out + ' ' + w).trim().length > 40) break; out = (out + ' ' + w).trim() }
  return out.length >= 8 ? out : ''
}

/**
 * 노트에서 이 자리로 (10/19 결정 "수정 검토 두 표"): 노트를 열고, 본문에서 바뀐 글 첫머리를 찾아 그 문단을 가운데로 잠깐 테두리.
 * 못 찾으면(LaTeX 편집기 등) 노트가 알린 목차에서 든 절로 간다.
 */
function revealHunk(tg: EditTarget, h: EditHunk) {
  go(routeOfTarget(tg))
  if (isInfo(h.current)) return // 정보는 본문에 자리가 없다: 노트만 연다
  const snippet = hunkSnippet(h.current || h.base)
  const want = h.section?.split(' › ').pop()?.trim()
  let tries = 0
  const tick = () => {
    tries++
    const hit = snippet ? [...document.querySelectorAll<HTMLElement>('.ob-md p, .ob-md li, .ob-md h1, .ob-md h2, .ob-md h3, .ob-md h4, .ob-md td')]
      .find((el) => !el.closest('.ae-page') && el.textContent!.replace(/\s+/g, ' ').includes(snippet)) : undefined
    if (hit) {
      hit.classList.add('ae-flash')
      hit.scrollIntoView({ block: 'start' })
      setTimeout(() => hit.classList.remove('ae-flash'), 1600)
      return
    }
    const toc = noteToc()
    if (want && toc && tries > 8) {
      const i = toc.sections.findIndex((x) => x.title.replace(/^[\dA-Z]+(\.\d+)*\.?\s+/, '') === want || x.title === want)
      if (i >= 0) { toc.jump(i); return }
    }
    if (tries < 30) setTimeout(tick, 100)
  }
  setTimeout(tick, 100)
}

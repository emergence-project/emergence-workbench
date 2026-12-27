import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { agentEditsApi, type EditAction, type EditHunk, type EditReview, type EditReviewRow, type EditTarget } from './api'
import { BundleHead, keptLine, useBundles } from './EditBundles'
import { hunkKeys, useHunkDraft, useSettledDrafts } from './hunkEdit'
import { openKeys } from './reviewItems'
import { LeftDrafts } from './LeftDrafts'
import { useConceptRender } from './conceptRender'
import { useEditRender } from './editRender'
import { onlySpacing, paintDiff } from './diffPaint'
import { LIBRARY_SCOPE, SuggestionCard } from './SuggestionReview'
import { claimLinks, LIBRARY_RID } from '@rw/core'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { ClaimSources } from './ClaimSources'
import { InfoEdit, InfoText } from './ConceptInfoDiff'
import { ObsidianMarkdown, type RenderOptions } from './ObsidianMarkdown'
import { useAgentEdits } from './projectQueries'
import { qk } from './queries'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { go } from './router'
import { openSuggestionReview } from './suggestionView'
import { Button, IconButton, TextButton } from './parts/Button'

/**
 * 기록 안의 수정 검토 (10/28 사용자 정정 "이동하지 않고 사이드바에서"): 기록의 대화가 고친 노트의 바뀐 곳을 기록 아래에 펼친다.
 * 좁은 칸이라 전 · 후를 위아래로 두고, 승인 · 거절 · 수정은 수정 검토 화면과 같은 일을 한다(같은 API).
 * 내가 쓴 문단을 고친 것은 파일에 쓰이지 않고 제안으로 남는다(agentSuggest). 에이전트 대화에서는 그 제안 카드도 여기에 보이고 (11/23: 펼치면 비어 보였다),
 * 기록 칸에서는(cards = false, 12/1 사용자 결정 「기록 = 대화, 정할 고침은 수정 검토」) 카드 대신 몇 개가 어디서 기다리는지 한 줄로 알린다.
 * 에이전트 대화에서도 카드는 그 대화가 진행 중일 때만 둔다 (12/8 사용자 결정 #925, 12/9 「진행 중 = 보관하지 않은 대화」): 진행 중이면 대화에서 바로 답하고,
 * 보관한 대화(archived, 다른 컴퓨터의 대화도)면 「수정 검토에서 보기 ›」 한 줄이 그 노트를 열고 오른쪽 「수정 검토」 칸의 그 제안으로 간다
 */
/** 고친 대상의 저장소 기준 파일: 프로젝트 노트는 그 파일, 개념노트는 라이브러리의 concepts/<id>.md */
const targetFile = (t: EditTarget): string => (t.kind === 'note' ? t.file : `concepts/${t.id}.md`)

export function InlineEdits({ rid, files, cards = true, archived = false }: { rid: string; files: string[]; cards?: boolean; archived?: boolean }) {
  // 라이브러리 대화의 고침은 library 범위에서 (개념노트)
  const edits = useAgentEdits(rid === LIBRARY_RID ? LIBRARY_SCOPE : rid).data, reviews = edits?.reviews
  const options = useConceptRender(rid)
  // 옛 배치(notes/)와 주제 폴더 경로가 섞여도 노트 폴더 이름으로 맞춘다 (수정 검토의 고친 대화 줄과 같게)
  const folder = (f: string) => f.split('/').slice(-2).join('/')
  const mine = (f: string) => files.some((x) => x === f || folder(x) === folder(f))
  // 개념노트도 같은 목록에 (명세 70 9번): 라이브러리 대화가 고친 파일은 concepts/<id>.md
  const rows = reviews?.filter((r) => mine(targetFile(r.target))) ?? []
  const held = edits?.suggestions.filter((s) => mine(targetFile(s.target))) ?? []
  if (!reviews) return <p className="muted ie-empty">…</p>
  const left = <LeftDrafts match={(tg) => (tg.kind === 'concept' ? rid === LIBRARY_RID : tg.rid === rid) && mine(targetFile(tg))} open={openKeys(reviews, edits.suggestions)} />
  const first = held[0]
  const openHeld = () => {
    if (!first) return
    go(first.target.kind === 'note' ? { page: 'part', rid, file: first.target.file } : { page: 'library', topic: first.target.id })
    openSuggestionReview(first.id)
  }
  if (held.length) return <div className="ie" data-ui="기록 안 수정 검토">{left}{rows.map((r) => <InlineReview key={r.key} row={r} rid={rid} />)}{cards && !archived
    ? held.map((s) => <SuggestionCard key={s.id} s={s} rid={rid} options={options} />)
    : cards
      ? <p className="muted ie-held" data-ui="대화 안 제안 안내">{t(`제안 ${held.length}개가 기다립니다.`, `Waiting: ${plural(held.length, 'suggestion')}.`)} <TextButton type="button" data-ui="대화 안 제안 열기" onClick={openHeld}>{t('수정 검토에서 보기', 'Open in edit review')} ›</TextButton></p>
      : <p className="muted ie-held" data-ui="기록 안 제안 안내">{t(`제안 ${held.length}개가 기다립니다.`, `Waiting: ${plural(held.length, 'suggestion')}.`)} <TextButton type="button" onClick={() => go({ page: 'edits', rid })}>{t('수정 검토에서 보기', 'Open in edit review')} ›</TextButton></p>}</div>
  if (!rows.length) return <>{left}<p className="muted ie-empty">{t('정할 제안이 없습니다 (모두 승인했거나 거절함).', 'No suggestions left to decide (all approved or rejected).')}</p></>
  return <div className="ie" data-ui="기록 안 수정 검토">{left}{rows.map((r) => <InlineReview key={r.key} row={r} rid={rid} />)}</div>
}

/** 노트 하나의 작은 검토. 목록의 줄(row)이 바뀌면(다른 자리에서 승인 · 새 고침) 다시 읽는다 */
function InlineReview({ row, rid }: { row: EditReviewRow; rid: string }) {
  const { key: k, title } = row
  const client = useQueryClient()
  const [rv, setRv] = useState<EditReview | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const render = useEditRender(row.target, useConceptRender(rid))
  const load = () => { agentEditsApi.review(k).then((r) => setRv(r.review)).catch((e: Error) => setFail(e.message)) }
  useEffect(load, [k, row.updated, row.changes])
  const bundles = useBundles(rv)
  const hunks = rv?.hunks ?? [], scopes = hunkKeys(hunks), scopeOf = (h: EditHunk) => scopes[hunks.findIndex((x) => x.id === h.id)] ?? h.id
  useSettledDrafts(k, rv)
  const run = async (decide: (rv: EditReview) => Promise<{ review: EditReview | null; kept?: number }>): Promise<boolean> => {
    if (!rv) return false
    setBusy(true); setFail(null)
    try {
      const r = await decide(rv)
      setRv(r.review)
      if (r.kept) setFail(keptLine(r.kept))
      void client.invalidateQueries({ queryKey: qk.agentEdits(rid === LIBRARY_RID ? LIBRARY_SCOPE : rid) })
      return true
    } catch (e) {
      setFail(/409|바뀌었|changed/.test((e as Error).message) ? t('그사이 노트가 바뀌었습니다. 다시 읽었습니다.', 'The note changed in the meantime. Read it again.') : (e as Error).message)
      load()
      return false
    } finally { setBusy(false) }
  }
  const act = (h: EditHunk, action: EditAction, text?: string) => run((v) => agentEditsApi.decide(k, v.hash, h.id, action, text))
  if (rv === undefined) return null
  if (rv === null) return <p className="muted ie-empty">{t('이 노트의 고침은 모두 검토했습니다.', 'All edits to this note are reviewed.')}</p>
  return (
    <div className="ie-note">
      {/* 머리: 노트 이름 · 제안 수, 오른쪽 넓게 보기 (자세히 볼 때만 수정 검토 화면으로, 10/28 사용자 답) */}
      <div className="ie-title">
        <span className="ie-name" title={title}>{title}</span>
        <span className="muted ie-count">{t(`제안 ${rv.hunks.length}`, plural(rv.hunks.length, 'suggestion'))}</span>
        <span className="sp" />
        <IconButton sm data-ui="넓게 보기" data-tip={t('수정 검토에서 넓게 보기', 'Open wide in edit review')} aria-label={t('넓게 보기', 'Open wide')} onClick={() => go({ page: 'edits', rid, key: k })}>{Icon.widen}</IconButton>
      </div>
      {fail && <p className="error ie-fail">{fail}</p>}
      {bundles.map((x) => (
        <section key={x.b.id} className="ie-bundle">
          <BundleHead x={x} small busy={busy} onAct={(b, action) => void run((v) => agentEditsApi.decideBundle(k, v.hash, b.id, action))} />
          {x.open && x.hunks.map((h) => <InlineHunk key={scopeOf(h)} rv={rv} rid={rid} h={h} busy={busy} render={rv.target.kind === 'concept' || (rv.target.kind === 'note' && rv.target.file.endsWith('.md')) ? render : undefined} onAct={act} />)}
        </section>
      ))}
    </div>
  )
}

function Text({ text, render }: { text: string; render?: RenderOptions }) {
  return render ? <div className="ae-text ae-md"><ObsidianMarkdown text={text.replace(/\s*\\label\{[^}]*\}/g, '')} options={render} /></div> : <pre className="ae-text">{text}</pre>
}

/** 제안 하나: 든 절 · 전(옅게) · 후, 오른쪽 위 아이콘 수정 · 거절 · 승인 (차례와 이름은 문서 옆 「수정 검토」 칸과 같다, 12/27) */
function InlineHunk({ rv, rid, h, busy, render, onAct }: { rv: EditReview; rid: string; h: EditHunk; busy: boolean; render?: RenderOptions; onAct(h: EditHunk, a: EditAction, text?: string): Promise<boolean> }) {
  const edit = useHunkDraft(rv, h, 'edit'), editing = edit.text
  const [epoch, setEpoch] = useState(0)
  /** 문단이 아니라 개념노트의 정보(머리말 네 칸)가 바뀐 곳 (12/23) */
  const info = isInfo(h.current)
  const baseRef = useRef<HTMLDivElement>(null)
  const curRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (baseRef.current && curRef.current && h.base && h.current && !info) paintDiff(baseRef.current, curRef.current)
  }, [h.base, h.current, render, editing === null, epoch]) // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { edit.close(); setEpoch((n) => n + 1) }
  const sources = rid === LIBRARY_RID ? [] : claimLinks(h.current)
  return (
    <div className="ie-hunk" data-ui="기록 안 바뀐 곳">
      <div className="ie-head">
        <span className="ie-sec muted" title={h.section}>{h.section?.split(' › ').pop() ?? t('제목 앞', 'Before the first heading')}</span>
        <span className="sp" />
        {editing === null && <>
          <IconButton sm disabled={busy} data-ui="고치기 버튼" data-tip={t('수정', 'Edit')} aria-label={t('수정', 'Edit')} onClick={() => edit.write(h.current)}>{Icon.pencil}</IconButton>
          <IconButton sm disabled={busy} data-ui="되돌리기 버튼" data-tip={t('거절', 'Reject')} aria-label={t('거절: 이 부분만 수정 전 글로 되돌립니다', 'Reject: put back the text from before the edit, for this part only')} onClick={() => void onAct(h, 'revert')}>{Icon.x}</IconButton>
          <IconButton sm disabled={busy} data-ui="승인 버튼" data-tip={t('승인', 'Approve')} aria-label={t('승인: 이 고침을 받아들입니다 (파일은 그대로)', 'Approve: accept this edit (the file stays as it is)')} onClick={() => void onAct(h, 'accept')}>{Icon.approve}</IconButton>
        </>}
      </div>
      {sources.length > 0 && <p className="ie-source muted" data-ui="출처 줄">{t('출처 링크', 'Source link')}: <ClaimSources rid={rid} refs={sources} /></p>}
      <div className="ie-base" ref={baseRef} key={`b${epoch}`}>
        {info ? <InfoText text={h.base} other={h.current} side="del" /> : h.base ? <Text text={h.base} render={render} /> : <p className="ae-none">{t('새 문단', 'New paragraph')}</p>}
      </div>
      <div className="ie-cur">
        {editing !== null ? <>
          {info ? <InfoEdit value={editing} onChange={edit.write} />
            : <textarea className="ae-edit" aria-label={t('고칠 글', 'Text to edit')} value={editing} readOnly={busy} rows={Math.min(12, Math.max(3, editing.split('\n').length + 1))} onChange={(e) => edit.write(e.target.value)} autoFocus />}
          {edit.moved && <><p className="error-text" role="alert">{t('적는 사이 이 문단이 바뀌었습니다. 저장하면 아래의 지금 글을 덮어씁니다.', 'This paragraph changed while you were writing. Saving overwrites the current text below.')}</p>{h.current ? <Text text={h.current} render={render} /> : <p className="ae-none">{t('지운 문단', 'Removed paragraph')}</p>}</>}
          <div className="ie-edit-acts">
            <Button sm disabled={busy} onClick={close}>{t('취소', 'Cancel')}</Button>
            <Button sm primary disabled={busy} onClick={() => void onAct(h, 'edit', editing).then((ok) => { if (ok) close() })}>{t('저장', 'Save')}</Button>
          </div>
        </> : <div ref={curRef} key={`c${epoch}`}>
          {info ? <InfoText text={h.current} other={h.base} side="add" /> : h.current ? <Text text={h.current} render={render} /> : <p className="ae-none">{t('지운 문단', 'Removed paragraph')}</p>}
          {onlySpacing(h.base, h.current) && <p className="ae-none">{t('띄어쓰기 · 줄바꿈만 바뀜', 'Only spacing or line breaks changed')}</p>}
        </div>}
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { appDocsApi } from '../api'
import { monthDay } from '../format'
import { t } from '../i18n'
import { NowRow } from '../OverviewWidgets'
import { TextButton } from '../parts/Button'
import { Empty } from '../parts/Empty'
import { FindBox } from '../parts/FindBox'
import { qk } from '../queries'
import { usePhone } from '../phoneLayout'
import { go } from '../router'
import { claimsOn, useSpecClaims } from './claims'
import { HomeBox, sourceName, Sec } from './docParts'
import { Reading } from './DocView'
import { kindOf } from './kinds'
import type { DocsModel } from './model'
import { askEdit, useDrafts } from './drafts'
import { DoneButton, useDevStatus } from './StatusPages'
import { TURN, turnCount, type DocTurn } from './turns'

/** 문서 홈 (명세 133): 내가 답하고 확인하고 승인하는 곳은 여기 하나다. 줄의 수를 더하면 구역의 수이고, 레일 · 왼쪽 목록 · 알림 종의 수와 같다 (turns.ts) */
const SHORT = 3, RECENT = 10

export function DocsHome({ model }: { model: DocsModel }) {
  const [find, setFind] = useState('')
  return <>
    <div className="ad-find"><FindBox value={find} placeholder={t('제목 · 파일 이름 · 본문', 'Title, file name or text')} aria-label={t('앱 문서 찾기', 'Search the app docs')} data-ui="앱 문서 찾기" onChange={(e) => setFind(e.target.value)} /></div>
    {find.trim() ? <Found model={model} query={find.trim()} /> : <div className="ad-home"><Turns model={model} /><Recent model={model} /></div>}
  </>
}

function Turns({ model }: { model: DocsModel }) {
  return <HomeBox ui="내 차례" name={t('내 차례', 'Your turn')} turn={turnCount(model.turns)}>
    {!model.turns.length && <Empty>{t('기다리는 것이 없습니다', 'Nothing is waiting for you')}</Empty>}
    {TURN.map((x) => <TurnGroup key={x.kind} model={model} kind={x} rows={model.turns.filter((r) => r.kind === x.kind)} />)}
    <Drafts model={model} />
  </HomeBox>
}
/** 저장하지 않은 글: 이 컴퓨터에만 있어 내 차례의 수에 넣지 않는다. 폰에서는 원문을 고치지 않아 보이지 않는다 */
function Drafts({ model }: { model: DocsModel }) {
  const drafts = useDrafts(), phone = usePhone()
  if (phone || !model.editable || !drafts.length) return null
  return <ul className="now-list" data-ui="고치다 만 글">
    <li className="side-label">{t('고치다 만 글', 'Unfinished edits')} {drafts.length}<span className="ad-note"> · {t('이 컴퓨터에만 있습니다', 'Only on this computer')}</span></li>
    {drafts.map((d) => <NowRow key={d.path} ui="고치다 만 글 줄" item={d.title} full={d.title} onOpen={() => { askEdit({ path: d.path, how: 'edit' }); go({ page: 'docs', view: 'doc', id: d.path }) }} title={d.title} sub={[kindOf(model, d.path), t('저장하지 않음', 'Not saved')].join(' · ')} end={<span className="due">{t('이어서 수정 ›', 'Go on editing ›')}</span>} />)}
  </ul>
}
/** 승인할 글과 내가 할 일은 모두, 나머지는 세 줄까지 보이고 펼친다 */
function TurnGroup({ model, kind: { kind, ui, name, note }, rows }: { model: DocsModel; kind: (typeof TURN)[number]; rows: DocTurn[] }) {
  const [all, setAll] = useState(false), claims = useSpecClaims()
  if (!rows.length) return null
  const long = (kind === 'ask' || kind === 'check') && rows.length > SHORT + 1, shown = long && !all ? rows.slice(0, SHORT) : rows
  const sub = (x: DocTurn) => {
    const at = x.kind === 'approve' ? model.row(x.path, x.from)?.sources[0] : undefined, doc = x.doc === 'goal' ? t('목표', 'Goal') : x.doc === 'spec' ? t('명세', 'Spec') : x.doc === 'chat' ? t('대화', 'Chat') : t('할 일', 'To-do')
    return x.kind === 'mine' || x.kind === 'report' || x.kind === 'merge' ? undefined : x.why ? [kindOf(model, x.path), x.why].filter(Boolean).join(' · ') : [doc, x.of, at && sourceName(at), x.n > 1 && `${name} ${x.n}`].filter(Boolean).join(' · ')
  }
  // 줄 끝: 내가 할 일은 「했음」, 쓴 대화가 있는 승인할 글은 그 대화, 나머지는 여는 표시
  const stop = (e: { stopPropagation(): void }) => e.stopPropagation()
  const end = (x: DocTurn) => {
    if (kind === 'mine' && model.editable && x.to.page === 'docs' && x.to.id) return <span onClick={stop} onKeyDown={stop}><DoneButton id={x.to.id} /></span>
    const at = kind === 'approve' ? model.row(x.path, x.from)?.sources[0] : undefined
    const chat = kind !== 'approve' ? undefined : at?.kind === 'chat' ? at.name : claimsOn(claims, x.path).flatMap(({ holder: h }) => (h.kind === 'chat' && !h.machine ? [h.id] : []))[0]
    return chat ? <span onClick={stop} onKeyDown={stop}><TextButton sm muted data-ui="쓴 대화" onClick={() => go({ page: 'agent', id: chat })}>{t('대화 ›', 'Conversation ›')}</TextButton></span> : <span className="due" aria-hidden>›</span>
  }
  return <ul className="now-list" data-ui={ui}>
    <li className="side-label">{name} {turnCount(rows)}{note && <span className="ad-note"> · {note}</span>}</li>
    {shown.map((x) => <NowRow key={x.key} ui="내 차례 글 줄" item={x.title} full={x.title} onOpen={() => go(x.to)} mark={<span className="g blocked" role="img" aria-label={t('내 차례', 'Your turn')} />} title={x.title} sub={sub(x)} end={end(x)} />)}
    {long && <li><TextButton sm className="muted ad-more" data-ui="모두 보기" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('세 줄만 보기 ▴', 'Show three ▴') : kind === 'check' ? t(`명세 ${rows.length}개 모두 보기 ▾`, `Show all ${rows.length} specs ▾`) : t(`${rows.length}개 모두 보기 ▾`, `Show all ${rows.length} ▾`)}</TextButton></li>}
  </ul>
}

function Recent({ model }: { model: DocsModel }) {
  const { data, isPending } = useDevStatus()
  const cards = (data?.recent ?? []).flatMap((p) => model.card(p) ?? []).slice(0, RECENT)
  return <HomeBox ui="최근 바뀐 글" name={t('최근 바뀐 글', 'Recently changed')}>
    {isPending ? <Reading /> : !cards.length ? <Empty>{t('아직 글이 없습니다', 'No docs yet')}</Empty>
      : <ul className="now-list">{cards.map((c) => <NowRow key={c.path} ui="최근 바뀐 글 줄" item={c.title} full={c.title} onOpen={() => go(c.to)} title={c.title} sub={kindOf(model, c.path)} end={c.updated && <span className="due">{monthDay(c.updated)}</span>} />)}</ul>}
  </HomeBox>
}

/** 찾은 글. 친 뒤 잠깐 멈추면 묻는다 */
function Found({ model, query }: { model: DocsModel; query: string }) {
  const [q, setQ] = useState(query)
  useEffect(() => { const id = setTimeout(() => setQ(query), 200); return () => clearTimeout(id) }, [query])
  const r = useQuery({ queryKey: qk.appDocsSearch(q), queryFn: () => appDocsApi.search(q), staleTime: 30_000, placeholderData: keepPreviousData })
  const hits = (r.data?.hits ?? []).flatMap((h) => { const card = model.card(h.path); return card ? [{ ...h, card }] : [] })
  if (r.isPending) return <Reading />
  if (r.isError) return <Empty>{r.error.message}</Empty>
  return <Sec ui="찾은 글" name={t('찾은 글', 'Found')} n={hits.length + r.data.more}>
    {!hits.length && <Empty>{t('찾은 글이 없습니다', 'No docs found')}</Empty>}
    <ul className="now-list">{hits.map(({ card, line }) => <NowRow key={card.path} ui="찾은 글 줄" item={card.title} full={card.path} onOpen={() => go(card.to)} title={card.title} sub={[kindOf(model, card.path), line ?? card.path.slice(card.path.lastIndexOf('/') + 1)].filter(Boolean).join(' · ')} />)}</ul>
    {r.data.more > 0 && <p className="muted">{t(`${r.data.more}개가 더 있습니다. 낱말을 더 적어 좁힙니다.`, `${r.data.more} more. Add a word to narrow it down.`)}</p>}
  </Sec>
}

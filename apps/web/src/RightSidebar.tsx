import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { SendArea, SendBox } from './parts/SendArea'
import { ConflictError, fileLastChange, notesApi, type NoteCategory, type NoteHeadPatch, type NoteLinks, type NoteRow, type ProjectKind, type Statement, type Topic, LIMITS } from './api'
import { descriptionLines, MathText } from './parts/cardParts'
import { BasicInfo, InfoEditButton, InfoFacts, infoEditTip, lastChangeText, useLastChange } from './DocInfo'
import { useConceptMacros } from './conceptMacros'
import { Icon } from './icons'
import { shortLabel } from './notes'
import { LOOSE_NOTES_LABEL, NO_KIND_LABEL, NOTE_KIND_LABEL, noteKindChoices } from './noteKinds'
import { HistoryButton, NoteHistorySide, setNoteHistory, useNoteHistory } from './NoteHistory'
import { PluginInfoSections } from './plugins'
import { setInfoEditing, setInfoLeave, toggleInfoEditing, useInfoEditing, useInfoTools, useInfoToolsOwner, useRecordsWide, useRightMode, useRightSlotsOwner, type RightMode } from './noteScreen'
import { InfoViewTabs, InfoViews, LinkGroup, NoLinks, useInfoViewHead } from './InfoViews'
import { go, type Route } from './router'
import { StatusDot } from './parts/StatusDot'
import { SuggestionReviewPane, useReviewItems } from './ReviewPane'
import { useReviewHere } from './suggestionView'
import { store, strings } from './store'
import { josa, t } from './i18n'
import { SideTerminalClose, TerminalPane, useTerminalAvailable } from './TerminalPane'
import { Empty } from './parts/Empty'
import { Select } from './parts/Select'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'

/**
 * 오른쪽 사이드바: 정보 · 기록 · 수정 검토 · 에이전트 (10/22 안 A, 수정 검토 칸은 12/1). 칸은 오른쪽 레일로 고른다(11/28, RightRail.tsx. 11/24~11/27에는 사이드바 맨 위 아이콘 줄). 칸을 바꿔도 적던 내용은 남긴다.
 * 맨 위는 머리줄(칸 이름, 탭 바와 같은 높이)이다. 에이전트 칸은 대화 머리가 그 자리를 쓴다.
 * 에이전트 탭은 이 프로젝트의 대화(레일 › 에이전트와 같은 목록)이고, 패널 자리를 작업 화면 아래로 옮겼으면 그 자리를 알린다.
 * 터미널 칸(terminalRid가 있고 이 컴퓨터에서 연 화면일 때)은 그 프로젝트 폴더의 셸로, 코드 블록 「터미널에서 실행」만 연다(상단바 아이콘은 11/23에 뺌). 한 번 열면 다른 갈래로 가도 셸을 그대로 둔다
 */
export function RightSidebar({ info, records, agent, terminalRid, ownSlots = true }: {
  /** 열린 것의 정보. null이면 정보 칸이 없다(레일에 버튼도 없다) */
  info: ReactNode | null; records: ReactNode; agent?: ReactNode; terminalRid?: string
  /** false면 칸 목록을 바깥 화면이 알린다(사이드바가 닫혀 있어도 레일이 그 화면의 칸을 보이게) */
  ownSlots?: boolean
}) {
  const chosen = useRightMode()
  // 열린 것이 제안 · 에이전트 고침을 받는 문서(Markdown 노트 · 개념노트)면 수정 검토 칸이 있다 (12/1, ReviewPane.tsx. 어느 문서인지는 그 화면이 suggestionView로 알린다)
  const review = useReviewHere()
  const terminal = useTerminalAvailable() && !!terminalRid
  // 에이전트 · 터미널 탭이 없는 사이드바(개념노트 화면 안 등)에서는 정보를 보인다
  const wanted = (chosen === 'agent' && !agent) || (chosen === 'terminal' && !terminal) || (chosen === 'review' && !review) ? 'info' : chosen
  const mode = wanted === 'info' && info === null ? 'records' : wanted
  const [termOpened, setTermOpened] = useState(false)
  useEffect(() => { if (mode === 'terminal') setTermOpened(true) }, [mode])
  // 터미널은 레일에 두지 않는다(11/23: 터미널은 에이전트 대화 창 안). 코드 블록 「터미널에서 실행」(openRight)만 이 칸을 연다
  const modes: RightMode[] = [...(info === null ? [] : ['info' as const]), 'records', ...(review ? ['review' as const] : []), ...(agent ? ['agent' as const] : [])]
  useRightSlotsOwner(ownSlots ? modes : null)
  const tools = useInfoTools()
  const history = useNoteHistory()
  const editing = useInfoEditing()
  const recordsWide = useRecordsWide()
  // 「수정 검토」 칸 (12/1 시안 11절 나): 지금 문서의 기다리는 제안 · 에이전트 고침. 머리줄의 수는 정할 것의 수(레일의 주황 수와 같다)
  const waiting = useReviewItems().count
  const viewHead = useInfoViewHead()
  return (
    <div className="rs" data-ui="오른쪽 사이드바">
      {(mode === 'info' || mode === 'records' || mode === 'review') && <div className="rs-head rs-name" data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{mode === 'review' ? <>{t('수정 검토', 'Edit review')}{waiting > 0 && <span className="rs-name-n">{waiting}</span>}</> : mode === 'info' ? viewHead ?? t('정보', 'Info') : t('기록', 'Records')}</span>
        {/* 노트 문서는 보기 단추 셋(정보 · 링크 · 인용한 논문)과 ⋯(이력 보기), 연필은 기본정보 줄 끝 (명세 70 정보 패널, InfoViews.tsx) */}
        {mode === 'info' && viewHead && <InfoViewTabs history={tools.history} />}
        {mode === 'info' && !viewHead && tools.history && <HistoryButton on={history.on} onChange={setNoteHistory} />}
        {mode === 'info' && !viewHead && tools.edit && !(tools.history && history.on) && <IconButton on={editing} data-ui="정보 고치기" aria-pressed={editing}
          data-tip={infoEditTip(editing)} aria-label={infoEditTip(false)} onClick={() => void toggleInfoEditing()}>{Icon.pencil}</IconButton>}
        {/* 넓게 보기: 이 칸의 전체 화면(기록 화면)을 왼쪽에서 연다. 지식 라이브러리에는 기록 화면이 없다 */}
        {mode === 'records' && recordsWide && <IconButton data-ui="모두 보기" data-tip={t('기록 화면에서 넓게 보기', 'Open wide in Records')} aria-label={t('넓게 보기', 'Open wide')} onClick={recordsWide}>{Icon.widen}</IconButton>}
      </div>}
      {mode === 'info' && <div className="rs-scroll">{info}</div>}
      {/* 수정 검토 칸은 다른 칸으로 가도 내려 두지 않는다: 적던 의견 칸 · 「다시 제안 중」이 남는다 */}
      {review && <div className="rs-col" hidden={mode !== 'review'}><SuggestionReviewPane /></div>}
      <div className="rs-col" hidden={mode !== 'records'}>{records}</div>
      {mode === 'agent' && agent && <div className="rs-col">{agent}</div>}
      {terminal && (termOpened || mode === 'terminal') && <div className="rs-col" hidden={mode !== 'terminal'}><TerminalPane key={terminalRid} rid={terminalRid} attach tools={<SideTerminalClose />} /></div>}
    </div>
  )
}

/** 노트를 여는 주소: 본문 파일 */
export const routeOfNote = (rid: string, n: Pick<NoteRow, 'type' | 'id' | 'file'>): Route => ({ page: 'part', rid, file: n.file })

/** 설명 글자 수 (줄바꿈은 세지 않는다, 서버와 같게) */
const lengthOf = (s: string) => s.replace(/\n/g, '').length

/** 접어 둔 칸 (data-ui 이름). 이 브라우저에 기억해 다른 노트를 열어도 접힌 채다 */
const FOLD_KEY = 'rw-rs-folded'
const foldedNow = () => new Set(store.get<string[]>(FOLD_KEY, [], strings))

/**
 * 칸 하나: 이름 옆 개수(또는 짧은 도움말), 칸마다 접을 수 있다 (10/5 시안 "오른쪽 사이드바").
 * 목록이 있는 절만 이것으로 접는다(11/30 「화면 결정 모음」 8d). 한 줄 값뿐인 절은 DocInfo.tsx의 InfoFacts.
 * 고치기는 머리줄의 연필 하나로 켠다(11/28). 평소에는 값만 보이고 빈 칸은 보이지 않는다.
 * 확장이 낸 절(item = 플러그인/절)은 이름 오른쪽에 ⋯(act)이 온다
 */
function Section({ label, count, hint, className, children, ui, item, act }: {
  label: string; count?: number; hint?: string; className?: string; children: ReactNode; ui: string; item?: string; act?: ReactNode
}) {
  const fold = item ? `${ui}:${item}` : ui
  const [open, setOpen] = useState(() => !foldedNow().has(fold))
  const toggle = (next: boolean) => {
    setOpen(next)
    const f = foldedNow()
    if (next) f.delete(fold); else f.add(fold)
    store.set(FOLD_KEY, [...f])
  }
  return (
    <details className={`rs-sec${className ? ` ${className}` : ''}`} open={open} data-ui={ui} data-ui-item={item} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== open) toggle(o) }}>
      <summary className="rs-label" title={hint}>
        {label}{count !== undefined && <span className="rs-n">· {count}</span>}
        {act && <span className="rs-sec-act">{act}</span>}
        <span className="chev" aria-hidden>›</span>
      </summary>
      <div className="rs-sec-body">{children}</div>
    </details>
  )
}

/** 소개 정보 칸(AboutInfo.tsx)도 같은 접는 칸을 쓴다 (11/30 문서 정보 칸 한 양식) */
export { Section as InfoSection }

/**
 * 설명 글: 카드와 똑같이 그린다 (`$…$` 안은 KaTeX, "- " 줄은 글머리표).
 * 공유 기호 파일의 정의를 쓰고, 그래도 그리지 못하는 수식 조각은 뺀다 — 메모용 그리개는 기호 정의를 읽지 않아 `\Kempe` 같은 명령이 빨간 글로 남았다.
 */
function DescriptionText({ text }: { text: string }) {
  const macros = useConceptMacros()
  return (
    <div className="rs-desc-text">
      {descriptionLines(text).map((l, i) => <div key={i} className={l.bullet ? 'b' : ''}><MathText text={l.text} macros={macros} dropBad /></div>)}
    </div>
  )
}

/** 5개까지 보이고 나머지는 "N개 더 보기"로 그 자리에서 편다 */
function MoreList<T>({ items, render, empty }: { items: T[]; render(x: T): ReactNode; empty: string }) {
  const [all, setAll] = useState(false)
  if (!items.length) return <Empty className="rs-empty">{empty}</Empty>
  const shown = all ? items : items.slice(0, 5)
  return <>
    <ul className="rs-list">{shown.map((x, i) => <li key={i}>{render(x)}</li>)}</ul>
    {items.length > 5 && !all && <TextButton sm muted className="rs-more" onClick={() => setAll(true)}>{t(`${items.length - 5}개 더 보기`, `Show ${items.length - 5} more`)}</TextButton>}
  </>
}

/** 정보 갈래. 머리줄의 시계(이력 보기)가 켜져 있으면 Markdown 노트는 그 파일을 고친 커밋 목록 (11/16 시안 2절 ③′, 시계는 11/28에 노트 머리줄에서 정보 머리줄로) */
export function NoteInfo(props: Parameters<typeof NoteInfoBody>[0]) {
  const history = useNoteHistory()
  const md = props.row.file.endsWith('.md')
  useInfoToolsOwner({ history: md, edit: true })
  useEffect(() => () => { setInfoEditing(false); setInfoLeave(null) }, [])
  return history.on && md ? <NoteHistorySide key={props.row.file} rid={props.rid} file={props.row.file} /> : <NoteInfoBody {...props} />
}

/**
 * 노트 정보 (11/30 「화면 결정 모음」 8f, 문서 정보 칸 한 양식): 맨 위 공통 절 「기본정보」(DocInfo.tsx) — 종류 · 상태와 다시 열 조건 · 요약(설명) · 파일 · 고친 때.
 * 이름은 본문 맨 위에 큰 제목이 있어 숨긴다. 그 아래 노트만의 절: 「노트」(성격 · 주제, 한 줄 값이라 접지 않는 InfoFacts), 본문에 쓴 개념노트 · 이 노트를 인용한 노트 · 증명하는 진술(목록이라 접음).
 * 평소에는 값만, 머리줄 연필을 켜면 고칠 수 있는 칸(요약 · 성격 · 주제)이 비어 있어도 보인다. 계산되는 절은 비면 계속 숨는다
 */
function NoteInfoBody({ rid, row, topics, proves = [], projectKind, version, onChanged, onSaved }: {
  rid: string; row: NoteRow; topics: Topic[]
  /** 이 노트를 증명으로 단 진술 (진술의 proofs) */
  proves?: Statement[]
  /** 프로젝트 성격: 업무 프로젝트면 노트 성격에 설계를 더한다 */
  projectKind: ProjectKind
  version: number
  onChanged(): void; onSaved(m: string): void
}) {
  const [links, setLinks] = useState<NoteLinks | null>(null)
  useEffect(() => { notesApi(rid).links(row.file).then(setLinks).catch(() => setLinks(null)) }, [rid, row.file, version])
  // 고친 때: 파일이 바뀌거나(hash) 알림이 올 때(version) 다시 읽는다
  const last = useLastChange(`${rid}|${row.file}|${row.hash}|${version}`, () => fileLastChange(rid, row.file))
  const editing = useInfoEditing()
  /** 적어 둔 설명 (저절로 뽑은 것은 빈 글로 고치기 시작한다) */
  const written = row.descriptionAuto ? '' : row.description ?? ''
  /** 고치는 중의 설명 글. null이면 고치지 않는 중 */
  const [desc, setDesc] = useState<string | null>(null)
  useEffect(() => setDesc(editing ? written : null), [editing, row.file]) // eslint-disable-line react-hooks/exhaustive-deps
  /** 머리말 고치기. 됐으면 true */
  const patch = (p: NoteHeadPatch, message: string): Promise<boolean> => {
    return notesApi(rid).setHead(row.file, p, row.hash).then(() => { onChanged(); onSaved(message); return true })
      .catch((e: Error) => { onSaved(e instanceof ConflictError ? t('다른 곳에서 노트 정보가 바뀌어 고치지 않았습니다. 다시 해 주세요.', 'The note info changed elsewhere, so nothing was changed. Try again.') : e.message); return false })
  }
  const descOk = desc === null || lengthOf(desc) <= LIMITS.description
  const saveDesc = (v: string) => patch({ description: v }, t('요약을 적었습니다', 'Saved the summary'))
  // 연필을 끌 때: 적던 설명이 달라졌으면 저장하고, 저장하지 못하면 고치는 채로 둔다 (적던 글이 남는다)
  useEffect(() => {
    setInfoLeave(async () => (desc === null || desc === written ? true : descOk ? saveDesc(desc) : false))
    return () => setInfoLeave(null)
  })
  const descKeys = (e: KeyboardEvent) => { if (e.key === 'Escape') setDesc(written) }
  const sendDesc = () => { if (desc !== null && descOk && desc !== written) void saveDesc(desc) }
  const titleOfTopic = (id: string) => topics.find((t) => t.id === id)?.title ?? id
  const rest = topics.filter((t) => !row.topics.includes(t.id))
  const moveUp = (i: number) => { const next = [...row.topics]; [next[i - 1], next[i]] = [next[i]!, next[i - 1]!]; void patch({ topics: next }, i === 1 ? t(`주 주제를 "${titleOfTopic(next[0]!)}"${josa(titleOfTopic(next[0]!), '로')} 바꿨습니다`, `Main topic is now "${titleOfTopic(next[0]!)}"`) : t('주제 순서를 바꿨습니다', 'Changed the topic order')) }
  const kindName = row.kind ? NOTE_KIND_LABEL[row.kind] : NO_KIND_LABEL
  const summary = desc === null
    ? row.description && <div className={row.descriptionAuto ? 'muted' : ''} title={row.descriptionAuto ? t('적은 요약이 없어 본문 첫 문단에서 뽑았습니다', 'No summary written, so the first paragraph is used') : undefined}><DescriptionText text={row.description} /></div>
    : <div>
      <SendArea className="rs-desc-input" rows={4} value={desc} aria-label={t('요약', 'Summary')} placeholder={t('여러 줄로 적고 "- "로 목록을 만듭니다. 비우면 본문 첫 문단을 씁니다.', 'Write several lines. Start a line with "- " for a list. Leave empty to use the first paragraph.')}
        onChange={(e) => setDesc(e.target.value)} onSend={sendDesc} onKeyDown={descKeys} />
      <SendBox className="rs-desc-bar" onSend={sendDesc} onKeyDown={descKeys}>
        <span className={`rs-count${descOk ? '' : ' over'}`}>{lengthOf(desc)}/{LIMITS.description}</span>
        <span className="sp" />
        <Button sm disabled={desc === written} onClick={() => setDesc(written)}>{t('취소', 'Cancel')}</Button>
        <Button primary sm disabled={!descOk || desc === written} onClick={sendDesc}>{t('저장', 'Save')}</Button>
      </SendBox>
    </div>
  const kindTip = row.kindAuto ? t('적지 않아 폴더(calc/)에서 정한 성격입니다', 'Not set, so the kind comes from the folder (calc/)') : undefined
  const kindField = editing
    ? <Select id="rs-kind" aria-label={t('성격', 'Kind')} value={row.kind ?? ''} title={kindTip}
      onChange={(e) => { const k = (e.target.value || null) as NoteCategory | null; void patch({ kind: k }, t(`성격: ${k ? NOTE_KIND_LABEL[k] : NO_KIND_LABEL}`, `Kind: ${k ? NOTE_KIND_LABEL[k] : NO_KIND_LABEL}`)) }}>
      <option value="">{NO_KIND_LABEL}</option>
      {[...new Set([...noteKindChoices(projectKind), ...(row.kind ? [row.kind] : [])])].map((k) => <option key={k} value={k}>{NOTE_KIND_LABEL[k]}</option>)}
    </Select>
    : <span title={kindTip}>{kindName}</span>
  const topicsField = (
    <div className="rs-chips" title={t('첫 번째 주제가 주 주제입니다', 'The first topic is the main topic')}>
      {row.topics.map((id, i) => (
        <Tag key={id} label line={!editing} className="rs-topic" data-ui="주제 이름표" data-ui-item={titleOfTopic(id)}>
          <TextButton type="button" title={t('주제 화면으로', 'Go to topic')} onClick={() => go({ page: 'topic', rid, tid: id })}>{titleOfTopic(id)}</TextButton>
          {editing && i > 0 && <button className="x" title={t('위로 — 앞에 두면 주 주제', 'Move up. The first one is the main topic')} aria-label={t(`위로: ${titleOfTopic(id)}`, `Move up: ${titleOfTopic(id)}`)} onClick={() => moveUp(i)}>↑</button>}
          {editing && <button className="x" title={t('제거', 'Remove')} aria-label={t(`제거: ${titleOfTopic(id)}`, `Remove: ${titleOfTopic(id)}`)} onClick={() => void patch({ topics: row.topics.filter((x) => x !== id) }, t(`주제에서 뺐습니다: ${titleOfTopic(id)}`, `Removed from topic: ${titleOfTopic(id)}`))}>×</button>}
        </Tag>
      ))}
      {row.topics.length === 0 && <span className="muted" title={t(`주제에 넣지 않은 노트는 ${LOOSE_NOTES_LABEL}에 모입니다`, `Notes without a topic are gathered in ${LOOSE_NOTES_LABEL}`)}>{t('없음', 'None')}</span>}
      {editing && rest.length > 0 && (
        <Select className="rs-add" value="" aria-label={t('주제 추가', 'Add topic')} onChange={(e) => e.target.value && void patch({ topics: [...row.topics, e.target.value] }, t(`주제에 넣었습니다: ${titleOfTopic(e.target.value)}`, `Added to topic: ${titleOfTopic(e.target.value)}`))}>
          <option value="">{t('＋ 추가…', '＋ Add…')}</option>
          {rest.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </Select>
      )}
    </div>
  )
  const md = row.file.endsWith('.md')
  const usedList = <MoreList items={links?.bodyConcepts ?? []} empty={t('없음', 'None')}
    render={(c) => <TextButton type="button" onClick={() => go({ page: 'concept', rid, id: c.id })}>{c.title}</TextButton>} />
  const citedByList = <MoreList items={links?.citedBy ?? []} empty={t('없음', 'None')}
    render={(n) => <TextButton type="button" className="rs-note" onClick={() => go(routeOfNote(rid, n))}><StatusDot s={n.status} />{n.title}</TextButton>} />
  const usedHint = t('본문에 [[링크]]로 쓴 개념노트', 'Concept notes linked with [[links]] in the text')
  const citedByHint = t('이 노트로 연결되는 링크를 쓴 노트', 'Notes that link to this note')
  const info = (
    <div className={`note-info${editing ? ' editing' : ''}`} data-ui="노트 정보">
      <BasicInfo
        kind={`${t('노트', 'Note')} · ${row.format === 'tex' ? 'LaTeX' : 'Markdown'}`}
        state={<><StatusDot s={row.status} label />{row.resume && <span className="rs-resume">{t(' · 다시 열 조건: ', ' · Reopen when: ')}{row.resume}</span>}</>}
        summary={summary}
        wide={desc === null ? [] : ['summary']}
        file={<code title={row.file}>{row.file.split('/').filter(Boolean).pop() ?? row.file}</code>}
        changed={lastChangeText(last)}
        act={md ? <InfoEditButton /> : undefined}
      />
      {/* 노트만의 한 줄 값 (접지 않음, 8d). 연필을 켜면 비어 있어도 고르기가 보인다 (8f ②) */}
      <InfoFacts label={t('노트', 'Note')} ui="노트 절" wide={editing ? ['성격', '주제'] : []} rows={[
        ['성격', t('성격', 'Kind'), (editing || row.kind) && kindField],
        ['주제', t('주제', 'Topics'), (editing || row.topics.length > 0) && topicsField],
      ]} />
      {/* Markdown 노트의 링크는 「링크」 보기로 (명세 70 정보 패널). .tex 노트는 보기를 나누지 않는다 */}
      {!md && !!links?.bodyConcepts.length && <Section label={t('본문에 쓴 개념노트', 'Concept notes used')} count={links.bodyConcepts.length} hint={usedHint} ui="쓰는 개념노트">{usedList}</Section>}
      {!md && !!links?.citedBy.length && <Section label={t('이 노트를 인용한 노트', 'Cited by')} count={links.citedBy.length} hint={citedByHint} ui="이 노트를 인용한 노트">{citedByList}</Section>}
      {proves.length > 0 && <Section label={t('증명하는 진술', 'Statements proved')} count={proves.length} hint={t('이 노트를 증명으로 단 진술', 'Statements that list this note as a proof')} ui="증명하는 진술">
        <MoreList items={proves} empty={t('없음', 'None')}
          render={(s) => <TextButton type="button" onClick={() => go({ page: 'statement', rid, sid: s.id })}>{shortLabel(s)}</TextButton>} />
      </Section>}
      {/* 확장이 낸 절은 본체 절 아래에 (자리 info-section, .agents/design/design-system.md 6절 「확장의 자리」) */}
      <PluginInfoSections at={{ scope: 'project', rid, file: row.file }} frame={(f) => <Section label={f.title} ui="확장 정보 절" item={f.key} act={f.more}>{f.body}</Section>} />
    </div>
  )
  if (!md) return info
  // 링크 보기 (명세 70 정보 패널, 개념노트와 같은 묶음): 거는 링크 · 받는 링크 · 노트 없는 링크
  const used = links?.bodyConcepts.length ?? 0
  const by = links?.citedBy.length ?? 0
  const missing = links?.missing ?? []
  const linksBody = <>
    {!used && !by && !missing.length && <NoLinks />}
    <LinkGroup label={t('거는 링크', 'Links out')} count={used} hint={usedHint} ui="거는 링크">{usedList}</LinkGroup>
    <LinkGroup label={t('받는 링크', 'Links in')} count={by} hint={citedByHint} ui="받는 링크">{citedByList}</LinkGroup>
    {/* 이름을 누르면 「아직 없는 노트」 화면 (11/30 결정 2 B) */}
    <LinkGroup label={t('노트 없는 링크', 'Links without a note')} count={missing.length} hint={t('본문의 [[링크]] 가운데 그 이름의 개념노트가 아직 없는 것', '[[Links]] in the text with no concept note of that name yet')} ui="노트 없는 링크 절">
      <div className="cn-facts">{missing.map((n) => <TextButton key={n} data-ui="노트 없는 링크" data-tip={t('이 이름의 개념노트가 아직 없습니다', 'No concept note with this name yet')} onClick={() => go({ page: 'concept', rid, id: n })}>{n}</TextButton>)}</div>
    </LinkGroup>
  </>
  return <InfoViews links={used + by + missing.length} info={info} linksBody={linksBody} />
}

/** 지금 연 것이 노트가 아닐 때 */

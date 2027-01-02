import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { approvableAgain, GOAL_CONDITIONS, goalParts, specAsks, type DocWayWhy, type SpecDoc } from '@rw/core'
import { GuideDecisions } from '../AgentEnvironments'
import { InfoOrAgent } from '../AgentSide'
import { APP_RID, appDocsApi, type AppDocFile, type ChatRow, type SpecClaim } from '../api'
import { openChatInSidebar } from '../agentPanelOpen'
import { CodeView } from '../CodeView'
import { InfoFacts } from '../DocInfo'
import { fileChipClass, FileIcon, FileMark } from '../fileIcons'
import { Icon } from '../icons'
import { flash } from '../flash'
import { EntrustButton } from './Entrust'
import { monthDay } from '../format'
import { lang, t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, IconButton, TextButton } from '../parts/Button'
import { DecideBar } from '../parts/DecideBar'
import { Empty, EmptyBox } from '../parts/Empty'
import { PaneHead } from '../parts/PageHead'
import { Tag } from '../parts/Tag'
import { usePhone } from '../phoneLayout'
import { BarAct } from '../phone/BarAct'
import { useScreenBar } from '../phone/screen'
import { usePickEditOwner, usePickSayOwner } from '../pickEdit'
import { qk } from '../queries'
import { go, href } from '../router'
import { AreaTags, ConditionBar, DocCrumb, LockMark, repoFor, sourceName, SourceLink, StateTags, StatusBand, UnreadBar, useChats, docLinks } from './docParts'
import { AgentLine, AgentLines, claimsOn, useDocTalk, freeUnits, TakeButton, useAppChats, useDocAgent, useSpecClaims } from './claims'
import { CheckList, DoneCheck, evidenceLinks, Uncounted } from './CheckList'
import { courseAsks, type CourseProps } from './Course'
import { LockSteps, LockSwitch } from './LockSwitch'
import { canReopen, Reopen } from './Reopen'
import { DocEdit, inParts, pickedSpot, placeDraft } from './DocEdit'
import { FileMenu } from './DocsSide'
import { DocWords } from './DocWords'
import { docDraft, doneAsking, editAsked, takeBack, useDrafts } from './drafts'
import { FrontForm } from './FrontForm'
import { canSay, GoalBar, GoalSpecs, useBundle } from './GoalBundle'
import { GoalParts, hasGoalParts } from './GoalParts'
import { GoalReport } from './GoalReport'
import { OneFile } from './OneFile'
import { conditionLook, SpecParts } from './SpecParts'
import { SayLayer, SayPath, useSaySend } from './SayParts'
import { pickedSay, startSay } from './says'
import { GUIDES_TAB, type DocsModel, type SpecRow } from './model'
import type { useDocs } from './useDocs'
import { askRoute } from './turns'
import { cutQuotes, docText, specReport, spotOf, withoutRepeats, type Spot } from './text'
import { againNote, ApproveButton, approvalFacts, Changes, ChangedBar, CompareBar, DraftBar, useSend, WordsBar, WriteBar, type Compare } from './write'
import { checkOn, writeOn } from './writes'

const calmScroll = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' as const : 'smooth' as const)
export const Reading = () => <p className="muted">{t('읽는 중…', 'Reading…')}</p>

/** 지금 화면 맨 위에 보이는 글 토막: 편집기를 그 자리에서 연다. 맨 위면 빈 글 */
function lineAt(scroll: HTMLElement | null): string {
  if (!scroll || scroll.scrollTop < 30) return ''
  const top = scroll.getBoundingClientRect().top
  return [...scroll.querySelectorAll('.ob-md :is(h2, h3, p, li)')].find((x) => x.getBoundingClientRect().top >= top)?.textContent?.trim() ?? ''
}

/** 연필이 여는 것: 고칠 수 있는 글이면 모두 편집기 (12/27 통일안). 폰에서는 원문을 고치지 않아 말로 한다 */
export const pencilOpens = (way: ReturnType<DocsModel['way']>, phone: boolean): 'edit' | 'words' | 'read' => (!way || way.way === 'read' ? 'read' : phone ? 'words' : 'edit')

/** 글 한 장, 또는 파일 하나의 미리 보기 (명세 133). 고칠 수 있는 글(core docWay)이면 연필은 글 전체를, 고른 글의 「수정」은 그 자리를 연다 */
export function DocView({ model, path, from, at, list, rightOpen, onSaved }: { model: DocsModel; path: string; from?: string; /** 내 차례에서 온 확인할 것의 번호 */ at?: string; /** 글 목록의 받은 때와 다시 받기: 주소에 초안이 있는 곳이 없을 때 쓴다 */ list?: Pick<ReturnType<typeof useDocs>['query'], 'dataUpdatedAt' | 'isError' | 'refetch'>; rightOpen: boolean; onSaved(m: string): void }) {
  const file = useQuery({ queryKey: qk.appDocFile(path, from), queryFn: () => appDocsApi.file(path, from), staleTime: 30_000 })
  // 글을 찾지 못했는데 글 목록이 그보다 먼저 받은 것이면, 그 뒤에 생긴 초안일 수 있다: 목록을 새로 받아 본 뒤에 오류를 보인다
  const unsure = !from && !!list && file.isError && !list.isError && list.dataUpdatedAt < file.errorUpdatedAt, relist = list?.refetch
  useEffect(() => { if (unsure) void relist?.() }, [unsure, relist])
  const chats = useChats(model.admin), phone = usePhone()
  const row = model.row(path, from), card = model.card(path), place = model.placeOf(path), tab = place && model.tab(place.tab)
  const isDoc = path.endsWith('.md')
  const text = useMemo(() => (isDoc && file.data?.text ? docText(file.data.text) : null), [isDoc, file.data])
  const title = row?.title ?? card?.title ?? text?.heading ?? path
  const locked = file.data?.locked ?? model.locked(path)
  const known = place && (isDoc || card)
  const claims = useSpecClaims(), held = claimsOn(claims, path), talks = useAppChats(model.admin)
  // 새 대화에 붙는 이 글. 초안은 main에 없어 어디에 있는지 함께 적는다
  const attached = { file: path, title: row?.sources[0] ? `${title} (${sourceName(row.sources[0])})` : title, kind: 'file' as const }
  const [opened, setOpened] = useState<string>()
  const agent = useDocAgent(model.admin, attached, onSaved, opened)
  const onTaken = (id: string) => { setOpened(id); if (phone) go({ page: 'agent', id }); else openChatInSidebar(APP_RID, id) }
  // ---------- 고치기 ----------
  const [asking] = useState(() => editAsked(path)), scroll = useRef<HTMLDivElement>(null)
  useEffect(doneAsking, [])
  const [mode, setMode] = useState<'read' | 'edit' | 'words'>(asking ? (phone ? 'words' : asking.how) : 'read'), [line, setLine] = useState(asking?.line), [spot, setSpot] = useState<Spot>(), [compare, setCompare] = useState<Compare | null>(null)
  const draft = useDrafts().find((d) => d.path === path), source = row?.sources[0]
  const way = model.way(path, row?.spec), canEdit = !!way && way.way !== 'read', saved = writeOn(from ? model.writes.filter((w) => w.from === from) : model.writes, path), said = from ? undefined : checkOn(model.checks, path, 'words')
  const opts = useMemo<RenderOptions>(() => ({ href: docLinks(model, path), image: () => undefined }), [model, path])
  const text0 = file.data?.text ?? null, hash = file.data?.hash ?? null
  const course = from ? null : model.course(path)
  const [byBar, setByBar] = useState(false)
  const show = (c: Compare) => { setMode('read'); setCompare(c); setByBar(false) }, back = () => setCompare(null)
  // 소개 화면에서 연필로 왔으면 그 글로 돌아간다
  const home = model.routeOf(path), leave = () => { if (asking?.back && home.page === 'about') go(home); else { setSpot(undefined); setMode('read') } }
  const edit = () => {
    if (from) { flash(t('에이전트가 쓰고 있는 초안입니다. 그 대화에서 고쳐 달라고 말해 주세요', 'An agent is writing this draft. Ask for the change in that conversation')); return }
    setLine(lineAt(scroll.current)); setSpot(undefined); setCompare(null); setMode(pencilOpens(way, phone))
  }
  // 한 곳만 고치기: 고른 글의 「수정」과 빈 칸의 「쓰기」. 쓰던 글이 있으면 그 글에서 자리를 찾는다
  const spots = !phone && !from && canEdit && row?.trusted !== false && text0 !== null, bodyNow = () => placeDraft(text0 ?? '', docDraft(path)).body
  const editAt = (to: Spot) => { setSpot(to); setMode('edit') }
  usePickEditOwner(spots && mode === 'read' && !compare ? (start, text) => { const to = pickedSpot(start, text, bodyNow(), inParts(row)); return to && (() => editAt(to)) } : null)
  // 조건을 적은 지금의 목표는 명세까지 한 번에 승인한다 (GoalBundle.tsx). 의견도 목표와 펼친 명세의 것을 함께 보낸다
  const whole = model.editable && !from && row?.spec?.kind === 'goal' && !row.spec.archived && !!text && GOAL_CONDITIONS in goalParts(text.body).parts
  const bundle = useBundle(path, whole).data, open = !from && text0 !== null && canSay(model, path)
  const say = useSaySend(model, [path, ...(whole ? bundle?.specs.map((s) => s.path) ?? [] : [])], open)
  usePickSayOwner(open && mode === 'read' && !compare ? (start, text) => { const to = pickedSay(start, text); return to && (() => startSay(to.path, to.at)) } : null)
  // 폰: 이 글의 일은 머리줄의 ⋯에, 승인은 하단바 바로 위에 고정한다 (12/26)
  const talk = useDocTalk(attached, claims, chats), reading = phone && mode === 'read'
  useScreenBar(reading ? { title, items: [
    talks && { label: t('이 글에 대해 대화하기', 'Talk about this doc'), ui: '글의 대화', lead: Icon.sparkList, onClick: talk.start },
    model.editable && canEdit && row?.trusted !== false && text0 !== null && { label: t('고쳐 달라고 말하기', 'Ask for a change'), ui: '고치기', lead: Icon.pencil, onClick: edit },
  ] } : null)
  if (mode === 'edit' && file.data && text0 !== null && hash !== null && canEdit && !from) return <DocEdit model={model} path={path} title={title} file={{ ...file.data, text: text0, hash }} row={row} line={line} spot={spot ?? (asking?.only && line ? spotOf(bodyNow(), 0, line) : undefined)} opts={opts} rightOpen={rightOpen} attached={attached} onSaved={onSaved} onClose={leave} />
  if (mode === 'words' && canEdit && !from) return <DocWords key={said?.id ?? ''} model={model} path={path} title={title} locked={locked} check={said?.state === 'running' ? undefined : said} phone={phone} onDirect={() => setMode('edit')} onClose={leave} onCompare={show} />
  const own = row?.trusted && source?.kind === 'chat' ? source.id : undefined
  // 앱이 쓰는 대화의 초안과 main의 글만 단추로 승인한다. 앱 밖의 초안은 그 에이전트가 쓰고 있어 앱이 적지 않는다
  const approvable = model.editable && row?.state === '승인 기다림' && row.trusted && (!from || from === own)
  const again = model.editable && !from && !!row?.spec && row.trusted !== false && text0 !== null && approvableAgain(row.spec, text0)
  const changed = row?.spec?.changedSections ?? [], lock = model.lock(path), approvedText = file.data?.approved ?? null
  // 연 단추가 있는 줄이 그새 사라졌으면(다시 승인됨) 돌아가는 줄을 따로 보인다
  const fromBar = !!compare && byBar && !from && changed.length > 0 && text0 !== null && approvedText !== null
  // 하단 띠 (명세 177): 글 전체의 결정. 정할 것이 남았으면 승인 대신 그 자리로 간다
  const asks = !model.editable || !row?.spec || row.trusted === false ? [] : course ? courseAsks(row.spec, course) : specAsks(row.spec)
  const toAsk = () => {
    const el = scroll.current?.querySelector<HTMLElement>('[data-ui="물음 카드"]')
    if (!el) { go(askRoute(asks[0]!.id)); return }
    const head = el.querySelector<HTMLElement>('[data-ui="물음 줄"]')
    if (head?.getAttribute('aria-expanded') === 'false') head.click()
    el.scrollIntoView({ block: 'start', behavior: calmScroll() })
    head?.focus({ preventScroll: true })
  }
  const approve = (approvable || again) && <ApproveButton again={!approvable} path={path} from={from} hash={hash} text={text0 ?? ''} onCompare={show} before={say.before} />
  const toSpec = (p: string) => {
    const el = scroll.current?.querySelector<HTMLElement>(`[data-ui="할 명세"][data-ui-item="${CSS.escape(p)}"]`), head = el?.querySelector<HTMLElement>('[data-ui="명세 펼치기"]')
    if (head?.getAttribute('aria-expanded') === 'false') head.click()
    el?.scrollIntoView({ block: 'start', behavior: calmScroll() })
    head?.focus({ preventScroll: true })
  }
  const bar = mode !== 'read' || compare || !text ? null
    : asks.length ? <DecideBar title={approvable ? t(`승인 전에 정할 것 ${asks.length}개`, `${asks.length} to decide before approval`) : t(`정할 것 ${asks.length}개`, `${asks.length} to decide`)} note={say.note ?? (approvable ? t('모두 정하면 여기서 승인합니다', 'Once everything is decided, you approve here') : t('저장한 답은 맡은 에이전트에게 전합니다', 'Saved answers go to the agent that has this doc'))}>{again && !approvable && !say.n ? approve : say.button}<Button data-ui="정할 것 보기" onClick={toAsk}>{t('정할 것 보기 ↓', 'Show what to decide ↓')}</Button></DecideBar>
    : whole ? <GoalBar model={model} path={path} approvable={!!approvable} say={say.button} sayNote={say.note} before={say.before} plain={approve} find={toSpec} />
    : approve && <DecideBar title={again && !approvable ? t('앱에서 한 번 더 승인할 수 있습니다', 'You can approve it once more in the app') : row?.spec?.questions.some((q) => q.answer) ? t('모두 정했습니다', 'Everything is decided') : t('승인할 차례입니다', 'Ready for your approval')} note={say.note ?? (again && !approvable ? againNote(text0 ?? '') : t('승인하면 이대로 만들어도 된다는 뜻입니다', 'Approving means it is OK to build as written'))}>{say.button}{approve}</DecideBar>
  // 결정할 것이 없는 글에는 띠가 없고, 적은 의견이 있을 때만 보내는 단추가 나온다
  const sayBar = <DecideBar title={t(`보내지 않은 의견 ${say.n}개`, say.n === 1 ? '1 unsent comment' : `${say.n} unsent comments`)} note={say.note}>{say.button}</DecideBar>
  return (
    <main className={`stage full${rightOpen ? ' about-with-side' : ''}`} data-ui="앱 문서 글">
      <section className="pane file-tab">
        <PaneHead className="about-tools" ui="머리줄">
          <DocCrumb model={model} path={path} title={title} known={!!known} />
          {!phone && locked && <LockMark />}
          {!phone && talks && <span className="ad-acts" data-ui="글에 하는 일"><TakeButton row={row} claims={claims} units={freeUnits(row && model.course(row.path))} onTaken={onTaken} /><EntrustButton model={model} row={row} /></span>}
          {!phone && canEdit && <span className={`ad-acts${talks ? ' is-next' : ''}`} data-ui="고치기 단추">
            {canEdit && row?.trusted !== false && <IconButton data-ui="고치기" className="tip-wrap tip-end" data-tip={`${t('수정', 'Edit')} · ${from ? t('쓰고 있는 대화에서 말합니다', 'Say it in the conversation that writes it') : wayWords(way)}`} aria-label={t('수정', 'Edit')} disabled={text0 === null} onClick={edit}>{Icon.pencil}</IconButton>}</span>}
        </PaneHead>
        {phone && talks && <BarAct><TakeButton inBar row={row} claims={claims} units={freeUnits(row && model.course(row.path))} onTaken={onTaken} /></BarAct>}
        <StatusBand row={row} locked={phone && !!locked} />
        {from && row && <div className="file-notice" data-ui="초안 알림"><span>{t('아직 합치지 않은 초안입니다', 'This is a draft that is not merged yet')}</span>{row.sources.map((s) => <SourceLink key={s.id} source={s} />)}{model.editable && !approvable && (own && from !== own ? <TextButton sm data-ui="승인할 글 열기" href={href(row.to)}>{t('승인은 대화의 글에서 합니다 ›', 'Approve it in the conversation’s copy ›')}</TextButton>
          : row.state === '승인 기다림' ? <span>{t('승인은 그 에이전트에게 말합니다', 'Tell that agent that you approve')}</span> : <NotYet spec={row.spec} own={!!own} check={checkOn(model.checks, path, 'compare')} />)}</div>}
        {!from && row?.spec?.unread && <UnreadBar />}
        {saved && <WriteBar w={saved} onCompare={show} onResume={(text, base) => { const c = takeBack(path, title, { base, text }, phone); if (c) show(c); else setMode('edit') }} />}
        {/* 정보 칸을 닫았거나 폰이면 내가 할 것이 남은 잠금을 글 위에 보인다 */ !rightOpen && !from && (lock?.write?.state === 'briefing' || lock?.write?.state === 'blocked') && <div className="file-notice" data-ui="잠금 알림"><LockSteps lock={lock} /></div>}
        {said && <WordsBar c={said} onOpen={() => setMode('words')} />}
        {draft && !phone && canEdit && !from && <DraftBar d={draft} onResume={() => setMode('edit')} />}
        {!from && changed.length > 0 && text0 !== null && <ChangedBar sections={changed} before={approvedText} now={text0} open={fromBar} onCompare={(c) => { show(c); setByBar(true) }} onBack={back} />}
        {compare && !fromBar && <CompareBar note={compare.note} onBack={back} />}
        <div className="scroll" ref={scroll}>
          {compare ? <article className="page-body about" data-ui="바뀐 곳 화면">{fromBar && <p className="h-sub">{compare.note}</p>}<Changes from={compare.from} to={compare.to} /></article>
            : file.isPending || unsure ? <article className="page-body"><Reading /></article>
            : file.isError ? <article className="page-body"><EmptyBox data-ui="읽지 못함"><p>{t('글을 읽지 못했습니다', 'Could not read the doc')}: {file.error.message}</p><TextButton onClick={() => void file.refetch()}>{t('다시 시도', 'Try again')}</TextButton></EmptyBox></article>
            : text && tab && model.raw(tab.id)?.file === path ? <OneFile model={model} tab={tab} title={title} body={text.body} opts={opts} />
            : text ? <Body say={open} whole={whole} model={model} path={path} title={title} body={text.body} from={from} at={at} row={row} risk={model.risk(path, from)} held={held} chats={chats} act={/* 폰의 머리줄에는 자리가 없어 속성 줄 끝에 둔다 */ phone && !from && talks && <EntrustButton model={model} row={row} />} course={course && row?.spec ? { opts, model, path, spec: row.spec, course, held, repo: repoFor(model, held, chats), file: { text: text0, hash }, onCompare: show } : null} again={again} onWrite={spots ? (n) => editAt({ n, i: 0 }) : undefined} />
            : file.data.text === null ? <article className="page-body"><Empty>{t('글이 아니거나 너무 큰 파일이라 미리 보지 않습니다', 'Not text, or too large to preview')}</Empty></article>
            : <CodeView path={path} text={file.data.text} />}
        </div>
        {bar || (mode === 'read' && !compare && say.n > 0 && sayBar)}{say.dialog}
      </section>
      {talk.sheet}
      {rightOpen && <InfoOrAgent ui="앱 문서 정보" infoClass="about-rs" onSaved={onSaved} agent={agent}>
        <div className="rs-head rs-name"><span className="rs-name-t">{t('정보', 'Info')}</span></div>
        <div className="rs-scroll"><DocFacts model={model} path={path} from={from} file={file.data} row={row} held={held} chats={chats} kind={known ? place.name ?? tab?.name : undefined} locked={locked} way={isDoc ? way : undefined} onCompare={show} /></div>
      </InfoOrAgent>}
    </main>
  )
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const COND = /^(?:\[[ xX]\]\s*)?(C\d+[a-z]?)[.:]/
/** 완료 조건의 줄: 앞에 확인했는지의 점, 근거가 없으면 뒤에 「아직 근거 없음」 */
export function conditionItem(spec: SpecDoc | null | undefined): RenderOptions['item'] {
  const list = new Map((spec?.conditions.list ?? []).map((c) => [c.id, c]))
  if (!spec || !list.size) return undefined
  return (text) => {
    const id = COND.exec(text)?.[1], c = id ? list.get(id) : undefined
    if (!c) return undefined
    const { dot: [cls, name], proof } = conditionLook(c)
    return {
      cut: /^\[[ xX]\]\s*/.exec(text)?.[0].length ?? 0,
      before: `<span class="ad-cond g ${cls}" role="img" aria-label="${esc(name)}" title="${esc(name)}"></span>`,
      ...(!c.evidence && proof && spec.approved && !spec.archived && { after: ` <span class="muted">${esc(proof)}</span>` }),
    }
  }
}

function Body({ say, model, path, from, at, title, body, row, risk, held, chats, act, course, again, onWrite, whole }: { /** 의견을 적을 수 있다 */ say: boolean; /** 명세까지 한 번에 승인할 수 있는 목표 */ whole: boolean; again: boolean; onWrite: ((n: number) => void) | undefined; act: ReactNode; course: CourseProps | null; from: string | undefined; at: string | undefined; risk: string[]; held: SpecClaim[]; model: DocsModel; path: string; title: string; body: string; row: SpecRow | undefined; chats: ChatRow[] | undefined }) {
  const spec = row?.spec, opts = useMemo<RenderOptions>(() => ({ href: docLinks(model, path), image: () => undefined, item: conditionItem(spec) }), [model, path, spec])
  const repo = repoFor(model, held, chats)
  const linked = useMemo(() => (spec ? evidenceLinks(withoutRepeats(body), model, repo) : body), [spec, body, model, repo])
  // 목표와 「설계 참고」는 명세의 칸으로 쓴 글이 아니다
  const report = useMemo(() => (spec?.kind === 'spec' && !spec.design ? specReport(linked) : null), [spec, linked])
  const goalLike = useMemo(() => spec?.kind === 'goal' && hasGoalParts(spec, linked), [spec, linked])
  const card = model.card(path), about = model.pairedAbout(path)
  // 비전의 글: 사용자의 말은 원문이라 길다. 접어 두고 누르면 보인다
  const plain = useMemo(() => cutQuotes(linked), [linked]), [quotes, setQuotes] = useState(false), folds = path === model.raw(model.placeOf(path)?.tab ?? '')?.head && plain !== linked
  const page = useRef<HTMLElement>(null)
  return (
    <SayPath.Provider value={say ? path : null}><article className="page-body about ad-doc" data-ui="앱 문서 본문" ref={page} {...(say && { 'data-say-root': path })}>
      <header><h1 className="h-title in-bar">{title}{card?.untranslated && <> <Tag line dim>{t('번역 전', 'Not translated')}</Tag></>}</h1>{report && spec?.summary && <p className="h-sub" data-ui="한 줄 설명">{spec.summary}</p>}</header>
      {/* 상태와 완료 조건은 머리줄 아래 띠(StatusBand)에 있다 */ row && <div className="ad-prop" data-ui="속성 줄"><AreaTags model={model} area={row.area} tab={row.spec?.kind === 'goal' ? 'goals' : 'specs'} /><GoalLink model={model} row={row} />
        {spec && <AgentLine claims={held} chats={chats} />}{act}</div>}
      {spec && <CheckList model={model} path={path} spec={spec} from={from} at={at} />}
      <DoneCheck model={model} path={path} row={row} from={from} />
      {spec && !from && <Uncounted model={model} path={path} spec={spec} />}
      {row && canReopen(model, row, from) && <Reopen path={path} row={row} />}
      {spec?.kind === 'goal' && !from && <GoalReport model={model} path={path} opts={opts} repo={repo} />}
      {report && spec ? <SpecParts key={path} answer={{ model, path, from }} report={report} spec={spec} risk={risk} opts={opts} course={course} again={again} onWrite={onWrite} facts={!spec.archived && <OwnFacts spec={spec} risk={risk} recheck={<Recheck model={model} path={path} from={from} row={row} />} />} /> : goalLike && row && spec ? <GoalParts model={model} row={row} spec={spec} body={linked} opts={opts} below={whole && <GoalSpecs model={model} path={path} opts={opts} />} /> : <>{folds && <p><QuoteFold on={quotes} set={setQuotes} /></p>}<ObsidianMarkdown text={folds && !quotes ? plain : linked} options={opts} /></>}
      {about && <GuideDecisions about={about} />}
      {say && <SayLayer path={path} root={page} />}
    </article></SayPath.Provider>
  )
}

/** 접어 둔 사용자의 말 (비전 글과 목표 탭의 맨 위) */
export const QuoteFold = ({ on, set }: { on: boolean; set(v: boolean): void }) => <TextButton sm className="muted" aria-expanded={on} data-ui="내 말 원문" onClick={() => set(!on)}>{on ? t('사용자 말 원문 접기 ▴', 'Hide your words ▴') : t('사용자 말 원문 보기 ▾', 'Show your words ▾')}</TextButton>

/** 승인을 청했지만 아직 승인할 수 없는 초안: 까닭과 다음에 할 일. 단추가 없는 까닭을 찾아 헤매지 않게 한다 (2027-01-02 피드백) */
function NotYet({ spec: s, own, check }: { spec: SpecDoc | null; /** 이 컴퓨터의 대화가 쓰는 글인가 */ own: boolean; check: ReturnType<typeof checkOn> }) {
  if (s?.kind !== 'spec' || !s.asks) return null
  const none = t('아직 견주지 않음', 'Not compared yet')
  const [now, next] = s.gaps.length ? [none, t('에이전트가 빠진 칸을 채우면 견줍니다', 'It is compared after the agent fills in the missing parts')]
    : !own ? [none, t('이 컴퓨터에 이 글을 쓰는 대화가 없어 앱이 견주지 못합니다. 글을 쓴 에이전트에게 말합니다', 'No conversation on this computer writes this draft, so the app cannot compare it. Tell the agent that wrote it')]
    : s.compare && !s.compare.stale ? [t('견준 결과 누락 있음', 'Something is missing'), t('에이전트가 고치면 다시 견줍니다', 'It is compared again after the agent fixes it')]
    : check?.state === 'running' ? [t('견주는 중', 'Comparing'), t('끝나면 여기서 승인합니다', 'You approve here when it is done')]
    : check?.state === 'failed' ? [t('견주지 못함', 'The comparison failed'), t('아래의 「다시 시도」를 누릅니다', 'Press "Try again" below')]
    : [none, t('에이전트가 글을 커밋하면 앱이 견주고, 끝나면 여기서 승인합니다', 'The app compares it after the agent commits it. You approve here when it is done')]
  return <span data-ui="승인 전 안내"><b>{now}</b> · {next}</span>
}

/** 앱이 적는 것: 건드리는 고위험 · 잠긴 파일과, 쓰지 않은 에이전트가 자세한 글과 견준 결과 */
/** 견줌이 끝나지 못했거나 「누락 있음」이면 사용자가 다시 시킨다. 처음의 견줌은 앱이 스스로 연다 */
function Recheck({ model, path, from, row }: { model: DocsModel; path: string; from: string | undefined; row: SpecRow | undefined }) {
  const { busy, run } = useSend(), s = row?.spec, c = checkOn(model.checks, path, 'compare'), fresh = s?.compare && !s.compare.stale
  if (!model.editable || !s?.asks || s.gaps.length || !row?.trusted || (from && !row.sources.some((x) => x.id === from && x.kind === 'chat')) || (fresh ? s.compare?.ok : !c)) return null
  if (c?.state === 'running') return <p className="muted">{t('다른 에이전트가 견주는 중입니다', 'Another agent is comparing it')} {c.chat && <TextButton sm onClick={() => go({ page: 'agent', id: c.chat! })}>{t('대화 보기 ›', 'Open the conversation ›')}</TextButton>}</p>
  return <p>{!fresh && c?.state === 'failed' && <span className="muted">{t('견주지 못했습니다', 'The comparison failed')}: {c.error} </span>}<TextButton data-ui="견줌 다시 시도" disabled={busy} onClick={() => void run(() => appDocsApi.check({ kind: 'compare', path, ...(from && { from }) }))}>{t('다시 시도', 'Try again')}</TextButton></p>
}

function OwnFacts({ spec, risk, recheck }: { spec: SpecDoc; risk: string[]; recheck: ReactNode }) {
  const c = spec.compare, fact = (ui: string, title: string, sub: string) => <li className="info-row" data-ui={ui}><span className="now-text"><span className="ad-line-title">{title}</span><span className="ad-line-sub">{sub}</span></span></li>
  return <>
    <ul className="info-list ag-plain ad-lines ad-own">
      {risk.length > 0 && fact('건드리는 고위험 파일', t(`건드리는 고위험 · 잠긴 파일 ${risk.length}`, `High-risk or locked files it touches: ${risk.length}`), `${risk.join(' · ')} · ${t('앱이 적음', 'listed by the app')}`)}
      {spec.gaps.length > 0 && fact('빠진 칸', t('아직 비어 있는 칸', 'Parts still missing'), spec.gaps.map((g) => (g === 'long' ? t('승인할 내용이 정한 줄 수보다 김', 'What you approve is longer than allowed') : g)).join(' · '))}
      {!c || c.stale ? fact('견준 결과', c ? t('견준 뒤 글이 바뀜', 'The text changed after the comparison') : t('아직 다른 에이전트가 견주지 않음', 'Not compared by another agent yet'), t('승인을 청하기 전에, 쓰지 않은 에이전트가 자세한 글과 견줍니다', 'Before asking for approval, an agent that did not write it compares this with the details'))
        : fact('견준 결과', c.ok ? t('누락 없음', 'Nothing missing') : t('누락 있음', 'Something is missing'), `${c.ok ? '' : `${c.text} · `}${t('쓰지 않은 에이전트가 자세한 글과 견줌', 'Compared with the details by an agent that did not write it')} · ${monthDay(c.date)}`)}
    </ul>
    {recheck}
    <p className="muted ad-public">{t('승인은 여기에 적힌 만큼입니다. 자세한 글이 이것과 다르면 에이전트가 멈추고 묻습니다.', 'Your approval covers what is written here. If the details differ from it, the agent stops and asks.')}</p>
  </>
}

function GoalLink({ model, row }: { model: DocsModel; row: SpecRow }) {
  const g = row.spec?.kind === 'spec' ? model.goalOf(row.goal) : undefined
  return g ? <TextButton data-ui="상위 목표" title={g.title} href={href(g.to)}>{t('목표', 'Goal')}: {g.short} ›</TextButton> : null
}

function DocFacts({ model, path, from, file, row, held, chats, kind, locked, way, onCompare }: { held: SpecClaim[]; model: DocsModel; path: string; from?: string; file: AppDocFile | undefined; row: SpecRow | undefined; chats: ChatRow[] | undefined; kind?: string; locked: boolean; way: ReturnType<DocsModel['way']>; onCompare(c: Compare): void }) {
  const lock = from ? undefined : model.lock(path)
  const s = row?.spec, c = s?.conditions, none = <span className="muted">{t('없음', 'None')}</span>
  const repo = repoFor(model, held, chats)
  const pr = (n: number) => (repo ? <TextButton key={n} href={`${repo}/pull/${n}`} target="_blank" rel="noreferrer">#{n}</TextButton> : <span key={n}>#{n}</span>)
  const goal = row && model.goalOf(row.goal), prs = [...new Set([...(s?.prs ?? []), ...held.map((x) => x.pr)])]
  const updated = file?.updated ?? row?.updated
  const [fields, setFields] = useState(false), { busy, write } = useSend(), phone = usePhone()
  const mayEdit = !from && !!way && way.way !== 'read' && !!file?.text && !!file.hash
  const cancel = async () => {
    const r = file?.hash && await write({ op: 'cancel', path, hash: file.hash })
    if (r && r.changed) onCompare({ from: file.text ?? '', to: r.changed.text, note: t('화면을 연 뒤 글이 바뀌어 취소하지 않았습니다. 변경사항을 읽고 다시 누릅니다.', 'The doc changed after you opened it, so the approval was not withdrawn. Read the changes and press again.') })
    else if (r) flash(t('승인을 취소했습니다', 'Approval withdrawn'))
  }
  return <div className="note-info about-info ad-info" data-ui="앱 문서 정보">
    {row && s && fields && mayEdit ?<FrontForm key={file.hash} model={model} path={path} file={file} spec={s} onClose={() => setFields(false)} /> : row && s && <InfoFacts label={t('속성', 'Properties')} ui="속성"
      act={mayEdit && <IconButton sm data-ui="속성 고치기" className="tip-end" data-tip={t('속성 수정', 'Edit properties')} aria-label={t('속성 수정', 'Edit properties')} onClick={() => setFields(true)}>{Icon.pencil}</IconButton>} rows={[
      ['상태', t('상태', 'Status'), (row.state || s.end) && <StateTags row={row} />],
      ['영역', t('영역', 'Areas'), row.area.length > 0 ? <AreaTags model={model} area={row.area} tab={s.kind === 'goal' ? 'goals' : 'specs'} /> : none],
      ['상위 목표', t('상위 목표', 'Goal'), s.kind === 'spec' && (goal ? <TextButton className={`app-link ${fileChipClass(goal.path)}`} href={href(goal.to)} title={goal.title}><FileMark path={goal.path} />{goal.short}</TextButton> : none)],
      ['맡은 에이전트', t('맡은 에이전트', 'Agent'), held.length ? <AgentLines claims={held} chats={chats} /> : none],
      ['완료 조건', t('완료 조건', 'Conditions'), s.kind === 'spec' && c && (c.countable ? `${c.done}/${c.total}` : c.unnumbered ? <ConditionBar spec={s} /> : none)],
      ['승인', t('승인', 'Approval'), s.approved && <span>{approvalFacts(file?.text ?? '', s.approvedOn)}{model.editable && !from && !s.archived && s.state !== '완료' && <>
        <span className="ad-approval"><TextButton sm className="muted" data-ui="승인 취소" disabled={busy || !file?.hash} onClick={() => void cancel()}>{t('승인 취소', 'Withdraw approval')}</TextButton></span></>}</span>],
      ['PR', 'PR', prs.length > 0 && <span>{prs.map((n, i): ReactNode => <span key={n}>{i > 0 && ' · '}{pr(n)}</span>)}</span>],
    ]} />}
    <InfoFacts label={t('기본정보', 'Basic info')} ui="기본정보" rows={[
      ['종류', t('종류', 'Kind'), kind ?? t('파일', 'File')],
      ['출처', t('출처', 'Source'), row?.sources.length ? row.sources.map((x) => <SourceLink key={x.id} source={x} />) : model.admin ? 'main' : t('앱에 든 글', 'Bundled with the app')],
      ['파일', t('파일', 'File'), <PathValue key="path" path={path} from={from} />],
      ['고친 때', t('고친 때', 'Last changed'), updated && <span title={updated}>{monthDay(updated)}</span>],
      ['잠금', t('잠금', 'Lock'), lock && <LockSwitch path={path} lock={lock} tip={editWords(locked, s ?? undefined, way)} />],
    ]} />
  </div>
}

const WHY: Record<DocWayWhy, string> = {
  about: t('앱이 하는 일을 적은 글이라 직접 고치면 사실과 어긋나기 쉽습니다', 'It describes what the app does, so a direct edit can make it wrong'), note: t('지난 일을 적은 기록입니다', 'It is a record of past work'), done: t('완료한 명세입니다', 'The spec is done'),
  gathered: t('앱이 모으거나 다른 화면에서 고치는 글입니다', 'The app gathers it, or you change it on another screen'), long: t('만 자가 넘는 글입니다', 'It is longer than 10,000 characters'), file: t('글이 아닌 파일입니다', 'It is not a document'),
}
/** 잠금 스위치의 툴팁: 에이전트가 고칠 때와, 연필이 없는 글이면 내가 고칠 수 없는 까닭 (12/26 사용자 결정: 「정보」에는 「잠금」만 두고 설명은 툴팁으로) */
export const editWords = (locked: boolean, spec: SpecDoc | undefined, way: ReturnType<DocsModel['way']>): string => {
  const agent = locked ? t('에이전트는 승인을 받고 고칩니다', 'Agents need your approval to edit')
    : spec?.approved && spec.kind === 'spec' ? t('에이전트는 방법과 차례를 바로 고칩니다. 승인할 내용 · 목표 · 완료 조건 · 하지 않을 것 · 건드릴 영역을 바꾸면 다시 승인받습니다', 'Agents may change the method and order. Changing "What you approve", the goal, conditions, exclusions or areas needs approval again')
    : t('에이전트는 묻지 않고 고칩니다', 'Agents edit without asking')
  return way?.way === 'read' ? `${agent}. ${t('나는', 'For you:')} ${wayWords(way)}` : agent
}
/** 내가 고치는 방식과 까닭: 연필의 툴팁, 읽기만인 글은 잠금 스위치의 툴팁 */
export const wayWords = (w: NonNullable<ReturnType<DocsModel['way']>>): string => {
  const why = w.why && WHY[w.why]
  return w.way !== 'read' ? t('글 전체를 고칩니다. 한 곳만이면 글을 고릅니다', 'opens the whole doc. For one place, select its text') : `${t('읽기만 합니다', 'Read only')}. ${why ?? ''}. ${t('틀린 곳은 「에이전트 대화」에서 말합니다', 'Report mistakes in the agent conversation')}`
}

function PathValue({ path, from }: { path: string; from?: string }) {
  const [at, setAt] = useState<{ left: number; right: number; top: number; bottom: number } | null>(null)
  return <span className="ad-path"><FileIcon name={path} /><code>{path.split('/').map((x, i) => <Fragment key={i}>{i > 0 && <>/<wbr /></>}{x}</Fragment>)}</code>
    <IconButton sm data-ui="파일 줄 메뉴" aria-label={t('더 보기', 'More')} aria-haspopup="menu" title={t('경로 복사', 'Copy path')} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ left: r.left, right: r.right, top: r.top, bottom: r.bottom }) }}>{Icon.more}</IconButton>
    {at && <FileMenu path={path} from={from} anchor={at} align="end" onClose={() => setAt(null)} onSaid={(m) => flash(m)} />}
  </span>
}

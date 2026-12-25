import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { STATUS_ROWS, TODO_FILE, type DevStatus, type StatusAsk, type StatusGroup, type StatusRow, type StatusSection, type StatusTo, type StatusTodo, type Words, unreadNote } from '@rw/core'
import { appDocsApi } from '../api'
import { lang, locale, t } from '../i18n'
import { ObsidianMarkdown } from '../ObsidianMarkdown'
import { AddRow } from '../parts/AddRow'
import { Button, TextButton } from '../parts/Button'
import { ListArea } from '../parts/ListArea'
import { Empty, EmptyBox } from '../parts/Empty'
import { PaneHead } from '../parts/PageHead'
import { Tag } from '../parts/Tag'
import { qk } from '../queries'
import { go, href } from '../router'
import { Fold, Sec } from './docParts'
import { docLinks, Reading } from './DocView'
import { STATUS_TAB, type DocsModel } from './model'
import { flash } from '../flash'
import { useAppChats } from './claims'
import { PublicNote, useSend, WriteBar } from './write'
import { writeOn } from './writes'
import { askRoute, todoRoute } from './turns'

/** 개발 현황 · 할 일 · 물음 한 장 (명세 133 PR 2b). 줄은 모두 서버가 준 개발 현황(core dev-status.mjs)에서 온다: 에이전트가 받는 글과 같은 줄이다. 답 · 했음 · 할 일 더하기는 앱이 그 글에 적는다 (PR 5) */
export const useDevStatus = () => useQuery({ queryKey: qk.appDocsStatus, queryFn: appDocsApi.status, staleTime: 30_000 })

const say = (x: Words) => x[lang]
/** 할 일과 물음은 한국어로만 적는다: 영어 화면에는 그 글과 「번역 전」을 보인다 */
const Untranslated = ({ text }: { text: string }) => (lang === 'en' && /[가-힣]/.test(text) ? <> <Tag line dim>{t('번역 전', 'Not translated')}</Tag></> : null)
export const atTime = (iso: string) => new Date(iso).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export function openTo(model: DocsModel, to: StatusTo): void {
  if (to.kind === 'doc') go(model.routeOf(to.path, to.from))
  else if (to.kind === 'pr') window.open(to.url, '_blank', 'noreferrer')
  else if (to.kind === 'todo') go(todoRoute(to.id))
  else if (to.kind === 'ask') go(askRoute(to.id))
  else if (to.kind === 'chat') go({ page: 'agent', id: to.id })
  else go({ page: 'feedback' })
}

const Lines = ({ children }: { children: ReactNode }) => <ul className="info-list ad-lines">{children}</ul>

/** 다섯 줄까지 보이고 나머지는 펼친다. 에이전트가 받는 글과 같은 줄 수다 */
function Rows<T>({ rows, unit, draw }: { rows: T[]; unit?: Words | null; draw(x: T): ReactNode }) {
  const [all, setAll] = useState(false), more = rows.length > STATUS_ROWS
  return <>
    <Lines>{(all ? rows : rows.slice(0, STATUS_ROWS)).map(draw)}</Lines>
    {more && <TextButton sm className="muted ad-more" data-ui="모두 보기" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('접기 ▴', 'Collapse ▴') : t(`${unit ? `${unit.ko} ` : ''}${rows.length}개 모두 보기 ▾`, `Show all ${rows.length}${unit ? ` ${unit.en}` : ''} ▾`)}</TextButton>}
  </>
}
const Text = ({ title, sub, code }: { title: string; sub?: string | undefined; code?: boolean }) => <span className="now-text"><span className="ad-line-title">{code ? <code>{title}</code> : title}</span>{sub && <span className="ad-line-sub">{sub}</span>}</span>

function StatusLine({ model, row }: { model: DocsModel; row: StatusRow }) {
  const sub = [...row.area.map((a) => model.areaName(a)), say(row.sub)].filter(Boolean).join(' · '), to = row.to
  return <li>{to
    ? <button className="info-row" data-ui="개발 현황 줄" data-ui-item={row.title} onClick={() => openTo(model, to)}><Text title={row.title} sub={sub} /><span className="muted info-row-meta" aria-hidden>{to.kind === 'pr' ? '↗' : '›'}</span></button>
    : <div className="info-row" data-ui="겹치는 파일" data-ui-item={row.title}><Text title={row.title} sub={sub} code /></div>}</li>
}

function Group({ model, group }: { model: DocsModel; group: StatusGroup }) {
  const name = say(group.name)
  return <div className="ad-group">
    {name && <h3 className="side-label">{name} {group.unknown ? t('모름', 'not known') : group.count}</h3>}
    {group.note && <p className="h-sub">{say(group.note)}</p>}
    <Rows rows={group.rows} unit={group.unit} draw={(r) => <StatusLine key={`${r.title}\0${r.sub.ko}`} model={model} row={r} />} />
  </div>
}

/** 할 일 파일의 줄이 말없이 빠지지 않게 알린다 */
const Unread = ({ s }: { s: DevStatus }) => { const note = unreadNote(s); return note && <p className="h-sub" role="status" data-ui="읽지 못한 할 일">{say(note)}</p> }

export const groupsShown = (s: StatusSection) => s.groups.filter((g) => g.rows.length > 0 || g.unknown)

export function StatusPage({ model }: { model: DocsModel }) {
  const query = useDevStatus(), [text, setText] = useState(false)
  if (query.isPending) return <Reading />
  if (query.isError) return <Failed query={query} />
  const { status: s, text: given } = query.data
  return <>
    <p className="h-sub" data-ui="모은 때">{[s.version && t(`공개판 ${s.version}`, `Release ${s.version}`), t(`모은 때 ${atTime(s.at)}`, `Gathered ${atTime(s.at)}`), s.mainAt && t(`main을 받은 때 ${atTime(s.mainAt)}`, `main received ${atTime(s.mainAt)}`), s.prs.error && s.prs.at && t(`열린 PR은 ${atTime(s.prs.at)}에 받은 값`, `Open PRs as of ${atTime(s.prs.at)}`)].filter(Boolean).join(' · ')}
      {' · '}{t('사용자가 답하고 확인하는 곳은', 'The user answers and checks on')} <TextButton href={href({ page: 'docs' })}>{model.tab('home')?.name} ›</TextButton></p>
    <Unread s={s} />
    {s.sections.map((x) => <Sec key={x.id} ui="개발 현황 갈래" name={say(x.name)} n={x.count}>
      {x.note && <p className="h-sub">{say(x.note)}</p>}
      {groupsShown(x).map((g) => <Group key={g.id} model={model} group={g} />)}
      {!groupsShown(x).length && <Empty>{t('없습니다', 'None')}</Empty>}
    </Sec>)}
    <Sec ui="나중에 할 것" name={t('나중에 할 것', 'For later')} n={s.later}>
      <Lines><li><button className="info-row" data-ui="할 일 열기" onClick={() => go(todoRoute())}><Text title={t('할 일 화면에서 봅니다', 'See the to-do screen')} /><span className="muted info-row-meta" aria-hidden>›</span></button></li></Lines></Sec>
    <Sec ui="에이전트가 받는 글" name={t('에이전트가 받는 글', 'The text agents receive')} act={<Fold on={text} set={setText} />}>
      {text ? <pre className="ad-given" data-ui="받는 글 원문">{given}</pre>
        : <p className="h-sub">{t('위와 같은 차례와 같은 줄입니다. 갈래마다 다섯 줄과 전체 수를 줍니다. 나머지는 에이전트가 갈래 이름을 붙여 받습니다. 앱이 꺼져 있으면 대화에 관한 줄만 빠지고, 맨 위에 그렇게 적습니다.', 'The same lines in the same order: five lines and the total for each group. Agents ask for the rest by group name. When the app is off, only the lines about conversations are missing, and the text says so at the top.')}</p>}</Sec>
  </>
}

const Failed = ({ query }: { query: { error: Error; refetch(): unknown } }) => <EmptyBox data-ui="읽지 못함"><p>{t('개발 현황을 읽지 못했습니다', 'Could not read the development status')}: {query.error.message}</p><TextButton onClick={() => void query.refetch()}>{t('다시 시도', 'Try again')}</TextButton></EmptyBox>

/** 탭 아래의 화면 하나: 위에 돌아가는 길을 둔다 */
function Page({ model, up, name, title, sub, children }: { model: DocsModel; up: string; name: string; title: ReactNode; sub: ReactNode; children: ReactNode }) {
  return <main className="stage full" data-ui="앱 문서">
    <section className="pane file-tab">
      <PaneHead className="about-tools" ui="머리줄"><span className="crumb"><TextButton href={href(up === STATUS_TAB ? { page: 'docs', view: up } : { page: 'docs' })}>{model.tab(up)?.name}</TextButton> / <b>{name}</b></span></PaneHead>
      <div className="scroll"><article className="page-body about" data-ui="앱 문서 본문"><header><h1 className="h-title">{title}</h1><p className="h-sub">{sub}</p></header>{children}</article></div>
    </section>
  </main>
}

// ---------- 할 일 ----------
function TodoLine({ model, x, open: first, mine }: { model: DocsModel; x: StatusTodo; open: boolean; /** 내가 할 일: 「했음」으로 끝낸다. 나머지는 에이전트에게 맡긴다 */ mine?: boolean }) {
  const { busy, run, write } = useSend(), talks = useAppChats(model.admin)
  const take = async () => { const r = await run(() => appDocsApi.takeTodo(x.id)); if (r) go({ page: 'agent', id: r.chat }) }
  const [open, setOpen] = useState(first), opts = useMemo(() => ({ href: docLinks(model, TODO_FILE) }), [model])
  const waits = x.waits.map(say).join(' · ')
  return <li>
    <button className="info-row" data-ui="할 일 줄" data-ui-item={x.title} aria-expanded={open} onClick={() => setOpen(!open)}><Text title={x.title} sub={waits && `${t('기다림', 'Waiting for')}: ${waits}`} /><span className="muted info-row-meta" aria-hidden>{open ? '▴' : '▾'}</span></button>
    {open && <div className="ad-todo" data-ui="할 일 글">{x.body ? <ObsidianMarkdown text={x.body} options={opts} /> : <p className="muted">{t('더 적힌 것이 없습니다', 'Nothing more is written')}</p>}
      {model.editable && <div className="ad-btns">{mine ? <DoneButton id={x.id} /> : talks && <Button sm data-ui="할 일 맡기기" disabled={busy} onClick={() => void take()}>{t('에이전트에게 맡기기', 'Give to an agent')}</Button>}</div>}</div>}
  </li>
}
/** 「했음」: 앱이 할 일 파일에서 그 줄을 지우는 고침을 PR에 더한다 */
export function DoneButton({ id }: { id: string }) {
  const { busy, write } = useSend()
  return <Button sm data-ui="했음" disabled={busy} onClick={() => void write({ op: 'done', todo: id }).then((r) => { if (r) flash(t('끝낸 일로 적었습니다', 'Marked as done')) })}>{t('했음', 'Done')}</Button>
}
function AddTodo() {
  const [on, setOn] = useState(false), [words, setWords] = useState(''), { busy, write } = useSend()
  const send = async () => { if (words.trim() && !busy && await write({ op: 'add', words })) { setWords(''); setOn(false); flash(t('할 일을 추가했습니다', 'To-do added')) } }
  return <AddRow ui="할 일 더하기" label={t('할 일 추가', 'Add a to-do')} onClick={() => setOn(true)}>{on ? <>
    <ListArea className="cr-edit" data-ui="새 할 일 글" aria-label={t('새 할 일', 'New to-do')} placeholder={t('할 일 한 줄', 'One line')} rows={2} value={words} onText={setWords} onSend={() => void send()} autoFocus />
    <PublicNote />
    <div className="ad-btns"><Button sm data-ui="할 일 더하기 취소" onClick={() => setOn(false)}>{t('취소', 'Cancel')}</Button><Button sm primary data-ui="할 일 보내기" disabled={busy || !words.trim()} onClick={() => void send()}>{t('추가', 'Add')}</Button></div>
  </> : undefined}</AddRow>
}
/** 연 할 일이 접힌 줄에 가려지지 않게 맨 위로 올린다 */
export const pickedFirst = (rows: StatusTodo[], id?: string) => { const x = rows.find((r) => r.id === id); return x ? [x, ...rows.filter((r) => r !== x)] : rows }

export function TodoPage({ model, id }: { model: DocsModel; id?: string | undefined }) {
  const query = useDevStatus(), name = t('할 일', 'To-dos')
  const saved = writeOn(model.writes, TODO_FILE)
  const list = (key: string, title: string, rows: StatusTodo[]) => rows.length > 0 && <div key={key} className="ad-group"><h3 className="side-label">{title} {rows.length}</h3><Rows key={id ?? ''} rows={pickedFirst(rows, id)} draw={(x) => <TodoLine key={x.id} model={model} x={x} open={x.id === id} />} /></div>
  const body = (s: DevStatus) => {
    const approved = s.sections.flatMap((x) => x.groups).find((g) => g.id === 'approved'), next = s.todos.next
    return <>
      {saved && <WriteBar w={saved} onCompare={(c) => flash(c.note, undefined, { error: true })} onResume={() => {}} />}
      <Unread s={s} />
      {model.editable && <AddTodo />}
      {s.todos.mine.length > 0 && <Sec ui="내가 할 일" name={t('내가 할 일', 'My to-dos')} n={s.todos.mine.length}><Rows key={id ?? ''} rows={pickedFirst(s.todos.mine, id)} draw={(x) => <TodoLine key={x.id} mine model={model} x={x} open={x.id === id} />} /></Sec>}
      <Sec ui="다음" name={t('다음', 'Next')} n={next.length + (approved?.count ?? 0)}>
        {approved && (approved.rows.length > 0 || approved.unknown) && <Group model={model} group={approved} />}
        {list('ready', t('명세가 없는 할 일', 'To-dos without a spec'), next.filter((x) => !x.waits.length))}
        {list('waits', t('기다리는 할 일', 'Waiting to-dos'), next.filter((x) => x.waits.length))}
      </Sec>
      <Sec ui="나중에" name={t('나중에', 'Later')} n={s.todos.later.length}>{s.todos.later.length ? <Rows key={id ?? ''} rows={pickedFirst(s.todos.later, id)} draw={(x) => <TodoLine key={x.id} model={model} x={x} open={x.id === id} />} /> : <Empty>{t('없습니다', 'None')}</Empty>}</Sec>
    </>
  }
  const all = query.data ? [...query.data.status.todos.mine, ...query.data.status.todos.next, ...query.data.status.todos.later].map((x) => x.title).join('') : ''
  return <Page model={model} up={STATUS_TAB} name={name} title={<>{name}<Untranslated text={all} /></>} sub={<>{t('아직 시작하지 않은 일입니다. 명세가 없는 일은 한 줄씩 적고, 개발 현황이 읽어 갑니다. 파일은', 'Work that has not started. Work without a spec is one line each, and the development status reads it. The file is')} <TextButton href={href({ page: 'docs', view: 'doc', id: TODO_FILE })}>{TODO_FILE}</TextButton></>}>
    {query.isPending ? <Reading /> : query.isError ? <Failed query={query} /> : body(query.data.status)}
  </Page>
}

// ---------- 물음 한 장 ----------
/** 이 물음 다음에 볼 것. 마지막이면 처음으로 돌아가고, 하나뿐이면 없다 */
export function nextAsk(all: StatusAsk[], id: string): StatusAsk | undefined {
  const i = all.findIndex((q) => q.id === id)
  return all.length > 1 ? all[(i + 1) % all.length] : undefined
}
/** 물음의 번호와 그 물음이 든 글: 「<글>#Q1」이거나 「<할 일>#Q1」 */
export function answerPlace(q: Pick<StatusAsk, 'id' | 'to' | 'from'>): { path: string; from?: string; id: string; todo?: string } | null {
  const at = q.id.lastIndexOf('#'), id = q.id.slice(at + 1), from = q.from ?? (q.to.kind === 'doc' ? q.to.from : undefined)
  if (q.to.kind === 'doc') return { path: q.to.path, ...(from && { from }), id }
  return q.to.kind === 'todo' ? { path: TODO_FILE, id, todo: q.to.id } : null
}
/** 고르거나 다르게 답한다. 답은 앱이 그 글에 적고 맡은 대화에 한 번 전한다 */
function Answer({ model, q, next }: { model: DocsModel; q: StatusAsk; next: StatusAsk | undefined }) {
  const [words, setWords] = useState(''), { busy, write } = useSend(), place = answerPlace(q), can = model.editable && place
  const send = async (said: string) => {
    if (!can || !said.trim() || busy) return
    if (await write({ op: 'answer', ...place, words: said })) { flash(t('답을 적었습니다', 'Answer written')); go(next ? askRoute(next.id) : { page: 'docs' }) }
  }
  const text = (o: StatusAsk['options'][number], i: number) => <span className="now-text"><span className="ad-line-title">{o.name}{i === 0 && <> <Tag line>{t('추천', 'Recommended')}</Tag></>}</span>{o.text && <span className="ad-line-sub">{o.text}</span>}</span>
  return <>
    {q.options.length > 0 && <Sec ui="선택지" name={t('선택지', 'Options')} n={q.options.length}><Lines>{q.options.map((o, i) => <li key={o.name}>{can
      ? <button className="info-row" data-ui="선택지 고르기" data-ui-item={o.name} disabled={busy} onClick={() => void send(o.name)}>{text(o, i)}<span className="muted info-row-meta">{t('고르기 ›', 'Choose ›')}</span></button>
      : <div className="info-row">{text(o, i)}</div>}</li>)}</Lines></Sec>}
    {can && <Sec ui="답" name={q.options.length > 0 ? t('다르게 답하기', 'Answer in your own words') : t('답', 'Answer')}>
      <ListArea className="cr-edit" data-ui="답 쓰기" aria-label={t('답', 'Answer')} placeholder={t('답 쓰기', 'Write an answer')} rows={3} value={words} onText={setWords} onSend={() => void send(words)} />
      <PublicNote>{t('답은 물음이 있는 글에 적혀 앱 밖 에이전트도 받습니다. 공개 저장소에 올라갑니다. 개인적인 내용은 적지 않습니다.', 'The answer is written in the doc with the question, so agents outside the app get it too. It goes to a public repository. Do not write anything private.')}</PublicNote>
      <div className="ad-btns"><Button sm primary data-ui="답하기" disabled={busy || !words.trim()} onClick={() => void send(words)}>{t('답하기', 'Answer')}</Button></div>
    </Sec>}
  </>
}
export function AskPage({ model, id }: { model: DocsModel; id: string }) {
  const query = useDevStatus(), all = query.data?.status.questions ?? [], q = all.find((x) => x.id === id), next = q && nextAsk(all, id)
  const opts = useMemo(() => ({ href: docLinks(model, q?.to.kind === 'doc' ? q.to.path : TODO_FILE) }), [model, q])
  return <Page model={model} up="home" name={t('정할 것', 'To decide')} title={q ? <>{q.title}<Untranslated text={q.title} /></> : t('정할 것', 'To decide')} sub={q && say(q.source)}>
    {query.isPending ? <Reading /> : query.isError ? <Failed query={query} /> : !q ? <EmptyBox data-ui="물음 없음"><p>{t('이미 답했거나 없어진 물음입니다', 'This question was answered or removed')}</p><TextButton href={href({ page: 'docs' })}>{model.tab('home')?.name} ›</TextButton></EmptyBox> : <>
      <Sec ui="배경" name={t('배경', 'Background')}>
        {q.background ? <ObsidianMarkdown text={q.background} options={opts} /> : <p className="muted">{t('적힌 배경이 없습니다. 물음이 있는 글을 봅니다.', 'No background is written. See the document with the question.')}</p>}
        <TextButton sm data-ui="물음이 있는 글" onClick={() => openTo(model, q.to)}>{t('글 열기 ›', 'Open the doc ›')}</TextButton>
      </Sec>
      <Answer key={q.id} model={model} q={q} next={next} />
      {next && <p className="ad-next"><TextButton data-ui="다음 물음" href={href(askRoute(next.id))}>{t('다음 물음', 'Next question')}: {next.title} ›</TextButton></p>}
    </>}
  </Page>
}

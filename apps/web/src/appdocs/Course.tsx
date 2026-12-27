import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { APPROVED_SECTIONS, asksWhole, branchAsks, changeJudgment, progressNow, specAsks, splitFront, writtenUnits, type ProgressNow, type SpecDoc, type SpecJudgment, type SpecQuestion } from '@rw/core'
import { NewChat } from '../AgentChats'
import { APP_RID, appDocsApi, type AppDocCourse, type AppDocSource, type SpecClaim } from '../api'
import type { AutoDoc } from '../ChatChips'
import { Sheet } from '../phone/Sheet'
import { flash } from '../flash'
import { isoDay, monthDay } from '../format'
import { eulReul, josa, t } from '../i18n'
import { Button, TextButton } from '../parts/Button'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { ComposeBox } from '../parts/Conversation'
import { Tag } from '../parts/Tag'
import { qk } from '../queries'
import { go, href } from '../router'
import { AskOptions, useAnswer, useOptionTalk } from './Ask'
import { Sec, sourceName } from './docParts'
import type { DocsModel } from './model'
import { linkedPath } from './text'
import { askRoute } from './turns'
import { PublicNote, useSend, type Compare } from './write'

/**
 * 승인한 명세가 구현까지 가는 동안의 것 (명세 133 PR 7, C16 · C50): 답할 「정할 것」, 「진행」, 「에이전트가 정한 것」.
 * 줄은 모두 서버가 PR과 글에서 읽은 것이다 (core spec-progress.mjs). 합친 수는 이 화면에만 보인다.
 */
export interface CourseFile { text: string | null; hash: string | null }

/** 이 명세의 답하지 않은 물음: main의 것과, 맡은 브랜치에만 있는 것. 내 차례가 세는 것과 같다 (turns.ts) */
export const courseAsks = (spec: SpecDoc, course: AppDocCourse): { id: string; q: SpecQuestion; from?: string; pr: number | null }[] => [
  ...branchAsks(spec, course.branches),
  ...specAsks(spec).map((x) => ({ ...x, pr: null })),
]
const plainAsks = (asks: ReturnType<typeof courseAsks>) => asks.map((x) => ({ text: x.q.text, pr: x.pr }))
/** 「진행」의 줄. 맡은 대화가 사용자를 기다리거나 그 단위 · 그 PR의 물음에 답하지 않았으면 「내 답을 기다림」. 구현 중인 줄의 것이 아닌 물음은 머리에 한 번 보인다 (asksWhole) */
export function courseRows(spec: SpecDoc, course: AppDocCourse, held: readonly SpecClaim[]): ProgressNow[] {
  const waiting = new Set(held.flatMap((c) => (c.holder.kind === 'chat' && c.holder.state === 'waiting' ? [c.pr] : [])))
  return progressNow(course.units, { waiting, asks: plainAsks(courseAsks(spec, course)) })
}

const STATE: Record<ProgressNow['state'], { dot: string; name: string }> = {
  wait: { dot: 'none', name: t('기다림', 'Waiting') },
  open: { dot: 'in-progress', name: t('구현 중', 'In progress') },
  turn: { dot: 'blocked', name: t('내 답을 기다림', 'Waiting for your answer') },
  merged: { dot: 'solved', name: t('합침', 'Merged') },
}

export interface CourseProps { opts: RenderOptions; model: DocsModel; path: string; spec: SpecDoc; course: AppDocCourse; held: SpecClaim[]; repo: string | undefined; file: CourseFile; onCompare(c: Compare): void }
const chatOf = (held: readonly SpecClaim[]) => held.flatMap(({ holder: h }) => (h.kind === 'chat' && !h.machine ? [h.id] : []))[0]

/** 답할 「정할 것」: 늘 제목 바로 아래 */
export function CourseAsks({ model, path, spec, course, held, opts }: CourseProps) {
  const asks = courseAsks(spec, course)
  return asks.length > 0 && <Sec ui="명세의 정할 것" name={<>{t('정할 것', 'To decide')} <span className="rail-count">{asks.length}</span></>}>
    <ul className="info-list ag-plain ad-lines">{asks.map(({ id, q, from }) => <Ask key={id} model={model} path={path} id={id} q={q} from={from} chat={chatOf(held)} opts={opts} />)}</ul>
  </Sec>
}

/** 「진행」의 제목 옆: 합친 수, 내 답을 기다림, 맡은 브랜치가 바꾼 칸 */
export function ProgressMarks({ spec, course, held, named }: CourseProps & { /** 제목이 「진행」이 아니어서 수에 「PR … 합침」을 붙인다 */ named?: boolean }) {
  const rows = courseRows(spec, course, held), n = `${rows.filter((r) => r.state === 'merged').length}/${rows.length}`
  return <>
    {rows.length > 0 && <span className="muted" data-ui="합친 수" title={t('합친 PR / 모두', 'Merged pull requests / all')}>{named ? t(`PR ${n} 합침`, `${n} PRs merged`) : n}</span>}
    {asksWhole(course.units, plainAsks(courseAsks(spec, course))) && <span className="muted" data-ui="진행의 내 답을 기다림" title={t('구현 중인 PR의 것이 아닌 「정할 것」에 답하지 않았습니다', 'A question that belongs to no pull request in progress has no answer yet')}><span className="turn-dot" aria-hidden /> {STATE.turn.name}</span>}
    {course.branches.map((b) => <ChangedTag key={b.source.id} pr={b.pr} changed={b.changed} />)}
  </>
}
/** 「진행」의 줄: 단위(PR)마다 하나. 줄이 없으면 null */
export function ProgressRows({ model, path, spec, course, held, repo, file }: CourseProps) {
  const rows = courseRows(spec, course, held)
  // 단위를 적지 않았거나 글에 없는 단위를 적은 PR이 있으면 기다리는 단위를 이미 하고 있거나 끝냈을 수 있다. 짐작하지 않고 알린다
  const written = file.text === null ? null : new Set(writtenUnits(file.text).map((u) => u.id))
  const unsure = rows.some((r) => r.pr !== null && (written ? !r.units.some((u) => written.has(u)) : !r.units.length)) && rows.some((r) => r.state === 'wait')
  return rows.length > 0 && <>
    <ul className="info-list ag-plain ad-lines">{rows.map((r) => <Unit key={r.pr ?? r.units.join()} r={r} repo={repo} held={held} doc={{ file: path, title: model.card(path)?.title ?? path, kind: 'file' }} />)}</ul>
    {unsure && <p className="muted ad-public" data-ui="단위를 모르는 PR">{t('단위를 적지 않았거나 이 명세에 없는 단위를 적은 PR이 있습니다. 「기다림」인 단위를 이미 하고 있거나 끝냈을 수 있습니다.', 'Some pull requests name no unit, or a unit that is not in this spec. A unit shown as waiting may already be in progress or done.')}</p>}
  </>
}

export function CourseJudged({ model, path, spec, course, held, file, onCompare }: CourseProps) {
  const judged = [...course.judgments.map((j) => ({ j, source: undefined })), ...course.branches.flatMap((b) => b.judgments.map((j) => ({ j, source: b.source })))]
  const way = model.way(path, spec), can = !!way && way.way !== 'read' && file.text !== null && file.hash !== null, chat = chatOf(held)
  return (judged.length > 0 || course.lost.length > 0) && <Sec ui="에이전트가 정한 것" name={t('에이전트가 정한 것', 'Decided by agents')} n={judged.length}>
    <ul className="info-list ag-plain ad-lines">{judged.map(({ j, source }) => <Judged key={`${source?.id ?? ''}#${j.id}`} model={model} path={path} j={j} source={source} file={can && !source ? file : null} chat={!!chat} onCompare={onCompare} />)}</ul>
    {course.lost.length > 0 && <p className="muted ad-public" data-ui="빠진 말">{`${t('앱에서 정한 말이 글에서 빠짐', 'What you decided in the app is missing from the doc')}: ${course.lost.join(' · ')}. ${t('말이 지워졌거나 그 판단의 글이 바뀌었습니다.', 'Your words were removed, or the text of that decision changed.')}`}</p>}
  </Sec>
}

/** 승인한 뒤 글이 바뀌었거나 앱에서 한 번 더 승인할 명세: 「승인할 내용」 위에 진행과 판단을 함께 둔다. 더 승인할 것이 없으면 「지금 어디까지」(SpecParts.tsx)가 진행을 보인다 */
export function CourseTop(p: CourseProps) {
  return <>
    {courseRows(p.spec, p.course, p.held).length > 0 && <section className="info-sec" data-ui="진행"><h2>{t('진행', 'Progress')} <ProgressMarks {...p} /></h2><ProgressRows {...p} /></section>}
    <CourseJudged {...p} />
  </>
}

/** 답할 물음 하나: 배경과 선택지를 그 자리에서 읽고 고른다. 다른 말로 답하는 곳은 물음 한 장이다 */
function Ask({ model, path, id, q, from, chat, opts }: { model: DocsModel; path: string; id: string; q: SpecQuestion; from: string | undefined; chat: string | undefined; opts: RenderOptions }) {
  const { busy, can, send } = useAnswer({ id, to: { kind: 'doc', path }, ...(from && { from }) }, model.editable), talk = useOptionTalk(model, path, model.card(path)?.title ?? path, q.text)
  return <li className="ad-ask" data-ui="명세의 물음" data-ui-item={q.text}>
    <div className="ad-line-title">{q.text}</div>
    {q.background && <div className="ad-sum"><ObsidianMarkdown text={q.background} options={opts} /></div>}
    {q.options.length > 0 && <AskOptions options={q.options} can={can} busy={busy} onPick={(name) => void send(name)} onAsk={talk.ask} />}
    {talk.sheet}
    <div className="ad-ask-more"><TextButton sm data-ui="물음 한 장" href={href(askRoute(id))}>{q.options.length > 0 ? t('다르게 답하기 ›', 'Answer in your own words ›') : t('답하기 ›', 'Answer ›')}</TextButton>
      {chat && <TextButton sm data-ui="물음의 대화" onClick={() => go({ page: 'agent', id: chat })}>{t('대화에서 답하기 ›', 'Answer in the conversation ›')}</TextButton>}</div>
  </li>
}

/** 합치지 않은 PR이 승인받은 칸을 바꿨다는 경고 (12/26 사용자 결정 「풀어 쓰고, 승인받은 칸이 바뀔 때만」). 물음 · 판단만 바꾼 것은 보이지 않는다 */
function ChangedTag({ pr, changed }: { pr: number; changed: readonly string[] | null }) {
  const names = changed?.filter((n) => APPROVED_SECTIONS.includes(n)), who = `PR #${pr}`, list = names?.join(' · ') ?? ''
  if (!names) return <Tag caution data-ui="견주지 못한 칸" title={t('맡은 브랜치가 갈라진 때의 글을 읽지 못해, 승인받은 칸이 바뀌었는지 모릅니다.', 'The text this branch started from could not be read, so it is not known whether an approved section changed.')}>{t(`${who}${josa(who, '이')} 바꾼 칸을 확인하지 못함`, `Could not check what ${who} changes`)}</Tag>
  if (names.length === 0) return null
  return <Tag caution data-ui="합치기 전에 바뀐 칸" title={t('승인받은 칸을 바꾼 PR입니다. 아직 합치지 않았습니다.', 'This pull request changes an approved section. It is not merged yet.')}>{t(`${who}${josa(who, '이')} ${list}${eulReul(list)} 바꿈`, `${who} changes ${list}`)}</Tag>
}

const DID = { merged: () => t('한 일', 'Done'), open: () => t('하는 일', 'Doing'), turn: () => t('하는 일', 'Doing'), wait: () => t('할 일', 'To do') }
function Unit({ r, repo, held, doc }: { r: ProgressNow; repo: string | undefined; held: readonly SpecClaim[]; doc: AutoDoc }) {
  const s = STATE[r.state], unit = r.units.map((u) => `PR ${u}`).join(' · '), title = r.name ?? r.title, name = [unit, title].filter(Boolean).join(' · ')
  const [open, setOpen] = useState(false), [ask, setAsk] = useState(false)
  // 합친 PR의 설명은 커밋에 다 남지 않는다: 펼칠 때 GitHub에서 읽는다
  const read = useQuery({ queryKey: qk.appDocPr(r.pr ?? 0), queryFn: () => appDocsApi.pr(r.pr ?? 0), staleTime: Infinity, retry: false, enabled: open && r.state === 'merged' && r.did.length === 0 })
  const did = r.did.length > 0 ? r.did : read.data?.did ?? []
  // 그 PR을 만든 대화. 없으면 그 PR을 붙여 앱 개발 대화를 새로 연다 (12/25 사용자 결정)
  const made = r.pr === null ? undefined : held.flatMap(({ pr, holder: h }) => (pr === r.pr && h.kind === 'chat' && !h.machine ? [h.id] : []))[0]
  const about: AutoDoc = { ...doc, title: `${doc.title} · ${r.pr === null ? name : `PR #${r.pr}`}`, text: [name, r.title, r.pr !== null && repo && `${repo}/pull/${r.pr}`, ...did.map((x) => `- ${x}`)].filter(Boolean).join('\n') }
  return <li className="info-row ad-unit" data-ui="진행 줄" data-ui-item={r.state}>
    <span className={`g ${s.dot}`} aria-hidden />
    <span className="now-text">
      <button className="ad-line-title ad-unit-open" data-ui="진행 줄 펼치기" aria-expanded={open} onClick={() => setOpen(!open)}>{name} <span className="muted" aria-hidden>{open ? '⌄' : '›'}</span></button>
      {open && <span className="ad-unit-more" data-ui="진행 줄 자세히">
        {did.length === 0 && r.name && r.title && <span className="ad-line-sub">{r.title}</span>}
        {did.length > 0 ? <ul className={did.length > 1 ? 'ad-unit-did' : 'ad-unit-did one'} data-ui="진행 줄의 한 일" aria-label={DID[r.state]()}>{did.map((x, i) => <li key={i}>{x}</li>)}</ul>
          : <span className="muted">{r.pr === null ? t('명세에 이 작업의 설명이 더 없습니다.', 'The spec says nothing more about this work.') : read.isLoading ? t('PR 설명을 읽는 중…', 'Reading the pull request…') : read.isError ? t('PR 설명을 읽지 못했습니다. 다시 펼치면 다시 읽습니다.', 'Could not read the pull request. Open the row again to retry.') : t('이 PR은 바꾼 것을 따로 적지 않았습니다.', 'This pull request does not list what it changed.')}</span>}
        {made ? <TextButton sm muted data-ui="만든 대화 열기" onClick={() => go({ page: 'agent', id: made })}>{t('만든 대화에서 묻기 ›', 'Ask in the chat that made it ›')}</TextButton>
          : <TextButton sm muted data-ui="앱 개발 대화로 묻기" onClick={() => setAsk(true)}>{t('앱 개발 대화로 묻기 ›', 'Ask in an app chat ›')}</TextButton>}
      </span>}
    </span>
    <span className="muted info-row-meta">{s.name}{r.pr !== null && <> · {repo ? <TextButton href={`${repo}/pull/${r.pr}`} target="_blank" rel="noreferrer">#{r.pr}</TextButton> : `#${r.pr}`}</>}</span>
    {ask && <Sheet head={r.pr === null ? t('이 작업으로 새 대화', 'New conversation about this work') : t('이 PR로 새 대화', 'New conversation about this pull request')} ui="PR의 새 대화" onClose={() => setAsk(false)}>
      <NewChat rid={APP_RID} note={about} onCreated={(c) => go({ page: 'agent', id: c.id })} />
    </Sheet>}
  </li>
}

/** 판단 하나: 무엇이 부딪혔나 · 판단 · 근거 글. file이 있으면 「다르게 정하기」로 바꾼다. 맡은 브랜치의 것은 합친 뒤에 바꾼다 */
function Judged({ model, path, j, source, file, chat, onCompare }: { model: DocsModel; path: string; j: SpecJudgment; source: AppDocSource | undefined; file: CourseFile | null; chat: boolean; onCompare(c: Compare): void }) {
  const [on, setOn] = useState(false), [words, setWords] = useState(''), { busy, write } = useSend(), last = j.changed.at(-1)
  const send = async () => {
    if (!file?.text || !file.hash || !words.trim() || busy) return
    const next = changeJudgment(file.text, j.id, isoDay(new Date()), words)
    if (next === null) { flash(t('이 판단을 글에서 찾지 못했습니다. 화면을 새로 엽니다.', 'This decision was not found in the doc. Reload the screen.'), undefined, { error: true }); return }
    if (next === file.text) { setOn(false); return }
    const r = await write({ op: 'save', path, hash: file.hash, body: splitFront(next).body })
    if (r?.changed) onCompare({ from: file.text, to: r.changed.text, note: t('화면을 연 뒤 글이 바뀌어 적지 않았습니다. 변경사항을 읽고 다시 정합니다.', 'The doc changed after you opened it, so nothing was written. Read the changes and decide again.') })
    else if (r) { setOn(false); setWords(''); flash(t('다르게 정했습니다', 'Your decision was written')) }
  }
  return <li data-ui="에이전트의 판단" data-ui-item={j.id}>
    <details className="ad-judged"><summary className="info-row"><span className="now-text">
      <span className="ad-line-title">{j.text}</span>
      <span className="ad-line-sub">{t('판단', 'Decision')}: {j.decided ?? t('적히지 않음', 'Not written')}</span>
      {last && (j.mine
        ? <span className="ad-mine" data-ui="내가 바꾼 판단">{t('내가 다르게 정함', 'You decided differently')} ({monthDay(last.on)}): {last.words}</span>
        : <span className="ad-line-sub" data-ui="기록 없는 바꿈">{t('글에 「바꿈」이 적혀 있지만 이 앱에서 정한 기록이 없음', 'The doc says "바꿈", but there is no record that you decided this in the app')} ({monthDay(last.on)}): {last.words}</span>)}
      {source && <span className="ad-line-sub">{t('아직 합치지 않은 판단', 'Not merged yet')}</span>}
    </span></summary>
    <div className="ad-judged-more">
      <span className="ad-line-sub" data-ui="판단의 근거">{t('근거', 'Grounds')}: {j.grounds.length ? j.grounds.map((g, i) => <span key={g.to}>{i > 0 && ' · '}<Ground model={model} path={path} g={g} /></span>) : t('근거 글의 링크가 없음', 'No link to a doc')}</span>
      {source && <span className="ad-line-sub">{source.kind === 'chat' ? <TextButton onClick={() => go({ page: 'agent', id: source.name })}>{t('대화에서 말하기 ›', 'Say it in the conversation ›')}</TextButton> : sourceName(source)}</span>}
      {file && !on && <Button sm data-ui="다르게 정하기" onClick={() => setOn(true)}>{t('다르게 정하기', 'Decide differently')}</Button>}
    {file && on && <div className="ad-todo">
      <ComposeBox focus fieldUi="다르게 정할 말" value={words} onChange={setWords} placeholder={t('어떻게 할지 쓰기', 'Write what to do instead')} onCancel={() => setOn(false)} send={{ onSend: () => void send(), disabled: busy || !words.trim(), ui: '다르게 정하기 저장', tip: t('이대로 정하기 (⌘↵)', 'Decide (⌘↵)') }} />
      <PublicNote>{`${chat ? t('이 명세의 「판단」에 적고 맡은 대화에 알립니다.', 'It is written under this decision in the spec, and the conversation working on it is told.') : t('이 명세의 「판단」에 적습니다. 지금 맡은 앱 안 대화가 없어 알림은 가지 않습니다.', 'It is written under this decision in the spec. No conversation in the app is working on it, so no one is told.')} ${t('공개 저장소에 올라갑니다. 개인적인 내용은 적지 않습니다.', 'This goes to a public repository. Do not write anything private.')}`}</PublicNote>
    </div>}
    </div></details>
  </li>
}

function Ground({ model, path, g }: { model: DocsModel; path: string; g: { name: string; to: string } }) {
  const at = linkedPath(path, g.to)
  if (at) return <TextButton href={href(model.routeOf(at))}>{g.name}</TextButton>
  return /^https?:\/\//.test(g.to) ? <TextButton href={g.to} target="_blank" rel="noreferrer">{g.name}</TextButton> : <>{g.name}</>
}

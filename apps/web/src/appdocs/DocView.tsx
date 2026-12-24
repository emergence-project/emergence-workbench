import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { SpecCondition, SpecDoc } from '@rw/core'
import { GuideDecisions } from '../AgentEnvironments'
import { InfoOrAgent } from '../AgentSide'
import { APP_RID, appDocsApi, type AppDocFile, type ChatRow, type SpecClaim } from '../api'
import { openChatInSidebar } from '../agentPanelOpen'
import { repoOfPr } from '../appLinks'
import { CodeView } from '../CodeView'
import { InfoFacts } from '../DocInfo'
import { FileIcon } from '../fileIcons'
import { Icon } from '../icons'
import { flash } from '../flash'
import { monthDay } from '../format'
import { lang, t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { IconButton, TextButton } from '../parts/Button'
import { Empty, EmptyBox } from '../parts/Empty'
import { PaneHead } from '../parts/PageHead'
import { Tag } from '../parts/Tag'
import { usePhone } from '../phoneLayout'
import { qk } from '../queries'
import { go, href } from '../router'
import { AreaTags, ConditionBar, Fold, LockMark, Sec, sourceName, SourceLink, StateTags, useChats } from './docParts'
import { AgentLine, AgentLines, claimsOn, DocTalkButton, TakeButton, useAppChats, useDocAgent, useSpecClaims } from './claims'
import { FileMenu } from './DocsSide'
import { GUIDES_TAB, type DocsModel, type SpecRow } from './model'
import { charCount, docText, linkedPath, splitOwn, withoutRepeats } from './text'

/** 글 속의 상대 링크를 앱 문서의 주소로 바꾼다. 바깥 주소와 쪽 안 자리는 그대로 둔다 */
export const docLinks = (model: DocsModel, path: string) => (to: string) => { const at = linkedPath(path, to); return at ? href(model.routeOf(at)) : undefined }
export const Reading = () => <p className="muted">{t('읽는 중…', 'Reading…')}</p>

/** 글 한 장, 또는 파일 하나의 미리 보기 (명세 133). 읽기만 한다 */
export function DocView({ model, path, from, rightOpen, onSaved }: { model: DocsModel; path: string; from?: string; rightOpen: boolean; onSaved(m: string): void }) {
  const file = useQuery({ queryKey: qk.appDocFile(path, from), queryFn: () => appDocsApi.file(path, from), staleTime: 30_000 })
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
  return (
    <main className={`stage full${rightOpen ? ' about-with-side' : ''}`} data-ui="앱 문서 글">
      <section className="pane file-tab">
        <PaneHead className="about-tools" ui="머리줄">
          <span className="crumb">{known && !phone && <>
            {tab && tab.name !== title && <><TextButton href={href({ page: 'docs', view: tab.id })}>{tab.name}</TextButton> / </>}
            {place.name && place.to && <><TextButton href={href(place.to)}>{place.name}</TextButton> / </>}
          </>}<b title={path}>{known ? title : path}</b></span>
          {locked && <LockMark />}
          {talks && <span className="ad-acts" data-ui="글에 하는 일"><TakeButton row={row} claims={claims} onTaken={onTaken} />{phone && <DocTalkButton doc={attached} claims={claims} chats={chats} />}</span>}
        </PaneHead>
        {from && row && <div className="file-notice" data-ui="초안 알림"><span>{t('아직 합치지 않은 초안입니다', 'This is a draft that is not merged yet')}</span>{row.sources.map((s) => <SourceLink key={s.id} source={s} />)}</div>}
        <div className="scroll">
          {file.isPending ? <article className="page-body"><Reading /></article>
            : file.isError ? <article className="page-body"><EmptyBox data-ui="읽지 못함"><p>{t('글을 읽지 못했습니다', 'Could not read the doc')}: {file.error.message}</p><TextButton onClick={() => void file.refetch()}>{t('다시 시도', 'Try again')}</TextButton></EmptyBox></article>
            : text ? <Body model={model} path={path} title={title} body={text.body} row={row} held={held} chats={chats} />
            : file.data.text === null ? <article className="page-body"><Empty>{t('글이 아니거나 너무 큰 파일이라 미리 보지 않습니다', 'Not text, or too large to preview')}</Empty></article>
            : <CodeView path={path} text={file.data.text} />}
        </div>
      </section>
      {rightOpen && <InfoOrAgent ui="앱 문서 정보" infoClass="about-rs" onSaved={onSaved} agent={agent}>
        <div className="rs-head rs-name"><span className="rs-name-t">{t('정보', 'Info')}</span></div>
        <div className="rs-scroll"><DocFacts model={model} path={path} from={from} file={file.data} row={row} held={held} chats={chats} kind={known ? place.name ?? tab?.name : undefined} locked={locked} /></div>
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
  const dot = (c: SpecCondition): [string, string] => c.done ? ['solved', t('확인함', 'Checked')] : c.rejected ? ['blocked', t('사용자가 「아님」으로 답함', 'You answered no')]
    : c.checked || c.evidence ? ['in-progress', t('근거는 있고 확인이 남음', 'Has evidence, still to be checked')] : ['none', t('확인 전', 'Not checked')]
  return (text) => {
    const id = COND.exec(text)?.[1], c = id ? list.get(id) : undefined
    if (!c) return undefined
    const [cls, name] = dot(c)
    return {
      cut: /^\[[ xX]\]\s*/.exec(text)?.[0].length ?? 0,
      before: `<span class="ad-cond g ${cls}" role="img" aria-label="${esc(name)}" title="${esc(name)}"></span>`,
      ...(!c.evidence && spec.approved && !spec.archived && { after: ` <span class="muted">${esc(t('아직 근거 없음', 'No evidence yet'))}</span>` }),
    }
  }
}

function Body({ model, path, title, body, row, held, chats }: { held: SpecClaim[]; model: DocsModel; path: string; title: string; body: string; row: SpecRow | undefined; chats: ChatRow[] | undefined }) {
  const spec = row?.spec, opts = useMemo<RenderOptions>(() => ({ href: docLinks(model, path), image: () => undefined, item: conditionItem(spec) }), [model, path, spec])
  const { own, rest } = useMemo(() => (spec ? splitOwn(withoutRepeats(body)) : { own: null, rest: body }), [spec, body])
  const card = model.card(path), about = model.pairedAbout(path)
  return (
    <article className="page-body about ad-doc" data-ui="앱 문서 본문">
      <header><h1 className="h-title">{title}{card?.untranslated && <> <Tag line dim>{t('번역 전', 'Not translated')}</Tag></>}</h1></header>
      {row && <div className="ad-prop" data-ui="속성 줄"><StateTags row={row} /><AreaTags model={model} area={row.area} tab={row.spec?.kind === 'goal' ? 'goals' : 'specs'} /><GoalLink model={model} row={row} />
        {spec && row.state === '진행 중' && <ConditionBar spec={spec} />}{spec && <AgentLine claims={held} chats={chats} />}</div>}
      {spec && row?.state === '확인 기다림' && spec.checks.length > 0 && <Checks spec={spec} />}
      {own !== null && spec ? <OwnFirst key={path} own={own} rest={rest} approved={spec.approved} opts={opts} /> : <ObsidianMarkdown text={rest} options={opts} />}
      {about && <GuideDecisions about={about} />}
    </article>
  )
}

/** 내가 확인할 것: 제목 바로 아래. 하나면 펴 두고, 여럿이면 접는다 */
function Checks({ spec }: { spec: SpecDoc }) {
  const [on, set] = useState(spec.checks.length === 1)
  return <Sec ui="확인 항목" name={<><span className="turn-dot" aria-hidden /> {t('확인 항목', 'To check')}</>} n={spec.checks.length} act={spec.checks.length > 1 && <Fold on={on} set={set} />}>
    {on && <ul className="info-list">{spec.checks.map((c) => <li key={c.id}><div className="info-row"><span><b>{c.id}</b> {c.text}</span></div></li>)}</ul>}
  </Sec>
}

/** 「내가 읽을 것」이 먼저고 「에이전트가 읽을 것」은 접는다. 승인한 뒤에는 「내가 읽을 것」을 접고 나머지를 편다 */
function OwnFirst({ own, rest, approved, opts }: { own: string; rest: string; approved: boolean; opts: RenderOptions }) {
  const [mine, setMine] = useState(!approved), [agents, setAgents] = useState(approved)
  return <>
    <Sec ui="내가 읽을 것" name={t('내가 읽을 것', 'For me to read')} act={approved && <Fold on={mine} set={setMine} />}>{mine && <ObsidianMarkdown text={own} options={opts} />}</Sec>
    <Sec ui="에이전트가 읽을 것" name={<>{t('에이전트가 읽을 것', 'For agents to read')} <span className="muted">{charCount(rest.length, lang)}</span></>} act={<Fold on={agents} set={setAgents} />}>{agents && <ObsidianMarkdown text={rest} options={opts} />}</Sec>
  </>
}

function GoalLink({ model, row }: { model: DocsModel; row: SpecRow }) {
  const g = row.spec?.kind === 'spec' ? model.goalOf(row.goal) : undefined
  return g ? <TextButton data-ui="상위 목표" title={g.title} href={href(g.to)}>{t('목표', 'Goal')}: {g.short} ›</TextButton> : null
}

function DocFacts({ model, path, from, file, row, held, chats, kind, locked }: { held: SpecClaim[]; model: DocsModel; path: string; from?: string; file: AppDocFile | undefined; row: SpecRow | undefined; chats: ChatRow[] | undefined; kind?: string; locked: boolean }) {
  const s = row?.spec, c = s?.conditions, none = <span className="muted">{t('없음', 'None')}</span>
  const repo = repoOfPr(chats?.find((x) => x.pr)?.pr?.url) ?? repoOfPr(held[0]?.url ?? model.sources.find((x) => x.url)?.url ?? undefined)
  const pr = (n: number) => (repo ? <TextButton key={n} href={`${repo}/pull/${n}`} target="_blank" rel="noreferrer">#{n}</TextButton> : <span key={n}>#{n}</span>)
  const goal = row && model.goalOf(row.goal), prs = [...new Set([...(s?.prs ?? []), ...held.map((x) => x.pr)])]
  const updated = file?.updated ?? row?.updated
  return <div className="note-info about-info" data-ui="앱 문서 정보">
    {row && s && <InfoFacts label={t('속성', 'Properties')} ui="속성" rows={[
      ['상태', t('상태', 'Status'), (row.state || s.end) && <StateTags row={row} />],
      ['영역', t('영역', 'Areas'), row.area.length > 0 ? <AreaTags model={model} area={row.area} tab={s.kind === 'goal' ? 'goals' : 'specs'} /> : none],
      ['상위 목표', t('상위 목표', 'Goal'), s.kind === 'spec' && (goal ? <TextButton href={href(goal.to)} title={goal.title}>{goal.short} ›</TextButton> : none)],
      ['맡은 에이전트', t('맡은 에이전트', 'Agent'), held.length ? <AgentLines claims={held} chats={chats} /> : none],
      ['완료 조건', t('완료 조건', 'Conditions'), s.kind === 'spec' && c && (c.countable ? `${c.done}/${c.total}` : c.unnumbered ? <ConditionBar spec={s} /> : none)],
      ['PR', 'PR', prs.length > 0 && <span>{prs.map((n, i): ReactNode => <span key={n}>{i > 0 && ' · '}{pr(n)}</span>)}</span>],
    ]} />}
    <InfoFacts label={t('기본정보', 'Basic info')} ui="기본정보" rows={[
      ['종류', t('종류', 'Kind'), kind ?? t('파일', 'File')],
      ['출처', t('출처', 'Source'), row?.sources.length ? row.sources.map((x) => <SourceLink key={x.id} source={x} />) : model.admin ? 'main' : t('앱에 든 글', 'Bundled with the app')],
      ['파일', t('파일', 'File'), <PathValue key="path" path={path} from={from} />],
      ['고친 때', t('고친 때', 'Last changed'), updated && <span title={updated}>{monthDay(updated)}</span>],
      ['읽기', t('읽기', 'Read by'), model.admin && t('사용자 · 앱 수정 대화 · 앱 밖 에이전트', 'You, app repair chats, and agents outside the app')],
      ['에이전트가 고칠 때', t('에이전트가 고칠 때', 'When an agent edits'), model.admin && (locked
        ? <span>{t('승인을 받고 고칩니다', 'Needs your approval')} · <TextButton href={href({ page: 'docs', view: GUIDES_TAB, id: 'locks' })}>{t('잠긴 글 목록에 있음 ›', 'On the locked list ›')}</TextButton></span>
        : s?.approved && s.kind === 'spec' ? t('방법과 차례는 바로 고칩니다. 목표 · 완료 조건 · 하지 않을 것을 바꾸면 다시 승인받습니다', 'May change the method and order. Changing the goal, conditions or exclusions needs approval again')
        : t('묻지 않고 고칩니다', 'Edits without asking'))],
    ]} />
  </div>
}

function PathValue({ path, from }: { path: string; from?: string }) {
  const [at, setAt] = useState<{ left: number; right: number; top: number; bottom: number } | null>(null)
  return <span className="ad-path"><FileIcon name={path} /><code>{path}</code>
    <IconButton sm data-ui="파일 줄 메뉴" aria-label={t('더 보기', 'More')} aria-haspopup="menu" title={t('경로 복사', 'Copy path')} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ left: r.left, right: r.right, top: r.top, bottom: r.bottom }) }}>{Icon.more}</IconButton>
    {at && <FileMenu path={path} from={from} anchor={at} align="end" onClose={() => setAt(null)} onSaid={(m) => flash(m)} />}
  </span>
}

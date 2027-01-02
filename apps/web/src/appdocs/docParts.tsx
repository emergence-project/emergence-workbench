import { useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import type { SpecDoc, SpecState } from '@rw/core'
import type { AppDocSource, ChatRow, SpecClaim } from '../api'
import { repoOfPr } from '../appLinks'
import { useChatList } from '../AgentChatParts'
import { Icon } from '../icons'
import { monthDay } from '../format'
import { t } from '../i18n'
import { Banner } from '../parts/Banner'
import { TextButton } from '../parts/Button'
import { Card } from '../parts/Card'
import { SecHead } from '../parts/PageHead'
import { Tag, TagButton } from '../parts/Tag'
import { usePhone } from '../phoneLayout'
import { go, href, type Route } from '../router'
import { linkedPath } from './text'
import { tiny } from '../noteScreen'
import { AgentLine, claimsOn, useSpecClaims } from './claims'
import { useDrafts } from './drafts'
import { ABOUT_TAB, type BundleCard, type DocCard, type DocsModel, type SpecRow } from './model'
import { useScreenBar } from '../phone/screen'

/** 앱 문서의 상자와 태그 (명세 133). 상자는 앱의 카드 틀(parts/Card)이고, 글 한 장이나 묶음 하나만 상자로 보인다 */

export const LOCK_TIP = () => t('잠긴 글입니다. 에이전트는 승인을 받고 고칩니다', 'Locked. Agents need your approval to change it')
export const LockMark = ({ tip = LOCK_TIP() }: { tip?: string }) => <span className="ad-lock" role="img" data-ui="잠김" aria-label={t('잠김', 'Locked')} title={tip}>{Icon.lock}</span>

/** 앱이 적은 확인의 기록을 읽지 못한 동안: 다 된 명세도 「진행 중」으로 보이는 까닭 */
export const UnreadBar = () => <div className="file-notice" data-ui="읽지 못함"><span>{t('앱이 적은 확인의 기록을 읽지 못해, 다시 읽을 때까지 완료와 확인할 것을 정하지 않습니다', 'The app could not read its records of the checks. Until it reads them again, it does not decide what is done or what is left to check')}</span></div>

/** 여섯 상태의 화면 이름과 점. 내 차례만 주황 */
const STATE: Record<SpecState, { name: string; dot: ReactNode }> = {
  '승인 기다림': { name: t('승인 기다림', 'Awaiting approval'), dot: <span className="turn-dot" aria-hidden /> },
  '확인 기다림': { name: t('확인 기다림', 'Awaiting check'), dot: <span className="turn-dot" aria-hidden /> },
  '진행 중': { name: t('진행 중', 'In progress'), dot: <span className="g in-progress" aria-hidden /> },
  승인함: { name: t('승인함', 'Approved'), dot: <span className="g ad-ok" aria-hidden /> },
  '작성 중': { name: t('작성 중', 'Drafting'), dot: <span className="g none" aria-hidden /> },
  완료: { name: t('완료', 'Done'), dot: <span className="g solved" aria-hidden /> },
}
export const stateName = (s: SpecState) => STATE[s].name
const END: Record<string, string> = { 이룸: t('이룸', 'Achieved'), 바뀜: t('바뀜', 'Changed'), 그만둠: t('그만둠', 'Stopped') }

export function StateTags({ row, done = true, brief }: { row: SpecRow; /** false면 「완료」는 적지 않는다: 이름이 「완료」인 묶음 안의 줄 */ done?: boolean; /** 상태와 끝만 (바뀐 절은 따로 알린다) */ brief?: boolean }) {
  const s = row.spec, end = s?.end?.word
  return <>
    {row.state && (done || row.state !== '완료') && <Tag line data-ui="상태">{STATE[row.state].dot}{STATE[row.state].name}</Tag>}
    {end && <Tag line data-ui="끝">{END[end] ?? end}</Tag>}
    {!brief && !!s?.changedSections.length && <Tag caution data-ui="승인한 뒤 바뀜" title={s.changedSections.join(' · ')}>{t('승인한 뒤 바뀜', 'Changed after approval')}: {s.changedSections.join(' · ')}</Tag>}
  </>
}

/** 글 머리줄 아래의 띠: 상태가 있는 글(명세 · 목표)만, 지금 값만 (상태와 완료 조건 n/m). 설명 글과 닫기는 두지 않는다 */
export function StatusBand({ row, locked }: { row?: SpecRow; /** 폰: 잠긴 글의 자물쇠도 이 줄에 */ locked?: boolean }) {
  const phone = usePhone()
  if (!row?.state) return phone && locked ? <p className="ph-state" data-ui="상태 띠"><LockMark /><span>{t('잠긴 글', 'Locked')}</span></p> : null
  const c = row.spec?.kind === 'spec' ? row.spec.conditions : undefined, end = row.spec?.end?.word
  // 폰은 옅은 한 줄로: 바탕과 테두리가 있으면 머리줄이 둘로 보인다 (2027-01-02 사용자 승인 시안 phone-first-top)
  if (phone) return <p className="ph-state" data-ui="상태 띠">{STATE[row.state].dot}<span>{[STATE[row.state].name, end && (END[end] ?? end), c?.countable && `${t('완료 조건', 'Conditions')} ${c.done}/${c.total}`].filter(Boolean).join(' · ')}</span>{locked && <LockMark />}</p>
  return <Banner className="ad-band" data-ui="상태 띠"><StateTags row={row} brief />
    {c?.countable && <><span className="sp" /><span data-ui="완료 조건">{t('완료 조건', 'Conditions')} {c.done}/{c.total}</span></>}</Banner>
}

/** 상자 안의 단추: 상자를 누른 것으로 넘어가지 않게 한다 */
export const inside = (f?: () => void) => (e: MouseEvent) => { e.stopPropagation(); f?.() }

/** 영역 태그 (셋까지). 누르면 그 영역의 목표와 명세가 모인다 */
export function AreaTags({ model, area, tab }: { model: DocsModel; area: string[]; tab: string }) {
  return <>{area.map((a) => <TagButton key={a} className="press" data-ui="영역" title={t('이 영역의 목표와 명세를 모아 보기', 'Show the goals and specs of this area')}
    onClick={inside(() => go({ page: 'docs', view: 'area', id: a, tab }))}>{model.areaName(a)}</TagButton>)}</>
}

/** 초안이 있는 곳: PR이면 그 PR로 가는 링크 */
export const sourceName = (s: AppDocSource) => s.pr ? `PR #${s.pr}` : s.kind === 'chat' ? t('앱 수정 대화', 'App repair chat') : t('앱 밖에서 쓰는 중', 'Being written outside the app')
export function SourceLink({ source }: { source: AppDocSource }) {
  return source.url
    ? <TextButton sm href={source.url} target="_blank" rel="noreferrer" data-ui="PR" onClick={inside()}>{sourceName(source)} ›</TextButton>
    : <span data-ui="출처">{sourceName(source)}</span>
}

/** PR 링크를 만들 저장소의 주소: 이 화면이 아는 PR 가운데 하나에서 읽는다. 아는 PR이 없으면 번호만 보인다 */
export const repoFor = (model: DocsModel, held: SpecClaim[], chats: ChatRow[] | undefined) =>
  [chats?.find((x) => x.pr)?.pr?.url, held[0]?.url, model.sources.find((x) => x.url)?.url, model.writes.find((w) => w.pr)?.pr?.url].map((url) => repoOfPr(url ?? undefined)).find(Boolean)
/** 상자에 보일 PR: 맡은 이의 PR이 먼저고, 없으면 가장 새 PR. 나머지는 수로 */
export const prsShown = (spec: Pick<SpecDoc, 'prs'>, held: readonly SpecClaim[]): number[] => [...new Set([...held.map((c) => c.pr), ...[...spec.prs].sort((a, b) => b - a)])]
function PrLink({ prs: [first, ...rest], repo }: { prs: number[]; repo: string | undefined }) {
  return <span className="ad-bar" data-ui="명세의 PR">{repo ? <TextButton sm href={`${repo}/pull/${first}`} target="_blank" rel="noreferrer" onClick={inside()}>PR #{first} ›</TextButton> : `PR #${first}`}{rest.length > 0 && <span className="muted">{t(`외 ${rest.length}`, `+${rest.length} more`)}</span>}</span>
}

/** 완료 조건의 막대: 근거까지 있는 [x]만 센다. 번호가 없는 옛 명세는 셀 수 없다고 적는다 */
export function ConditionBar({ spec }: { spec: SpecDoc }) {
  const c = spec.conditions
  if (!c.countable) return c.unnumbered ? <span className="muted" data-ui="완료 조건">{t('번호가 없어 셀 수 없음', 'Not numbered, cannot be counted')}</span> : null
  return <span className="ad-bar" data-ui="완료 조건">{t('완료 조건', 'Conditions')} <Meter done={c.done} total={c.total} /> {c.done}/{c.total}</span>
}
export function Meter({ done, total }: { done: number; total: number }) {
  return <span className="acct-meter" role="img" aria-label={t(`${total}개 가운데 ${done}개`, `${done} of ${total}`)}><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></span>
}

export const useChats = (on: boolean) => { const list = useChatList(); return on ? list.data?.chats : undefined }

const when = (d: string | null) => d && <span className="ad-when">{monthDay(d)}</span>
/** 상자의 제목: 글로 가는 링크 (상자 전체를 눌러도 같은 곳으로 간다) */
const TitleLink = ({ to, children }: { to: Route; children: string }) => <TextButton className="kcard-title" href={href(to)} title={children} onClick={inside()}>{children}</TextButton>
const ico = (icon: ReactNode) => <span className="ad-ico" aria-hidden>{icon}</span>
const Untranslated = () => <Tag line dim>{t('번역 전', 'Not translated')}</Tag>

/** 고치다 만 글의 표시: 이 컴퓨터에만 있다 */
function DraftTag({ path }: { path: string }) { return useDrafts().some((d) => d.path === path) ? <Tag line dim data-ui="고치다 만 글 표시">{t('고치다 만 글', 'Unfinished edit')}</Tag> : null }

/** 상자에는 한 줄 요지만: 요약의 첫 문장. 요약 전체는 가리키면 보인다 */
export const gist = (s: string) => (/^.+?[.!?](?=\s+["'「A-Z가-힣`])/.exec(s)?.[0] ?? s).replaceAll('`', '')

export function DocBox({ card, line, title, date, end, flag }: { card: DocCard; /** 접힌 한 줄 (기록) */ line?: boolean; title?: string; date?: string | null; /** 제목 줄 끝의 글 */ end?: ReactNode; flag?: ReactNode }) {
  return <li><Card link line={line} data-ui="글 상자" data-ui-item={card.title} onClick={() => go(card.to)}
    top={<>{ico(Icon.manuscript)}<TitleLink to={card.to}>{title ?? card.title}</TitleLink>{card.untranslated && <Untranslated />}<DraftTag path={card.path} />{flag}{end}{when(date ?? null)}</>}
    bottom={!line && card.fileName && <code className="ad-file">{card.fileName}</code>}>
    {!line && card.summary && <div className="ad-sum" title={card.summary}>{gist(card.summary)}</div>}
  </Card></li>
}

/** 글 여러 장의 상자: 겹친 종이 아이콘과 글의 수 */
export function BundleBox({ name, summary, n, to, flag }: { name: string; summary: string; n?: number; to: Route; flag?: ReactNode }) {
  return <li><Card link data-ui="묶음 상자" data-ui-item={name} onClick={() => go(to)}
    top={<>{ico(n ? Icon.papers : Icon.manuscript)}<TitleLink to={to}>{name}</TitleLink>{flag}{!!n && <span className="ad-when">{t(`글 ${n}`, `${n} docs`)}</span>}</>}>
    {summary && <div className="ad-sum">{summary}</div>}
  </Card></li>
}
export const bundleBox = (b: BundleCard) => <BundleBox key={b.id} name={b.name} summary={b.summary} n={b.docs.length} to={b.to} />

/** 명세 · 목표의 상자. children은 하단줄 끝에 더할 것(목표의 딸린 명세) */
export function SpecBox({ model, row, tab, chats, areas = true, agent = true, foot, below }: { model: DocsModel; row: SpecRow; tab: string; chats: ChatRow[] | undefined; areas?: boolean; /** false면 맡은 이를 적지 않는다: 묶음의 이름이 이미 그 에이전트다 */ agent?: boolean; foot?: ReactNode; /** 상자 바로 아래에 펼친 것 */ below?: ReactNode }) {
  const goal = row.spec?.kind === 'spec' ? model.goalOf(row.goal) : undefined, s = row.spec
  const source = row.sources[0], held = claimsOn(useSpecClaims(), row.path), prs = s?.kind === 'spec' && !source?.pr ? prsShown(s, held) : []
  const bottom = [
    s && agent && held.length > 0 && <AgentLine key="agent" claims={held} chats={chats} />,
    source && <SourceLink key="src" source={source} />,
    prs.length > 0 && <PrLink key="pr" prs={prs} repo={repoFor(model, held, chats)} />,
    !row.trusted && <span key="other">{t('다른 계정의 PR이라 제목만 보입니다', 'From another account: title only')}</span>,
    s && s.checks.length > 0 && <span key="check" className="ad-bar" data-ui="확인 항목"><span className="turn-dot" aria-hidden />{t(`확인할 것 ${s.checks.length}`, `To check: ${s.checks.length}`)}</span>,
    s?.kind === 'spec' && (row.state === '진행 중' || (row.state === '승인함' && !s.conditions.countable)) && <ConditionBar key="bar" spec={s} />,
    foot,
  ].filter(Boolean)
  return <li><Card link data-ui={s?.kind === 'goal' ? '목표 상자' : '명세 상자'} data-ui-item={row.title} onClick={() => open(row)}
    top={<>{ico(Icon.manuscript)}{row.trusted ? <TitleLink to={row.to}>{row.title}</TitleLink> : <span className="kcard-title" title={row.title}>{row.title}</span>}
      {areas && <AreaTags model={model} area={row.area} tab={tab} />}<StateTags row={row} />{!source && <DraftTag path={row.path} />}{when(row.updated)}</>}
    bottom={bottom.length > 0 && bottom}>
    {(row.summary || goal) && <div className="ad-r2"><div className="ad-sum">{row.summary}</div>
      {goal && <TextButton sm className="ad-up" data-ui="상위 목표" title={goal.title} href={href(goal.to)} onClick={inside()}>{t('목표', 'Goal')}: {goal.short} ›</TextButton>}</div>}
  </Card>{below}</li>
}
/** 믿지 않는 PR의 글은 열지 않고 GitHub의 그 PR로 간다 */
const open = (row: SpecRow) => { const url = row.sources[0]?.url; if (row.trusted) go(row.to); else if (url) window.open(url, '_blank', 'noreferrer') }

/** 한 줄 상자 (완료한 명세 · 설계 참고). done이면 「완료」도 적는다: 여러 상태가 섞인 목록(목표에 딸린 명세) */
export function SpecLine({ row, done = false }: { row: SpecRow; done?: boolean }) {
  return <li><Card link line data-ui="명세 상자" data-ui-item={row.title} onClick={() => go(row.to)}
    top={<>{ico(Icon.manuscript)}<TitleLink to={row.to}>{row.title}</TitleLink><StateTags row={row} done={done} />{when(row.updated)}</>} /></li>
}

export const Boxes = ({ children, two, tight }: { children: ReactNode; two?: boolean; tight?: boolean }) => <ul className={`ad-list${two ? ' is-two' : ''}${tight ? ' is-tight' : ''}`}>{children}</ul>

/** 글 속의 상대 링크를 앱 문서의 주소로 바꾼다. 바깥 주소와 쪽 안 자리는 그대로 둔다 */
export const docLinks = (model: DocsModel, path: string) => (to: string) => { const at = linkedPath(path, to); return at ? href(model.routeOf(at)) : undefined }
/** 이름 붙은 구역: 이름 옆 수, 접으면 오른쪽에 펼치기 */
export function Sec({ name, n, act, children, ui }: { name: ReactNode; n?: number; act?: ReactNode; children?: ReactNode; ui: string }) {
  return <section className="info-sec" data-ui={ui}><h2>{name}{n !== undefined && <span className="muted">{n}</span>}{act}</h2>{children}</section>
}
/** 문서 홈의 구역: 프로젝트 첫 화면의 위젯과 같은 상자(.now). 수는 내 차례일 때만 주황 배지 */
export function HomeBox({ name, turn = 0, children, ui }: { name: string; turn?: number; children: ReactNode; ui: string }) {
  return <section className="now" data-ui={ui}><SecHead><h2>{name}{turn > 0 && <> <span className="rail-count">{turn}</span></>}</h2></SecHead>{children}</section>
}

/** 왼쪽에 「모든 파일」이 보이는가 (DocsSide의 AllFiles가 알린다) */
export const filesShown = tiny(false)
/** 글을 연 화면의 머리: 「탭 / 묶음 / 글」. 모든 파일 보기에서 열었으면 파일의 경로. 폰에는 자리가 없어 글의 이름만 */
export function DocCrumb({ model, path, title, known = true }: { model: DocsModel; path: string; title: string; /** 앱 문서의 탭에 드는 글인가 */ known?: boolean }) {
  const phone = usePhone(), place = model.placeOf(path), tab = place && model.tab(place.tab), cut = path.lastIndexOf('/'), files = useSyncExternalStore(filesShown.subscribe, filesShown.get, filesShown.get)
  // 폰은 글 이름을 머리줄이 보인다
  useScreenBar(phone ? { title } : null)
  if (phone) return null
  if (!known || files) return <span className="crumb ad-crumb-path" data-ui="글의 경로">{cut > 0 && `${path.slice(0, cut).replaceAll('/', ' / ')} / `}<b title={title}>{path.slice(cut + 1)}</b></span>
  return <span className="crumb">{known && <>
    {tab && tab.name !== title && <><TextButton href={href(tab.id === ABOUT_TAB ? { page: 'about' } : { page: 'docs', view: tab.id })}>{tab.name}</TextButton> / </>}
    {place?.name && place.to && <><TextButton href={href(place.to)}>{place.name}</TextButton> / </>}
  </>}<b title={path}>{known ? title : path}</b></span>
}
export const Fold = ({ on, set }: { on: boolean; set(v: boolean): void }) => <TextButton sm className="muted info-more" aria-expanded={on} onClick={() => set(!on)}>{on ? t('접기 ▴', 'Collapse ▴') : t('펼치기 ▾', 'Expand ▾')}</TextButton>

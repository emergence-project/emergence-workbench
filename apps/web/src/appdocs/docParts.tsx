import type { MouseEvent, ReactNode } from 'react'
import type { SpecDoc, SpecState } from '@rw/core'
import type { AppDocSource, ChatRow } from '../api'
import { useChatList } from '../AgentChatParts'
import { Icon } from '../icons'
import { monthDay } from '../format'
import { t } from '../i18n'
import { Banner } from '../parts/Banner'
import { TextButton } from '../parts/Button'
import { Card } from '../parts/Card'
import { Tag, TagButton } from '../parts/Tag'
import { go, href, type Route } from '../router'
import { AgentLine, claimsOn, useSpecClaims } from './claims'
import { useDrafts } from './drafts'
import type { BundleCard, DocCard, DocsModel, SpecRow } from './model'

/** 앱 문서의 상자와 태그 (명세 133). 상자는 앱의 카드 틀(parts/Card)이고, 글 한 장이나 묶음 하나만 상자로 보인다 */

export const LOCK_TIP = () => t('잠긴 글입니다. 에이전트는 승인을 받고 고칩니다', 'Locked. Agents need your approval to change it')
export const LockMark = ({ tip = LOCK_TIP() }: { tip?: string }) => <span className="ad-lock" role="img" data-ui="잠김" aria-label={t('잠김', 'Locked')} title={tip}>{Icon.lock}</span>

/** 앱이 적은 확인의 기록을 읽지 못한 동안: 다 된 명세도 「진행 중」으로 보이는 까닭 */
export const UnreadBar = () => <div className="file-notice" data-ui="읽지 못함"><span>{t('앱이 적은 확인의 기록을 읽지 못해, 다시 읽을 때까지 완료와 확인 항목을 정하지 않습니다', 'The app could not read its records of the checks. Until it reads them again, it does not decide what is done or what is left to check')}</span></div>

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

export function StateTags({ row, brief }: { row: SpecRow; /** 상태와 끝만 (바뀐 절은 따로 알린다) */ brief?: boolean }) {
  const s = row.spec, end = s?.end?.word
  return <>
    {row.state && <Tag line data-ui="상태">{STATE[row.state].dot}{STATE[row.state].name}</Tag>}
    {end && <Tag line data-ui="끝">{END[end] ?? end}</Tag>}
    {!brief && !!s?.changedSections.length && <Tag caution data-ui="승인한 뒤 바뀜" title={s.changedSections.join(' · ')}>{t('승인한 뒤 바뀜', 'Changed after approval')}: {s.changedSections.join(' · ')}</Tag>}
  </>
}

/** 글 머리줄 아래의 띠: 상태가 있는 글(명세 · 목표)만, 지금 값만 (상태와 완료 조건 n/m). 설명 글과 닫기는 두지 않는다 */
export function StatusBand({ row }: { row: SpecRow | undefined }) {
  if (!row?.state) return null
  const c = row.spec?.kind === 'spec' ? row.spec.conditions : undefined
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

export function DocBox({ card, line, title, date, end, flag }: { card: DocCard; /** 접힌 한 줄 (기록) */ line?: boolean; title?: string; date?: string | null; /** 제목 줄 끝의 글 */ end?: ReactNode; flag?: ReactNode }) {
  return <li><Card link line={line} data-ui="글 상자" data-ui-item={card.title} onClick={() => go(card.to)}
    top={<>{ico(Icon.manuscript)}<TitleLink to={card.to}>{title ?? card.title}</TitleLink>{card.untranslated && <Untranslated />}<DraftTag path={card.path} />{flag}{end}{when(date ?? null)}</>}
    bottom={!line && card.fileName && <code className="ad-file">{card.fileName}</code>}>
    {!line && card.summary && <div className="ad-sum">{card.summary}</div>}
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
export function SpecBox({ model, row, tab, chats, areas = true, foot, below }: { model: DocsModel; row: SpecRow; tab: string; chats: ChatRow[] | undefined; areas?: boolean; foot?: ReactNode; /** 상자 바로 아래에 펼친 것 */ below?: ReactNode }) {
  const goal = row.spec?.kind === 'spec' ? model.goalOf(row.goal) : undefined, s = row.spec
  const source = row.sources[0], held = claimsOn(useSpecClaims(), row.path)
  const bottom = [
    s && held.length > 0 && <AgentLine key="agent" claims={held} chats={chats} />,
    source && <SourceLink key="src" source={source} />,
    !row.trusted && <span key="other">{t('다른 계정의 PR이라 제목만 보입니다', 'From another account: title only')}</span>,
    s && s.checks.length > 0 && <span key="check" className="ad-bar" data-ui="확인 항목"><span className="turn-dot" aria-hidden />{t(`확인 항목 ${s.checks.length}`, `To check: ${s.checks.length}`)}</span>,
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

/** 한 줄 상자 (완료한 명세 · 설계 참고) */
export function SpecLine({ row }: { row: SpecRow }) {
  return <li><Card link line data-ui="명세 상자" data-ui-item={row.title} onClick={() => go(row.to)}
    top={<>{ico(Icon.manuscript)}<TitleLink to={row.to}>{row.title}</TitleLink><StateTags row={row} />{when(row.updated)}</>} /></li>
}

export const Boxes = ({ children, two, tight }: { children: ReactNode; two?: boolean; tight?: boolean }) => <ul className={`ad-list${two ? ' is-two' : ''}${tight ? ' is-tight' : ''}`}>{children}</ul>

/** 이름 붙은 구역: 이름 옆 수, 접으면 오른쪽에 펼치기 */
export function Sec({ name, n, act, children, ui }: { name: ReactNode; n?: number; act?: ReactNode; children?: ReactNode; ui: string }) {
  return <section className="info-sec" data-ui={ui}><h2>{name}{n !== undefined && <span className="muted">{n}</span>}{act}</h2>{children}</section>
}
export const Fold = ({ on, set }: { on: boolean; set(v: boolean): void }) => <TextButton sm className="muted info-more" aria-expanded={on} onClick={() => set(!on)}>{on ? t('접기 ▴', 'Collapse ▴') : t('펼치기 ▾', 'Expand ▾')}</TextButton>

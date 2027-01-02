import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { branchAgent, sameSpec } from '@rw/core'
import { AgentPanel, NewChat } from '../AgentChats'
import { ChatLineDot, useChatList } from '../AgentChatParts'
import { APP_RID, appDocsApi, appSpecsApi, type AppDocCourse, type AppDocWrite, type ChatRow, type SpecClaim, type SpecClaims } from '../api'
import { archiveErrorText } from '../CentralChat'
import type { ChatListed } from '../chatArchive'
import type { AutoDoc } from '../ChatChips'
import { fillDraft } from '../ChatComposer'
import { relativeTime } from '../format'
import { t } from '../i18n'
import { Icon } from '../icons'
import { exitMs } from '../NoticeBanners'
import { Button, IconButton, TextButton } from '../parts/Button'
import { Select } from '../parts/Select'
import { PhoneLine } from '../phone/lines'
import { Sheet } from '../phone/Sheet'
import { qk } from '../queries'
import { go } from '../router'
import { LineBody, SpecLink, specName, specRoute } from '../specLink'
import { store, strings } from '../store'
import type { SpecRow } from './model'
import { SideRow } from '../parts/SideRow'

/**
 * 명세를 맡은 에이전트 (명세 133 C38). 누가 맡았는지의 정본은 서버의 맡은 목록(SpecClaims) 하나다: 열린 PR에서 읽어, 앱 안 대화와 앱 밖 에이전트가 같은 목록에 있다.
 */
export function useSpecClaims(): SpecClaims | undefined {
  const claims = useQuery({ queryKey: qk.specClaims, queryFn: appSpecsApi.claims, staleTime: 30_000, refetchInterval: 60_000, retry: false }).data
  // 앱이 사용자의 고침으로 연 PR은 맡은 에이전트가 아니다
  const writes = useQuery({ queryKey: qk.appDocs, queryFn: appDocsApi.list, enabled: false }).data?.writes
  return useMemo(() => withoutOwn(claims, writes), [claims, writes])
}
export const withoutOwn = (claims: SpecClaims | undefined, writes: readonly AppDocWrite[] | undefined): SpecClaims | undefined => {
  const own = new Set((writes ?? []).flatMap((w) => (w.pr && !w.chat ? [w.pr.number] : [])))
  return claims && own.size ? { ...claims, claims: claims.claims.filter((c) => !own.has(c.pr)) } : claims
}
export const claimsOn = (claims: SpecClaims | undefined, path: string): SpecClaim[] => (claims?.claims ?? []).filter((c) => sameSpec(c.spec, path))
/** 앱 밖 에이전트의 이름: 브랜치 이름에서 아는 만큼 (codex/… → Codex) */
export const outsideName = (branch: string) => branchAgent(branch).name
/** 정렬에 쓰는 이름: 같은 에이전트의 글끼리 모이고, 맡은 이가 없으면 끝 */
export const claimKey = (claims: SpecClaims | undefined) => (r: SpecRow) => {
  const c = claimsOn(claims, r.path)[0]
  return !c ? '2' : c.holder.kind === 'chat' ? `0${c.holder.title}` : `1${outsideName(c.branch) ?? c.branch}`
}

const stop = (f: () => void) => (e: { stopPropagation(): void }) => { e.stopPropagation(); f() }

/** 맡은 이 하나: 앱 안 대화면 이름과 상태 점이 있고 누르면 그 대화로 간다. 앱 밖은 이름만 */
function Holder({ claim, chats }: { claim: SpecClaim; chats: ChatRow[] | undefined }) {
  const h = claim.holder
  if (h.kind === 'outside') { const name = outsideName(claim.branch); return <span data-ui="맡은 에이전트">{t('앱 밖', 'Outside the app')}{name ? ` · ${name}` : ''}</span> }
  const chat = chats?.find((c) => c.id === h.id), where = h.machine ? ` · ${h.machine}` : ''
  if (!chat) return <span data-ui="맡은 에이전트">{h.title}{where}</span>
  return <TextButton sm className="ad-agent" data-ui="맡은 에이전트" title={t('맡은 대화로 가기', 'Go to its conversation')} onClick={stop(() => go({ page: 'agent', id: chat.id }))}><ChatLineDot c={chat} /><span>{h.title}{where} ›</span></TextButton>
}

/** 상자와 속성 줄: 첫째 하나와 나머지 수 */
export function AgentLine({ claims, chats }: { claims: SpecClaim[]; chats: ChatRow[] | undefined }) {
  const [first, ...rest] = claims
  if (!first) return null
  return <span className="ad-holder"><Holder claim={first} chats={chats} />{rest.length > 0 && <span className="muted">{t(`외 ${rest.length}`, `+${rest.length} more`)}</span>}</span>
}
/** 「정보」: 맡은 이 모두. 둘 이상이면 단위도 */
export function AgentLines({ claims, chats }: { claims: SpecClaim[]; chats: ChatRow[] | undefined }) {
  return <span className="ad-holders">{claims.map((c) => <span key={c.pr} className="ad-holder"><Holder claim={c} chats={chats} />{claims.length > 1 && <span className="muted">{c.unit ?? `#${c.pr}`}</span>}</span>)}</span>
}

type Unit = { id: string; name: string | null }
/** 명세에 적힌 조각 가운데 PR이 없는 것 (서버 spec-progress.mjs의 「기다림」 줄). 서버의 조각 id는 「2a」 꼴이고, PR의 `명세:` 줄과 맡은 일은 「PR 2a」 꼴이라 그 꼴로 만든다 (서버 entrustPick.ts와 같게) */
export const freeUnits = (course: Pick<AppDocCourse, 'units'> | null | undefined): Unit[] => (course?.units ?? []).flatMap((u) => (u.state === 'wait' && u.units[0] ? [{ id: `PR ${u.units[0]}`, name: u.name }] : []))
/**
 * 이 명세에 할 수 있는 맡기기 (명세 133 「잇는 규칙」). take = 맡길 조각이 남음 (units = 고를 조각들. 조각을 적지 않은 명세는 비어 있고, 맡은 이가 없을 때만 맡긴다),
 * over = 멈춘 PR을 이어받음. 다른 조각에 열린 PR이 있어도 남은 조각은 맡긴다. 조각을 적지 않은 PR은 명세 전체를 맡은 것으로 본다. 목록을 아직 모르거나 GitHub을 읽지 못했으면 없다
 */
export function takeOf(row: SpecRow | undefined, claims: SpecClaims | undefined, units: Unit[] = []): { kind: 'take'; units: Unit[] } | { kind: 'over'; claim: SpecClaim } | null {
  const s = row?.spec
  if (!row || !claims?.at || s?.kind !== 'spec' || !row.trusted || row.sources.length > 0 || !s.approved || s.design || s.archived || row.state === '확인 기다림' || row.state === '완료') return null
  const mine = claimsOn(claims, row.path), stalled = mine.find((c) => c.stalled)
  if (stalled) return { kind: 'over', claim: stalled }
  if (claims.error) return null
  const free = units.filter((u) => !mine.some((c) => c.unit === u.id))
  return mine.length && (!free.length || mine.some((c) => !c.unit)) ? null : { kind: 'take', units: free }
}

export function TakeButton({ row, claims, units, inBar, onTaken }: { row: SpecRow | undefined; claims: SpecClaims | undefined; /** PR이 없는 조각 (freeUnits) */ units?: Unit[]; /** 폰 머리줄의 단추 */ inBar?: boolean; onTaken(chat: string): void }) {
  const client = useQueryClient(), [busy, setBusy] = useState(false), [choosing, setChoosing] = useState(false), [error, setError] = useState<string | null>(null), [picked, pick] = useState('')
  const act = takeOf(row, claims, units)
  if (!act || !row) return null
  // 조각이 둘 이상이면 고른다. 고르지 않으면 첫 조각
  const free = act.kind === 'take' ? act.units : [], unit = act.kind === 'over' ? act.claim.unit : (free.find((u) => u.id === picked) ?? free[0])?.id
  const take = async (part = unit) => {
    setBusy(true); setError(null)
    try {
      const { chat } = await appSpecsApi.take({ spec: row.path, ...(act.kind === 'over' && { branch: act.claim.branch }), ...(part && { unit: part }) })
      await Promise.all([qk.agentChatLists, qk.specClaims].map((queryKey) => client.invalidateQueries({ queryKey })))
      void client.invalidateQueries({ queryKey: qk.appDocs })
      onTaken(chat.id)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  // 폰의 머리줄: 단추 하나. 조각이 여럿이면 누른 뒤에 고른다 (2027-01-02 사용자 승인 시안 phone-first-top)
  if (inBar) return <>
    <TextButton strong data-ui={act.kind === 'over' ? '이어받기' : '에이전트에게 맡기기'} disabled={busy} aria-haspopup={free.length > 1 ? 'dialog' : undefined} onClick={() => { if (free.length > 1) setChoosing(true); else void take() }}>
      {busy ? t('여는 중…', 'Opening…') : act.kind === 'over' ? t('이어받기', 'Take over') : t('맡기기', 'Give')}
    </TextButton>
    {(choosing || error) && <Sheet head={t('에이전트에게 맡기기', 'Give to an agent')} ui="맡길 조각 시트" onClose={() => { setChoosing(false); setError(null) }}>
      {error && <p className="error-text" role="alert">{error}</p>}
      {free.length > 1 && <div className="ph-menu">{free.map((u) => <PhoneLine key={u.id} plain ui="맡길 조각" item={u.id} title={[u.id, u.name].filter(Boolean).join(' · ')} disabled={busy} onClick={() => void take(u.id)} />)}</div>}
    </Sheet>}
  </>
  return <>
    {error && <span className="ad-take-error" role="alert" title={error}>{error}</span>}
    {free.length > 1 && <Select mini data-ui="맡길 조각" aria-label={t('맡길 조각', 'Part to give')} value={unit} disabled={busy} onChange={(e) => pick(e.target.value)}>{free.map((u) => <option key={u.id} value={u.id}>{[u.id, u.name].filter(Boolean).join(' · ')}</option>)}</Select>}
    <Button sm data-ui={act.kind === 'over' ? '이어받기' : '에이전트에게 맡기기'} disabled={busy} onClick={() => void take()}
      title={act.kind === 'over' ? t(`사흘 넘게 멈춘 PR #${act.claim.pr}을 앱 수정 대화가 이어받습니다`, `An app repair chat takes over PR #${act.claim.pr}, which has not moved for three days`) : unit ? t(`앱 수정 대화를 열고 「${unit}」의 초안 PR을 먼저 만듭니다`, `Opens an app repair chat and a draft PR for "${unit}" first`) : t('앱 수정 대화를 열고 초안 PR을 먼저 만듭니다', 'Opens an app repair chat and a draft PR first')}>
      {busy ? t('여는 중…', 'Opening…') : act.kind === 'over' ? t('이어받기', 'Take over') : t('에이전트에게 맡기기', 'Give to an agent')}
    </Button>
  </>
}

/** 맡은 앱 안 대화 (이 화면의 목록에 있는 것만 열 수 있다) */
const heldChat = (mine: SpecClaim[], chats: ChatRow[] | undefined) => mine.flatMap((c) => (c.holder.kind === 'chat' ? [c.holder.id] : [])).find((id) => chats?.some((c) => c.id === id))
/** 맡은 대화가 아직 받지 못한 보관함에 있을 수 있나 (chatArchive.ts): 그동안은 맡은 대화가 없다고 보고 새 대화를 열지 않는다 */
export const heldUnread = (mine: SpecClaim[], list: ChatListed | undefined): boolean => !!list?.partial && mine.some((c) => c.holder.kind === 'chat') && !heldChat(mine, list.chats)
/** 맡은 대화를 찾는 동안의 한 줄. 보관한 대화를 받지 못했으면 그 까닭 */
const HeldWait = ({ failed }: { failed?: string }) => failed !== undefined ? <p className="ac-place error-text" role="alert">{archiveErrorText(failed)}</p> : <p className="muted ac-place">{t('읽는 중…', 'Reading…')}</p>
const HIDDEN_KEY = 'rw-outside-held-hidden'
/** 알릴 앱 밖의 맡음: 닫은 PR(이 브라우저가 기억)은 빼고 첫째. 다른 PR이 맡으면 다시 알린다 */
export const outsideShown = (mine: SpecClaim[], hidden: readonly string[]) => mine.find((c) => c.holder.kind === 'outside' && !hidden.includes(String(c.pr)))
/** 앱 밖이 맡았다는 알림: 새 대화의 입력란 위에 뜨는 상자 (2027-01-01 피드백). 모양은 알림 배너와 같고(styles/parts/banner.css), 저절로 사라지지 않고 ×로 닫는다 */
function OutsideNotice({ mine }: { mine: SpecClaim[] }) {
  const [hidden, setHidden] = useState(() => store.get<string[]>(HIDDEN_KEY, [], strings)), [gone, setGone] = useState<number | null>(null)
  const c = outsideShown(mine, hidden)
  if (!c) return null
  const close = () => {
    const next = [...hidden, String(c.pr)].slice(-50)
    store.set(HIDDEN_KEY, next); setGone(c.pr)
    window.setTimeout(() => setHidden(next), exitMs())
  }
  return <div key={c.pr} className={`notice-banner notice-line${gone === c.pr ? ' gone' : ''}`} role="status" data-ui="앱 밖이 맡음">
    <span className="notice-line-text" title={t('그 대화는 여기서 볼 수 없습니다', 'Its conversation cannot be shown here')}>{t('앱 밖의 에이전트가 맡고 있습니다', 'Held by an agent outside the app')}</span>
    <TextButton sm href={c.url} target="_blank" rel="noreferrer">PR #{c.pr} ›</TextButton>
    <IconButton sm className="notice-banner-x" data-tip={t('닫기', 'Close')} aria-label={t('알림 닫기', 'Close notification')} onClick={close}>{Icon.x}</IconButton>
  </div>
}

/** 앱 고치기 대화를 열 수 있는 앱인가 (관리자 앱 + 대화가 도는 곳에 앱 저장소가 있음) */
export const useAppChats = (admin: boolean) => { const list = useChatList().data; return admin && !!list?.app }

/** 글 옆의 「에이전트 대화」 (명세 133 C30): 맡은 앱 안 대화가 있으면 그 대화, 없으면 대화 목록과 이 글을 붙인 새 대화의 입력란 */
export function DocAgentPanel({ doc, claims, list, opened, onSaved }: { doc: AutoDoc; claims: SpecClaims | undefined; list: ChatListed | undefined; /** 방금 맡긴 대화 */ opened?: string; onSaved(m: string): void }) {
  const mine = claimsOn(claims, doc.file)
  // 누가 맡았는지 알기 전에 목록을 보였다가 대화로 바뀌지 않게 기다린다. 맡은 대화가 보관함에 있을 수 있으면 보관한 대화까지
  if (!claims || !list || (!opened && heldUnread(mine, list))) return <div className="rs ac-panel" data-ui="에이전트 패널"><HeldWait failed={list?.failed} /></div>
  return <AgentPanel rid={APP_RID} note={doc} start={{ chat: opened ?? heldChat(mine, list.chats) ?? null, over: <OutsideNotice mine={mine} /> }} onSaved={onSaved} />
}

/** 글이 열린 화면의 에이전트 칸 (InfoOrAgent의 agent). 앱 고치기 대화를 열 수 없는 앱이면 undefined라 모든 곳의 대화가 보인다 */
export function useDocAgent(admin: boolean, doc: AutoDoc | undefined, onSaved: (m: string) => void, opened?: string): ReactNode {
  const on = useAppChats(admin), claims = useSpecClaims(), list = useChatList().data
  return on && doc ? <DocAgentPanel key={doc.file} doc={doc} claims={claims} list={list} opened={opened} onSaved={onSaved} /> : undefined
}

/** 글에 대한 대화 시작: 맡은 대화가 있으면 그 대화로, 없으면 새 대화 시트. 폰의 글 화면은 머리줄의 ⋯에서 부른다. text를 주면 그 대화의 입력란에 적어 두고, 보내는 것은 사용자다 */
export function useDocTalk(doc: AutoDoc, claims: SpecClaims | undefined, chats: ChatRow[] | undefined): { /** 맡은 앱 안 대화 */ held: string | undefined; start(text?: string): void; sheet: ReactNode } {
  const list = useChatList().data, mine = claimsOn(claims, doc.file), held = heldChat(mine, chats), unread = heldUnread(mine, list)
  // wait = 맡은 대화를 아직 몰라 기다리는 시작. 그동안 쓴 말은 text에 둔다
  const [on, set] = useState<{ wait: boolean; text?: string } | null>(null)
  const start = (text?: string) => { if (text) fillDraft(held ?? `new:${APP_RID}`, text); if (held) { set(null); go({ page: 'agent', id: held }) } else set({ wait: false }) }
  const ready = !!on?.wait && !unread, goOn = useRef(() => {})
  goOn.current = () => start(on?.text)
  useEffect(() => { if (ready) goOn.current() }, [ready])
  // 기다리다 닫으면 쓴 말은 새 대화의 입력란에 남긴다
  const close = () => { if (on?.wait && on.text) fillDraft(`new:${APP_RID}`, on.text); set(null) }
  return { held, start: (text) => { if (unread) set({ wait: true, ...(text && { text }) }); else start(text) },
    sheet: on && <Sheet head={on.wait ? t('이 글의 대화', 'Conversation about this doc') : t('이 글로 새 대화', 'New conversation about this doc')} ui="글의 새 대화" onClose={close}>
      {on.wait ? <HeldWait failed={list?.failed} /> : <>
        <OutsideNotice mine={mine} />
        <NewChat rid={APP_RID} note={doc} onCreated={(c) => go({ page: 'agent', id: c.id })} />
      </>}
    </Sheet> }
}

// ---------- 에이전트 화면의 「앱 밖」 ----------
/** 앱 밖 에이전트의 줄: PR 하나가 한 줄 (고친 명세 여럿으로 이은 PR은 첫 명세로) */
export function claimsOutside(claims: SpecClaims | undefined): SpecClaim[] {
  const seen = new Set<number>()
  return (claims?.claims ?? []).filter((c) => c.holder.kind === 'outside' && !seen.has(c.pr) && seen.add(c.pr)).sort((a, b) => b.updated.localeCompare(a.updated))
}
export function OutsideLine({ claim }: { claim: SpecClaim }) {
  const words = [outsideName(claim.branch), claim.stalled ? t('멈춤', 'Stalled') : null].filter(Boolean).join(' · '), when = relativeTime(Date.parse(claim.updated))
  return <div className="ac-line-wrap">
    <SideRow className="ac-line" data-ui="앱 밖 줄" data-ui-item={claim.title} title={`${claim.title}\n${claim.branch}`} onClick={() => go(specRoute(claim.spec))}>
      <span className="ac-line-mark ac-outputs-mark" aria-hidden>{Icon.terminal}</span>
      <LineBody title={claim.title} time={when} link={specName(claim.spec)}>{words}</LineBody>
    </SideRow>
    <SpecLink path={claim.spec} className="ac-line-link" />
  </div>
}

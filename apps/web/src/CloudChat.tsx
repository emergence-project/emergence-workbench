// 앱 고치기 대화를 클라우드에서 (명세 154, 12/27 승인 시안 cloud-1~4, 12/28 승인 시안 cloud-term-1~2 · cloud-progress-1~4): 고르는 줄 · 대화 끝의 카드(기다리는 중 · Enter 기다림 · 일하는 중 · 결과).
// 새 클라우드 대화는 사용자가 터미널에서 연다: 앱은 명령을 넣기만 하고 Enter는 사용자가 누른다 (서버 cloudLink.ts)
import { Fragment, useCallback, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, APP_RID, devicesApi, type Chat, type ChatRow, type CloudCardBody, type CloudChoice, type CloudKind, type CloudSend } from './api'
import { AgentLogo } from './agentLogos'
import { inCloud } from './agentSeen'
import { askConfirm } from './askText'
import { cloudName, cloudShort } from './cloudName'
import { t } from './i18n'
import { Icon } from './icons'
import { Button } from './parts/Button'
import { Card } from './parts/Card'
import { Dialog } from './parts/Dialog'
import { Facts } from './parts/Facts'
import type { MoreItem } from './parts/MoreMenu'
import { PopButton } from './parts/PopButton'
import { queuedWhy } from './queuedHint'
import { qk } from './queries'
import { putInTerminal, useTerminalAvailable } from './TerminalPane'

/** 방금 맡긴 대화: 그 카드가 처음 보일 때 명령을 한 번 넣는다. 나중에 다시 연 대화는 「명령 다시 넣기」로만 넣는다 */
const fresh = new Set<string>()
export const putWhenShown = (id: string): void => { fresh.add(id) }

/** 이만큼 지나도 결과가 없으면 클라우드에서 보라고 알린다 (서버도 그 뒤로는 10분마다만 본다) */
const LONG_MIN = 180
/** 클라우드는 시작하자마자 초안 PR을 연다: 이만큼 지나도 없으면 GitHub에 올리지 못하는 것일 수 있다 (12/28 첫 시험에서 그랬다) */
const NO_PR_MIN = 15
const GITHUB_APP = 'https://github.com/apps/claude/installations/new'

export const useClouds = (here: boolean, enabled: boolean): CloudChoice[] =>
  useQuery({ queryKey: qk.clouds(here), queryFn: () => agentChatsApi.clouds(here), enabled }).data?.clouds ?? []

/** 고르는 줄의 둘째 줄: 쓰는 로그인과 남은 한도, 고를 수 없으면 그 까닭 */
function cloudHint(c: CloudChoice, away: string | null): string {
  if (c.state === 'off') return c.why ?? ''
  if (away) return away
  const login = t('이 컴퓨터의 기본 로그인', 'Default login of this computer')
  return c.left === undefined ? login : `${login} · ${t(`이번 주 한도 ${c.left}% 남음`, `${c.left}% of this week's limit left`)}`
}

/** 메뉴의 클라우드 묶음 (새 대화의 「대화 도는 곳」 · 기다리는 카드). away = 이 화면에서 맡길 수 없는 까닭 */
export function CloudItems({ clouds, on, away, onPick, divided = false }: { clouds: CloudChoice[]; on?: CloudKind; away: string | null; onPick(k: CloudKind): void; divided?: boolean }) {
  return <>
    <div className={`ac-pop-h ac-cloud-h${divided ? ' divided' : ''}`}>{t('클라우드', 'Cloud')}</div>
    {clouds.map((c) => (
      <button key={c.kind} role="menuitemradio" aria-checked={on === c.kind} disabled={c.state === 'off' || !!away} data-ui-item={cloudShort(c.kind)} className={`ac-pop-item${on === c.kind ? ' on' : ''}`} onClick={() => onPick(c.kind)}>
        <span className="ac-pop-check" aria-hidden>{on === c.kind ? Icon.check : null}</span>
        <span className="ac-pop-what"><span className="ag-name">{c.kind !== 'antigravity' && <AgentLogo agent={c.kind === 'claude' ? 'claude-code' : 'codex'} />}{cloudShort(c.kind)}</span><span className="muted">{cloudHint(c, away)}</span></span>
      </button>
    ))}
  </>
}

/** 이 화면에서 맡길 수 없는 까닭: 대화가 도는 컴퓨터의 터미널에서 Enter를 눌러야 한다 (here = 이 컴퓨터에서 도는 대화) */
export function useCloudAway(here: boolean): string | null {
  const p = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace }).data
  const terminal = useTerminalAvailable()
  const server = p?.server?.label ?? p?.server?.machine ?? ''
  if (p?.remote && !here) return t(`서버(${server})의 앱에서 맡길 수 있습니다`, `Available in the app on the server (${server})`)
  return terminal ? null : t('터미널을 쓸 수 있는 화면에서만 맡깁니다', 'Available only where the terminal works')
}

/** 한 일 · 다음 · 물어볼 것 (초안 PR의 「진행」 칸) */
function News({ news }: { news: NonNullable<Chat['cloud']>['news'] }) {
  const facts = [[t('한 일', 'Done'), news?.done], [t('다음', 'Next'), news?.next], [t('물어볼 것', 'Question'), news?.ask]].filter(([, v]) => v)
  return facts.length > 0 && <Facts data-ui="클라우드 소식">{facts.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</Facts>
}
const PrLink = ({ pr }: { pr: Chat['pr'] }) => pr && <Button sm data-ui="클라우드의 PR 보기" href={pr.url} target="_blank" rel="noreferrer">PR #{pr.number}<span className="ico" aria-hidden>{Icon.external}</span></Button>

/** Enter를 기다리는 카드: 명령을 넣어 두고, 사용자가 터미널에서 누른다 */
function EnterCard({ chat, away, busy, onHere, onError }: { chat: Chat; away: string | null; busy: boolean; onHere(): void; onError(m: string | null): void }) {
  const [text, setText] = useState<string>()
  const name = cloudName(chat.cloud!.kind)
  const read = useCallback(async (got: (s: CloudSend) => void) => {
    onError(null)
    try { got(await agentChatsApi.cloudSend(chat.id)) } catch (e) { onError(e instanceof Error ? e.message : String(e)) }
  }, [chat.id, onError])
  // 나중에 다시 연 화면은 터미널에 명령이 남아 있는지 모른다
  const [done, setDone] = useState(false)
  const put = useCallback(() => read((s) => { putInTerminal(s.command); setDone(true) }), [read])
  useEffect(() => { if (!away && fresh.delete(chat.id)) void put() }, [away, chat.id, put])
  return <li><Card className="ac-card" data-ui="Enter 기다림 카드">
    <div className="ac-card-row"><span className="ac-pop-ico" aria-hidden>{Icon.cloud}</span><b>{t('터미널에서 Enter를 누르세요', 'Press Enter in the terminal')}</b></div>
    <News news={chat.cloud!.news} />
    <span className="muted">{away ? `${away}.` : !done ? t(`「명령 넣기」를 누르고 터미널에서 Enter를 누르면 ${name}에 새 대화가 열립니다.`, `Press Put the command, then Enter in the terminal, to open a new conversation in ${name}.`) : t(`오른쪽 터미널에 명령을 넣었습니다. Enter를 누르면 ${name}에 새 대화가 열리고, 그 뒤로는 여기서 이어 말합니다.`, `The command is in the terminal on the right. Press Enter to open a new conversation in ${name}; after that, continue it here.`)}</span>
    <div className="ac-card-row">
      <Button sm disabled={busy} data-ui="이 컴퓨터에서 하기" onClick={onHere}>{t('이 컴퓨터에서 하기', 'Run on this computer')}</Button>
      <Button sm data-ui="보낼 글 보기" onClick={() => void read((s) => setText(s.text))}>{t('보낼 글 보기', 'See the text to send')}</Button>
      <PrLink pr={chat.pr} />
      <span className="sp" />
      {!away && <Button sm data-ui="명령 다시 넣기" onClick={() => void put()}>{done ? t('명령 다시 넣기', 'Put the command again') : t('명령 넣기', 'Put the command')}</Button>}
    </div>
    {text !== undefined && <Dialog wide title={t('클라우드로 보낼 글', 'Text to send to the cloud')} onClose={() => setText(undefined)} footer={<Button onClick={() => setText(undefined)}>{t('닫기', 'Close')}</Button>}>
      <pre className="ac-cloud-text">{text}</pre>
    </Dialog>}
  </Card></li>
}

/** 줄 선 대화 가운데 클라우드로 옮길 수 있는 것 (서버 agentCloud.ts moveToCloud와 같은 뜻. 서버가 다시 본다) */
const movable = (c: ChatRow): boolean => c.state === 'queued' && c.rid === APP_RID && !c.scope.app && !c.cloud && !c.feedback && !c.parent && !c.record && !c.asked && !c.screen && !c.branch && !c.pr && !c.machine

/** 한 번이라도 돈 대화 가운데 클라우드로 올릴 수 있는 것 (명세 167. 서버 agentCloud.ts lift와 같은 뜻. 서버가 다시 본다): 사용자가 직접 연 앱 수정 대화 */
const liftable = (c: Chat): boolean => !!c.branch && !c.debate && c.rid === APP_RID && !c.scope.app && !c.cloud && !c.feedback && !c.parent && !c.record && !c.asked && !c.screen && !c.machine && !c.archived && !c.main && !c.merged && !c.handedTo

/** 대화 머리줄 ⋯의 「클라우드로 올리기」. 올릴 수 없는 대화면 없고, 이 화면에서 못 하면 흐리게 두고 까닭을 보인다 */
export function useCloudLift(chat: Chat, onError: (m: string) => void): MoreItem[] {
  const client = useQueryClient(), can = liftable(chat), here = !!chat.local
  const cloud = useClouds(here, can).find((c) => c.kind === 'claude'), away = useCloudAway(here)
  if (!can || !cloud) return []
  const why = cloud.state === 'off' ? cloud.why ?? '' : away
  const lift = async () => {
    const left = cloud.left === undefined ? '' : t(` 이번 주 한도는 ${cloud.left}% 남았습니다.`, ` ${cloud.left}% of this week's limit is left.`)
    if (!await askConfirm({ title: t('이 대화를 클라우드로 올릴까요?', 'Move this conversation to the cloud?'), ok: t('올리기', 'Move'),
      lead: t('에이전트가 하던 일을 멈추고, 한 일과 남은 일을 PR에 정리합니다.', 'The agent stops and writes what is done and what is left in a pull request.'),
      hint: t(`그다음 터미널에서 Enter를 누르면 ${cloudName('claude')}가 이어서 합니다. 저장소가 공개라 고치던 코드도 공개됩니다.${left}`, `Then press Enter in the terminal, and ${cloudName('claude')} continues. The repository is public, so the code so far becomes public too.${left}`) })) return
    try { putWhenShown(chat.id); client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.cloudCard(chat.id, { answer: 'start', kind: 'claude' })); void client.invalidateQueries({ queryKey: qk.agentChats }) } catch (e) { fresh.delete(chat.id); onError(e instanceof Error ? e.message : String(e)) }
  }
  return [{ label: t('클라우드로 올리기', 'Move to the cloud'), ui: '클라우드로 올리기', disabled: !!why, tip: why || t('하던 일을 정리해 클라우드가 이어서 하게 합니다', 'Hand the work so far to the cloud'), onClick: () => void lift() }]
}

/** 맡긴 뒤 지난 분. 1분마다 다시 그린다 */
function useMinutes(since: string | undefined): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!since) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [since])
  return since ? Math.max(0, Math.floor((now - Date.parse(since)) / 60_000)) : 0
}
const spent = (min: number): string => min < 1 ? t('방금 시작', 'just started') : min < 60 ? t(`${min}분째`, `${min} min`) : t(`${Math.floor(min / 60)}시간 ${min % 60}분째`, `${Math.floor(min / 60)}h ${min % 60}m`)

/** 대화 끝의 카드 하나. 클라우드와 상관없는 대화면 없다 */
export function CloudCard({ chat, onError }: { chat: Chat; onError(m: string | null): void }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const wait = movable(chat), cloud = chat.cloud, here = !!chat.local
  const clouds = useClouds(here, wait)
  const away = useCloudAway(here)
  const min = useMinutes(inCloud(chat) ? cloud?.since : undefined)
  const answer = async (b: CloudCardBody) => {
    if (busy) return
    setBusy(true); onError(null)
    try { client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.cloudCard(chat.id, b)); void client.invalidateQueries({ queryKey: qk.agentChats }) } catch (e) { onError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  if (wait && clouds.length) {
    const ahead = (chat.queue ?? 1) - 1
    return <li><Card className="ac-card" data-ui="기다리는 중 카드">
      <b>{t('기다리는 중', 'Waiting')}</b>
      <span className="muted">{queuedWhy(chat.queueWhy)}.{ahead > 0 && t(` 앞에 ${ahead}개가 있습니다.`, ` ${ahead} ahead.`)}</span>
      <div className="ac-card-row"><span className="sp" />
        <PopButton ui="클라우드에서 하기" wide down tip={t('기다리지 않고 클라우드에 맡깁니다. 쓴 글만 보냅니다', 'Hand it to a cloud instead of waiting. Only the text you wrote is sent')} label={<><span className="ac-pop-ico" aria-hidden>{Icon.cloud}</span>{t('클라우드에서 하기 ▾', 'Run in the cloud ▾')}</>}>
          {(close) => <CloudItems clouds={clouds} away={away} onPick={(kind) => { close(); putWhenShown(chat.id); void answer({ answer: 'start', kind }) }} />}
        </PopButton>
      </div>
    </Card></li>
  }
  if (!cloud) return null
  if (cloud.state === 'tidy') return <li><Card className="ac-card" data-ui="올리기 전 정리 카드">
    <div className="ac-card-row"><span className="ac-pop-ico" aria-hidden>{Icon.cloud}</span><b>{t('클라우드로 올리기 전에 정리하는 중', 'Getting ready to move to the cloud')}</b></div>
    <span className="muted">{t('한 일과 남은 일을 PR에 적고 고치던 코드를 올립니다. 끝나면 터미널에서 Enter를 누를 차례입니다.', 'Writing what is done and what is left in the pull request, and pushing the code so far. Then it is your turn to press Enter in the terminal.')}</span>
    <div className="ac-card-row"><Button sm disabled={busy} data-ui="이 컴퓨터에서 하기" onClick={() => void answer({ answer: 'here' })}>{t('이 컴퓨터에서 하기', 'Run on this computer')}</Button></div>
  </Card></li>
  if (cloud.state === 'enter') return <EnterCard key={chat.id} chat={chat} away={away} busy={busy} onHere={() => void answer({ answer: 'here' })} onError={onError} />
  const name = cloudName(cloud.kind)
  const open = cloud.url && <Button sm data-ui="클라우드에서 보기" href={cloud.url} target="_blank" rel="noreferrer">{t('클라우드에서 보기', 'Open in the cloud')}<span className="ico" aria-hidden>{Icon.external}</span></Button>
  const news = cloud.news, noPr = !chat.pr && min >= NO_PR_MIN
  if (inCloud(chat)) return <li><Card className="ac-card" data-ui="클라우드 진행 카드">
    <div className="ac-card-row"><span className="ac-pop-ico" aria-hidden>{Icon.cloud}</span><b>{news?.ask ? t(`${name}가 묻습니다`, `${name} has a question`) : t(`${name}에서 일하는 중`, `Working in ${name}`)}</b><span className="muted">{spent(min)}</span></div>
    <News news={news} />
    <span className="muted">{news?.ask ? t('아래 입력란에 답을 쓰면 클라우드로 갑니다.', 'Write the answer in the box below and it goes to the cloud.')
      : noPr ? t('아직 PR이 없습니다. GitHub에 올릴 권한이 없으면 여기에 소식이 오지 않습니다. 클라우드에서 확인하고, 막혔으면 이 저장소에 Claude GitHub App을 설치하세요.', 'There is no pull request yet. Without permission to push to GitHub, no news comes here. Check in the cloud, and if it is blocked, install the Claude GitHub App on this repository.')
      : min >= LONG_MIN ? t('오래 걸립니다. 클라우드에서 멈추지 않았는지 보세요.', 'This is taking long. Check in the cloud that it has not stopped.')
      : news && Object.keys(news).length ? t('끝나면 여기에 결과가 오고 알림이 갑니다.', 'When it is done, the result comes here with a notification.')
      : t('끝나면 여기에 PR과 결과가 오고 알림이 갑니다. 중간 과정은 클라우드에서 봅니다.', 'When it is done, the pull request and the result come here with a notification. See the steps in the cloud.')}</span>
    <div className="ac-card-row"><Button sm disabled={busy} data-ui="클라우드 결과 받지 않기" data-tip={t('클라우드의 일은 계속됩니다. 멈추려면 클라우드에서 멈추세요', 'The work in the cloud goes on. Stop it there')} onClick={() => void answer({ answer: 'drop' })}>{t('결과 받지 않기', 'Do not take the result')}</Button><span className="sp" />
      <PrLink pr={chat.pr} />
      {noPr && <Button sm data-ui="GitHub App 설치" href={GITHUB_APP} target="_blank" rel="noreferrer">{t('GitHub App 설치', 'Install the GitHub App')}<span className="ico" aria-hidden>{Icon.external}</span></Button>}
      {open}</div>
  </Card></li>
  if (cloud.state === 'ready') return <li><Card className="ac-card" data-ui="클라우드 결과 카드">
    <span className="muted">{t('누르면 이 컴퓨터의 에이전트가 바뀐 코드를 확인하고 합칩니다.', 'An agent on this computer checks the changed code and merges it.')}</span>
    <div className="ac-card-row">{open}<span className="sp" /><Button sm primary disabled={busy} data-ui="확인하고 합치기" onClick={() => void answer({ answer: 'check' })}>{busy ? t('가져오는 중…', 'Bringing it here…') : t('확인하고 합치기', 'Check and merge')}</Button></div>
  </Card></li>
  return null
}

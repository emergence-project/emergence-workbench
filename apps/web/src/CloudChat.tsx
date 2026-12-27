// 앱 고치기 대화를 클라우드에서 (명세 154, 12/27 승인 시안 cloud-1~4): 고르는 줄 · 대화 끝의 카드(기다리는 중 · 일하는 중 · 결과). 연결 창은 CloudConnect.tsx
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, APP_RID, devicesApi, type Chat, type ChatRow, type CloudCardBody, type CloudChoice, type CloudKind } from './api'
import { AgentLogo } from './agentLogos'
import { inCloud } from './agentSeen'
import { CloudConnect } from './CloudConnect'
import { cloudName, cloudShort } from './cloudName'
import { t } from './i18n'
import { Icon } from './icons'
import { Button, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { PopButton } from './parts/PopButton'
import { queuedWhy } from './queuedHint'
import { qk } from './queries'

/** 이만큼 지나도 결과가 없으면 클라우드에서 보라고 알린다 (서버도 그 뒤로는 10분마다만 본다) */
const LONG_MIN = 180

export const useClouds = (here: boolean, enabled: boolean): CloudChoice[] =>
  useQuery({ queryKey: qk.clouds(here), queryFn: () => agentChatsApi.clouds(here), enabled }).data?.clouds ?? []

/** 고르는 줄의 둘째 줄: 남은 한도 · 먼저 할 일 · 고를 수 없는 까닭 */
function cloudHint(c: CloudChoice, away: string | null): string {
  if (c.state === 'off') return c.kind === 'codex' ? t('시험한 뒤에 켭니다', 'Turned on after it is tested') : t('아직 이 앱에서 맡길 수 없습니다', 'Not available in this app yet')
  if (c.state === 'connect') return away ?? t('처음 한 번 연결합니다', 'Connect it once')
  return c.left === undefined ? t('한도 모름', 'Limit not known') : t(`이번 주 한도 ${c.left}% 남음`, `${c.left}% of this week's limit left`)
}

/**
 * 메뉴의 클라우드 묶음 (새 대화의 「대화 도는 곳」 · 기다리는 카드). 연결하지 않은 것을 누르면 연결 창을 연다.
 * away = 연결을 이 화면에서 할 수 없는 까닭 (대화가 다른 컴퓨터에서 돎)
 */
export function CloudItems({ clouds, on, away, onPick, onConnect, divided = false }: { clouds: CloudChoice[]; on?: CloudKind; away: string | null; onPick(k: CloudKind): void; onConnect(): void; divided?: boolean }) {
  const linked = clouds.some((c) => c.kind === 'claude' && c.state === 'ready')
  return <>
    <div className={`ac-pop-h ac-cloud-h${divided ? ' divided' : ''}`}><span>{t('클라우드', 'Cloud')}</span>
      {linked && !away && <TextButton sm data-ui="클라우드 연결 바꾸기" onClick={onConnect}>{t('연결 바꾸기', 'Change connection')}</TextButton>}</div>
    {clouds.map((c) => (
      <button key={c.kind} role="menuitemradio" aria-checked={on === c.kind} disabled={c.state === 'off' || (c.state === 'connect' && !!away)} data-ui-item={cloudShort(c.kind)} className={`ac-pop-item${on === c.kind ? ' on' : ''}`} onClick={() => (c.state === 'connect' ? onConnect() : onPick(c.kind))}>
        <span className="ac-pop-check" aria-hidden>{on === c.kind ? Icon.check : null}</span>
        <span className="ac-pop-what"><span className="ag-name">{c.kind !== 'antigravity' && <AgentLogo agent={c.kind === 'claude' ? 'claude-code' : 'codex'} />}{cloudShort(c.kind)}</span><span className="muted">{cloudHint(c, away)}</span></span>
      </button>
    ))}
  </>
}

/** 연결을 이 화면에서 할 수 없는 까닭: 대화가 도는 컴퓨터에서만 연결한다 (here = 이 컴퓨터에서 도는 대화) */
export function useCloudAway(here: boolean): string | null {
  const p = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace }).data
  const server = p?.server?.label ?? p?.server?.machine ?? ''
  return p?.remote && !here ? t(`서버(${server})의 앱에서 먼저 연결하세요`, `Connect it first in the app on the server (${server})`) : null
}

/** 줄 선 대화 가운데 클라우드로 옮길 수 있는 것 (서버 agentCloud.ts moveToCloud와 같은 뜻. 서버가 다시 본다) */
const movable = (c: ChatRow): boolean => c.state === 'queued' && c.rid === APP_RID && !c.scope.app && !c.cloud && !c.feedback && !c.parent && !c.record && !c.asked && !c.screen && !c.branch && !c.pr && !c.machine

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
  const [connecting, setConnecting] = useState(false)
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
          {(close) => <CloudItems clouds={clouds} away={away} onPick={(kind) => { close(); void answer({ answer: 'start', kind }) }} onConnect={() => { close(); setConnecting(true) }} />}
        </PopButton>
      </div>
      {connecting && <CloudConnect here={here} linked={clouds.some((c) => c.kind === 'claude' && c.state === 'ready')} onClose={() => setConnecting(false)} />}
    </Card></li>
  }
  if (!cloud) return null
  const name = cloudName(cloud.kind)
  const open = cloud.url && <Button sm data-ui="클라우드에서 보기" href={cloud.url} target="_blank" rel="noreferrer">{t('클라우드에서 보기', 'Open in the cloud')}<span className="ico" aria-hidden>{Icon.external}</span></Button>
  if (inCloud(chat)) return <li><Card className="ac-card" data-ui="클라우드 진행 카드">
    <div className="ac-card-row"><span className="ac-pop-ico" aria-hidden>{Icon.cloud}</span><b>{cloud.state === 'sending' ? t(`${name}로 보내는 중`, `Sending to ${name}`) : cloud.state === 'unsure' ? t(`${name}가 받았는지 모릅니다`, `Not known whether ${name} got it`) : t(`${name}에서 일하는 중`, `Working in ${name}`)}</b><span className="muted">{spent(min)}</span></div>
    <span className="muted">{min >= LONG_MIN ? t('오래 걸립니다. 클라우드에서 멈추지 않았는지 보세요. PR이 오면 여기에 보입니다.', 'This is taking long. Check in the cloud that it has not stopped. The pull request shows here when it comes.')
      : cloud.state === 'unsure' ? t('두 번 맡기지 않으려고 다시 보내지 않았습니다. 받았으면 여기에 결과가 옵니다.', 'It was not sent again, so that it does not run twice. If it was received, the result comes here.')
        : t('끝나면 여기에 PR과 결과가 오고 알림이 갑니다. 중간 과정은 클라우드에서 봅니다.', 'When it is done, the pull request and the result come here with a notification. See the steps in the cloud.')}</span>
    <div className="ac-card-row"><Button sm disabled={busy || cloud.state === 'sending'} data-ui="클라우드 결과 받지 않기" data-tip={t('클라우드의 일은 계속됩니다. 멈추려면 클라우드에서 멈추세요', 'The work in the cloud goes on. Stop it there')} onClick={() => void answer({ answer: 'drop' })}>{t('결과 받지 않기', 'Do not take the result')}</Button><span className="sp" />{open}</div>
  </Card></li>
  if (cloud.state === 'ready') return <li><Card className="ac-card" data-ui="클라우드 결과 카드">
    <span className="muted">{t('누르면 이 컴퓨터의 에이전트가 바뀐 코드를 확인하고 합칩니다.', 'An agent on this computer checks the changed code and merges it.')}</span>
    <div className="ac-card-row">{open}<span className="sp" /><Button sm primary disabled={busy} data-ui="확인하고 합치기" onClick={() => void answer({ answer: 'check' })}>{busy ? t('가져오는 중…', 'Bringing it here…') : t('확인하고 합치기', 'Check and merge')}</Button></div>
  </Card></li>
  return null
}

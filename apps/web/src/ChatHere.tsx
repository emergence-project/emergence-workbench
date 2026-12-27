// 새 대화를 어디서 돌릴지 (11/20 사용자 「그렇게하자」): 서버가 다른 컴퓨터면 서버(기본) | 이 맥. 이 앱을 고치는 대화는 클라우드도 (12/27, 명세 154).
// 서버에 닿지 않으면 이 맥으로 돌리고 그 까닭을 고르기 메뉴와 툴팁에 적는다.
// 서버와 계약 번호가 달라 읽기만이면(11/29 결정 14) 서버에 새 대화를 열 수 없으니 같은 식으로 이 맥에서 돌리고, 어느 쪽을 업데이트할지 알린다.
// 12/2 (피드백 「대화 도는 곳 고르기」, 시안 c1): 입력란 아래 줄과 두 줄 설명을 없애고, 입력란 아이콘 줄의 모델 앞 단추 하나(넓으면 「서버 ▾」, 좁은 패널은 아이콘만)로 고른다.
// 여러 기기로 쓰기가 꺼진 맥(새 설치의 기본)에는 없다. 클라우드를 고를 수 있는 대화면 그때도 보인다
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { devicesApi, type CloudKind } from './api'
import { CloudItems, useCloudAway, useClouds } from './CloudChat'
import { CloudConnect } from './CloudConnect'
import { cloudName } from './cloudName'
import { PopButton } from './parts/PopButton'
import { readOnlyText } from './DeviceList'
import { HERE, t } from './i18n'
import { Icon } from './icons'
import { useMultiDevice } from './multiDevice'
import { qk } from './queries'
import { store } from './store'

const KEY = 'rw-agent-here'

/** here = 이 맥에서 돌림. show = 서버와 이 맥 가운데 고를 수 있나 (여러 기기로 쓰기를 켰고 서버가 다른 컴퓨터일 때만). cloud = 고른 클라우드 (기억하지 않는다: 한도를 쓰는 일이라 맡길 때마다 고른다) */
export function useChatHere() {
  const p = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace, refetchInterval: 60_000 }).data
  const multi = useMultiDevice()
  const [pick, setPick] = useState(() => store.get<boolean>(KEY, false))
  const [cloud, setCloud] = useState<CloudKind>()
  const set = (v: boolean) => { setCloud(undefined); setPick(v); store.set(KEY, v) }
  const down = !!p?.remote && !!p.error
  const readOnly = p?.remote && !down ? readOnlyText(p) : null
  return { show: multi && !!p?.remote, here: !!p?.remote && (pick || down || !!readOnly), down, readOnly, server: p?.server?.label ?? p?.server?.machine ?? '', set, cloud, setCloud }
}

/** 입력란 아이콘 줄의 「대화 도는 곳」 단추 (모델 앞). 메뉴: 서버 · 이 맥, 항목마다 짧은 설명. cloudOk = 이 앱을 고치는 새 대화면 클라우드도 */
export function ChatPlaceChip({ h, cloudOk = false }: { h: ReturnType<typeof useChatHere>; cloudOk?: boolean }) {
  const clouds = useClouds(h.here, cloudOk)
  const away = useCloudAway(h.here)
  const [connecting, setConnecting] = useState(false)
  const withCloud = cloudOk && clouds.length > 0
  if (!h.show && !withCloud) return null
  // 서버를 고를 수 없는 까닭 (닿지 않음 · 읽기만): 서버 항목의 설명과 단추 툴팁에 적는다
  const why = h.readOnly ? t(`${h.readOnly}. 그동안 새 대화는 ${HERE.ko}에서 돌립니다`, `${h.readOnly}. Until then new conversations run on ${HERE.en}`)
    : h.down ? t(`서버(${h.server})에 닿지 않아 ${HERE.ko}에서 돌립니다`, `Cannot reach the server (${h.server}), so it runs on ${HERE.en}`) : null
  const cloud = withCloud ? h.cloud : undefined
  const name = cloud ? cloudName(cloud) : h.show && !h.here ? t('서버', 'Server') : t(HERE.ko, HERE.En)
  const items: [boolean, string, string][] = h.show ? [
    [false, t(`서버 · ${h.server}`, `Server · ${h.server}`), why ?? t('어느 기기에서든 이어 씁니다', 'Continue it from any device')],
    [true, t(HERE.ko, HERE.En), t(`${HERE.ko}의 계정 · 폴더로, ${HERE.ko}에서만 이어 씁니다`, `Uses the accounts and folders of ${HERE.en}; continue it on ${HERE.en} only`)],
  ] : [[h.here, t(HERE.ko, HERE.En), t(`${HERE.ko}의 계정과 폴더로 돌립니다`, `Uses the accounts and folders of ${HERE.en}`)]]
  const warn = !!why && !cloud
  return (<>
    <PopButton ui="대화 도는 곳 고르기" wide tip={(!cloud && why) || t(`대화 도는 곳: ${name}`, `Where the conversation runs: ${name}`)}
      label={<><span className="ac-pop-ico" aria-hidden>{cloud ? Icon.cloud : Icon.server}</span><span className={`ac-pop-text${warn ? ' error-text' : ''}`}>{name} ▾</span></>}>
      {(close) => <>
        {items.map(([v, label, desc]) => {
          const on = !cloud && h.here === v
          const off = h.show && !v && !!why
          return (
            <button key={label} role="menuitemradio" aria-checked={on} disabled={off} className={`ac-pop-item${on ? ' on' : ''}`} onClick={() => { close(); if (h.show) h.set(v); else h.setCloud(undefined) }}>
              <span className="ac-pop-check" aria-hidden>{on ? Icon.check : null}</span>
              <span className="ac-pop-what"><span>{label}</span><span className={`muted${off ? ' error-text' : ''}`}>{desc}</span></span>
            </button>
          )
        })}
        {withCloud && <CloudItems clouds={clouds} on={cloud} away={away} divided onPick={(k) => { close(); h.setCloud(k) }} onConnect={() => { close(); setConnecting(true) }} />}
      </>}
    </PopButton>
    {connecting && <CloudConnect here={h.here} linked={clouds.some((c) => c.kind === 'claude' && c.state === 'ready')} onClose={() => setConnecting(false)} />}
  </>)
}

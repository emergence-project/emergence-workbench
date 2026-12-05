// 새 대화를 어디서 돌릴지 (11/20 사용자 「그렇게하자」): 서버가 다른 컴퓨터면 서버(기본) | 이 맥.
// 서버에 닿지 않으면 이 맥으로 돌리고 그 까닭을 고르기 메뉴와 툴팁에 적는다.
// 서버와 계약 번호가 달라 읽기만이면(11/29 결정 14) 서버에 새 대화를 열 수 없으니 같은 식으로 이 맥에서 돌리고, 어느 쪽을 업데이트할지 알린다.
// 12/2 (피드백 「대화 도는 곳 고르기」, 시안 c1): 입력란 아래 줄과 두 줄 설명을 없애고, 입력란 아이콘 줄의 모델 앞 단추 하나(넓으면 「서버 ▾」, 좁은 패널은 아이콘만)로 고른다.
// 여러 기기로 쓰기가 꺼진 맥(새 설치의 기본)에는 없다
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { devicesApi } from './api'
import { PopButton } from './parts/PopButton'
import { readOnlyText } from './DeviceList'
import { HERE, t } from './i18n'
import { Icon } from './icons'
import { useMultiDevice } from './multiDevice'
import { qk } from './queries'
import { store } from './store'

const KEY = 'rw-agent-here'

/** here = 이 맥에서 돌림. show = 고르기를 보일지 (여러 기기로 쓰기를 켰고 서버가 다른 컴퓨터일 때만) */
export function useChatHere() {
  const p = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace, refetchInterval: 60_000 }).data
  const multi = useMultiDevice()
  const [pick, setPick] = useState(() => store.get<boolean>(KEY, false))
  const set = (v: boolean) => { setPick(v); store.set(KEY, v) }
  const down = !!p?.remote && !!p.error
  const readOnly = p?.remote && !down ? readOnlyText(p) : null
  return { show: multi && !!p?.remote, here: !!p?.remote && (pick || down || !!readOnly), down, readOnly, server: p?.server?.label ?? p?.server?.machine ?? '', set }
}

/** 입력란 아이콘 줄의 「대화 도는 곳」 단추 (모델 앞). 메뉴 두 항목: 서버 · 이 맥, 항목마다 짧은 설명 */
export function ChatPlaceChip({ h }: { h: ReturnType<typeof useChatHere> }) {
  if (!h.show) return null
  // 서버를 고를 수 없는 까닭 (닿지 않음 · 읽기만): 서버 항목의 설명과 단추 툴팁에 적는다
  const why = h.readOnly ? t(`${h.readOnly}. 그동안 새 대화는 ${HERE.ko}에서 돌립니다`, `${h.readOnly}. Until then new conversations run on ${HERE.en}`)
    : h.down ? t(`서버(${h.server})에 닿지 않아 ${HERE.ko}에서 돌립니다`, `Cannot reach the server (${h.server}), so it runs on ${HERE.en}`) : null
  const name = h.here ? t(HERE.ko, HERE.En) : t('서버', 'Server')
  const items: [boolean, string, string][] = [
    [false, t(`서버 · ${h.server}`, `Server · ${h.server}`), why ?? t('어느 기기에서든 이어 씁니다', 'Continue it from any device')],
    [true, t(HERE.ko, HERE.En), t(`${HERE.ko}의 계정 · 폴더로, ${HERE.ko}에서만 이어 씁니다`, `Uses the accounts and folders of ${HERE.en}; continue it on ${HERE.en} only`)],
  ]
  return (
    <PopButton ui="대화 도는 곳 고르기" wide tip={why ?? t(`대화 도는 곳: ${name}`, `Where the conversation runs: ${name}`)}
      label={<><span className="ac-pop-ico" aria-hidden>{Icon.server}</span><span className={`ac-pop-text${why ? ' error-text' : ''}`}>{name} ▾</span></>}>
      {(close) => items.map(([v, label, desc]) => {
        const on = h.here === v
        const off = !v && !!why
        return (
          <button key={label} role="menuitemradio" aria-checked={on} disabled={off} className={`ac-pop-item${on ? ' on' : ''}`} onClick={() => { close(); h.set(v) }}>
            <span className="ac-pop-check" aria-hidden>{on ? Icon.check : null}</span>
            <span className="ac-pop-what"><span>{label}</span><span className={`muted${off ? ' error-text' : ''}`}>{desc}</span></span>
          </button>
        )
      })}
    </PopButton>
  )
}

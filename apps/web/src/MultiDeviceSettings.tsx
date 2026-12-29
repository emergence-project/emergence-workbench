// 설정 › 고급 › 「여러 기기로 쓰기」 쪽 (12/2): 스위치와, 켜져 있으면 예전 「기기 관리」(DeviceList). 켜짐 상태를 읽는 곳은 multiDevice.ts
import { useMutation, useQuery } from '@tanstack/react-query'
import { devicesApi } from './api'
import { DeviceList } from './DeviceList'
import { t } from './i18n'
import { qk, queryClient } from './queries'
import { href } from './router'
import { SetRow, Switch } from './parts/SetRow'
import { TextButton } from './parts/Button'

/** 설정 › 고급 › 여러 기기로 쓰기: 스위치 한 줄, 꺼져 있으면 켜면 생기는 것, 켜져 있으면 예전 「기기 관리」(서버 · 기기 목록) */
export function MultiDeviceSettings() {
  const q = useQuery({ queryKey: qk.multiDevice, queryFn: devicesApi.multiDevice, staleTime: Infinity })
  const set = useMutation({ mutationFn: devicesApi.setMultiDevice, onSuccess: (v) => queryClient.setQueryData(qk.multiDevice, v) })
  const m = q.data
  const on = !!m?.on
  const locked = m?.locked === 'server' ? t(`서버(${m.server ?? ''})를 정해 두어 끌 수 없습니다.`, `A server (${m.server ?? ''}) is set, so this stays on.`)
    : m?.locked === 'phone' ? t('폰에서 보기가 켜져 있어 끌 수 없습니다.', 'On your phone is on, so this stays on.') : null
  return (<>
    {!on && <p className="set-desc">{t('처음에는 이 컴퓨터 혼자 씁니다. 다른 컴퓨터 · 폰에서도 이어 쓰려면 켭니다.', 'At first this computer is used on its own. Turn this on to continue from another computer or your phone.')}</p>}
    <div className="set-rows">
      <SetRow ui="여러 기기로 쓰기" name={t('여러 기기로 쓰기', 'Use on several devices')}
        desc={on ? t('서버 컴퓨터에 대화 · 기록을 모으고 다른 기기에서 이어 씁니다.', 'A server computer keeps conversations and records; other devices continue from it.')
          : t('늘 켜 두는 컴퓨터 하나를 서버로 정해 대화 · 기록을 모읍니다. 다른 기기와는 Tailscale로 잇습니다.', 'Make one always-on computer the server that keeps conversations and records. Other devices connect through Tailscale.')}
        note={locked && <div className="set-desc">{locked}</div>}>
        <Switch on={on} disabled={!m || set.isPending || (on && !!m.locked)} label={t('여러 기기로 쓰기', 'Use on several devices')} ui="여러 기기로 쓰기 스위치" onChange={(v) => set.mutate({ on: v })} />
      </SetRow>
      {on && m.awake !== undefined && <SetRow ui="잠자지 않기" name={t('전원에 연결되어 있으면 잠자지 않기', 'Stay awake on power')}
        desc={t('이 앱이 도는 맥이 서버이거나 폰에서 보기를 켰을 때 듣습니다. 화면은 꺼집니다.', 'Applies when the Mac running this app is the server or On your phone is on. The screen still turns off.')}
        note={!m.awake && <div className="set-desc">{t('맥이 잠자면 다른 컴퓨터와 폰의 접속이 끊기고, 돌던 대화도 멈춥니다.', 'While the Mac sleeps, other computers and your phone lose the connection and running conversations stop.')}</div>}>
        <Switch on={m.awake} disabled={set.isPending} label={t('전원에 연결되어 있으면 잠자지 않기', 'Stay awake on power')} ui="잠자지 않기 스위치" onChange={(v) => set.mutate({ awake: v })} />
      </SetRow>}
    </div>
    {set.error && <p className="set-desc error-text">{set.error.message}</p>}
    {q.error && <p className="set-desc error-text">{q.error.message}</p>}
    {m && !on && <p className="set-desc">
      {t('켜면 생기는 것: 서버 정하기 · 기기 목록 · 다른 기기의 계정 · 폰에서 보기, 새 대화의 「대화 도는 곳」 고르기, 상단바의 서버 표시, 다른 컴퓨터의 프로젝트. 자세한 것은 ', 'Turning it on adds: choosing a server, the device list, accounts on other devices, On your phone, choosing where a new conversation runs, the server mark in the top bar, and projects on your other computers. More in ')}
      <TextButton href={href({ page: 'about', part: 'settings' })}>{t('소개 › 설정', 'About › Settings')}</TextButton>{t('에서 봅니다.', '.')}
    </p>}
    {on && <DeviceList />}
  </>)
}

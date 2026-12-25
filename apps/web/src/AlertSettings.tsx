// 설정 › 알림 (12/25 피드백 12/18 23:22의 코멘트 「알림과 소리는 에이전트가 아니라 설정 다른 페이지에」): 대화 알림 · 피드백 알림 · 소리.
// 전에는 설정 › 에이전트 › 권한과 자동화 범위 안에 있었다. 값은 그대로 이 브라우저에만 저장. 맥이 막았으면 어디서 풀지 알린다
import { useState } from 'react'
import { inDesktopWindow, notifyOn, notifyPermission, setNotifyOn } from './AgentChats'
import { feedbackNotifyOn, setFeedbackNotifyOn } from './feedbackNotify'
import { playChime, setSoundOn, soundOn } from './chatSound'
import { t } from './i18n'
import { useAdmin } from './admin'
import { SetRow, Switch } from './parts/SetRow'

/** 맥 앱 창 안의 안내 (12/25 피드백 13:45): 맥 알림은 아직 뜨지 않고, 상단바의 알림 종과 소리로 알린다 */
export const DESKTOP_NOTE = t('맥 앱 창은 아직 맥 알림을 띄우지 못합니다. 알림은 상단바의 알림 종과 레일의 수로 보이고, 아래 소리를 켜면 소리로도 알립니다.', 'The Mac app window cannot show Mac notifications yet. Alerts show in the bell on the top bar and the counts on the rail, and with a sound if you turn on Sound below.')

export function AlertSettings({ desktop = inDesktopWindow() }: { desktop?: boolean } = {}) {
  const admin = useAdmin()
  const [on, setOn] = useState(notifyOn)
  const [fb, setFb] = useState(feedbackNotifyOn)
  const [perm, setPerm] = useState(notifyPermission)
  const ask = (v: boolean) => { if (v && perm === 'default') void Notification.requestPermission().then(setPerm) }
  const pick = (v: boolean) => { setOn(v); setNotifyOn(v); ask(v) }
  const pickFb = (v: boolean) => { setFb(v); setFeedbackNotifyOn(v); ask(v) }
  const [sound, setSound] = useState(soundOn)
  const [muted, setMuted] = useState(false)
  const pickSound = (v: boolean) => { setSound(v); setSoundOn(v); if (v) void playChime().then((ok) => setMuted(!ok)) }
  return (
    <div className="set-rows" data-ui="알림">
      <SetRow ui="대화 알림" name={t('대화 알림', 'Conversation alerts')} desc={t('에이전트가 답을 마치거나 나를 기다리면 맥 알림을 띄웁니다.', 'A Mac notification when an agent finishes or waits for you.')}
        note={<>
          {/* 맥 앱 창은 알림 플러그인이 없어 늘 막힘으로 보인다: 브라우저 사이트 설정 안내는 틀리다 (12/25 피드백 13:45) */}
          {(on || admin && fb) && desktop && perm !== 'granted' && <div className="muted">{DESKTOP_NOTE}</div>}
          {(on || admin && fb) && !desktop && perm === 'denied' && <div className="error-text">{t('브라우저가 이 앱의 알림을 막았습니다. 주소 입력란 왼쪽의 사이트 설정에서 알림을 허락하세요.', 'The browser blocks notifications for this app. Allow them in the site settings left of the address bar.')}</div>}
          {(on || admin && fb) && !desktop && perm === 'none' && <div className="muted">{t('이 브라우저는 알림을 띄우지 못합니다.', 'This browser cannot show notifications.')}</div>}
        </>}
      >
        {/* 켬 · 끔이라 스위치 (11/29 결정 안 A) */}
        <Switch on={on} label={t('대화 알림', 'Conversation alerts')} onChange={pick} />
      </SetRow>
      {/* 10/31 시안 7절: 새로 확인 필요가 된 피드백 항목마다 한 번. 처리 답을 받는 관리자 앱에서만 (admin.ts) */}
      {admin && <SetRow ui="피드백 알림" name={t('피드백 알림', 'Feedback alerts')} desc={t('피드백이 새로 「확인 필요」가 되면 맥 알림을 띄웁니다.', 'A Mac notification when feedback newly needs your review.')}>
        <Switch on={fb} label={t('피드백 알림', 'Feedback alerts')} onChange={pickFb} />
      </SetRow>}
      {/* 12/18 피드백 23:22: 처음에는 끔. 켜면 그 자리에서 앱의 두 음을 한 번 들려준다 */}
      <SetRow name={t('소리', 'Sound')} desc={t('대화가 나를 기다리면 짧은 소리를 냅니다.', 'A short sound when a conversation waits for you.')}
        note={sound && muted && <div className="error-text">{t('브라우저가 소리를 막았습니다. 이 앱의 사이트 설정에서 소리를 허락하세요.', 'The browser blocked the sound. Allow sound for this app in the site settings.')}</div>}
      >
        <Switch on={sound} label={t('소리', 'Sound')} onChange={pickSound} />
      </SetRow>
    </div>
  )
}

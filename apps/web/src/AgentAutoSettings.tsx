// 설정 › 에이전트 › 권한과 자동화 범위 (12/1 시안 「에이전트 설정 탭 넷」 3절): 권한 단계 · 늘 묻는 것(AgentPermSteps.tsx) · 에이전트(AgentPrefs.tsx) · 자동으로 하는 일 · 알림 · 앱이 정하는 값(AgentLimits.tsx).
// 12/1 「단계 하나를 고르게」: 에이전트마다의 「하는 일」을 자동 검토의 「검토자 ▾」로 접었다 (값은 per[*].role 그대로: 검토 · 둘 다 = 검토자).
// 자동으로 하는 일 = 옛 「자동으로 하는 일」 쪽의 질문 처리 · 지시 처리 · 시각, 옛 권한 쪽의 자동 검토, 앱 피드백(맡기기 · 클라우드 · 합치기 · 한 차례 한도). 값 · API는 그대로
import { FEEDBACK_MERGES, FEEDBACK_MINUTES, FEEDBACK_PICKS, INSTRUCTION_HOURS, INSTRUCTION_MODES, REVIEW_AGENTS, reviewersOf, type FeedbackMerge, type FeedbackPick, type InstructionMode, type ReviewAgent } from '@rw/core'
import type { AgentSettings as Settings, AgentSettingsBody } from '@rw/core/contract/settings'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { agentChatsApi, api } from './api'
import { notifyOn, notifyPermission, setNotifyOn } from './AgentChats'
import { feedbackNotifyOn, setFeedbackNotifyOn } from './feedbackNotify'
import { playChime, setSoundOn, soundOn } from './chatSound'
import { AgentPrefs, locked } from './AgentPrefs'
import { PermSteps } from './AgentPermSteps'
import { AgentLimits } from './AgentLimits'
import { agentName, useAgentKinds } from './AgentPick'
import { t, HERE } from './i18n'
import { qk } from './queries'
import { useAdmin } from './admin'
import { SetRow, Switch } from './parts/SetRow'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'

const PICK: Record<FeedbackPick, () => string> = {
  off: () => t('끔', 'Off'),
  manual: () => t('누를 때', 'When I press'),
  instant: () => t('자동', 'Automatic'),
}
const MERGE: Record<FeedbackMerge, () => string> = {
  green: () => t('CI 초록이면', 'When CI is green'),
  approved: () => t('승인한 뒤', 'After I approve'),
  never: () => t('늘 내가', 'Always me'),
}
const MODE: Record<InstructionMode, () => string> = {
  manual: () => t('직접 부탁', 'When asked'),
  instant: () => t('바로', 'Right away'),
  daily: () => t('하루 한 번', 'Once a day'),
}

export function AgentPermissionsPage({ onSaved }: { onSaved(message: string): void }) {
  return (<>
    <PermSteps />
    <AgentPrefs onSaved={onSaved} />
    <AgentAuto />
    <AgentNotify />
    <AgentLimits />
  </>)
}

/**
 * 자동으로 하는 일 (10/16 사용자 결정 "설정에서 조절할 수 있게 하자"): 기록에 남긴 질문 · 지시를 이 맥의 Claude가 언제 하는지(질문은 10/27 피드백, 10/29부터 따로 고름),
 * 자동 검토(11/9), 앱 피드백. 맥의 Claude는 한 번에 하나씩 하고, 노트 고침은 수정 검토로 간다.
 */
function AgentAuto() {
  const q = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const s = q.data
  const client = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  const save = (patch: AgentSettingsBody) => {
    setErr(null)
    api.saveAgentSettings(patch).then((v) => client.setQueryData(qk.agentSettings, v)).catch((e: Error) => setErr(e.message))
  }
  return (<>
    <h3 className="set-h3">{t('자동으로 하는 일', 'Automatic work')}</h3>
    {!s ? <p className="muted">{q.error?.message ?? t('설정을 읽는 중…', 'Reading settings…')}</p> :
    <div className="set-rows" data-ui="에이전트">
      {/* 질문과 지시를 따로 고른다 (10/28 23:07 피드백, 시안 9oUgyZaGXY74exRk9vUi17 3절) */}
      <SetRow ui="질문 처리" name={t('질문 처리', 'Questions')} desc={t(`기록의 질문에 ${HERE.ko}의 Claude가 언제 답할지 고릅니다.`, `When Claude on ${HERE.en} answers questions in records.`)} note={err && <div className="error-text">{err}</div>}>
        <Segmented small role="radiogroup" data-ui="고르기">
          {INSTRUCTION_MODES.map((m) => (
            <button key={m} role="radio" aria-checked={s.questions === m} className={s.questions === m ? 'on' : ''} onClick={() => save({ questions: m })}>{MODE[m]()}</button>
          ))}
        </Segmented>
      </SetRow>
      <SetRow ui="지시 처리" name={t('지시 처리', 'Instructions')} desc={t(`기록의 지시를 ${HERE.ko}의 Claude가 언제 할지 고릅니다.`, `When Claude on ${HERE.en} carries out instructions in records.`)}>
        <Segmented small role="radiogroup" data-ui="고르기">
          {INSTRUCTION_MODES.map((m) => (
            <button key={m} role="radio" aria-checked={s.instructions === m} className={s.instructions === m ? 'on' : ''} onClick={() => save({ instructions: m })}>{MODE[m]()}</button>
          ))}
        </Segmented>
      </SetRow>
      {(s.instructions === 'daily' || s.questions === 'daily') && <SetRow ui="지시 처리 시각" name={t('시각', 'Time')} desc={t('하루 한 번으로 고른 것을 이 시각에 합니다.', 'What is set to once a day runs at this time.')}>
        <Select className="set-select" value={s.at} aria-label={t('시각', 'Time')} onChange={(e) => save({ at: e.target.value })}>
          {INSTRUCTION_HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
        </Select>
      </SetRow>}
      <AutoReview s={s} save={save} />
      {/* 터미널 출력 읽기 (12/14 피드백 19:34 2단계 안 A): 처음은 켬. 끄면 대화의 에이전트가 오른쪽 사이드바 터미널의 최근 출력을 읽지 못한다 */}
      <SetRow ui="터미널 출력 읽기" name={t('터미널 출력 읽기', 'Read the terminal')} desc={t('대화의 에이전트가 그 프로젝트 터미널의 최근 출력을 묻지 않고 읽습니다. 열쇠 · 토큰 꼴은 가리고, 대화에 읽은 줄 수가 남습니다.', 'Agents in a conversation read the latest output of that project\'s terminal without asking. Keys and tokens are masked, and the conversation shows how many lines were read.')}>
        <Switch on={s.terminalRead !== 'off'} label={t('터미널 출력 읽기', 'Read the terminal')} onChange={(on) => save({ terminalRead: on ? 'on' : 'off' })} />
      </SetRow>
      <AppFeedback s={s} save={save} />
    </div>}
  </>)
}

/**
 * 자동 검토 (처음 값 끔): 켜면 Claude가 파일을 고친 차례가 끝날 때 검토자가 검토 카드를 붙인다. 넘기기는 늘 사용자가. 켬 · 끔이라 스위치 (11/29 결정 안 A).
 * 검토자 ▾ (12/1, 그 전에는 에이전트마다 「하는 일」 쓰기 · 검토 · 둘 다): 이 컴퓨터에 깔리고 로그인한 Codex · Gemini 가운데. 고른 것은 role을 검토 · 둘 다로(검토면 그대로),
 * 고르지 않은 것은 쓰기로 둔다. 깔리지 않은 에이전트의 값은 건드리지 않는다. 검토자가 없으면 서버가 검토를 건너뛰고 끝난 차례는 사용자 차례로 남는다 (agentChatsRun.ts)
 */
export function AutoReview({ s, save }: { s: Settings; save(patch: AgentSettingsBody): void }) {
  const kinds = useAgentKinds()
  const avail = REVIEW_AGENTS.filter((a) => { const k = kinds?.find((x) => x.id === a); return !!k?.installed && k.login !== false })
  const chosen = reviewersOf(s.per).filter((a) => avail.includes(a))
  const both = avail.length > 1 ? avail.join('+') : ''
  const value = chosen.length > 1 ? both : chosen[0] ?? ''
  const pick = (v: string) => {
    const picked = REVIEW_AGENTS.filter((a) => v.split('+').includes(a))
    const per: Partial<Record<ReviewAgent, { role: 'write' | 'review' | 'both' }>> = {}
    for (const a of avail) per[a] = { role: picked.includes(a) ? (s.per[a].role === 'write' ? 'both' : s.per[a].role) : 'write' }
    save({ per })
  }
  const none = !chosen.length
  return (
    <SetRow ui="자동 검토" name={t('자동 검토', 'Automatic review')}
      desc={none ? t('검토할 다른 에이전트가 없어 나에게 묻습니다.', 'No other agent to review, so it asks me.') : t('Claude가 파일을 고친 차례마다 다른 에이전트가 검토합니다.', 'Another agent reviews each Claude turn that edited files.')}>
      <div className="ag-review-ctl">
        {avail.length > 0 && <Select className="set-select" data-ui="검토자 고르기" value={value} disabled={locked(s)} aria-label={t('검토자', 'Reviewer')} onChange={(e) => pick(e.target.value)}>
          {none && <option value="">{t('검토자 없음', 'No reviewer')}</option>}
          {avail.map((a) => <option key={a} value={a}>{agentName(a)}</option>)}
          {both && <option value={both}>{avail.map((a) => agentName(a)).join(' · ')}</option>}
        </Select>}
        <Switch on={s.review === 'edits'} label={t('자동 검토', 'Automatic review')} disabled={locked(s)} onChange={(on) => save({ review: on ? 'edits' : 'off' })} />
      </div>
    </SetRow>
  )
}

/** 대화 알림 (10/22): 이 브라우저에만 저장. 맥이 막았으면 어디서 풀지 알린다 */
function AgentNotify() {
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
  return (<>
    <h3 className="set-h3">{t('알림', 'Notifications')}</h3>
    <div className="set-rows" data-ui="알림">
      <SetRow ui="대화 알림" name={t('대화 알림', 'Conversation alerts')} desc={t('에이전트가 답을 마치거나 나를 기다리면 맥 알림을 띄웁니다.', 'A Mac notification when an agent finishes or waits for you.')}
        note={<>
          {(on || admin && fb) && perm === 'denied' && <div className="error-text">{t('브라우저가 이 앱의 알림을 막았습니다. 주소 입력란 왼쪽의 사이트 설정에서 알림을 허락하세요.', 'The browser blocks notifications for this app. Allow them in the site settings left of the address bar.')}</div>}
          {(on || admin && fb) && perm === 'none' && <div className="muted">{t('이 브라우저는 알림을 띄우지 못합니다.', 'This browser cannot show notifications.')}</div>}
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
  </>)
}

/**
 * 앱 피드백 (2단계 다, 10/21 "앱 안 대화 + CI가 시험"): 피드백을 이 맥의 앱 고치기 대화가 언제 맡고, 그 PR을 언제 합치나, 한 차례 한도.
 * 앱 저장소가 있는 맥에서만 보인다. 자동으로 하는 일 카드 안의 묶음 (12/1 시안). 다시 시작하는 때는 설정 › 동기화의 앱 업데이트가 정한다.
 * 서버로 정한 컴퓨터가 따로 있으면 (11/20) 맡기기 · 합치기 · 한도는 그 서버의 값(s.place)이고, 서버에 닿지 않으면 바꿀 수 없다.
 */
function AppFeedback({ s, save }: { s: Settings; save(patch: AgentSettingsBody): void }) {
  const list = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  const cloud = useQuery({ queryKey: qk.feedbackCloud, queryFn: () => api.feedbackCloud() })
  const queryClient = useQueryClient()
  const setCloud = useMutation({ mutationFn: (on: boolean) => api.setFeedbackCloud(on), onSuccess: (r) => queryClient.setQueryData(qk.feedbackCloud, r) })
  const locked = list.data?.locked
  // 앱 저장소에 올릴 권한이 없어 앱 고치기를 끈 앱 (12/12 시안): 묶음 자리에 까닭 한 줄만
  if (!list.data?.app && locked) return (<>
    <div className="set-group-h">{t('앱 피드백', 'App feedback')}</div>
    <div className="set-group" data-ui="앱 피드백">
      <p className="ag-group-note set-desc" data-ui="앱 수정 꺼짐">{t(`앱 수정은 이 앱 저장소(${locked})에 올릴 권한이 있을 때 켜집니다. 직접 고쳐 쓰려면 저장소를 포크해 그 사본으로 설치하세요.`, `App fixes turn on when this computer's GitHub account can push to the app repository (${locked}). To change the app for yourself, fork the repository and install from your fork.`)}</p>
    </div>
  </>)
  if (!list.data?.app) return null
  const cloudOn = cloud.data?.enabled === true
  const away = !!s.place?.error
  return (<>
    <div className="set-group-h">{t('앱 피드백', 'App feedback')}</div>
    <div className="set-group" data-ui="앱 피드백">
      {s.place && <p className={`ag-group-note ${s.place.error ? 'error-text' : 'set-desc'}`} data-ui="피드백 처리 서버">{s.place.error ?? t(`맡기기 · 합치기 · 한도는 서버(${s.place.server})의 값입니다.`, `Hand off, Merge and the limit are the server's (${s.place.server}) values.`)}</p>}
      <SetRow ui="피드백 맡기기" name={t('맡기기', 'Hand off')} desc={t('에이전트 차례인 피드백을 Claude가 언제 맡을지 고릅니다.', 'When Claude takes feedback that is the agent\'s turn.')}>
        <Segmented small role="radiogroup" data-ui="고르기">
          {FEEDBACK_PICKS.map((m) => <button key={m} role="radio" aria-checked={s.feedback === m} className={s.feedback === m ? 'on' : ''} disabled={away} onClick={() => save({ feedback: m })}>{PICK[m]()}</button>)}
        </Segmented>
      </SetRow>
      <SetRow ui="클라우드 피드백 처리" name={t('클라우드에서 처리', 'Handle in the cloud')} desc={t('claude.ai의 정기 작업이 밤마다 한 번 처리합니다.', 'A scheduled task on claude.ai handles it once a night.')}>
        <Switch on={cloudOn} label={t('클라우드에서 처리', 'Handle in the cloud')} disabled={!cloud.data || setCloud.isPending} onChange={(on) => setCloud.mutate(on)} />
      </SetRow>
      <SetRow ui="피드백 합치기" name={t('합치기', 'Merge')} desc={t('맡은 대화의 PR을 언제 합칠지 고릅니다.', 'When the conversation\'s PR is merged.')}>
        <Segmented small role="radiogroup" data-ui="고르기">
          {FEEDBACK_MERGES.map((m) => <button key={m} role="radio" aria-checked={s.merge === m} className={s.merge === m ? 'on' : ''} disabled={away} onClick={() => save({ merge: m })}>{MERGE[m]()}</button>)}
        </Segmented>
      </SetRow>
      <SetRow ui="피드백 한도" name={t('한 차례 한도', 'Time limit per turn')} desc={t('피드백 처리 대화가 한 차례에 이 시간을 넘으면 멈춥니다. 다른 대화에는 한도가 없습니다.', 'A feedback conversation stops when one turn runs past this. Other conversations have no limit.')}>
        <Select className="set-select" value={s.minutes} aria-label={t('한 차례 한도', 'Time limit per turn')} disabled={away} onChange={(e) => save({ minutes: Number(e.target.value) })}>
          {FEEDBACK_MINUTES.map((m) => <option key={m} value={m}>{t(`${m}분`, `${m} min`)}</option>)}
        </Select>
      </SetRow>
    </div>
  </>)
}

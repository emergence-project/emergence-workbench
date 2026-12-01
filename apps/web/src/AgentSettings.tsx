import { FEEDBACK_MERGES, FEEDBACK_MINUTES, FEEDBACK_PICKS, INSTRUCTION_HOURS, INSTRUCTION_MODES, type FeedbackMerge, type FeedbackPick, type InstructionMode } from '@rw/core'
import { CentralMemoSettings } from './CentralMemoSettings'
import type { AgentSettings as Settings } from '@rw/core/contract/settings'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { agentChatsApi, api, setupApi, type SetupView } from './api'
import { notifyOn, notifyPermission, setNotifyOn } from './AgentChats'
import { feedbackNotifyOn, setFeedbackNotifyOn } from './feedbackNotify'
import { AgentHooks } from './AgentHooks'
import { t, HERE } from './i18n'
import { qk } from './queries'
import { CopyButton, Row, when } from './SetupChecklist'
import { AiKeyAccounts, AiPickRow } from './AiKeySettings'
import { ClaudeAccountsSettings, useAgentAccounts } from './ClaudeAccountsSettings'
import { DeviceAccounts } from './DeviceAccounts'
import type { AgentSub } from './router'
import { AgentPrefs } from './AgentPrefs'
import { AgentAccountRoles } from './AgentAccountRoles'
import { useAdmin } from './admin'
import { Switch } from './SetRow'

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

/** 설정 › 에이전트의 하위 쪽 이름 (왼쪽 목록의 하위 줄과 그 쪽의 제목이 함께 쓴다) */
export const AGENT_SUB_NAME: Record<AgentSub, () => string> = {
  connect: () => t('연결', 'Connections'),
  accounts: () => t('계정', 'Accounts'),
  permissions: () => t('권한', 'Permissions'),
  auto: () => t('자동으로 하는 일', 'Automatic work'),
}

/**
 * 설정 › 에이전트 (12/1 사용자 결정 「에이전트 계정은 설정에서 에이전트 탭을 두고, 에이전트 탭의 하위 탭/목차에서 관리」): 하위 쪽 넷.
 * 연결(MCP · 질문에 답할 AI) · 계정(Claude · Codex 계정, 대화 종류별 계정, 질문 답변용 키: 더하기와 고르기가 한 쪽에. 11/20 「계정 추가는 계정 화면에서, 고르기는 설정에서」를 바꿈)
 * · 권한(대화를 맡는 에이전트 · 자동 검토) · 자동으로 하는 일. 절 안의 부품은 옮기기만 했다.
 */
export function AgentSettings({ sub, onSaved }: { sub: AgentSub; onSaved(message: string): void }) {
  if (sub === 'connect') return <AgentConnections onSaved={onSaved} />
  if (sub === 'accounts') return <AgentAccounts onSaved={onSaved} />
  if (sub === 'permissions') return <AgentPrefs onSaved={onSaved} />
  return <AgentAuto onSaved={onSaved} />
}

/**
 * 설정 › 에이전트 › 계정 (12/1 사용자 결정 「기기별 계정을 모아서 보고 다 같이 관리하는 중앙 통제실」, 시안 E8eUvtr1hE7hxxUf9vXzQz 4절):
 * 대화가 도는 컴퓨터의 계정(서버를 쓰는 맥이면 서버의 것) → 대화 종류별 계정 → (서버를 쓰는 맥이면) 이 맥의 계정 → 다른 기기의 계정 → 질문 답변용 키
 */
function AgentAccounts({ onSaved }: { onSaved(message: string): void }) {
  const place = useAgentAccounts('claude').data?.place
  const remote = !!place && !place.error
  return (<>
    <ClaudeAccountsSettings onSaved={onSaved} />
    <ClaudeAccountsSettings kind="codex" onSaved={onSaved} />
    <AgentAccountRoles />
    {remote && <ClaudeAccountsSettings here onSaved={onSaved} />}
    {remote && <ClaudeAccountsSettings here kind="codex" onSaved={onSaved} />}
    <DeviceAccounts skipServer={remote} />
    <AiKeyAccounts onSaved={onSaved} />
  </>)
}

/**
 * 설정 › 에이전트 › 자동으로 하는 일 (10/16 사용자 결정 "설정에서 조절할 수 있게 하자"): 기록에 남긴 질문 · 지시를 이 맥의 Claude가 언제 하는지(질문은 10/27 피드백, 10/29부터 따로 고름).
 * 맥의 Claude는 한 번에 하나씩 하고, 노트 고침은 수정 검토로 간다(「노트에 적용」은 10/28에 없앰). 그 아래로 앱 피드백 · 상태 알리기(터미널 세션) · 중앙 메모 · 알림.
 */
function AgentAuto({ onSaved }: { onSaved(message: string): void }) {
  const [s, setS] = useState<Settings | null>(null)
  const client = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { api.agentSettings().then(setS).catch((e: Error) => setErr(e.message)) }, [])
  const save = (patch: Partial<Settings>) => {
    setErr(null)
    api.saveAgentSettings(patch).then((v) => { setS(v); client.setQueryData(qk.agentSettings, v) }).catch((e: Error) => setErr(e.message))
  }
  return (<>
    <h3 className="set-h3">{t(`${HERE.onKo} 하는 일`, `On ${HERE.en}`)}</h3>
    {!s ? <p className="muted">{err ?? t('설정을 읽는 중…', 'Reading settings…')}</p> :
    <div className="set-rows" data-ui="에이전트">
      {/* 질문과 지시를 따로 고른다 (10/28 23:07 피드백, 시안 9oUgyZaGXY74exRk9vUi17 3절) */}
      <div className="set-row" data-ui="질문 처리">
        <div>
          <div className="set-name">{t('질문 처리', 'Questions')}</div>
          <div className="set-desc">{t(`기록의 질문에 ${HERE.ko}의 Claude가 언제 답할지 고릅니다.`, `When Claude on ${HERE.en} answers questions in records.`)}</div>
          {err && <div className="error-text">{err}</div>}
        </div>
        <div className="segmented small" role="radiogroup" data-ui="고르기">
          {INSTRUCTION_MODES.map((m) => (
            <button key={m} role="radio" aria-checked={s.questions === m} className={s.questions === m ? 'on' : ''} onClick={() => save({ questions: m })}>{MODE[m]()}</button>
          ))}
        </div>
      </div>
      <div className="set-row" data-ui="지시 처리">
        <div>
          <div className="set-name">{t('지시 처리', 'Instructions')}</div>
          <div className="set-desc">{t(`기록의 지시를 ${HERE.ko}의 Claude가 언제 할지 고릅니다.`, `When Claude on ${HERE.en} carries out instructions in records.`)}</div>
        </div>
        <div className="segmented small" role="radiogroup" data-ui="고르기">
          {INSTRUCTION_MODES.map((m) => (
            <button key={m} role="radio" aria-checked={s.instructions === m} className={s.instructions === m ? 'on' : ''} onClick={() => save({ instructions: m })}>{MODE[m]()}</button>
          ))}
        </div>
      </div>
      {(s.instructions === 'daily' || s.questions === 'daily') && <div className="set-row" data-ui="지시 처리 시각">
        <div>
          <div className="set-name">{t('시각', 'Time')}</div>
          <div className="set-desc">{t('하루 한 번으로 고른 것을 이 시각에 합니다.', 'What is set to once a day runs at this time.')}</div>
        </div>
        <select className="rs-select set-select" value={s.at} aria-label={t('시각', 'Time')} onChange={(e) => save({ at: e.target.value })}>
          {INSTRUCTION_HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
        </select>
      </div>}
    </div>}
    {s && <AppFeedback s={s} save={save} />}
    <AgentHooks onSaved={onSaved} />
    <CentralMemoSettings onSaved={onSaved} />
    <AgentNotify />
  </>)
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
  return (<>
    <h3 className="set-h3">{t('알림', 'Notifications')}</h3>
    <div className="set-rows">
      <div className="set-row" data-ui="대화 알림">
        <div>
          <div className="set-name">{t('대화 알림', 'Conversation alerts')}</div>
          <div className="set-desc">{t('에이전트가 답을 마치거나 나를 기다리면 맥 알림을 띄웁니다.', 'A Mac notification when an agent finishes or waits for you.')}</div>
          {(on || admin && fb) && perm === 'denied' && <div className="error-text">{t('브라우저가 이 앱의 알림을 막았습니다. 주소 칸 왼쪽의 사이트 설정에서 알림을 허락하세요.', 'The browser blocks notifications for this app. Allow them in the site settings left of the address bar.')}</div>}
          {(on || admin && fb) && perm === 'none' && <div className="muted">{t('이 브라우저는 알림을 띄우지 못합니다.', 'This browser cannot show notifications.')}</div>}
        </div>
        {/* 켬 · 끔이라 스위치 (11/29 결정 안 A) */}
        <Switch on={on} label={t('대화 알림', 'Conversation alerts')} onChange={pick} />
      </div>
      {/* 10/31 시안 7절: 새로 확인 필요가 된 피드백 항목마다 한 번. 처리 답을 받는 관리자 앱에서만 (admin.ts) */}
      {admin && <div className="set-row" data-ui="피드백 알림">
        <div>
          <div className="set-name">{t('피드백 알림', 'Feedback alerts')}</div>
          <div className="set-desc">{t('피드백이 새로 「확인 필요」가 되면 맥 알림을 띄웁니다.', 'A Mac notification when feedback newly needs your review.')}</div>
        </div>
        <Switch on={fb} label={t('피드백 알림', 'Feedback alerts')} onChange={pickFb} />
      </div>}
    </div>
  </>)
}

/**
 * 앱 피드백 (2단계 다, 10/21 "앱 안 대화 + CI가 시험"): 피드백을 이 맥의 앱 고치기 대화가 언제 맡고, 그 PR을 언제 합치나, 한 차례 한도.
 * 앱 저장소가 있는 맥에서만 보인다. 다시 시작하는 때는 설정 › 동기화의 앱 업데이트가 정한다.
 * 서버로 정한 컴퓨터가 따로 있으면 (11/20) 맡기기 · 합치기 · 한도는 그 서버의 값(s.place)이고, 서버에 닿지 않으면 바꿀 수 없다.
 */
function AppFeedback({ s, save }: { s: Settings; save(patch: Partial<Settings>): void }) {
  const list = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  const cloud = useQuery({ queryKey: qk.feedbackCloud, queryFn: () => api.feedbackCloud() })
  const queryClient = useQueryClient()
  const setCloud = useMutation({ mutationFn: (on: boolean) => api.setFeedbackCloud(on), onSuccess: (r) => queryClient.setQueryData(qk.feedbackCloud, r) })
  if (!list.data?.app) return null
  const cloudOn = cloud.data?.enabled === true
  const away = !!s.place?.error
  return (<>
    <h3 className="set-h3">{t('앱 피드백', 'App feedback')}</h3>
    {s.place && <p className={s.place.error ? 'error-text' : 'set-desc'} data-ui="피드백 처리 서버">{s.place.error ?? t(`맡기기 · 합치기 · 한도는 서버(${s.place.server})의 값입니다.`, `Hand off, Merge and the limit are the server's (${s.place.server}) values.`)}</p>}
    <div className="set-rows" data-ui="앱 피드백">
      <div className="set-row" data-ui="피드백 맡기기">
        <div>
          <div className="set-name">{t('맡기기', 'Hand off')}</div>
          <div className="set-desc">{t('에이전트 차례인 피드백을 Claude가 언제 맡을지 고릅니다.', 'When Claude takes feedback that is the agent\'s turn.')}</div>
        </div>
        <div className="segmented small" role="radiogroup" data-ui="고르기">
          {FEEDBACK_PICKS.map((m) => <button key={m} role="radio" aria-checked={s.feedback === m} className={s.feedback === m ? 'on' : ''} disabled={away} onClick={() => save({ feedback: m })}>{PICK[m]()}</button>)}
        </div>
      </div>
      <div className="set-row" data-ui="클라우드 피드백 처리">
        <div>
          <div className="set-name">{t('클라우드에서 처리', 'Handle in the cloud')}</div>
          <div className="set-desc">{t('claude.ai의 정기 작업이 한 시간마다 처리합니다.', 'A scheduled task on claude.ai handles it every hour.')}</div>
        </div>
        <Switch on={cloudOn} label={t('클라우드에서 처리', 'Handle in the cloud')} disabled={!cloud.data || setCloud.isPending} onChange={(on) => setCloud.mutate(on)} />
      </div>
      <div className="set-row" data-ui="피드백 합치기">
        <div>
          <div className="set-name">{t('합치기', 'Merge')}</div>
          <div className="set-desc">{t('맡은 대화의 PR을 언제 합칠지 고릅니다.', 'When the conversation\'s PR is merged.')}</div>
        </div>
        <div className="segmented small" role="radiogroup" data-ui="고르기">
          {FEEDBACK_MERGES.map((m) => <button key={m} role="radio" aria-checked={s.merge === m} className={s.merge === m ? 'on' : ''} disabled={away} onClick={() => save({ merge: m })}>{MERGE[m]()}</button>)}
        </div>
      </div>
      <div className="set-row" data-ui="피드백 한도">
        <div>
          <div className="set-name">{t('한 차례 한도', 'Time limit per turn')}</div>
          <div className="set-desc">{t('피드백 처리 대화가 한 차례에 이 시간을 넘으면 멈춥니다. 다른 대화에는 한도가 없습니다.', 'A feedback conversation stops when one turn runs past this. Other conversations have no limit.')}</div>
        </div>
        <select className="rs-select set-select" value={s.minutes} aria-label={t('한 차례 한도', 'Time limit per turn')} disabled={away} onChange={(e) => save({ minutes: Number(e.target.value) })}>
          {FEEDBACK_MINUTES.map((m) => <option key={m} value={m}>{t(`${m}분`, `${m} min`)}</option>)}
        </select>
      </div>
    </div>
  </>)
}

/**
 * 연결 (10/21 사용자 "Codex 연결이랑 Claude 연결이랑 Claude API 연결까지 구분해서"): 에이전트마다 한 줄.
 * Claude Code · Codex는 이 앱을 MCP로 부른다: 등록됐는지와 마지막으로 부른 때, 등록 안 됐으면 명령 한 줄.
 * 질문에 답할 AI(11/8): 앱이 직접 Codex · Gemini · Claude API를 불러 질문에 답한다. 여기서는 고르기만, 연결과 키 넣기는 설정 › 에이전트 › 계정 (12/1, 그 전에는 계정 화면).
 * 쪽 제목이 「연결」이라 절 제목을 따로 두지 않는다 (같은 이름을 한 화면에서 두 번 크게 쓰지 않는다).
 */
function AgentConnections({ onSaved }: { onSaved(message: string): void }) {
  const setup = useQuery({ queryKey: qk.setup, queryFn: setupApi.get, refetchOnMount: 'always' })
  return (
    <div className="setup set-rows" data-ui="에이전트 연결 묶음">
      {setup.data ? setup.data.agents.map((a) => <McpRow key={a.key} a={a} onSaved={onSaved} />)
        : <p className="muted setup-row">{setup.error?.message ?? t('읽는 중…', 'Reading…')}</p>}
      <AiPickRow onSaved={onSaved} />
    </div>
  )
}

const MCP_UI: Record<SetupView['agents'][number]['key'], string> = { 'claude-desktop': 'Claude 앱 연결', 'claude-code': 'Claude Code 연결', codex: 'Codex 연결' }

/**
 * 등록과 부름은 다르다 (10/21): 등록했으면 "등록됨", 부른 때는 MCP 도구가 앱을 부를 때 적힌다.
 * 등록은 「연결」 하나로 (11/8 "MCP 연결은 기본 기능"): 앱이 Claude 앱 설정 파일에 적거나 `mcp add`를 대신 부른다. 터미널 명령은 아래 접은 줄에
 */
function McpRow({ a, onSaved }: { a: SetupView['agents'][number]; onSaved(message: string): void }) {
  const client = useQueryClient()
  const connect = useMutation({
    mutationFn: () => setupApi.registerAgent(a.key),
    onSuccess: (v) => { client.setQueryData(qk.setup, v); onSaved(a.key === 'claude-desktop' ? t('Claude 앱에 연결했습니다. Claude 앱을 껐다 켜면 이 앱의 도구가 보입니다', 'Connected to the Claude app. Quit and reopen it to see this app\'s tools') : t(`${a.name}에 연결했습니다`, `Connected to ${a.name}`)) },
  })
  const desktop = a.key === 'claude-desktop'
  // 명령이 없으면 등록도 실패한다 (10/21 맥미니): 먼저 깔 것을 보인다
  const absent = !a.installed && !a.registered && !a.at
  const install = desktop ? '' : a.key === 'codex' ? 'npm install -g @openai/codex' : 'npm install -g @anthropic-ai/claude-code'
  // 설명은 한 줄, 터미널 명령은 「명령 복사」의 툴팁으로 (11/29 결정 안 A: 명령 줄 같은 긴 글은 소개 › 설정으로)
  const copy = desktop ? null : absent ? install : !a.registered && a.installed ? a.command : null
  return (
    <Row ok={a.registered || !!a.at} optional name={a.name} sub="MCP" ui={MCP_UI[a.key]}
      action={(copy || (!a.registered && a.installed)) && <>
        {copy && <CopyButton text={copy} tip label={t(`${a.name} 명령 복사`, `Copy the ${a.name} command`)} onSaved={onSaved} />}
        {!a.registered && a.installed && <button className="btn" disabled={connect.isPending} onClick={() => connect.mutate()}>{connect.isPending ? t('연결하는 중…', 'Connecting…') : t('연결', 'Connect')}</button>}
      </>}>
      {connect.error && <span className="error-text">{connect.error.message} </span>}
      {a.at ? t(`${a.registered ? '등록됨. ' : ''}${when(a.at)}에 불렀습니다.`, `${a.registered ? 'Registered. ' : ''}Last called ${when(a.at)}.`)
        : a.registered ? (desktop ? t('등록됨. Claude 앱을 껐다 켜면 도구가 보입니다.', 'Registered. Quit and reopen the Claude app to see the tools.') : t('등록됨. 아직 부른 적 없습니다.', 'Registered. Not called yet.'))
        : desktop ? (a.installed ? t('「연결」을 누르면 Claude 앱 설정에 더합니다.', 'Connect adds this app to the Claude app settings.') : t(`${HERE.ko}에 Claude 앱이 없습니다.`, `The Claude app is not on ${HERE.en}.`))
        : absent ? t(`${HERE.ko}에 ${a.name}가 없습니다. 먼저 깔아 주세요.`, `${a.name} is not on ${HERE.en}. Install it first.`)
        : t('「연결」을 누르거나 명령을 터미널에 붙이세요.', 'Press Connect, or paste the command in a terminal.')}
    </Row>
  )
}

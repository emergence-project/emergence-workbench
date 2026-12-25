// 설정 › 에이전트 › 권한과 자동화 범위 › 에이전트: 에이전트마다 줄 (12/1 시안 「에이전트 설정 탭 넷」으로 옮김) (11/9 사용자 결정 "Claude가 쓰고 Codex가 검토", 시안 https://claude.ai/artifact/3rzyEjiuLgnmBvmWLJoER8 2절)
// 접은 목록: 로고 · 이름 · 계정 ›. 줄을 누르면 자세히(계정). 목록 아래에 「격리가 없는 대화의 권한」 하나
// 12/26 (명세 138): Codex · Gemini에 따로 있던 상한을 하나로 합치고(둘이 다르면 좁은 쪽), 옛 자동 허용의 「기본으로」 줄을 없앴다.
// 값은 전처럼 per.codex · per.gemini 두 칸에 함께 적는다. 옛 자동 허용은 권한의 기본값보다 좁은 칸만 듣는다 (@rw/core outsideCap)
// 늘 펼쳐 두지 않고 필요할 때 들어가 본다 (11/9 코멘트)
import { outsideCap, trustChoices, trustOfPerm, type AgentPrefKind, type AgentTrust } from '@rw/core'
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api, type AgentKind } from './api'
import { AgentLogo } from './agentLogos'
import { agentName, useAgentKinds, useAgentPrefs } from './AgentPick'
import { isCustomAgent } from './agentKind'
import { TRUST_NAME } from './ChatComposer'
import { HERE, plural, t } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { href } from './router'
import { CopyCommandButton } from './CopyCommandButton'
import { SetRow } from './parts/SetRow'
import { ServerSyncLine } from './AgentServerSync'
import { Select } from './parts/Select'
import { IconButton, TextButton } from './parts/Button'

type Kind = NonNullable<ReturnType<typeof useAgentKinds>>[number]
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** 격리가 없는 대화의 권한으로 고를 수 있는 것 (명세 138: 맡기기 · 묻기 · 읽기만. 옛 값 「편집 자동」은 골라 둔 때만 보인다) */
const capsOf = (now: AgentTrust): AgentTrust[] => trustChoices({ claude: false, now })
const account = (k: Kind | undefined) => [k?.email, k?.plan].filter(Boolean).join(' · ')

/**
 * 저장으로 시작 권한이 좁아지는 열린 대화가 있으면 한 번 알린다 (12/1 「시작 권한은 좁아질 때만 열린 대화도 따라감」, 서버 agentTrustNarrow.ts).
 * 넓히면 서버가 수를 주지 않는다(새 대화부터)
 */
export function noteNarrowed(v: Pick<AgentSettings, 'narrowed'>, onSaved: (message: string) => void): void {
  if (v.narrowed) onSaved(t(`열린 대화 ${v.narrowed}개가 다음 차례부터 좁아집니다`, `Narrows ${plural(v.narrowed, 'open conversation')} from the next turn`))
}

/** 설정 › 에이전트 › 권한과 자동화 범위의 「에이전트」: 에이전트마다 한 줄 (자동 검토는 같은 쪽 「자동으로 하는 일」로) */
export function AgentPrefs({ onSaved }: { onSaved(message: string): void }) {
  // 사용자가 더한 에이전트(x-이름)는 시작 권한이 「묻기」로 정해져 있어 여기 줄이 없다 (설정은 계정과 기기관리의 맡길 에이전트)
  const kinds = useAgentKinds()?.filter((k): k is typeof k & { id: AgentPrefKind } => !isCustomAgent(k.id))
  const prefs = useAgentPrefs()
  const client = useQueryClient()
  // 같은 캐시 키로 읽지 못한 것만 알아낸다: 받지 못하면 「읽는 중…」에 머물렀다 (11/21)
  const failed = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 }).error
  const [open, setOpen] = useState<AgentKind | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const save = (patch: AgentSettingsBody) => {
    setErr(null)
    api.saveAgentSettings(patch).then((v: AgentSettings) => { client.setQueryData(qk.agentSettings, v); noteNarrowed(v, onSaved) }).catch((e) => setErr(msg(e)))
  }
  const k = open && kinds?.find((x) => x.id === open)
  return (<>
    <h3 className="set-h3">{t('에이전트', 'Agents')}</h3>
    {err && <div className="error-text">{err}</div>}
    {/* 서버와 맞추기 묻는 줄 · 스위치는 대화 기본 설정의 서버 띠로 (12/1 시안 「에이전트 설정 탭 넷」), 여기는 누구의 값인지 한 줄 */}
    {prefs && <ServerSyncLine s={prefs}>{' '}<TextButton href={href({ page: 'settings', part: 'agents', sub: 'conversation' })}>{t('서버와 맞춤은 대화 기본 설정 ›', 'Match the server in Conversation defaults ›')}</TextButton></ServerSyncLine>}
    {!kinds || !prefs ? <p className="muted">{failed && !prefs ? t(`설정을 읽지 못했습니다: ${failed.message}`, `Could not read the settings: ${failed.message}`) : t('읽는 중…', 'Reading…')}</p>
      : k ? <AgentDetail k={k} onBack={() => setOpen(null)} onSaved={onSaved} />
      : <><div className="set-rows ap-list" data-ui="대화 에이전트 묶음">
        {kinds.map((a) => {
          return (
            <button key={a.id} className="ap-row" data-ui="대화 에이전트" onClick={() => setOpen(a.id)}>
              <AgentLogo agent={a.id} />
              <span className="ap-main">
                <span className="set-name">{a.name}</span>
                <span className="muted ap-sub">{!a.installed ? t('설치 안 됨', 'Not installed') : a.login === false ? t('로그인 안 됨', 'Not signed in') : account(a) || t('로그인됨', 'Signed in')}</span>
              </span>
              <span className="ico ap-go" aria-hidden>{Icon.forward}</span>
            </button>
          )
        })}
      </div>
      <OutsideCap s={prefs} save={save} /></>}
  </>)
}

/** 격리가 없는 대화의 권한 (명세 138): Codex · Gemini의 두 칸을 함께 바꾼다. 고르면 옛 자동 허용은 지운다 */
export function OutsideCap({ s, save }: { s: AgentSettings; save(p: AgentSettingsBody): void }) {
  const now = trustOfPerm(outsideCap(s.per)), choices = capsOf(now), name = t('격리가 없는 대화의 권한', 'Permission without isolation')
  return (
    <div className="set-rows">
      <SetRow ui="격리가 없는 대화의 권한" name={name} desc={t('Codex · Gemini의 새 대화가 이보다 넓게 시작하지 않습니다. Claude 대화는 「새 대화의 권한」을 따릅니다.', 'New Codex and Gemini conversations never start wider than this. Claude conversations follow "Permission of new conversations".')}>
        <Select className="set-select" value={now} disabled={locked(s)} aria-label={name} onChange={(e) => { const v = choices.find((x) => x === e.target.value); if (v) save({ per: { codex: { trust: v, auto: null }, gemini: { trust: v, auto: null } } }) }}>
          {choices.map((v) => <option key={v} value={v}>{TRUST_NAME[v]}</option>)}
        </Select>
      </SetRow>
    </div>
  )
}

/** 서버와 맞춘 맥인데 서버에 닿지 않으면 바꿀 수 없다 (보이는 값은 이 맥의 값). 자동 검토(AgentAutoSettings.tsx)도 쓴다 */
export const locked = (s: AgentSettings) => s.sync === 'on' && !!s.place?.error

/** 한 에이전트의 자세히: 계정 */
function AgentDetail({ k, onBack, onSaved }: { k: Kind; onBack(): void; onSaved(m: string): void }) {
  // 목록이 아래에 있으면 들어간 자세히가 화면 밖일 수 있다
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  return (
    <div ref={box} className="set-rows ap-detail" data-ui="에이전트 자세히">
      <div className="ap-head">
        <IconButton sm data-ui="에이전트 목록으로" aria-label={t('에이전트 목록으로', 'Back to agents')} data-tip={t('에이전트 목록', 'Agents')} onClick={onBack}>{Icon.back}</IconButton>
        <AgentLogo agent={k.id} /><span className="set-name">{agentName(k.id)}</span>{k.version && <small className="setup-sub">{k.version}</small>}
      </div>
      {/* 계정은 읽기만: 로그인 · 다른 계정으로는 설정 › 에이전트 › 계정에서 (12/1, 그 전에는 계정 화면) */}
      <SetRow ui="에이전트 계정" name={t('계정', 'Account')}
        desc={<>
            {!k.installed ? t(`${HERE.ko}에 없습니다.`, `Not on ${HERE.en}.`)
              : k.login === false ? (k.id === 'gemini' ? t('키 없음: API 키에 Gemini 키를 넣으면 그 키로 돕니다.', 'No key: add a Gemini key under API keys and Gemini runs on it.') : t('로그인 안 됨', 'Not signed in'))
              : k.key ? <span className="ag-name"><AgentLogo agent={k.id} />{t('Gemini API 키 (앱에 넣은 키)', 'Gemini API key (added in the app)')}</span>
              : <span className="ag-name"><AgentLogo agent={k.id} />{k.id === 'codex' && 'ChatGPT · '}{account(k) || t('로그인됨 (계정 이름을 읽지 못함)', 'Signed in (account name not found)')}</span>}
        </>}
      >
        {k.id !== 'gemini' ? <TextButton data-ui="계정에서 관리" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}>{t('에이전트 계정과 기기관리에서 관리 ›', 'Manage in Agent accounts and devices ›')}</TextButton>
          : !k.installed && k.install ? <CopyCommandButton text={k.install} onSaved={onSaved} />
          : <TextButton data-ui="키에서 관리" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}>{k.key ? t('API 키에서 관리 ›', 'Manage in API keys ›') : t('API 키에서 키 넣기 ›', 'Add a key in API keys ›')}</TextButton>}
      </SetRow>
    </div>
  )
}

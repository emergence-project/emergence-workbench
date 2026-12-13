// 설정 › 에이전트 › 권한과 자동화 범위 › 에이전트: 에이전트마다 줄 (12/1 시안 「에이전트 설정 탭 넷」으로 옮김) (11/9 사용자 결정 "Claude가 쓰고 Codex가 검토", 시안 https://claude.ai/artifact/3rzyEjiuLgnmBvmWLJoER8 2절)
// 접은 목록: 로고 · 이름 · 계정 · 상한 ›. 줄을 누르면 자세히(계정 · Claude는 시작 권한 링크, Codex · Gemini는 상한)
// 12/1 사용자 결정 「권한 설정을 복잡하게 커스텀하지 말고 단계 하나를 고르게」: 자동 허용 스위치 셋과 「하는 일」을 없앴다. 값 모양(per[*].auto · role)과 판정은 그대로다.
// 자동 허용을 바꿔 둔 사람은 그 값을 계속 따르고(권한이 넓어지지 않게) 「직접 정함 · 기본으로」만 보인다. 하는 일은 자동 검토의 「검토자」로 (AgentAutoSettings.tsx)
// 늘 펼쳐 두지 않고 필요할 때 들어가 본다 (11/9 코멘트)
import { presetAuto, type AgentPref, type AgentTrust } from '@rw/core'
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api, type AgentKind } from './api'
import { AgentLogo } from './agentLogos'
import { AGENT_NAME, useAgentKinds, useAgentPrefs } from './AgentPick'
import { TRUST_NAME } from './ChatComposer'
import { HERE, plural, t } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { href } from './router'
import { CopyCommandButton } from './SetupChecklist'
import { SetRow } from './parts/SetRow'
import { ServerSyncLine } from './AgentServerSync'
import { Select } from './parts/Select'
import { Button, IconButton, TextButton } from './parts/Button'

type Kind = NonNullable<ReturnType<typeof useAgentKinds>>[number]
const AUTO_NAME = { read: () => t('읽기', 'Read'), run: () => t('실행', 'Run'), web: () => t('웹 보기', 'Web') } as const
const AUTO_KEYS = ['read', 'run', 'web'] as const
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** 그 에이전트가 고를 수 있는 시작 권한 (계획은 Claude만) */
const trustsOf = (a: AgentKind): AgentTrust[] => (a === 'claude-code' ? ['auto', 'ask', 'edit', 'plan', 'read'] : ['auto', 'ask', 'edit', 'read'])
/** 권한 이름의 자동 허용 기본값 */
const presetOf = (trust: AgentTrust) => (trust === 'read' ? presetAuto('read', 'ask') : presetAuto('notes', trust))
/** 자동 허용을 직접 정해 권한 이름의 기본값과 다른지 (12/1: 스위치를 없앤 뒤에도 그 값을 따르고 「직접 정함 · 기본으로」를 보인다) */
export const autoCustomOf = (p: Pick<AgentPref, 'trust' | 'auto'>): boolean => { const d = presetOf(p.trust), a = p.auto; return !!a && AUTO_KEYS.some((k) => a[k] !== d[k]) }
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
  const kinds = useAgentKinds()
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
      : k ? <AgentDetail k={k} pref={prefs.per[k.id]} locked={locked(prefs)} onBack={() => setOpen(null)} save={(p) => save({ per: { [k.id]: p } })} onSaved={onSaved} />
      : <div className="set-rows ap-list" data-ui="대화 에이전트 묶음">
        {kinds.map((a) => {
          const p = prefs.per[a.id]
          const ready = a.installed && a.login !== false
          return (
            <button key={a.id} className="ap-row" data-ui="대화 에이전트" onClick={() => setOpen(a.id)}>
              <AgentLogo agent={a.id} />
              <span className="ap-main">
                <span className="set-name">{a.name}</span>
                <span className="muted ap-sub">{!a.installed ? t('설치 안 됨', 'Not installed') : a.login === false ? t('로그인 안 됨', 'Not signed in') : account(a) || t('로그인됨', 'Signed in')}</span>
              </span>
              {/* Claude의 시작 권한은 대화 기본 설정의 표, Codex · Gemini는 상한 (12/1) */}
              {ready && a.id !== 'claude-code' && <span className="muted ap-sum">{t(`상한 ${TRUST_NAME[p.trust]}`, `Limit ${TRUST_NAME[p.trust]}`)}{autoCustomOf(p) && ` · ${t('직접 정함', 'Custom')}`}</span>}
              {ready && a.id === 'claude-code' && autoCustomOf(p) && <span className="muted ap-sum">{t('직접 정함', 'Custom')}</span>}
              <span className="ap-go" aria-hidden>{Icon.forward}</span>
            </button>
          )
        })}
      </div>}
  </>)
}

/** 서버와 맞춘 맥인데 서버에 닿지 않으면 바꿀 수 없다 (보이는 값은 이 맥의 값). 자동 검토(AgentAutoSettings.tsx)도 쓴다 */
export const locked = (s: AgentSettings) => s.sync === 'on' && !!s.place?.error

/** 한 에이전트의 자세히: 계정 · Claude는 시작 권한 링크, Codex · Gemini는 상한 · 직접 정한 자동 허용이 남았으면 「기본으로」 */
function AgentDetail({ k, pref, locked, onBack, save, onSaved }: { k: Kind; pref: AgentPref; locked: boolean; onBack(): void; save(p: { trust?: AgentTrust; auto?: AgentPref['auto'] | null }): void; onSaved(m: string): void }) {
  // 목록이 아래에 있으면 들어간 자세히가 화면 밖일 수 있다
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  const custom = autoCustomOf(pref) ? pref.auto : undefined
  const on = custom ? AUTO_KEYS.filter((x) => custom[x]).map((x) => AUTO_NAME[x]()) : []
  return (
    <div ref={box} className="set-rows ap-detail" data-ui="에이전트 자세히">
      <div className="ap-head">
        <IconButton sm data-ui="에이전트 목록으로" aria-label={t('에이전트 목록으로', 'Back to agents')} data-tip={t('에이전트 목록', 'Agents')} onClick={onBack}>{Icon.back}</IconButton>
        <AgentLogo agent={k.id} /><span className="set-name">{AGENT_NAME[k.id]}</span>{k.version && <small className="setup-sub">{k.version}</small>}
      </div>
      {/* 계정은 읽기만: 로그인 · 다른 계정으로는 설정 › 에이전트 › 계정에서 (12/1, 그 전에는 계정 화면) */}
      <div className="set-row" data-ui="에이전트 계정">
        <div>
          <div className="set-name">{t('계정', 'Account')}</div>
          <div className="set-desc">
            {!k.installed ? t(`${HERE.ko}에 없습니다.`, `Not on ${HERE.en}.`)
              : k.login === false ? (k.id === 'gemini' ? t('키 없음: API 키에 Gemini 키를 넣으면 그 키로 돕니다.', 'No key: add a Gemini key under API keys and Gemini runs on it.') : t('로그인 안 됨', 'Not signed in'))
              : k.key ? <span className="ag-name"><AgentLogo agent={k.id} />{t('Gemini API 키 (앱에 넣은 키)', 'Gemini API key (added in the app)')}</span>
              : <span className="ag-name"><AgentLogo agent={k.id} />{k.id === 'codex' && 'ChatGPT · '}{account(k) || t('로그인됨 (계정 이름을 읽지 못함)', 'Signed in (account name not found)')}</span>}
          </div>
        </div>
        {k.id !== 'gemini' ? <TextButton data-ui="계정에서 관리" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}>{t('에이전트 계정과 기기관리에서 관리 ›', 'Manage in Agent accounts and devices ›')}</TextButton>
          : !k.installed && k.install ? <CopyCommandButton text={k.install} onSaved={onSaved} />
          : <TextButton data-ui="키에서 관리" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}>{k.key ? t('API 키에서 관리 ›', 'Manage in API keys ›') : t('API 키에서 키 넣기 ›', 'Add a key in API keys ›')}</TextButton>}
      </div>
      {/* 12/1 대화 종류별 설정: Claude의 시작 권한은 대화 기본 설정의 표(기본 줄과 같은 값), Codex · Gemini는 여기서 상한 */}
      {k.id === 'claude-code' ? <SetRow ui="새 대화의 시작 권한" name={t('시작 권한', 'Starting permission')} desc={t(`대화 종류마다 고릅니다. 지금 기본: ${TRUST_NAME[pref.trust]}.`, `Chosen per conversation kind. Default now: ${TRUST_NAME[pref.trust]}.`)}>
        <TextButton className="solo nowrap" href={href({ page: 'settings', part: 'agents', sub: 'conversation' })}>{t('시작 권한은 대화 기본 설정 ›', 'Starting permission in Conversation defaults ›')}</TextButton>
      </SetRow>
      : <div className="set-row" data-ui="권한 상한">
        <div>
          <div className="set-name">{t('상한', 'Limit')}</div>
          <div className="set-desc">{t('대화 종류의 시작 권한보다 넓게 시작하지 않음', 'Never starts wider than the conversation kind\'s starting permission')}</div>
        </div>
        <Select className="set-select" value={pref.trust} disabled={locked} aria-label={t('상한', 'Limit')} onChange={(e) => { const v = trustsOf(k.id).find((x) => x === e.target.value); if (v) save({ trust: v, auto: null }) }}>
          {trustsOf(k.id).map((v) => <option key={v} value={v}>{TRUST_NAME[v]}</option>)}
        </Select>
      </div>}
      {/* 자동 허용은 스위치 없이 (12/1): 예전에 바꿔 둔 값이 있으면 그 값을 따르고, 「기본으로」를 누르면 권한 이름의 기본값으로 (auto: null) */}
      {custom && <SetRow ui="자동 허용" name={t('자동 허용 · 직접 정함', 'Allow without asking · Custom')}
        desc={on.length ? t(`예전에 정한 값을 따릅니다: ${on.join(' · ')}은 묻지 않습니다.`, `Follows the value set earlier: ${on.join(', ')} without asking.`) : t('예전에 정한 값을 따릅니다: 읽기 · 실행 · 웹 보기를 모두 묻습니다.', 'Follows the value set earlier: reading, running and the web all ask.')}>
        <Button data-ui="자동 허용 기본으로" disabled={locked} onClick={() => save({ auto: null })}>{t('기본으로', 'Use default')}</Button>
      </SetRow>}
    </div>
  )
}

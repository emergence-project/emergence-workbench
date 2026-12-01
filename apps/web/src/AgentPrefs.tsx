// 설정 › 에이전트 › 권한의 에이전트마다 줄 (11/9 사용자 결정 "Claude가 쓰고 Codex가 검토", 시안 https://claude.ai/artifact/3rzyEjiuLgnmBvmWLJoER8 2절)
// 접은 목록: 로고 · 이름 · 계정 · "시작 권한 · 하는 일" ›. 줄을 누르면 자세히(계정 · 새 대화의 시작 권한 · 자동 허용 · 하는 일)
// 늘 펼쳐 두지 않고 필요할 때 들어가 본다 (11/9 코멘트)
import { AGENT_ROLES, presetAuto, type AgentPref, type AgentRole, type AgentTrust } from '@rw/core'
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api, type AgentKind } from './api'
import { AgentLogo } from './agentLogos'
import { AGENT_NAME, useAgentKinds, useAgentPrefs } from './AgentPick'
import { TRUST_NAME } from './ChatComposer'
import { t, HERE } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { href } from './router'
import { CopyButton } from './SetupChecklist'
import { SetRow, Switch } from './SetRow'
import { ServerSyncNote, ServerSyncRow } from './AgentServerSync'

type Kind = NonNullable<ReturnType<typeof useAgentKinds>>[number]
const ROLE_NAME: Record<AgentRole, () => string> = { write: () => t('쓰기', 'Write'), review: () => t('검토', 'Review'), both: () => t('둘 다', 'Both') }
const AUTO_NAME = { read: () => t('읽기', 'Read'), run: () => t('실행', 'Run'), web: () => t('웹 보기', 'Web') } as const
const AUTO_KEYS = ['read', 'run', 'web'] as const
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** 그 에이전트가 고를 수 있는 시작 권한 (계획은 Claude만) */
const trustsOf = (a: AgentKind): AgentTrust[] => (a === 'claude-code' ? ['auto', 'ask', 'edit', 'plan', 'read'] : ['auto', 'ask', 'edit', 'read'])
/** 자동 허용의 지금 값: 고친 적 없으면 권한 이름의 기본값 */
export const autoShown = (p: AgentPref) => p.auto ?? (p.trust === 'read' ? presetAuto('read', 'ask') : presetAuto('notes', p.trust))
const account = (k: Kind | undefined) => [k?.email, k?.plan].filter(Boolean).join(' · ')

/** 설정 › 에이전트 › 권한의 「대화를 맡는 에이전트」: 에이전트마다 한 줄, 자동 검토 */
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
    api.saveAgentSettings(patch).then((v: AgentSettings) => client.setQueryData(qk.agentSettings, v)).catch((e) => setErr(msg(e)))
  }
  const k = open && kinds?.find((x) => x.id === open)
  return (<>
    <h3 className="set-h3">{t('대화를 맡는 에이전트', 'Agents for conversations')}</h3>
    {err && <div className="error-text">{err}</div>}
    {prefs && <ServerSyncNote s={prefs} save={save} />}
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
              {ready && <span className="muted ap-sum">{TRUST_NAME[p.trust]} · {ROLE_NAME[p.role]()}</span>}
              <span className="ap-go" aria-hidden>{Icon.forward}</span>
            </button>
          )
        })}
        {/* 자동 검토 (처음 값 끔): 켜면 Claude가 파일을 고친 차례가 끝날 때 검토 카드가 붙는다. 넘기기는 늘 사용자가. 켬 · 끔이라 스위치 (11/29 결정 안 A) */}
        <SetRow ui="자동 검토" name={t('자동 검토', 'Automatic review')} desc={t('Claude가 파일을 고친 차례마다 Codex가 검토합니다.', 'Codex reviews each Claude turn that edited files.')}>
          <Switch on={prefs.review === 'edits'} label={t('자동 검토', 'Automatic review')} disabled={locked(prefs)} onChange={(on) => save({ review: on ? 'edits' : 'off' })} />
        </SetRow>
        <ServerSyncRow s={prefs} save={save} />
      </div>}
  </>)
}

/** 서버와 맞춘 맥인데 서버에 닿지 않으면 바꿀 수 없다 (보이는 값은 이 맥의 값) */
const locked = (s: AgentSettings) => s.sync === 'on' && !!s.place?.error

/** 한 에이전트의 자세히: 계정 · 새 대화의 시작 권한 · 자동 허용 · 하는 일 */
function AgentDetail({ k, pref, locked, onBack, save, onSaved }: { k: Kind; pref: AgentPref; locked: boolean; onBack(): void; save(p: { trust?: AgentTrust; auto?: AgentPref['auto'] | null; role?: AgentRole }): void; onSaved(m: string): void }) {
  const auto = autoShown(pref)
  // 목록이 아래에 있으면 들어간 자세히가 화면 밖일 수 있다
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  return (
    <div ref={box} className="set-rows ap-detail" data-ui="에이전트 자세히">
      <div className="ap-head">
        <button className="icon-btn sm" data-ui="에이전트 목록으로" aria-label={t('에이전트 목록으로', 'Back to agents')} data-tip={t('에이전트 목록', 'Agents')} onClick={onBack}>{Icon.back}</button>
        <AgentLogo agent={k.id} /><span className="set-name">{AGENT_NAME[k.id]}</span>{k.version && <small className="setup-sub">{k.version}</small>}
      </div>
      {/* 계정은 읽기만: 로그인 · 다른 계정으로는 설정 › 에이전트 › 계정에서 (12/1, 그 전에는 계정 화면) */}
      <div className="set-row" data-ui="에이전트 계정">
        <div>
          <div className="set-name">{t('계정', 'Account')}</div>
          <div className="set-desc">
            {!k.installed ? t(`${HERE.ko}에 없습니다.`, `Not on ${HERE.en}.`)
              : k.login === false ? (k.id === 'gemini' ? t('로그인 안 됨: 터미널에서 gemini를 한 번 열어 로그인하세요.', 'Not signed in: open gemini once in the terminal to sign in.') : t('로그인 안 됨', 'Not signed in'))
              : <span className="ag-name"><AgentLogo agent={k.id} />{k.id === 'codex' && 'ChatGPT · '}{account(k) || t('로그인됨 (계정 이름을 읽지 못함)', 'Signed in (account name not found)')}</span>}
          </div>
        </div>
        {k.id !== 'gemini' ? <a className="a" data-ui="계정에서 관리" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}>{t('에이전트 › 계정에서 관리 ›', 'Manage in Agents › Accounts ›')}</a>
          : !k.installed && k.install ? <CopyButton text={k.install} onSaved={onSaved} /> : null}
      </div>
      <div className="set-row" data-ui="새 대화의 시작 권한">
        <div>
          <div className="set-name">{t('시작 권한', 'Starting permission')}</div>
          {/* 12/1 사용자 결정 「설정 값이 모든 종류 대화의 기본」(시안 E8eUvtr1hE7hxxUf9vXzQz 1 · 2절 A): 중앙만 중앙 규칙, 열린 대화는 그대로 */}
          <div className="set-desc">{t('새 대화 · 하위 · 피드백 · 기록 대화가 이 권한으로 시작합니다. 대화에서 바꾼 것은 그 대화에만, 여기서 바꾸면 새로 만드는 대화부터.', 'New, sub, feedback and record conversations start with this. A change inside a chat applies to that chat only; a change here applies to conversations made from now on.')}</div>
        </div>
        <select className="rs-select set-select" value={pref.trust} disabled={locked} aria-label={t('새 대화의 시작 권한', 'Starting permission')} onChange={(e) => { const v = trustsOf(k.id).find((x) => x === e.target.value); if (v) save({ trust: v, auto: null }) }}>
          {trustsOf(k.id).map((v) => <option key={v} value={v}>{TRUST_NAME[v]}</option>)}
        </select>
      </div>
      {k.id === 'claude-code' && <div className="set-row" data-ui="중앙 시작 권한">
        <div>
          <div className="set-name">{t('중앙', 'Central')}</div>
          <div className="set-desc">{t('중앙 규칙을 따릅니다: 읽기만, 고칠 일은 하위 대화에 맡깁니다.', 'Follows the central rules: read only, edits go to sub-conversations.')}</div>
        </div>
        <span className="muted">{t('고정', 'Fixed')}</span>
      </div>}
      {/* 읽기 · 실행 · 웹 보기는 누르면 바로 적용되는 켬 · 끔이라 스위치 (11/29 결정 안 A. 그 전에는 체크 상자) */}
      <SetRow ui="자동 허용" name={t('자동 허용', 'Allow without asking')} desc={t('켠 것은 묻지 않고 합니다.', 'What is on runs without asking.')}>
        <div className="ap-autos">
          {AUTO_KEYS.map((x) => <Switch key={x} on={auto[x]} text={AUTO_NAME[x]()} disabled={locked} onChange={(on) => save({ auto: { ...auto, [x]: on } })} />)}
        </div>
      </SetRow>
      <div className="set-row" data-ui="하는 일">
        <div>
          <div className="set-name">{t('하는 일', 'Role')}</div>
          <div className="set-desc">{k.id !== 'claude-code'
            ? t('쓰기는 새 대화를, 검토는 Claude 대화의 검토를 맡습니다.', 'Write takes new chats; Review reviews Claude chats.')
            : t('새 대화를 맡습니다. 검토는 Codex · Gemini가 합니다.', 'Takes new chats. Codex and Gemini review.')}</div>
        </div>
        {k.id !== 'claude-code'
          ? <div className="segmented small" role="radiogroup" data-ui="고르기">
            {AGENT_ROLES.map((r) => <button key={r} role="radio" aria-checked={pref.role === r} className={pref.role === r ? 'on' : ''} disabled={locked} onClick={() => save({ role: r })}>{ROLE_NAME[r]()}</button>)}
          </div>
          : <span className="muted">{ROLE_NAME.write()}</span>}
      </div>
    </div>
  )
}

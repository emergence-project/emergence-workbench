import type { UiSettings } from '@rw/core'
import { useQuery } from '@tanstack/react-query'
import { accountApi } from './api'
import { useAgentKinds } from './AgentPick'
import { AiKeyAccounts } from './AiKeySettings'
import { ClaudeAccountsSettings, DEFAULT_ACCOUNT, useAgentAccounts } from './ClaudeAccountsSettings'
import { spendHigh } from './ConsoleSpend'
import { t } from './i18n'
import { qk } from './queries'
import { useMe, usePeople } from './network/people'
import { SetupAccounts } from './SetupChecklist'

/**
 * 계정 (11/19 01:01 피드백 「왼쪽 띠 아래 계정 아이콘」, 09:17 진행 "설정 톱니 위에 두고, 계정 페이지는 유일한 페이지로"):
 * GitHub 로그인 · 계정 동기화 · 내 이름 · 구글(옛 설정 › 계정)과 Claude · Codex 계정(옛 설정 › 에이전트)을 이 한 페이지에서 본다.
 * ChatGPT 연결(Codex 「이 컴퓨터」 줄)과 Gemini · Claude API 키도 여기서 넣는다 (11/20 사용자 "옮기자").
 * 로그인은 여기서만 하고, 대화 종류마다 쓸 계정 고르기는 설정 › 에이전트 (11/20 사용자 "그러면 그렇게하자").
 * 옛 주소 #/settings/google은 여기로 연다 (router.ts).
 */
export function AccountPage({ onUi, onSaved }: { onUi(patch: Partial<UiSettings>): void; onSaved(message: string): void }) {
  return (
    <main className="stage full set-page" data-ui="계정">
      <section className="pane">
        <div className="scroll">
          <div className="page-body">
            <section data-ui="구글 계정 묶음">
              <h1 className="sr-only">{t('계정', 'Account')}</h1>
              <SetupAccounts onSaved={onSaved} onUiRestored={onUi} />
              <ClaudeAccountsSettings onSaved={onSaved} />
              <ClaudeAccountsSettings kind="codex" onSaved={onSaved} />
              <AiKeyAccounts onSaved={onSaved} />
            </section>
          </div>
        </div>
      </section>
    </main>
  )
}

/**
 * 띠의 계정 단추 얼굴: GitHub 사진, 없으면 이름 머리글자. 빨간 점: 로그인이 풀린 더한 계정, 동기화 오류,
 * 이 컴퓨터의 Claude Code가 깔렸는데 로그인이 없을 때 (11/20 이 컴퓨터 계정도 계정 페이지로). Codex는 깔려도 안 쓰는 사람이 많아 점을 붙이지 않는다
 */
export function AccountRailIcon() {
  const account = useQuery({ queryKey: qk.account, queryFn: accountApi.get }).data
  const claude = useAgentAccounts('claude').data
  const codex = useAgentAccounts('codex').data
  const here = useAgentKinds()?.find((k) => k.id === 'claude-code')
  const me = useMe(usePeople().data)
  const gh = account?.github
  const name = gh?.name || me?.name || gh?.login || ''
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
  // 콘솔 계정이 적은 월 한도의 80%를 넘음 (11/30): 사용자가 볼 것이라 주황 점
  const spendy = !!claude?.accounts.some(spendHigh)
  const broken = !!account?.sync?.error || [claude, codex].some((k) => k?.accounts.some((a) => a.id !== DEFAULT_ACCOUNT && !a.login && !a.signing)) || (!!here?.installed && here.login === false)
  return (
    <span className="rail-account">
      {gh?.avatar ? <img src={gh.avatar} alt="" /> : <span className="rail-account-letters">{letters || '?'}</span>}
      {broken ? <span className="rail-account-dot" data-ui="계정 끊김 점" /> : spendy && <span className="rail-account-dot turn" data-ui="콘솔 한도 점" />}
    </span>
  )
}

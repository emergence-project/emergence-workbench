import type { UiSettings } from '@rw/core'
import { useQuery } from '@tanstack/react-query'
import { accountApi } from './api'
import { useAgentKinds } from './AgentPick'
import { DEFAULT_ACCOUNT, useAgentAccounts } from './ClaudeAccountsSettings'
import { spendHigh } from './ConsoleSpend'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { useMe, usePeople } from './network/people'
import { SideTabs } from './SectionToc'
import { SetupRow as Row } from './parts/SetupRow'
import { SetupAccounts } from './SetupChecklist'
import { TextButton } from './parts/Button'

/**
 * 계정 (11/19 01:01 피드백 「왼쪽 띠 아래 계정 아이콘」, 09:17 진행 "설정 톱니 위에 두고, 계정 페이지는 유일한 페이지로"):
 * GitHub 로그인 · 계정 동기화 · 내 이름 · 구글처럼 내 작업 정보를 다루는 것만 이 한 페이지에서 본다.
 * 에이전트 계정(Claude · Codex 계정, 질문 답변용 키)은 설정 › 에이전트 › 계정에서 더하고 고른다 (12/1 사용자 결정 「계정에서 깃허브나 구글처럼 사용자 작업 정보 관리하는 것을 두고,
 * 에이전트 계정은 설정에서 에이전트 탭」. 11/20 「계정 추가는 계정 화면에서, 고르기는 설정에서」를 바꿈). 여기에는 그리로 가는 「에이전트 계정」 줄 하나만 연결 절 맨 아래에 둔다.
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
              <SetupAccounts onSaved={onSaved} onUiRestored={onUi} last={<AgentAccountsRow />} />
            </section>
          </div>
        </div>
      </section>
    </main>
  )
}

/**
 * 계정의 왼쪽 사이드바 (12/1, 11/30 규칙 「왼쪽 사이드바는 어느 화면이든 목록 · 목차 두 단추」): 머리줄 「계정」과 목차(시작 준비 · 다른 컴퓨터의 프로젝트 · 연결).
 * 한 장이라 목록이 없어 목록 단추는 흐리다. 목차는 다른 화면처럼 가운데 화면의 제목(pageToc.tsx)
 */
export function AccountSide() {
  return <SideTabs label={t('계정', 'Account')} list={false} />
}

/**
 * 에이전트 계정에 사용자가 볼 것이 있나 (레일 계정 단추의 점과 계정 화면 「에이전트 계정」 줄의 점이 함께 쓴다):
 * broken = 로그인이 풀린 더한 계정, 이 컴퓨터의 Claude Code가 깔렸는데 로그인이 없음 (Codex는 깔려도 안 쓰는 사람이 많아 세지 않는다). spendy = 콘솔 계정이 적은 월 한도의 80%를 넘음 (11/30)
 */
function useAgentAccountAlert() {
  const claude = useAgentAccounts('claude').data
  const codex = useAgentAccounts('codex').data
  const here = useAgentKinds()?.find((k) => k.id === 'claude-code')
  const broken = [claude, codex].some((k) => k?.accounts.some((a) => a.id !== DEFAULT_ACCOUNT && !a.login && !a.signing)) || (!!here?.installed && here.login === false)
  const spendy = !!claude?.accounts.some(spendHigh)
  return { claude, codex, broken, spendy }
}

/**
 * 연결 절 맨 아래의 「에이전트 계정」 줄 (12/1): 계정 수 요약과 설정 › 에이전트 › 계정으로 가는 링크.
 * 레일 계정 단추에 점이 뜨는 까닭이 에이전트 계정이면 같은 점(빨강 로그인 풀림 · 회색 콘솔 한도 80%)과 그 말을 이 줄에 보여 설정으로 이어지게 한다
 */
function AgentAccountsRow() {
  const { claude, codex, broken, spendy } = useAgentAccountAlert()
  const loaded = !!claude || !!codex
  const count = [claude && `Claude ${claude.accounts.length}`, codex && `Codex ${codex.accounts.length}`].filter(Boolean).join(' · ')
  const signedIn = [claude, codex].some((k) => k?.accounts.some((a) => a.login))
  return (
    <Row ok={signedIn} optional name={t('에이전트 계정', 'Agent accounts')} ui="에이전트 계정 줄"
      action={<TextButton className="solo nowrap" data-ui="에이전트 계정 관리" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}>{t('설정 › 에이전트에서 관리 ›', 'Manage in Settings › Agents ›')}</TextButton>}>
      {loaded ? count : t('읽는 중…', 'Reading…')}
      {broken ? <span className="acct-alert"><span className="acct-dot" data-ui="계정 끊김 점" aria-hidden />{t('로그인이 풀린 계정이 있습니다', 'An account is signed out')}</span>
        : spendy && <span className="acct-alert"><span className="acct-dot spend" data-ui="콘솔 한도 점" aria-hidden />{t('월 한도의 80%를 넘은 콘솔 계정이 있습니다', 'A Console account is past 80% of its monthly limit')}</span>}
    </Row>
  )
}

/**
 * 띠의 계정 단추 얼굴: GitHub 사진, 없으면 이름 머리글자. 빨간 점: 로그인이 풀린 더한 계정, 동기화 오류,
 * 이 컴퓨터의 Claude Code가 깔렸는데 로그인이 없을 때. 에이전트 계정은 설정 › 에이전트 › 계정으로 옮겼지만(12/1) 점 계산은 그대로이고, 계정 화면의 「에이전트 계정」 줄이 같은 점으로 잇는다
 */
export function AccountRailIcon() {
  const account = useQuery({ queryKey: qk.account, queryFn: accountApi.get }).data
  const alert = useAgentAccountAlert()
  const me = useMe(usePeople().data)
  const gh = account?.github
  const name = gh?.name || me?.name || gh?.login || ''
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
  const broken = !!account?.sync?.error || alert.broken
  return (
    <span className="rail-account">
      {gh?.avatar ? <img src={gh.avatar} alt="" /> : <span className="rail-account-letters">{letters || '?'}</span>}
      {broken ? <span className="rail-account-dot" data-ui="계정 끊김 점" /> : alert.spendy && <span className="rail-account-dot spend" data-ui="콘솔 한도 점" />}
    </span>
  )
}

import { TRUST_WORDS } from '@rw/core'
import { say, t } from './i18n'
import { Icon } from './icons'
import { TextButton } from './parts/Button'
import { Segmented } from './parts/Segmented'
import { href } from './router'
import type { Trust } from './chatTrust'

// 권한의 이름 · 설명 · 메뉴 (대화 입력란 ChatComposer.tsx와 프로젝트의 새 대화 값 StartRows.tsx)

/**
 * 권한의 이름 (명세 138 Q2 「셋만 남기기」): 자동 · 계획 먼저 · 읽기만, 격리가 없는 대화에는 묻기. 저장 값은 그대로다(auto · plan · read · ask).
 * 「편집 자동」은 옛 값이다: 메뉴에 없고, 그 값으로 도는 대화에서만 보인다. 메뉴의 차례는 @rw/core trustChoices
 */
export const TRUST_NAME: Record<Trust, string> = { read: say(TRUST_WORDS.read), ask: say(TRUST_WORDS.ask), plan: say(TRUST_WORDS.plan), edit: say(TRUST_WORDS.edit), auto: say(TRUST_WORDS.auto) }
/** 앱 고치기 대화의 권한 설명 (판정 agentPolicy.ts judgeApp과 같게, 12/8 다시 맞춤): 작업 폴더에서 고치고 시험하며, 올리기 · 합치기는 앱이 한다 */
export const APP_HINT: Record<Trust, string> = {
  read: t('읽기만 합니다. 명령은 돌리지 않습니다', 'Reads only. Runs no commands'),
  ask: t('파일 고치기 · 명령 · PR 올리기 · PR 합치기를 하나씩 묻습니다', 'Asks before each file edit, command, opening the PR and merging it'),
  plan: t('먼저 계획을 보입니다. 승인할 때 이어 갈 방법(자동 · 수정 자동 · 하나씩 확인)을 고릅니다', 'Shows a plan first. You choose how to continue (auto, auto-edit or confirm one by one) when you approve it'),
  edit: t('작업 폴더에서 묻지 않고 고치고 시험합니다. PR을 올리고, CI가 초록이면 묻지 않고 합칩니다. 웹 · 지우기 · 밖으로 보내기 · 작업 폴더 밖 · 비밀이 든 곳은 묻습니다', 'Edits and tests in its work folder without asking. Opens the PR and merges it without asking once CI is green. Asks for the web, deleting, sending outside, anything outside the work folder and places that hold secrets'),
  auto: t('작업 폴더에서 묻지 않고 고치고 시험하며, 웹도 묻지 않습니다. PR을 올리고, CI가 초록이면 묻지 않고 합칩니다. 지우기 · 밖으로 보내기 · 작업 폴더 밖 · 돈 · 계정 · 비밀이 든 곳은 묻습니다', 'Edits and tests in its work folder and uses the web without asking. Opens the PR and merges it without asking once CI is green. Asks for deleting, sending outside, anything outside the work folder, money, accounts and places that hold secrets'),
}

/** 판정(agentPolicy.ts)과 같게: 「권한 단계」 표(@rw/core trustSteps, agentTrustSteps.test.ts)와 같은 값. 12/1 읽기 전용 「명령은 묻고」를 판정대로 고침, 12/8 고치는 명령을 판정대로 고침 */
export const TRUST_HINT: Record<Trust, string> = {
  read: t('읽고 답만 합니다. 읽기 명령은 묻지 않습니다. 고치는 명령은 막고, 다른 명령 · 웹은 묻습니다', 'Reads and answers only. Read commands run. Commands that change files are blocked; other commands and the web ask'),
  ask: t('노트 수정과 명령을 하나씩 묻습니다', 'Asks before each note edit and command'),
  plan: t('먼저 계획을 보이고, 승인할 때 이어 갈 방법을 고릅니다', 'Shows a plan first; you choose how to continue when you approve it'),
  edit: t('범위 안 노트 수정과 폴더 안 읽기 · 편집 명령은 묻지 않습니다. 실행 · 지우기 · 웹은 묻습니다. 범위 밖 노트는 고치지 않습니다', 'Edits notes in scope and runs read and edit commands in the folder without asking. Asks for running programs, deleting and the web. Does not change notes outside the scope'),
  auto: t('어디든 읽고 폴더 안 명령 · 웹은 묻지 않습니다. 지우기 · 밖으로 보내기 · 돈 · 비밀처럼 늘 묻는 것만 묻습니다', 'Reads anywhere, runs folder commands and web. Asks only what always asks'),
}
/** 중앙 대화 (11/20): 명령은 맡기는 정도와 상관없이 같은 판정 — 읽기 명령은 묻지 않고, 바꾸는 일은 하위 대화에 맡긴다 */
const CENTRAL_COMMANDS = t('읽기 명령은 묻지 않고 돌립니다. 바꾸는 일은 하위 대화에 맡깁니다', 'Read commands run without asking. Changes go to a sub-conversation')
export const CENTRAL_HINT: Record<Trust, string> = { read: CENTRAL_COMMANDS, ask: CENTRAL_COMMANDS, plan: TRUST_HINT.plan, edit: CENTRAL_COMMANDS, auto: CENTRAL_COMMANDS }
/** 권한 메뉴: 이름과 설명, 맨 아래 「권한 자세히 보기」. 대화 입력란과 프로젝트의 새 대화 값(StartRows.tsx)이 같은 것을 쓴다. blocked = 고를 수 없는 까닭 */
export function TrustMenu({ list, now, hint = TRUST_HINT, blocked, onPick, onReset, close }: { list: readonly Trust[]; now: Trust; hint?: Record<Trust, string>; blocked?(v: Trust): string | undefined; onPick(v: Trust): void; onReset?(): void; close(): void }) {
  return <>
    {list.map((v) => {
      const why = blocked?.(v)
      return (
        <button key={v} type="button" role="menuitemradio" aria-checked={now === v} disabled={!!why} className={`ac-pop-item${now === v ? ' on' : ''}`} onClick={() => { close(); onPick(v) }}>
          <span className="ac-pop-check" aria-hidden>{now === v ? Icon.check : null}</span>
          <span className="ac-pop-what"><span>{TRUST_NAME[v]}</span><span className="muted">{why ?? hint[v]}</span></span>
        </button>
      )
    })}
    {onReset && <button type="button" role="menuitem" className="ac-add-item divided" data-ui="앱 기본으로" onClick={() => { close(); onReset() }}><span className="ac-add-name">{t('앱 기본으로', 'Use the app default')}</span></button>}
    {/* 권한 설명은 단추 줄의 ? 대신 이 메뉴 안에 (12/27 사용자가 고른 시안). 누르면 소개의 그 절 */}
    <button type="button" role="menuitem" className="ac-add-item divided" data-ui="권한 자세히 보기" onClick={() => { close(); openMore() }}>
      <span className="ac-add-ico" aria-hidden>{Icon.help}</span><span className="ac-add-name">{t('권한 자세히 보기', 'More about permissions')}</span>
    </button>
  </>
}
const openMore = () => { location.hash = href({ page: 'about', part: 'agents', anchor: 'conversations' }) }

/** 폰의 「모델과 권한」 시트에 드는 권한 묶음 (2027-01-02 시안 phone-composer): 이름은 나란히, 설명은 고른 것 하나만. 골라도 시트는 열려 있다. now가 없으면 「직접 정함」이다 */
export function TrustPart({ list, now, hint, onPick, close }: { list: readonly Trust[]; now?: Trust; hint: Record<Trust, string>; onPick(v: Trust): void; close(): void }) {
  return (
    <div role="group" aria-label={t('권한', 'Permissions')} data-ui="맡기는 정도">
      <div className="ac-pop-h ph-pop-more">{t('권한', 'Permissions')}<TextButton role="menuitem" data-ui="권한 자세히 보기" onClick={() => { close(); openMore() }}>{t('권한 자세히 보기', 'More about permissions')}</TextButton></div>
      <Segmented full>{list.map((v) => <button key={v} type="button" role="menuitemradio" aria-checked={now === v} className={now === v ? 'on' : ''} onClick={() => onPick(v)}>{TRUST_NAME[v]}</button>)}</Segmented>
      <div className="muted ac-pop-note" role="status">{now ? hint[now] : t('직접 정한 권한입니다. 하나를 고르면 그 권한으로 바뀝니다', 'Custom permissions. Pick one to switch to it')}</div>    </div>
  )
}

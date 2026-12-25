// 설정 › 에이전트 › 대화 기본 설정의 「새 대화의 권한」 (명세 138 PR 3): 종류마다 고르던 시작 권한을 없앤 자리.
// 새 대화는 「맡기기」로 시작하고 대화의 입력란에서 바꾼다. 옛 설정에 더 좁은 값이 있으면 그 환경은 전처럼 시작하고,
// 「묻지 않게 바꾸기」를 누를 때까지 그대로다 (옮긴 뒤 넓어지는 대화가 없게). 옛 값은 지우지 않는다: 누른 환경만 따로 적는다 (@rw/core kindStart의 free).
// 누른 환경에는 옛 값이 남아 있는 동안 「전에 고른 대로 되돌리기」가 보인다 (잘못 눌러도 설정 파일을 손으로 고치지 않게)
import { useState } from 'react'
import { narrowStarts, type AgentTrust, type ChatEnv, type ConvKind } from '@rw/core'
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { ROLE } from './ClaudeAccountsSettings'
import { TRUST_NAME } from './ChatComposer'
import { ENV_NAMES } from './envNames'
import { t } from './i18n'
import { Button } from './parts/Button'
import { SetRow } from './parts/SetRow'

const ENVS: readonly Exclude<ChatEnv, 'central'>[] = ['project', 'app']

/** 옛 설정 때문에 「맡기기」보다 좁게 시작하는 환경과 그 종류. 값은 대화 종류별 설정의 표와 같은 쪽이다 (서버와 맞춘 맥은 서버의 값, 아니면 이 맥의 값) */
export function narrowEnvs(s: Pick<AgentSettings, 'per' | 'kinds' | 'free'>) {
  const got = narrowStarts(s)
  return ENVS.map((env) => ({ env, kinds: got[env] })).filter((x) => x.kinds.length > 0)
}

/** 「묻지 않게 바꾸기」를 눌렀고 옛 값이 남아 있는 환경: 되돌리면 그 종류들이 다시 이 값으로 시작한다 */
export function freedEnvs(s: Pick<AgentSettings, 'per' | 'kinds' | 'free'>) {
  const was = narrowStarts({ per: s.per, kinds: s.kinds })
  return ENVS.filter((env) => s.free?.includes(env)).map((env) => ({ env, kinds: was[env] })).filter((x) => x.kinds.length > 0)
}

/**
 * 「묻지 않게 바꾸기」를 저장한 뒤 돌아온 값에 그 환경이 없을 때의 안내 (있으면 null).
 * 서버와 맞춘 맥의 서버가 이 칸(free)을 모르는 옛 버전이면 말없이 버린다: 단추가 그대로 남으므로 까닭을 알린다
 */
export function freeLost(env: Exclude<ChatEnv, 'central'>, saved: Pick<AgentSettings, 'free' | 'place'>): string | null {
  if (saved.free?.includes(env)) return null
  return saved.place
    ? t(`서버(${saved.place.server})의 앱이 옛 버전이라 바꾸지 못했습니다. 서버의 앱을 업데이트한 뒤 다시 누르세요.`, `Not changed: the app on the server (${saved.place.server}) is an earlier version. Update the app on the server, then press again.`)
    : t('바꾸지 못했습니다. 다시 눌러 보세요.', 'Not changed. Press again.')
}

const kindsText = (kinds: { kind: ConvKind; trust: AgentTrust }[], sep: string) => kinds.map((k) => `${ROLE[k.kind]()[0]} ${TRUST_NAME[k.trust]}`).join(sep)

export function AgentStartPerm({ s, save, locked }: { s: AgentSettings; save(p: AgentSettingsBody): Promise<AgentSettings | undefined> | void; locked: boolean }) {
  const narrow = narrowEnvs(s), freed = freedEnvs(s)
  const [lost, setLost] = useState<string | null>(null)
  const free = (env: Exclude<ChatEnv, 'central'>, on: boolean) => {
    setLost(null)
    void Promise.resolve(save({ free: { [env]: on } })).then((v) => { if (on && v) setLost(freeLost(env, v)) })
  }
  return (<>
    <h3 className="set-h3">{t('새 대화의 권한', 'Permission of new conversations')}</h3>
    <p className="set-desc" data-ui="새 대화의 권한">
      {t(`새 대화는 「${TRUST_NAME.auto}」로 시작합니다. 대화의 입력란에서 「${TRUST_NAME.plan}」 · 「${TRUST_NAME.read}」로 바꿉니다. 격리가 없는 대화에서는 「${TRUST_NAME.ask}」도 고릅니다. 중앙 대화는 늘 읽기만 합니다.`,
        `New conversations start at ${TRUST_NAME.auto}. Change it to ${TRUST_NAME.plan} or ${TRUST_NAME.read} in the conversation's input box. A conversation that is not isolated also offers ${TRUST_NAME.ask}. The central conversation always reads only.`)}
    </p>
    {narrow.length + freed.length > 0 && <div className="set-rows" data-ui="옛 시작 권한">
      {narrow.map(({ env, kinds }) => (
        <SetRow key={env} ui="옛 시작 권한 줄" item={ENV_NAMES[env]} name={ENV_NAMES[env]}
          desc={t(`전에 고른 대로 시작합니다: ${kindsText(kinds, ' · ')}.`, `Starts as chosen before: ${kindsText(kinds, ', ')}.`)}>
          <Button data-ui="묻지 않게 바꾸기" disabled={locked} onClick={() => free(env, true)}>{t('묻지 않게 바꾸기', 'Stop asking')}</Button>
        </SetRow>
      ))}
      {freed.map(({ env, kinds }) => (
        <SetRow key={env} ui="옛 시작 권한 줄" item={ENV_NAMES[env]} name={ENV_NAMES[env]}
          desc={t(`「${TRUST_NAME.auto}」로 시작합니다. 전에 고른 값: ${kindsText(kinds, ' · ')}.`, `Starts at ${TRUST_NAME.auto}. Chosen before: ${kindsText(kinds, ', ')}.`)}>
          <Button data-ui="전에 고른 대로 되돌리기" disabled={locked} onClick={() => free(env, false)}>{t('전에 고른 대로 되돌리기', 'Start as chosen before')}</Button>
        </SetRow>
      ))}
    </div>}
    {lost && <p className="error-text" data-ui="묻지 않게 바꾸지 못함">{lost}</p>}
  </>)
}

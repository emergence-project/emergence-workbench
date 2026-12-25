// 설정 › 에이전트 › 대화 기본 설정의 「새 대화의 권한」 (명세 138 PR 3): 종류마다 고르던 시작 권한을 없앤 자리.
// 새 대화는 「맡기기」로 시작하고 대화의 입력란에서 바꾼다. 옛 설정에 더 좁은 값이 있으면 그 환경은 전처럼 시작하고,
// 「묻지 않게 바꾸기」를 누를 때까지 그대로다 (옮긴 뒤 넓어지는 대화가 없게). 옛 값은 지우지 않는다: 누른 환경만 따로 적는다 (@rw/core kindStart의 free)
import { narrowStarts, type ChatEnv } from '@rw/core'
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

export function AgentStartPerm({ s, save, locked }: { s: AgentSettings; save(p: AgentSettingsBody): void; locked: boolean }) {
  const narrow = narrowEnvs(s)
  return (<>
    <h3 className="set-h3">{t('새 대화의 권한', 'Permission of new conversations')}</h3>
    <p className="set-desc" data-ui="새 대화의 권한">
      {t(`새 대화는 「${TRUST_NAME.auto}」로 시작합니다. 대화의 입력란에서 「${TRUST_NAME.plan}」 · 「${TRUST_NAME.read}」로 바꿉니다. 격리가 없는 대화에서는 「${TRUST_NAME.ask}」도 고릅니다. 중앙 대화는 늘 읽기만 합니다.`,
        `New conversations start at ${TRUST_NAME.auto}. Change it to ${TRUST_NAME.plan} or ${TRUST_NAME.read} in the conversation's input box. A conversation that is not isolated also offers ${TRUST_NAME.ask}. The central conversation always reads only.`)}
    </p>
    {narrow.length > 0 && <div className="set-rows" data-ui="옛 시작 권한">
      {narrow.map(({ env, kinds }) => (
        <SetRow key={env} ui="옛 시작 권한 줄" item={ENV_NAMES[env]} name={ENV_NAMES[env]}
          desc={t(`전에 고른 대로 시작합니다: ${kinds.map((k) => `${ROLE[k.kind]()[0]} ${TRUST_NAME[k.trust]}`).join(' · ')}.`, `Starts as chosen before: ${kinds.map((k) => `${ROLE[k.kind]()[0]} ${TRUST_NAME[k.trust]}`).join(', ')}.`)}>
          <Button data-ui="묻지 않게 바꾸기" disabled={locked} onClick={() => save({ free: { [env]: true } })}>{t('묻지 않게 바꾸기', 'Stop asking')}</Button>
        </SetRow>
      ))}
    </div>}
  </>)
}

// 서버를 쓰는 맥의 설정 › 에이전트 (12/1 사용자 결정 「다르면 맞추자고 묻고, 통일을 권함」, 시안 E8eUvtr1hE7hxxUf9vXzQz 3절):
// 대화는 서버에서 돌아 서버의 시작 권한 · 자동 허용 · 하는 일(12/1부터 화면은 자동 검토의 검토자) · 자동 검토를 쓴다. 이 맥 값이 서버와 다르면 한 번 묻고(서버 값으로 맞추기 · 이 맥 값을 서버에 · 따로 두기),
// 맞춘 뒤에는 화면이 서버 값을 보이고 고치면 서버에 적힌다. 따로 두어도 「서버와 맞춤」 스위치로 언제든 맞춘다.
// 묻는 줄과 스위치는 대화 기본 설정 › 계정 · 모델 · 노력 맨 위의 서버 띠에, 권한과 자동화 범위에는 누구의 값인지 한 줄만 (12/1 시안 「에이전트 설정 탭 넷」)
import { AGENT_PREF_KINDS, CHAT_ENVS, KIND_ROWS, type AgentPrefKind } from '@rw/core'
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import type { ReactNode } from 'react'
import { agentName } from './AgentPick'
import { t, HERE } from './i18n'
import { href } from './router'
import { SetRow, Switch } from './parts/SetRow'
import { Button, TextButton } from './parts/Button'

type Theirs = NonNullable<NonNullable<AgentSettings['place']>['theirs']>

/** 이 맥 값과 서버 값이 다른 칸의 이름 (자동 검토 · 에이전트 이름 · 대화 기본 설정) */
export function differences(s: Pick<AgentSettings, 'per' | 'review' | 'kinds' | 'start' | 'free'>, theirs: Theirs): string[] {
  const same = (k: AgentPrefKind) => JSON.stringify(s.per[k]) === JSON.stringify(theirs.per[k])
  // 「묻지 않게 바꾸기」를 누른 환경(free)도 견준다: 이것만 달라도 새 대화의 시작 권한이 다르다
  const sameFree = CHAT_ENVS.every((e) => !!s.free?.includes(e) === !!theirs.free?.includes(e))
  const kinds = !!theirs.kinds && (JSON.stringify(s.kinds) !== JSON.stringify(theirs.kinds) || s.start !== theirs.start || !sameFree)
  return [...(s.review !== theirs.review ? [t('자동 검토', 'Automatic review')] : []), ...AGENT_PREF_KINDS.filter((k) => theirs.per[k] && !same(k)).map((k) => agentName(k)), ...(kinds ? [t('대화 기본 설정', 'Conversation defaults')] : [])]
}

/** 「이 맥 값을 서버에」: 서버가 이 맥 값으로 모두 바뀌게 칸마다 보낸다 (자동 허용이 없으면 null = 권한 이름의 기본값) */
export const pushBody = (s: AgentSettings): AgentSettingsBody => ({
  sync: 'on', review: s.review,
  // 새 설치의 시작 권한 표식도 이 맥과 같게 (없으면 null로 지운다)
  start: s.start ?? null,
  // 「묻지 않게 바꾸기」를 누른 환경: 누르지 않은 환경도 false로 보내 서버의 표시를 지운다 (빠지면 서버가 지금 값을 둔다)
  free: Object.fromEntries(CHAT_ENVS.map((e) => [e, !!s.free?.includes(e)])),
  // 새 대화의 값: 이 맥에 없는 칸은 null로 보내 서버에서도 지운다 (서버가 이 맥 값과 같아지게)
  kinds: Object.fromEntries(KIND_ROWS.map((r) => [r, { trust: s.kinds[r].trust ?? null, model: s.kinds[r].model ?? null, effort: s.kinds[r].effort ?? null }])),
  per: Object.fromEntries(AGENT_PREF_KINDS.map((k) => [k, { trust: s.per[k].trust, role: s.per[k].role, auto: s.per[k].auto ?? null }])),
})

/** 지금 보이는 값이 누구의 것인지 한 줄 (서버로 정한 컴퓨터가 없으면 아무것도 없다). children = 끝에 붙는 링크 */
export function ServerSyncLine({ s, children }: { s: AgentSettings; children?: ReactNode }) {
  const place = s.place
  if (!place) return null
  return (
    <p className={place.error && s.sync === 'on' ? 'error-text' : 'set-desc'} data-ui="권한 서버">
      {place.error && s.sync === 'on' ? place.error
        : s.sync === 'on' ? t(`격리가 없는 대화의 권한 · 자동 검토와 검토자는 서버(${place.server})의 값입니다. 여기서 고치면 서버에 적힙니다.`, `Permission without isolation, Automatic review and the reviewer are the server's (${place.server}). Changes here are saved on the server.`)
        : t(`${HERE.ko}의 값입니다. 서버(${place.server})에서 도는 대화는 서버의 값을 씁니다.`, `These are the values of ${HERE.en}. Conversations running on the server (${place.server}) use the server's.`)}
      {children}
    </p>
  )
}

/**
 * 대화 기본 설정 › 계정 · 모델 · 노력 맨 위의 서버 띠 (12/1 시안 「에이전트 설정 탭 넷」 2절): 누구의 값인지 · 기기 관리 링크 · 「서버와 맞춤」 스위치,
 * 다르고 아직 묻지 않았으면 그 아래 묻는 줄. 서버로 정한 컴퓨터가 없으면 아무것도 없다
 */
export function ServerBand({ s, save }: { s: AgentSettings; save(p: AgentSettingsBody): void }) {
  const place = s.place
  if (!place) return null
  const on = s.sync === 'on'
  return (<>
    <div className="set-rows ag-band" data-ui="서버 띠">
      {/* 기본 계정은 늘 서버에 적힌다. 「서버와 맞춤」이 가르는 것은 시작 권한 · 모델 · 노력과 권한과 자동화 범위의 값 */}
      <SetRow ui="서버와 맞춤" name={t(`서버(${place.server})의 값`, `The server's (${place.server}) values`)}
        desc={<>{place.error ? <span className="error-text">{place.error} </span>
          : on ? t('대화가 서버에서 돕니다. 여기와 권한과 자동화 범위에서 고치면 서버에 적힙니다. ', 'Conversations run on the server. Changes here and in Permissions and automation are saved on the server. ')
          : t(`계정은 서버에 적힙니다. 시작 권한 · 모델 · 노력과 권한과 자동화 범위는 ${HERE.ko}의 값이고(${HERE.ko}에서 도는 대화에만), 켜면 서버 값으로 맞춥니다(권함). `, `Accounts are saved on the server. Starting permission, model, effort and Permissions and automation are ${HERE.en}'s values (for conversations on ${HERE.en} only); turn on to match the server (recommended). `)}
          <TextButton href={href({ page: 'settings', part: 'devices' })}>{t('여러 기기로 쓰기 ›', 'Use on several devices ›')}</TextButton></>}>
        <Switch on={on} text={t('서버와 맞춤', 'Match the server')} label={t('서버와 맞춤', 'Match the server')} disabled={!!place.error} onChange={(v) => save({ sync: v ? 'on' : 'off' })} />
      </SetRow>
    </div>
    <ServerSyncAsk s={s} save={save} />
  </>)
}

/** 이 맥 값과 서버 값이 다르고 아직 묻지 않았으면 묻는 줄 (서버 값으로 맞추기 · 이 맥 값을 서버에 · 따로 두기) */
function ServerSyncAsk({ s, save }: { s: AgentSettings; save(p: AgentSettingsBody): void }) {
  const place = s.place
  const diff = place?.theirs ? differences(s, place.theirs) : []
  if (!place || place.error || s.sync !== undefined || !diff.length) return null
  return (
    <div className="set-rows ap-sync-ask" data-ui="서버와 맞추기 묻기">
      <SetRow name={t('서버와 설정이 다릅니다', 'Differs from the server')} desc={t(`다른 것: ${diff.join(' · ')}. 대화는 서버에서 돌아 서버 값을 씁니다. 맞추기를 권합니다.`, `Different: ${diff.join(', ')}. Conversations run on the server and use its values. Matching is recommended.`)}>
        <div className="ap-sync-acts">
          <Button primary onClick={() => save({ sync: 'on' })}>{t('서버 값으로 맞추기', 'Use the server\'s')}</Button>
          <Button onClick={() => save(pushBody(s))}>{t(`${HERE.ko} 값을 서버에`, `Send ${HERE.en}'s`)}</Button>
          <Button onClick={() => save({ sync: 'off' })}>{t('따로 두기', 'Keep separate')}</Button>
        </div>
      </SetRow>
    </div>
  )
}

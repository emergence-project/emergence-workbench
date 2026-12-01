// 서버를 쓰는 맥의 설정 › 에이전트 › 권한 (12/1 사용자 결정 「다르면 맞추자고 묻고, 통일을 권함」, 시안 E8eUvtr1hE7hxxUf9vXzQz 3절):
// 대화는 서버에서 돌아 서버의 시작 권한 · 자동 허용 · 하는 일 · 자동 검토를 쓴다. 이 맥 값이 서버와 다르면 한 번 묻고(서버 값으로 맞추기 · 이 맥 값을 서버에 · 따로 두기),
// 맞춘 뒤에는 이 화면이 서버 값을 보이고 고치면 서버에 적힌다. 따로 두어도 「서버와 맞춤」 스위치로 언제든 맞춘다
import { AGENT_PREF_KINDS, type AgentPrefKind } from '@rw/core'
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { AGENT_NAME } from './AgentPick'
import { t, HERE } from './i18n'
import { SetRow, Switch } from './SetRow'

type Theirs = NonNullable<NonNullable<AgentSettings['place']>['theirs']>

/** 이 맥 값과 서버 값이 다른 칸의 이름 (자동 검토 · 에이전트 이름) */
export function differences(s: Pick<AgentSettings, 'per' | 'review'>, theirs: Theirs): string[] {
  const same = (k: AgentPrefKind) => JSON.stringify(s.per[k]) === JSON.stringify(theirs.per[k])
  return [...(s.review !== theirs.review ? [t('자동 검토', 'Automatic review')] : []), ...AGENT_PREF_KINDS.filter((k) => theirs.per[k] && !same(k)).map((k) => AGENT_NAME[k])]
}

/** 「이 맥 값을 서버에」: 서버가 이 맥 값으로 모두 바뀌게 칸마다 보낸다 (자동 허용이 없으면 null = 권한 이름의 기본값) */
export const pushBody = (s: AgentSettings): AgentSettingsBody => ({
  sync: 'on', review: s.review,
  per: Object.fromEntries(AGENT_PREF_KINDS.map((k) => [k, { trust: s.per[k].trust, role: s.per[k].role, auto: s.per[k].auto ?? null }])),
})

/** 머리줄 아래 한 줄 + (다르고 아직 묻지 않았으면) 묻는 줄. 서버로 정한 컴퓨터가 없으면 아무것도 없다 */
export function ServerSyncNote({ s, save }: { s: AgentSettings; save(p: AgentSettingsBody): void }) {
  const place = s.place
  if (!place) return null
  const diff = place.theirs ? differences(s, place.theirs) : []
  const ask = !place.error && s.sync === undefined && diff.length > 0
  return (<>
    <p className={place.error && s.sync === 'on' ? 'error-text' : 'set-desc'} data-ui="권한 서버">
      {place.error && s.sync === 'on' ? place.error
        : s.sync === 'on' ? t(`시작 권한 · 자동 허용 · 하는 일 · 자동 검토는 서버(${place.server})의 값입니다. 여기서 고치면 서버에 적힙니다.`, `Starting permission, Allow without asking, Role and Automatic review are the server's (${place.server}). Changes here are saved on the server.`)
        : t(`${HERE.ko}의 값입니다. 서버(${place.server})에서 도는 대화는 서버의 값을 씁니다.`, `These are the values of ${HERE.en}. Conversations running on the server (${place.server}) use the server's.`)}
    </p>
    {ask && <div className="set-rows ap-sync-ask" data-ui="서버와 맞추기 묻기">
      <div className="set-row">
        <div>
          <div className="set-name">{t('서버와 설정이 다릅니다', 'Differs from the server')}</div>
          <div className="set-desc">{t(`다른 것: ${diff.join(' · ')}. 대화는 서버에서 돌아 서버 값을 씁니다. 맞추기를 권합니다.`, `Different: ${diff.join(', ')}. Conversations run on the server and use its values. Matching is recommended.`)}</div>
        </div>
        <div className="ap-sync-acts">
          <button className="btn primary" onClick={() => save({ sync: 'on' })}>{t('서버 값으로 맞추기', 'Use the server\'s')}</button>
          <button className="btn" onClick={() => save(pushBody(s))}>{t(`${HERE.ko} 값을 서버에`, `Send ${HERE.en}'s`)}</button>
          <button className="btn" onClick={() => save({ sync: 'off' })}>{t('따로 두기', 'Keep separate')}</button>
        </div>
      </div>
    </div>}
  </>)
}

/** 목록 맨 아래 「서버와 맞춤」 스위치 (켬 · 끔은 스위치, 11/29 결정 안 A) */
export function ServerSyncRow({ s, save }: { s: AgentSettings; save(p: AgentSettingsBody): void }) {
  if (!s.place) return null
  const on = s.sync === 'on'
  return (
    <SetRow ui="서버와 맞춤" name={t('서버와 맞춤', 'Match the server')} desc={on ? t(`끄면 ${HERE.ko} 값은 ${HERE.ko}에서 도는 대화에만 먹습니다.`, `Off: these values apply only to conversations running on ${HERE.en}.`) : t('켜면 서버 값으로 맞춥니다(권함).', 'On: use the server\'s values (recommended).')}>
      <Switch on={on} label={t('서버와 맞춤', 'Match the server')} disabled={!!s.place.error} onChange={(v) => save({ sync: v ? 'on' : 'off' })} />
    </SetRow>
  )
}

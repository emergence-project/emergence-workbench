// 설정 › 에이전트 › 계정 › 다른 기기의 계정 (12/1 사용자 결정 「설정은 계정으로 로그인된 기기별 계정을 모아서 보고 다 같이 관리하는 중앙 통제실」, 시안 E8eUvtr1hE7hxxUf9vXzQz 4절):
// 이 앱을 쓰는 다른 컴퓨터마다 그곳에 로그인한 Claude · Codex 계정과 5시간 · 이번 주 한도. 기기가 서버에 1분마다 보내는 알림(devices.ts)에서 읽고, 서버가 없으면 개인 저장소의 마지막 값(한도 없음).
// 보기만: 계정 더하기 · 로그인 · 빼기는 그 기기에서 (로그인 브라우저가 그 기기에서 열린다). 기기를 통째로 로그아웃하는 것은 설정 › 기기 관리
import { useQuery } from '@tanstack/react-query'
import { devicesApi, type Device, type DeviceAccount } from './api'
import { AgentLogo } from './agentLogos'
import { LimitBar } from './ClaudeAccountsSettings'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'

const AGENT = { claude: 'claude-code', codex: 'codex' } as const
const isAgent = (a: DeviceAccount): a is DeviceAccount & { kind: 'claude' | 'codex' } => a.kind === 'claude' || a.kind === 'codex'

/** server = 위 절이 이미 서버의 계정을 보이면 그 기기를 뺀다 */
export function DeviceAccounts({ skipServer }: { skipServer: boolean }) {
  const q = useQuery({ queryKey: qk.devices, queryFn: devicesApi.get, refetchInterval: 60_000 })
  const others = (q.data?.devices ?? []).filter((d) => !d.this && !(skipServer && d.server) && d.accounts.some(isAgent))
  if (!others.length) return null
  return (<>
    <h3 className="set-h3">{t('다른 기기의 계정', 'Accounts on other devices')}</h3>
    <p className="set-desc">{t('기기마다 로그인한 Claude · Codex 계정과 한도입니다. 더하기 · 로그인 · 빼기는 그 기기에서 합니다.', 'Claude and Codex accounts signed in on each device, with their limits. Add, sign in or remove on that device.')}{' '}
      <a className="a" href={href({ page: 'settings', part: 'devices' })}>{t('기기 관리 ›', 'Devices ›')}</a></p>
    <div className="set-rows" data-ui="다른 기기의 계정">
      {others.map((d) => <DeviceRow key={d.name} d={d} />)}
    </div>
  </>)
}

function DeviceRow({ d }: { d: Device }) {
  return (
    <div className={`set-row dev-acct${d.online ? '' : ' off'}`} data-ui="기기 계정">
      <div>
        <div className="set-name">{d.label ?? d.name}{d.server && <span className="muted"> · {t('서버', 'Server')}</span>}</div>
        <div className="set-desc">{d.online ? t('켜짐', 'On') : t('꺼짐 · 마지막 값', 'Off · last known')}</div>
      </div>
      <div className="dev-acct-list">
        {d.accounts.filter(isAgent).map((a, i) => (
          <div key={i} className="dev-acct-one">
            <span className="ag-name"><AgentLogo agent={AGENT[a.kind]} />{a.name ?? t('그 컴퓨터', 'That computer')}{a.plan && <span className="muted"> · {a.plan}</span>}</span>
            {a.limits?.five || a.limits?.week
              ? <span className="acct-limits">{a.limits.five && <LimitBar name={t('5시간', '5 hours')} w={a.limits.five} />}{a.limits.week && <LimitBar name={t('이번 주', 'This week')} w={a.limits.week} />}</span>
              : <span className="muted">{t('한도: 아직 모름', 'Limits: not known yet')}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

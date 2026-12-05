// 설정 › 에이전트 › 권한과 자동화 범위의 「권한 단계」 · 「늘 묻는 것」 (12/1 사용자 결정 「권한 설정을 복잡하게 커스텀하지 말고 기존 에이전트 앱의 방식(Claude Code · Codex · Gemini CLI · Cursor)을 따라 단계 하나를 고르게」).
// 둘 다 읽기만이고 값이 없다. 표는 글로 박지 않고 판정이 쓰는 값(@rw/core trustSteps = presetAuto · 모드)에서, 늘 묻는 것은 한 곳의 자료(@rw/core AGENT_ALWAYS_ASK)에서 그린다.
// 판정과 같은지는 apps/server/src/agentTrustSteps.test.ts가 본다
import { AGENT_ALWAYS_ASK, alwaysAskGroups, trustSteps, type AgentTrust, type StepCell, type TrustSteps } from '@rw/core'
import { TRUST_NAME } from './ChatComposer'
import { lang, t } from './i18n'
import { href } from './router'
import { SetRow } from './parts/SetRow'
import { Tag } from './parts/Tag'
import { TextButton } from './parts/Button'

/** 표의 차례: 좁은 것에서 넓은 것으로 */
const ORDER: AgentTrust[] = ['read', 'ask', 'plan', 'edit', 'auto']

/** 한 단계의 「자동으로 하는 것」 · 「묻는 것」 글 */
export function stepTexts(trust: AgentTrust, s: TrustSteps = trustSteps(trust)): { auto: string[]; ask: string[] } {
  const auto: string[] = [], ask: string[] = []
  const put = (cell: StepCell, autoText: string, askText: string) => { if (cell === 'auto') auto.push(autoText); else if (cell === 'ask') ask.push(askText) }
  auto.push(s.anywhere ? t('파일 읽기(어디든, 비밀이 든 곳 빼고)', 'Reading files (anywhere except places with secrets)') : t('등록한 폴더 안 파일 읽기', 'Reading files in registered folders'))
  if (s.edit === 'plan') ask.push(t('계획 승인(그 뒤는 승인 때 고른 단계)', 'Plan approval (then the level picked when approving)'))
  put(s.readCmd, t('읽기 명령', 'Read commands'), t('읽기 명령', 'Read commands'))
  put(s.edit, s.anywhere ? t('작업 폴더 안 고치기', 'Changes inside the work folder') : t('범위 안 노트 고치기', 'Editing notes in scope'), t('고치기', 'Edits'))
  put(s.run, t('폴더 안 명령', 'Commands in the folder'), s.readCmd === 'auto' ? t('그 밖의 명령', 'Other commands') : t('명령', 'Commands'))
  put(s.web, t('웹', 'Web'), t('웹', 'Web'))
  if (s.edit === 'blocked') ask.push(t('고치기는 하지 않음', 'Never edits'))
  if (!ask.length) ask.push(t('아래 「늘 묻는 것」만', 'Only what always asks, below'))
  return { auto, ask }
}

export function PermSteps() {
  const sep = t(' · ', ', ')
  const never = AGENT_ALWAYS_ASK.filter((r) => r.kind === 'never')
  const name = (r: (typeof never)[number]) => (lang === 'en' ? r.en : r.ko)
  const app = never.find((r) => r.where === 'app')
  const box = never.find((r) => r.where === 'sandbox')
  return (<>
    <h3 className="set-h3">{t('권한 단계', 'Permission levels')}</h3>
    <p className="set-desc ag-steps-desc">{t('대화마다 권한 단계 하나를 고릅니다(Claude Code · Codex와 같은 방식). 대화 종류마다 처음 단계는 대화 기본 설정에서 고르고, 대화 안에서 바꾼 것은 그 대화에만 먹습니다. OS 격리 안에서 도는 대화(Claude 연구 · 지식 · 중앙)의 명령은 단계와 상관없이 묻지 않고 돕니다. 단계는 그 밖의 도구와 격리 밖 대화의 명령에 듣습니다.', 'Each conversation runs at one permission level, as in Claude Code and Codex. The starting level per conversation kind is set in Conversation defaults; a change inside a conversation applies to it only. Commands in conversations that run inside the OS sandbox (Claude research, knowledge and central) run without asking at any level; the level applies to other tools and to commands outside the sandbox.')}</p>
    <div className="ag-table-box" data-ui="권한 단계">
      <table className="ag-table ag-steps">
        <thead><tr><th>{t('단계', 'Level')}</th><th>{t('자동으로 하는 것', 'Runs without asking')}</th><th>{t('묻는 것', 'Asks')}</th></tr></thead>
        <tbody>
          {ORDER.map((v) => {
            const { auto, ask } = stepTexts(v)
            return (
              <tr key={v} data-ui="권한 단계 줄" data-ui-item={TRUST_NAME[v]}>
                <td><span className="ag-name"><span className="set-name">{TRUST_NAME[v]}</span>{v === 'plan' && <Tag>{t('Claude만', 'Claude only')}</Tag>}</span></td>
                <td data-label={t('자동으로 하는 것', 'Runs without asking')}>{auto.join(sep)}</td>
                <td data-label={t('묻는 것', 'Asks')}>{ask.join(sep)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
    <p className="set-desc ag-steps-note">
      {t('대화 안에서 「늘 허락」한 것은 그 대화의 「이 대화의 권한」에서 보고 뺍니다. ', 'What you allowed with "Always" inside a conversation is shown and removed in its "Permissions here". ')}
      <TextButton data-ui="시작 단계 링크" href={href({ page: 'settings', part: 'agents', sub: 'conversation' })}>{t('시작 단계는 대화 기본 설정 ›', 'Starting level in Conversation defaults ›')}</TextButton>
    </p>
    <h3 className="set-h3">{t('늘 묻는 것', 'Always asks')}</h3>
    <p className="set-desc ag-steps-desc">{t('가장 넓은 「자동」에서도 한 번씩 묻습니다. 바꿀 수 없습니다. 격리 안 대화의 명령은 묻지 않습니다(「웹 보기」가 꺼져 있으면 새 인터넷 주소는 묻습니다).', 'Asked once each time even at the widest level, Auto. Cannot be changed. Commands in sandboxed conversations do not ask (a new internet host asks when Web is off).')}</p>
    <div className="set-rows" data-ui="늘 묻는 것">
      {alwaysAskGroups(lang === 'en' ? 'en' : 'ko').map((g) => (
        <SetRow key={g.name} ui="늘 묻는 일" item={g.name} name={g.name} desc={g.ex}><span className="muted ag-always">{t('늘 물음', 'Always asks')}</span></SetRow>
      ))}
    </div>
    <p className="set-desc ag-steps-note" data-ui="허락해도 하지 않는 것">
      <b>{t('허락해도 하지 않는 것', 'Never, even when allowed')}</b>{t(' — 중앙 대화와 격리 안 대화의 명령: ', ' — Central conversation and commands in sandboxed conversations: ')}{never.filter((r) => r.where === 'central').map(name).join(sep)}.
      {app && <>{t(' 앱 고치기 대화: ', ' App conversations: ')}{name(app)}({lang === 'en' ? app.exEn : app.exKo}).</>}
      {box && <>{t(' 격리 안 대화(프로젝트 · 기록): ', ' Sandboxed conversations (project, record): ')}{name(box)}({lang === 'en' ? box.exEn : box.exKo}). {t('묻지 않고 막습니다.', 'Blocked without asking.')}</>}
    </p>
  </>)
}

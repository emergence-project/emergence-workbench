// 설정 › 에이전트 › 권한과 자동화 범위의 「대화의 권한」 · 「늘 묻는 것」.
// 둘 다 읽기만이고 값이 없다. 권한 단계 다섯의 표는 없앴다 (명세 138 PR 3: 대화에서 고르는 권한이 셋으로 줄었다). 권한의 이름과 설명은 입력란의 메뉴(ChatComposer.tsx)와 같은 글을 쓴다.
// 늘 묻는 것은 한 곳의 자료(@rw/core AGENT_ALWAYS_ASK)에서 그린다. 판정이 쓰는 값(@rw/core trustSteps)이 판정과 같은지는 apps/server/src/agentTrustSteps.test.ts가 본다
import { AGENT_ALWAYS_ASK, alwaysAskGroups } from '@rw/core'
import { TRUST_NAME } from './ChatComposer'
import { lang, t } from './i18n'
import { href } from './router'
import { SetRow } from './parts/SetRow'
import { TextButton } from './parts/Button'

export function PermSteps() {
  const sep = t(' · ', ', ')
  const never = AGENT_ALWAYS_ASK.filter((r) => r.kind === 'never')
  const name = (r: (typeof never)[number]) => (lang === 'en' ? r.en : r.ko)
  const app = never.find((r) => r.where === 'app')
  const box = never.find((r) => r.where === 'sandbox')
  return (<>
    <h3 className="set-h3">{t('대화의 권한', 'Permission of a conversation')}</h3>
    <p className="set-desc ag-steps-desc" data-ui="대화의 권한">{t(`대화마다 입력란에서 권한 하나를 고릅니다: 「${TRUST_NAME.auto}」 · 「${TRUST_NAME.plan}」 · 「${TRUST_NAME.read}」. 격리가 없는 대화에서는 「${TRUST_NAME.ask}」도 고릅니다. OS 격리 안에서 도는 대화의 명령은 권한과 상관없이 묻지 않고 돕니다. 권한은 그 밖의 도구와 격리가 없는 대화의 명령에 듣습니다.`, `Each conversation runs at one permission picked in its input box: ${TRUST_NAME.auto}, ${TRUST_NAME.plan} or ${TRUST_NAME.read}. A conversation that is not isolated also offers ${TRUST_NAME.ask}. Commands in conversations that run inside the OS sandbox run without asking at any permission; the permission applies to other tools and to commands outside the sandbox.`)}</p>
    <p className="set-desc ag-steps-note">
      {t('대화 안에서 「늘 허락」한 것은 그 대화의 「이 대화의 권한」에서 보고 뺍니다. ', 'What you allowed with "Always" inside a conversation is shown and removed in its "Permissions here". ')}
      <TextButton data-ui="시작 단계 링크" href={href({ page: 'settings', part: 'agents', sub: 'conversation' })}>{t('새 대화의 권한은 대화 기본 설정 ›', 'Permission of new conversations in Conversation defaults ›')}</TextButton>
    </p>
    <h3 className="set-h3">{t('늘 묻는 것', 'Always asks')}</h3>
    <p className="set-desc ag-steps-desc">{t(`가장 넓은 「${TRUST_NAME.auto}」에서도 한 번씩 묻습니다. 바꿀 수 없습니다. 격리 안 대화의 명령은 묻지 않습니다(「웹 보기」가 꺼져 있으면 새 인터넷 주소는 묻습니다).`, `Asked once each time even at the widest permission, ${TRUST_NAME.auto}. Cannot be changed. Commands in sandboxed conversations do not ask (a new internet host asks when Web is off).`)}</p>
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

/**
 * 끊긴 차례의 안내 말풍선 (앱 고치기 대화, 12/27 사용자 결정 「회색 점선 + 색 아이콘」): 답 없이 멈추거나 끊긴 차례의 끊기기 전 과정과 안내를 말풍선 하나에,
 * 그 차례에 고친 파일은 답과 같이 그 아래 「ㄴ 변경사항 n」으로. 어느 줄을 묶는지는 WorkLog.tsx의 chatLog
 */
import { CutCommand } from './AgentChatItems'
import { TurnThread } from './AgentTurnEdits'
import type { Chat } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { cx } from './parts/cx'
import { ProcSteps, type Block, type LogEntry } from './WorkLog'

export function StoppedView({ chat, b, steps, onChanges }: { chat: Pick<Chat, 'id' | 'rid'>; b: Extract<Block, { kind: 'stopped' }>; steps: LogEntry[]; onChanges?(): void }) {
  return (
    <li className="ac-answer" data-ui="끊긴 차례">
      <div className="ac-bubble ac-stopped">
        {b.proc && <ProcSteps {...b.proc} steps={steps} />}
        {b.notices.map((it, i) => it.kind === 'interrupted'
          ? <div key={i} className="ac-note muted" data-ui="끊긴 명령" title={new Date(it.at).toLocaleString()}><CutCommand it={it} /></div>
          // 빨강은 프로세스가 비정상으로 끝난 오류(crash)만. 멈춤 · 재시작 · 시간 한도는 알아 둘 것(노랑)
          : <div key={i} className="ac-note ac-stopped-why" data-ui="대화 오류" title={new Date(it.at).toLocaleString()}>
            <span className={cx('ac-stopped-ico', it.crash && 'crash')} role="img" aria-label={it.crash ? t('오류', 'Error') : t('안내', 'Notice')}>{it.crash ? Icon.alert : Icon.info}</span>
            <span>{it.text}</span>
          </div>)}
      </div>
      <TurnThread chat={chat} work={b} onChanges={onChanges} />
    </li>
  )
}

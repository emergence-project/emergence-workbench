import { useVoiceArea } from '../VoiceInput'
import { useEffect, useRef, type ReactNode } from 'react'
import { t } from '../i18n'
import { Icon } from '../icons'
import { IconButton } from './Button'
import { ListArea } from './ListArea'
import { Tag } from './Tag'

/**
 * 주고받은 기록의 글 하나와 아래 입력란 (10/14): 피드백 화면과 고침 검토의 바뀐 곳에서 묻기가 함께 쓴다.
 * 글은 머리(이름 · 태그 · 시각) 아래 본문. 에이전트 대화와 같은 부품 (11/30 사용자 결정 「피드백 대화를 에이전트 대화와 같은 부품으로」 안 A):
 * 내 글(me)은 오른쪽 말풍선 .ac-me, 상대 글은 상자 없는 글 .ac-text. .fbp-say는 머리 줄 배치만 정한다 (styles/feedback.css).
 */
export function SayCard({ me, name, tag, afterTag, when, end, ui, children }: {
  me: boolean; name: ReactNode; tag?: ReactNode; afterTag?: ReactNode; when?: ReactNode; end?: ReactNode; ui: string; children?: ReactNode
}) {
  return (
    <li className={`fbp-say ${me ? 'ac-me me' : 'ac-text'}`} data-ui={ui}>
      <div className="fbp-say-head">
        <b>{name}</b>
        {tag && <Tag>{tag}</Tag>}
        {afterTag}
        <span className="sp" />
        {when && <span className="muted fbp-say-when">{when}</span>}
        {end}
      </div>
      {children}
    </li>
  )
}

/**
 * 댓글 입력란 (12/26 사용자 「비슷한 유형들은 찾아서 다 통일된 댓글 입력 창 디자인」): 남이 쓴 것에 답 · 의견을 적는 자리는 모두 이 부품이다.
 * 한 줄에서 시작해 쓰는 만큼 늘어나고(화면 높이의 절반까지), 오른쪽 끝 둥근 ↑로 보낸다(⌘↵). 「보내기」 글 버튼은 두지 않는다.
 * onCancel을 주면 ↑ 왼쪽에 ×를 두고 Esc로도 닫는다(눌러서 연 자리만). lead(피드백의 의견 종류)는 상자 위, chips(찍은 위치 · 고른 글)는 글 칸 위.
 * start(의견 종류 · 「승인」 · 「모으기」)가 있으면 상자 안 아래에 한 줄을 더 두고 ↑도 그 줄 끝에 둔다.
 * send 없이 children(고침 검토의 질문 · 반려 · 승인처럼 고르는 버튼 여럿)을 주면 버튼은 상자 아래 줄에 (10/28 "버튼을 밖으로 빼고"). 둘 다 없으면 글 칸만(여럿을 한꺼번에 보내는 곳).
 * waiting이 있으면(상대 차례) 입력란 대신 그 한 줄만
 */
export function ComposeBox({ value, onChange, placeholder, error, waiting, lead, start, chips, focus, send, onCancel, children, ui = '코멘트 입력란', fieldUi, maxLength, disabled }: {
  value: string; onChange(v: string): void; placeholder: string; error?: string | null; waiting?: string; lead?: ReactNode; start?: ReactNode; focus?: boolean
  /** 글 칸 위 붙인 것 칩 (그림 + 대화의 찍은 위치, 에이전트 입력란과 같은 자리) */
  chips?: ReactNode
  /** icon: 보내지 않고 붙이기만 하는 단추면 ↑ 대신 그 기호 (고른 글의 「첨부」) */
  send?: { onSend(): void; disabled: boolean; tip?: string; ui?: string; icon?: ReactNode }; onCancel?(): void; children?: ReactNode
  /** 상자와 글 칸의 부위 이름 (data-ui) */
  ui?: string; fieldUi?: string; maxLength?: number; disabled?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const voice = useVoiceArea(ref, onChange, { keep: fieldUi ?? ui, markdown: true, disabled: !!disabled || !!waiting })
  // focus: 처음 그릴 때 글 칸에 커서를 둔다 (피드백 「의견 남기기」로 연 입력란). 적어 둔 글이 있으면 그 끝에 (12/28)
  useEffect(() => {
    const el = ref.current
    if (!focus || !el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [focus])
  if (waiting) return <div className="ac-composer ac-composer-sm fbp-compose" data-ui={ui}><span className="muted">{waiting}</span></div>
  // 버튼으로 옮겨 간 뒤의 ⌘↵는 버튼이 받는다. 글 칸의 키는 바깥 카드(접기 · 목록 단축키)로 올리지 않는다
  const end = <>
    {onCancel && <IconButton sm muted className="tip-end" data-ui="입력란 닫기" data-tip={t('취소 (Esc)', 'Cancel (Esc)')} aria-label={t('취소', 'Cancel')} onClick={onCancel}>{Icon.x}</IconButton>}
    {voice.mic}
    {send && <button type="button" className="ac-send tip-end" data-ui={send.ui} disabled={send.disabled} data-tip={send.tip ?? t('보내기 (⌘↵)', 'Send (⌘↵)')} aria-label={send.tip?.replace(/ \(.*\)$/, '') ?? t('보내기', 'Send')} onClick={send.onSend}>{send.icon ?? Icon.up}</button>}
  </>
  return (
    <div className="fbp-compose-wrap">
      {lead}
      <div className="ac-composer ac-composer-sm fbp-compose" data-ui={ui}>
        {chips}
        {voice.panel}
        <div className="fbp-compose-line" style={voice.active ? {display:"none"} : undefined}>
          <div className="ac-input">
            <ListArea localOnly={voice.active} ref={ref} grow rows={1} data-ui={fieldUi} value={value} placeholder={placeholder} aria-label={placeholder} maxLength={maxLength} disabled={disabled} onText={text => { voice.clear(); onChange(text) }}
              onSend={send ? () => { if (!send.disabled) send.onSend() } : undefined}
              onKeyDown={onCancel && ((e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); onCancel() } })} />
          </div>
          {!start && end}
        </div>
        {start && !voice.active && <div className="fbp-compose-row" data-ui="승인·반려">{start}<span className="sp" />{end}</div>}
        {voice.result}
      </div>
      {!voice.active && (children || error) && (
        <div className="fbp-compose-row" data-ui="승인·반려">
          {error && <span className="error-text">{error}</span>}
          <span className="sp" />
          {children}
        </div>
      )}
    </div>
  )
}

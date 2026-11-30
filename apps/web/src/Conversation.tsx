import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { onListKey } from './listInput'
import { SendArea } from './SendArea'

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
        {tag && <span className="tag">{tag}</span>}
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
 * 입력란: 에이전트 대화의 작은 입력란과 같은 상자 .ac-composer.ac-composer-sm (11/30 사용자 결정 안 A). lead(피드백의 의견 종류)는 상자 위.
 * send가 있으면 상자 안 오른쪽 아래에 둥근 ↑ 보내기 .ac-send(⌘↵)를 두고 「보내기」 글 버튼은 따로 두지 않는다. start(크게 본 창의 「승인」)는 그 줄 왼쪽.
 * send 없이 children(고침 검토의 질문 · 반려 · 승인처럼 고르는 버튼 여럿)을 주면 버튼은 상자 아래 줄에 (10/28 "버튼을 밖으로 빼고").
 * 글 칸은 글에 맞춰 화면 높이의 절반까지 늘어난다. waiting이 있으면(상대 차례) 입력란 대신 그 한 줄만
 */
export function ComposeBox({ value, onChange, placeholder, error, waiting, lead, start, focus, send, children }: {
  value: string; onChange(v: string): void; placeholder: string; error?: string | null; waiting?: string; lead?: ReactNode; start?: ReactNode; focus?: boolean
  send?: { onSend(): void; disabled: boolean; tip?: string }; children?: ReactNode
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  // focus: 처음 그릴 때 글 칸에 커서를 둔다 (피드백 「의견 남기기」로 연 입력란)
  useEffect(() => { if (focus) ref.current?.focus() }, [focus])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  if (waiting) return <div className="ac-composer ac-composer-sm fbp-compose" data-ui="코멘트 입력란"><span className="muted">{waiting}</span></div>
  const field = { ref, rows: 2, value, placeholder, 'aria-label': placeholder, onChange: (ev: { target: { value: string } }) => onChange(ev.target.value) }
  return (
    <div className="fbp-compose-wrap">
      {lead}
      <div className="ac-composer ac-composer-sm fbp-compose" data-ui="코멘트 입력란">
        <div className="ac-input">
          {send
            ? <SendArea {...field} onKeyDown={(ev) => onListKey(ev, onChange)} onSend={() => { if (!send.disabled) send.onSend() }} />
            : <textarea {...field} onKeyDown={(ev) => onListKey(ev, onChange)} />}
        </div>
        {send && (
          <div className="fbp-compose-row" data-ui="승인·반려">
            {start}
            {error && <span className="error-text">{error}</span>}
            <span className="sp" />
            <button type="button" className="ac-send" disabled={send.disabled} data-tip={send.tip ?? t('보내기 (⌘↵)', 'Send (⌘↵)')} aria-label={t('보내기', 'Send')} onClick={send.onSend}>{Icon.up}</button>
          </div>
        )}
      </div>
      {!send && (
        <div className="fbp-compose-row" data-ui="승인·반려">
          {start}
          {error && <span className="error-text">{error}</span>}
          <span className="sp" />
          {children}
        </div>
      )}
    </div>
  )
}

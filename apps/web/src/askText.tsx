import { useEffect, useRef, useState } from 'react'
import { useCmdEnter } from './cmdEnter'
import { Dialog } from './parts/Dialog'
import { t } from './i18n'
import { Button } from './parts/Button'

/**
 * 이름·제목·짧은 글 하나를 받는 앱 모양의 작은 창. 브라우저 기본 입력창(prompt) 대신 쓴다
 * (.agents/reference/design-system.md 4절: 같은 일은 같은 모양). 취소하면 null, 아니면 적은 글(앞뒤 공백 그대로).
 */
export type AskText = {
  title: string
  /** 칸 위의 짧은 이름 (예: "제목") */
  label?: string
  initial?: string
  placeholder?: string
  /** 칸 아래 한 줄 설명 */
  hint?: string
  /** 확인 버튼 말 (기본 "확인") */
  ok?: string
  /** 여러 줄 */
  multiline?: boolean
  /** 적은 글을 보고 칸 아래에 덧붙일 알림 (예: 같은 이름이 이미 있음). 막지는 않는다 */
  note?: (value: string) => string | undefined
}

/** 예·아니오 확인 (지우기·버리기). 브라우저 confirm 대신: 에이전트가 화면 창으로 다룰 수 있게 */
export type AskConfirm = {
  title: string
  /** 무엇이 남는지 한두 문장 (.agents/reference/design-system.md 4절) */
  hint?: string
  /** 확인 버튼 말 (예: "지우기") */
  ok: string
}

type Pending = (AskText & { confirm?: false; resolve(v: string | null): void })
  | (AskConfirm & { confirm: true; resolve(v: string | null): void })
let show: ((p: Pending) => void) | null = null

export function askText(opts: AskText): Promise<string | null> {
  return new Promise((resolve) => {
    if (!show) return resolve(window.prompt(opts.title, opts.initial ?? ''))
    show({ ...opts, resolve })
  })
}

export function askConfirm(opts: AskConfirm): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) return resolve(window.confirm([opts.title, opts.hint].filter(Boolean).join(' ')))
    show({ ...opts, confirm: true, resolve: (v) => resolve(v !== null) })
  })
}

/** App에 한 번 둔다 */
export function AskTextHost() {
  const [p, setP] = useState<Pending | null>(null)
  useEffect(() => { show = setP; return () => { show = null } }, [])
  if (!p) return null
  const done = (v: string | null) => { setP(null); p.resolve(v) }
  if (p.confirm) return <ConfirmDialog key={p.title} p={p} done={done} />
  return <AskTextDialog key={p.title + (p.initial ?? '')} p={p} done={done} />
}

function ConfirmDialog({ p, done }: { p: AskConfirm; done(v: string | null): void }) {
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => ok.current?.focus(), [])
  return (
    <Dialog ui="확인" title={p.title} onClose={() => done(null)} footer={<>
      <Button onClick={() => done(null)}>{t('취소', 'Cancel')}</Button>
      <Button ref={ok} primary onClick={() => done('')}>{p.ok}</Button>
    </>}>
      {p.hint && <p className="muted ask-hint">{p.hint}</p>}
    </Dialog>
  )
}

function AskTextDialog({ p, done }: { p: AskText; done(v: string | null): void }) {
  const [value, setValue] = useState(p.initial ?? '')
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  useEffect(() => { input.current?.focus(); input.current?.select() }, [])
  // 여러 줄은 ⌘↵로 끝낸다 (한글을 친 직후면 조합이 끝난 뒤에), 한 줄은 ↵
  const sendKey = useCmdEnter(() => done(value))
  const onKey = (e: React.KeyboardEvent) => {
    if (p.multiline) sendKey.onKeyDown(e)
    else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); done(value) }
  }
  return (
    <Dialog ui="입력" title={p.title} onClose={() => done(null)} footer={<>
      <Button onClick={() => done(null)}>{t('취소', 'Cancel')}</Button>
      <Button primary onClick={() => done(value)}>{p.ok ?? t('확인', 'OK')}</Button>
    </>}>
      <label className="field">{p.label && <span>{p.label}</span>}
        {p.multiline
          ? <textarea ref={input} rows={3} value={value} placeholder={p.placeholder} onChange={(e) => setValue(e.target.value)} onKeyDown={onKey} onCompositionEnd={sendKey.onCompositionEnd} />
          : <input ref={input} value={value} placeholder={p.placeholder} onChange={(e) => setValue(e.target.value)} onKeyDown={onKey} />}
      </label>
      {p.hint && <p className="muted ask-hint">{p.hint}</p>}
      {p.note?.(value) && <p className="muted ask-hint" role="status">{p.note(value)}</p>}
    </Dialog>
  )
}

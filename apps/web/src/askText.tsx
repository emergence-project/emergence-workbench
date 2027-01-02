import { useEffect, useRef, useState } from 'react'
import { Dialog } from './parts/Dialog'
import { t } from './i18n'
import { Button } from './parts/Button'
import { afterSpot } from './phoneBack'

/**
 * 이름·제목·짧은 글 하나를 받는 앱 모양의 작은 창. 브라우저 기본 입력창(prompt) 대신 쓴다
 * (.agents/design/design-system.md 4절: 같은 일은 같은 모양). 취소하면 null, 아니면 적은 글(앞뒤 공백 그대로).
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
  /** 비워도 되는 글(이유 · 메모). 없으면 빈칸일 때 확인 버튼을 끈다 */
  optional?: boolean
  /** 적은 글을 보고 칸 아래에 덧붙일 알림 (예: 같은 이름이 이미 있음). 막지는 않는다 */
  note?: (value: string) => string | undefined
}

/** 예·아니오 확인 (지우기·버리기). 브라우저 confirm 대신: 에이전트가 화면 창으로 다룰 수 있게 */
export type AskConfirm = {
  title: string
  /** 무엇이 남는지 한두 문장 (.agents/design/design-system.md 4절) */
  hint?: string
  /** hint 앞의 굵은 첫 문장: 무엇을 하는지 (예: 「대화 기록만 지웁니다.」, 12/16 사용자 결정) */
  lead?: string
  /** 무엇에 하는지 보이는 목록 (여러 개를 지울 때 그 이름들). 길면 창 안에서 굴린다 */
  /** 하지 않기 단추의 이름. 이미 끝난 일을 알릴 때는 「닫기」 (기본 「취소」) */
  no?: string
  items?: { label: string; meta?: string }[]
  /** 확인 버튼 말 (예: "지우기") */
  ok: string
  /** 되돌릴 수 없는 일: 확인 버튼을 빨간 테두리로 하고, 처음 누를 곳을 취소에 둔다 (Enter로 바로 지우지 않게) */
  danger?: boolean
}

/**
 * 화면이 바뀌면 창을 닫는다 (뒤로 · 폰의 밀어서 뒤로): 앱 틀에 있는 창은 화면과 함께 없어지지 않아 다음 화면을 덮은 채 남는다.
 * 연 뒤에 주소가 달라졌을 때만 닫는다: 주소를 막 바꾸고 연 창은 늦게 오는 hashchange에 닫히지 않게
 */
export function closeOnNavigate(hash: () => string, close: () => void, win: EventTarget): () => void {
  const at = hash()
  const on = () => { if (hash() !== at) close() }
  win.addEventListener('hashchange', on)
  return () => win.removeEventListener('hashchange', on)
}
export function useCloseOnNavigate(open: boolean, close: () => void) {
  const last = useRef(close)
  useEffect(() => { last.current = close })
  useEffect(() => open ? closeOnNavigate(() => location.hash, () => last.current(), window) : undefined, [open])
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
    if (!show) return resolve(window.confirm([opts.title, opts.lead, opts.hint].filter(Boolean).join(' ')))
    show({ ...opts, confirm: true, resolve: (v) => resolve(v !== null) })
  })
}

/** App에 한 번 둔다 */
export function AskTextHost() {
  const [p, setP] = useState<Pending | null>(null)
  useEffect(() => { show = setP; return () => { show = null } }, [])
  const done = (v: string | null) => { setP(null); if (p) afterSpot(() => p.resolve(v)) }
  useCloseOnNavigate(!!p, () => done(null))
  if (!p) return null
  if (p.confirm) return <ConfirmDialog key={p.title} p={p} done={done} />
  return <AskTextDialog key={p.title + (p.initial ?? '')} p={p} done={done} />
}

function ConfirmDialog({ p, done }: { p: AskConfirm; done(v: string | null): void }) {
  const ok = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => (p.danger ? cancel : ok).current?.focus(), [p.danger])
  return (
    <Dialog ui="확인" title={p.title} onClose={() => done(null)} footer={<>
      <Button ref={cancel} onClick={() => done(null)}>{p.no ?? t('취소', 'Cancel')}</Button>
      <Button ref={ok} primary={!p.danger} danger={p.danger} onClick={() => done('')}>{p.ok}</Button>
    </>}>
      {p.items && p.items.length > 0 && <ul className="ask-items" data-ui="확인 목록">{p.items.map((it, i) => <li key={i}><span className="ask-item-label">{it.label}</span>{it.meta && <span className="ask-item-meta">{it.meta}</span>}</li>)}</ul>}
      {(p.lead || p.hint) && <p className="muted ask-hint">{p.lead && <b className="ask-lead">{p.lead}</b>}{p.lead && p.hint ? ' ' : ''}{p.hint}</p>}
    </Dialog>
  )
}

export function AskTextDialog({ p, done }: { p: AskText; done(v: string | null): void }) {
  const [value, setValue] = useState(p.initial ?? '')
  const input = useRef<HTMLInputElement>(null)
  const empty = !p.optional && !value.trim()
  useEffect(() => { input.current?.focus(); input.current?.select() }, [])
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (!empty) done(value) }
  }
  return (
    <Dialog ui="입력" title={p.title} onClose={() => done(null)} footer={<>
      <Button onClick={() => done(null)}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={empty} onClick={() => done(value)}>{p.ok ?? t('확인', 'OK')}</Button>
    </>}>
      <label className="field">{p.label && <span>{p.label}</span>}
        <input ref={input} value={value} placeholder={p.placeholder} onChange={(e) => setValue(e.target.value)} onKeyDown={onKey} />
      </label>
      {p.hint && <p className="muted ask-hint">{p.hint}</p>}
      {p.note?.(value) && <p className="muted ask-hint" role="status">{p.note(value)}</p>}
    </Dialog>
  )
}

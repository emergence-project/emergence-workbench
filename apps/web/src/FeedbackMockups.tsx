import { useLayoutEffect, useRef, useState } from 'react'
import { ComposeBox } from './parts/Conversation'
import { api, type FeedbackItem } from './api'
import { feedbackWhen, whenOf } from './feedbackFormat'
import { REPLY } from './feedbackTags'
import { feedbackConversation } from './feedbackThread'
import { eulReul, josa, t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { Tag } from './parts/Tag'
import { Button, TextButton } from './parts/Button'
import { MarkChips, type MarkKit } from './MarkChips'
import { marksSuffix } from './pictureMarks'

/**
 * 피드백 처리 · 답에 붙은 시안 (11/19 "고르지 않은 결정은 피드백에서 시안을 제대로 볼 수 없어서"):
 * 에이전트가 feedback_answer의 mockups로 붙이면 서버가 feedback/pictures/로 옮겨 적는다(feedbackMockups.ts).
 * 작은 그림을 누르면 전후 그림과 같은 창(FeedbackViewer.tsx)에 크게 띄워 ← →로 넘기고, html은 작은 그림 아래 링크로 새 창에서 연다.
 * 답할 수 있으면 크게 본 채로 「이 시안으로 진행」 · 「논의」.
 */
export interface FeedbackMockup { stem: string; name: string; pic?: string; html?: string }

export const mockupUrl = (p: string) => `/api/feedback/picture?path=${encodeURIComponent(p)}`

/** 경로를 시안 하나씩으로 묶는다: 같은 이름의 그림과 html은 한 시안. 이름 앞 "날짜-시각-mockup-"은 보이지 않는다 */
export function groupMockups(paths: string[]): FeedbackMockup[] {
  const out: FeedbackMockup[] = []
  for (const p of paths) {
    const stem = p.replace(/\.[^./]+$/, '')
    let m = out.find((x) => x.stem === stem)
    if (!m) {
      m = { stem, name: (stem.split('/').pop() ?? stem).replace(/^\d{4}-\d{2}-\d{2}-\d{4}-mockup-/, '') }
      out.push(m)
    }
    if (/\.html$/i.test(p)) m.html ??= p
    else if (/\.(?:png|jpe?g|webp|gif)$/i.test(p)) m.pic ??= p
  }
  return out.filter((m) => m.pic || m.html)
}

/** 시안을 붙인 시각 (파일 이름 앞의 날짜-시각). 손으로 적은 이름에는 없다 */
function stampOf(m: FeedbackMockup): string | undefined {
  const s = /(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})-mockup-/.exec(m.stem)
  return s ? `${s[1]}T${s[2]}:${s[3]}` : undefined
}

/** 시안 목록에 보일 것: 제목 · 파일 이름 · 붙인 시각. 같은 이름을 다시 붙였으면 가장 새것만 빼고 앞 판(old)이다 */
export function mockupPicks(ms: FeedbackMockup[], titles: Record<string, string> = {}) {
  return ms.map((m, k) => {
    const mine = stampOf(m) ?? ''
    const old = ms.some((x, j) => x !== m && x.name === m.name && ((stampOf(x) ?? '') > mine || ((stampOf(x) ?? '') === mine && j > k)))
    return { title: (m.html && titles[m.html]) || m.name, file: m.name, ...(mine && { at: whenOf(mine) }), ...(old && { old: true as const }) }
  })
}

/** 시안의 작은 그림들:누르면 onOpen(그림 있는 시안 중 몇째)으로 크게 본 창을 연다(FeedbackViewer.tsx). html은 아래 링크로 새 창에 */
export function MockupThumbs({ ms, onOpen }: { ms: FeedbackMockup[]; onOpen(k: number): void }) {
  if (!ms.length) return null
  const shown = ms.filter((m) => m.pic)
  return (
    <div className="ac-mockups fbp-mockups" data-ui="피드백 시안">
      {ms.map((m) => (
        <figure key={m.stem} className="ac-mockup" data-ui="시안" data-ui-item={m.name}>
          {m.pic && <button type="button" className="ac-mockup-pic" aria-label={t(`시안 ${m.name} 크게 보기`, `View mockup ${m.name} large`)} onClick={() => onOpen(shown.indexOf(m))}><img src={mockupUrl(m.pic)} alt={m.name} loading="lazy" /></button>}
          <figcaption>
            <span className="mono ac-mockup-name">{m.name}</span>
            {m.html && <TextButton data-ui="시안 새 창" href={mockupUrl(m.html)} target="_blank" rel="noopener noreferrer">{t('html 새 창에서 열기 ↗', 'Open html in new window ↗')}</TextButton>}
          </figcaption>
        </figure>
      ))}
    </div>
  )
}

/** 크게 본 창 옆 대화의 글 수 (원문 포함): 접은 띠에 적는다 */
export const threadCount = (e: FeedbackItem) => 1 + feedbackConversation(e).filter((s) => s.kind !== '대기').length

/**
 * 크게 본 시안 오른쪽 칸 위의 주고받은 대화 (11/23 피드백 "논의를 눌렀을 때 대화 이력이 보이지 않아"):
 * 크게 보기가 화면을 덮어 아래 대화를 볼 수 없으니, 원문과 주고받은 글을 시각순으로 짧게 보인다.
 * 사용자 말(원문 포함)은 오른쪽 말풍선 .ac-me (11/30 사용자 결정 안 A).
 * 관리자 글은 하나하나 왼쪽 말풍선 (11/30 피드백 「말풍선이 없어서 뭐가 다음에 보낸 대화인지 알아보기 어렵다」):
 * 에이전트 대화의 「중앙이 전함」과 같은 부품(.ac-relayed 안 머리 줄 + .ac-me.relayed)이고 새 모양은 없다. 글은 MemoText라 주소가 링크가 된다.
 * 열 때 · 그림을 넘길 때 · 접었다 펼 때 마지막 글에서 시작한다 (12/23 피드백). 마지막 글이 칸보다 길면 그 글의 첫 줄부터 보인다
 */
export function MockupThread({ e }: { e: FeedbackItem }) {
  const steps = feedbackConversation(e).filter((s) => s.kind !== '대기')
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current, last = el?.querySelector('ol > li:last-child')
    if (el && last) el.scrollTop += last.getBoundingClientRect().top - el.getBoundingClientRect().top
  }, [])
  return (
    <div ref={box} className="fbp-mockup-thread" data-ui="시안 옆 대화">
      <div className="muted fbp-mockup-thread-cap">{t('주고받은 대화', 'Conversation')}</div>
      <ol>
        <li className="ac-me"><div className="fbp-mockup-thread-head"><b>{t('원문', 'Original')}</b><span className="muted">{feedbackWhen(e.date, e.time)}</span></div><MemoText text={e.text} /></li>
        {steps.map((s, i) => {
          const me = s.who === '나'
          const head = (
            <div className="fbp-mockup-thread-head">
              <b>{me ? t('사용자', 'User') : t('관리자', 'Maintainer')}</b>
              <Tag>{me ? (REPLY[s.kind] ?? s.kind) : s.kind === '답' ? t('답', 'Reply') : s.kind === '다시 처리' ? t('다시 처리', 'Reworked') : t('처리', 'Handled')}</Tag>
              <span className="muted">{'at' in s && s.at && whenOf(s.at)}</span>
            </div>
          )
          const note = 'note' in s && s.note ? <MemoText text={s.note} /> : null
          return me
            ? <li key={i} className="ac-me">{head}{note}</li>
            : <li key={i} className="ac-relayed">{head}{note && <div className="ac-me relayed">{note}</div>}</li>
        })}
      </ol>
    </div>
  )
}

/** 시안을 보며 누른 진행에 적는 말 */
export const goWith = (name: string): string => t(`시안 ${name}${josa(name, '로')} 진행`, `Go ahead with mockup ${name}`)

/**
 * 크게 본 시안 옆 대화 아래 (12/18 그림 + 대화 시안 2): 글칸은 늘 열려 있고 ↑로 보내면 「논의」, 아래 「이 시안으로 진행」은 바로 보낸다.
 * 보낸 글 앞에 시안 이름, 끝에 그림에 모은 댓글(marks)이 붙는다
 */
export function Decide({ e, name, marks }: { e: FeedbackItem; name: string; marks?: MarkKit }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<'진행' | '논의' | null>(null)
  const marked = !!marks?.marks.length
  const send = (v: '진행' | '논의') => {
    if (v === '논의' && !text.trim() && !marked) return
    setBusy(true)
    const said = v === '진행' ? goWith(name) : `${t('시안', 'Mockup')} ${name}: ${text.trim()}`
    api.reviewFeedback(e.key, v, `${said}${v === '진행' && text.trim() ? ` — ${text.trim()}` : ''}${marksSuffix(marks?.marks ?? [])}`)
      .then(() => { setSent(v); setError(null); marks?.clear() }, (err: Error) => setError(err.message)).finally(() => setBusy(false))
  }
  if (sent) return <div className="fbp-mockup-decide muted" role="status">{t(`시안 ${name}에 「${REPLY[sent]}」${eulReul(REPLY[sent] ?? '')} 보냈습니다`, `Sent "${REPLY[sent]}" on mockup ${name}`)}</div>
  return (
    <div className="fbp-mockup-decide" data-ui="시안 결정">
      <ComposeBox value={text} onChange={setText} placeholder={t('이 시안에서 이야기할 것', 'What to talk over in this mockup')} error={error} chips={<MarkChips kit={marks} />}
        send={{ onSend: () => send('논의'), disabled: busy || (!text.trim() && !marked), tip: t('논의 보내기 (⌘↵)', 'Send discussion (⌘↵)'), ui: '시안 논의' }} />
      <Button type="button" primary data-ui="시안으로 진행" disabled={busy} title={t('이 시안대로 만들게 합니다', 'Have it built as this mockup shows')} onClick={() => send('진행')}>{t('이 시안으로 진행', 'Go ahead with this mockup')}</Button>
    </div>
  )
}

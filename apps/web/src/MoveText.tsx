import { useLayoutEffect, useRef, useState } from 'react'
import { studyApi, type DocMovePlan } from './api'
import { useConceptRender } from './conceptRender'
import { paintHistory } from './historyPaint'
import { plural, t } from './i18n'
import { renderNote } from './noteRender'
import type { RenderOptions } from './ObsidianMarkdown'
import { Button } from './parts/Button'

/**
 * 사본을 반영하는 창의 오른쪽 칸 (명세 175 PR 2): 개념노트의 글이 어떻게 바뀌는지.
 * 버전 기록과 같은 칠하기(historyPaint.ts)로 지운 글은 줄을 긋고 더한 글은 바탕을 칠하며, 그대로인 문단은 접는다.
 */

const MARK = '.nh-ins, .nh-del'
/** 칠한 글에서 그대로인 문단을 접는다. 접은 자리에는 몇 문단인지 적는다. 바뀐 문단의 수를 준다 */
export function foldSame(root: Element): number {
  let same: Element[] = [], changed = 0
  const close = () => {
    const [first] = same
    if (first) {
      const line = document.createElement('p')
      line.className = 'muted mv-same'
      line.textContent = t(`… 그대로인 글 ${same.length}문단`, `… ${plural(same.length, 'unchanged block')}`)
      first.before(line)
      same.forEach((el) => el.remove())
    }
    same = []
  }
  for (const el of [...root.children]) {
    if (el.matches(MARK) || el.querySelector(MARK)) { close(); changed++ } else same.push(el)
  }
  close()
  return changed
}

/** 창 안에서는 PDF 그림을 그리지 않는다: 파일 이름으로 견준다 */
const html = (md: string, options: RenderOptions) => renderNote(md, options).replace(/<canvas\b[^>]*aria-label="([^"]*)"[^>]*><\/canvas>/g, '<span class="md-fig-missing">$1</span>')

function ChangedText({ title, before, after }: { title: string; before: string; after: string }) {
  const options = useConceptRender()
  const was = useRef<HTMLDivElement>(null), now = useRef<HTMLDivElement>(null)
  const [n, setN] = useState(0)
  const a = html(before, options), b = html(after, options)
  useLayoutEffect(() => {
    if (!was.current || !now.current) return
    now.current.innerHTML = b
    let painted = false
    // 칠하다 실패해도 창을 비우지 않는다: 칠하지 않은 글을 그대로 보인다
    try { painted = paintHistory(was.current, now.current, 'nh-ins me', 'nh-del') } catch (e) { console.warn('바뀌는 글 칠하기', e); now.current.innerHTML = b }
    setN(painted ? foldSame(now.current) : 0)
  }, [a, b])
  if (before.trim() === after.trim()) return <p className="muted mv-wait">{t('바뀌는 글이 없습니다', 'The text stays the same')}</p>
  return (
    <section className="mv-sec">
      <div className="mv-h">{title}{n > 0 && <span className="muted">{t(`${n}곳`, plural(n, 'place'))}</span>}</div>
      <div ref={was} className="ob-md" hidden dangerouslySetInnerHTML={{ __html: a }} />
      {/* 창을 둔 채 다른 노트로 가지 않게 링크는 누르지 못한다 */}
      <div ref={now} className="ob-md mv-text" data-ui="바뀌는 글" onClickCapture={(e) => { e.preventDefault(); e.stopPropagation() }} />
    </section>
  )
}

/** 반영하면 바뀌는 글. 사본을 만든 뒤 개념노트가 바뀌었으면 그 글과, 봤다고 적는 단추 */
export function MoveText({ doc, plan, onSeen, onError }: { doc: string; plan: DocMovePlan; onSeen(): void; onError(message: string): void }) {
  const [busy, setBusy] = useState(false)
  const { text, changed } = plan
  if (text) return <ChangedText title={t('바뀌는 글', 'Text that changes')} before={text.before} after={text.after} />
  if (!changed) return null
  const seen = async () => {
    setBusy(true)
    try { await studyApi.copySeen({ doc, hash: changed.hash }); onSeen() } catch (e) { onError(e instanceof Error ? e.message : String(e)); onSeen() } finally { setBusy(false) }
  }
  return (<>
    {changed.was !== undefined ? <ChangedText title={t('그사이 개념노트에서 바뀐 글', 'Changed in the concept note since then')} before={changed.was} after={changed.now} />
      // 사본을 만들 때의 글을 찾지 못했다: 반영하면 지금 글에서 무엇이 바뀌는지로 견준다
      : <ChangedText title={t('지금 개념노트와 사본의 차이', 'The concept note now, compared with the copy')} before={changed.now} after={changed.mine} />}
    <Button sm className="mv-seen" data-ui="바뀐 글 확인" disabled={busy} onClick={() => void seen()}>{t('바뀐 글을 확인했음', 'I have read the changes')}</Button>
  </>)
}

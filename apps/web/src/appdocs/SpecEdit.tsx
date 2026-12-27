import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { BRIEF_COUNT, REPORT_PARTS } from '@rw/core'
import { ConceptEditor } from '../ConceptEditor'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button } from '../parts/Button'
import { PART_NAMES, Unwritten } from './SpecParts'
import { addPiece, addQuestion, docText, piecesOf, posOf, putPiece, specPieces, type Spot } from './text'

/** 연 자리. base = 열 때의 본문: 쓰는 동안에는 늘 이 글에 넣어, 쓰던 글이 다른 칸으로 옮겨 가지 않는다 */
export interface OpenSpot { spot: Spot; base: string; text: string; put(text: string): string }
/** 본문에서 그 자리의 토막을 찾아 연다. 적혀 있지 않던 칸이면 빈 글로 열고, 적으면 양식대로 더한다 */
export function openAt(base: string, spot: Spot): OpenSpot {
  const p = piecesOf(base, spot.n)[spot.i]
  return { spot, base, ...(p ? { text: p.text, put: (s: string) => putPiece(base, p, s) } : { text: '', put: (s: string) => (s.trim() && spot.n ? addPiece(base, spot.n, s) : base) }) }
}
/** 승인 칸은 단추가 적는 기록이다 */
export const APPROVAL = REPORT_PARTS.indexOf('승인') + 1
const DECIDE = REPORT_PARTS.indexOf('정할 것') + 1

interface Props { open: OpenSpot; opts: RenderOptions; onBody(body: string): void; onSave(): void; onCancel(): void }

/** 그 자리의 편집기. 열리면 화면이 이리로 오고, 커서는 고른 줄에 선다. 「정할 것」에는 적는 법과 빈 물음을 더하는 단추가 있다 */
function SpotEditor({ open, name, opts, onBody, onSave, onCancel }: Props & { name: string }) {
  const [now, setNow] = useState({ n: 0, text: open.text, at: posOf(open.text, open.spot.line ?? '') }), typed = useRef(open.text), host = useRef<HTMLDivElement>(null)
  // 중괄호를 둔다: 새 크롬의 scrollIntoView는 Promise를 돌려주어, 그대로 돌려주면 닫을 때 정리 함수로 불려 화면이 죽는다
  useEffect(() => { host.current?.scrollIntoView({ block: 'center' }) }, [])
  // 옛 명세는 「정할 것」이 두 토막이다: 물음은 끝 토막에 더한다
  const all = open.spot.n === DECIDE ? piecesOf(open.base, DECIDE) : null, asks = all && open.spot.i >= all.length - 1 ? all.filter((_, i) => i !== open.spot.i).map((x) => x.text).join('\n') : null
  const change = (s: string) => { typed.current = s; onBody(open.put(s)) }
  const more = () => { const next = addQuestion(typed.current, asks ?? '');setNow({ n: now.n + 1, ...next }); change(next.text) }
  return <div ref={host} className="ad-part-edit" data-ui="칸 편집기">
    {asks !== null && <p className="muted">{t('물음마다 배경 한 줄, 선택 두 줄 이상을 적습니다. 첫 선택이 추천입니다.', 'Give each question one background line and two or more options. The first option is the recommended one.')}</p>}
    <ConceptEditor key={now.n} initial={now.text} at={now.at} options={opts} editView="live" label={name} hint={t('이 칸의 글을 적습니다.', 'Write this part.')} onChange={change} onSave={onSave} onCancel={onCancel} />
    {asks !== null && <div className="ad-btns"><Button sm data-ui="물음 더하기" onClick={more}>{t('물음 추가', 'Add a question')}</Button></div>}
  </div>
}

/** 명세가 아닌 글: 고른 절만 편집기로 바꾸고 앞뒤의 글은 읽는 모습 그대로 둔다 */
export function PieceEdit({ title, ...p }: Props & { title: string }) {
  const { open, opts } = p, raw = useMemo(() => open.base.split(/\r?\n/), [open.base]), at = piecesOf(open.base, 0)[open.spot.i]
  const before = docText(raw.slice(0, at?.from ?? 0).join('\n')).body, after = raw.slice(at?.to ?? raw.length).join('\n').trim()
  return <div className="scroll"><article className="page-body about ad-doc" data-ui="자리에서 수정">
    {/* 글의 제목이 든 절을 열면 제목은 편집기 안에 있다 */ !/^#[ \t]/.test(at?.text ?? '') && <header><h1 className="h-title">{title}</h1></header>}
    {before && <ObsidianMarkdown text={before} options={opts} />}
    <SpotEditor key={`${open.spot.i}`} {...p} name={at?.title ?? title} />
    {after && <ObsidianMarkdown text={after} options={opts} />}
  </article></div>
}

/**
 * 명세를 읽는 화면과 같은 열두 칸으로 보이고 연 칸만 편집기가 된다 (12/26 피드백 · 12/27 통일안). 옛 명세는 파일의 칸 이름과 차례가 화면과 달라, 온 글을 열면 고칠 곳을 찾지 못했다.
 * 고친 글은 파일의 그 줄에만 들어간다 (text.ts putPiece)
 */
export function SpecEdit({ title, onWrite, ...p }: Props & { title: string; /** 다른 빈 칸으로 옮긴다 */ onWrite(n: number): void }) {
  // 고치는 동안 나머지 칸은 연 때의 글로 그린다: 칸의 자리가 글자마다 움직이지 않는다
  const { open, opts } = p, pieces = useMemo(() => specPieces(open.base), [open.base])
  const part = (n: number) => {
    const name = PART_NAMES[REPORT_PARTS[n - 1]!], mine = pieces.filter((x) => x.n === n), here = open.spot.n === n
    // 읽는 화면처럼 「자세한 내용」의 없는 칸은 보이지 않는다
    if (n > BRIEF_COUNT && !mine.length && !here) return null
    const editor = (label: string) => <SpotEditor key={`${n}-${open.spot.i}`} {...p} name={label} />
    return <div key={n} className="ad-part" data-ui="명세의 칸" data-ui-item={REPORT_PARTS[n - 1]}>
      <h2><span className="ad-part-n">{n}</span>{name}</h2>
      <div className="ad-part-text">
        {here && !mine[open.spot.i] ? editor(name) : mine.every((x) => !x.text.trim() && !x.title) && !here ? <Unwritten n={n} onWrite={onWrite} />
          : mine.map((x, i) => <Fragment key={i}>
            {x.title && <h3>{x.title}</h3>}
            {here && open.spot.i === i ? editor(x.title ?? name) : <ObsidianMarkdown text={x.text} options={opts} />}
          </Fragment>)}
      </div>
    </div>
  }
  return <div className="scroll"><article className="page-body about ad-doc" data-ui="자리에서 수정">
    <header><h1 className="h-title">{title}</h1></header>
    <section className="ad-parts" data-ui="승인할 내용"><p className="ad-parts-name">{t('승인할 내용', 'What you approve')}</p>{REPORT_PARTS.slice(0, BRIEF_COUNT).map((_, i) => part(i + 1))}</section>
    <section className="ad-parts" data-ui="자세한 내용"><p className="ad-parts-name">{t('자세한 내용', 'Details')}</p>{REPORT_PARTS.slice(BRIEF_COUNT).map((_, i) => part(BRIEF_COUNT + i + 1))}</section>
  </article></div>
}

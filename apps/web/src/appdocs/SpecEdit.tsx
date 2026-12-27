import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { BRIEF_COUNT, REPORT_PARTS } from '@rw/core'
import { ConceptEditor } from '../ConceptEditor'
import { Icon } from '../icons'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, IconButton } from '../parts/Button'
import { PART_NAMES } from './SpecParts'
import { addPiece, putPiece, specPieces, type SpecPiece } from './text'

/** 고치는 중인 토막. base = 열 때의 본문: 쓰는 동안에는 늘 이 글에 넣어, 쓰던 글이 다른 칸으로 옮겨 가지 않는다 */
interface Open { key: string; base: string; text: string; put(text: string): string }
/** 화면의 글 토막과 견줄 글: 빈칸을 뺀다 */
const bare = (s: string) => s.replace(/\s+/g, '')
/** 승인 칸은 단추가 적는 기록이다 */
const APPROVAL = REPORT_PARTS.indexOf('승인') + 1

/**
 * 명세를 읽는 화면과 같은 열두 칸으로 보이고 칸마다 그 자리에서 고친다 (12/26 피드백). 옛 명세는 파일의 칸 이름과 차례가 화면과 달라, 온 글을 열면 고칠 곳을 찾지 못했다.
 * 고친 글은 파일의 그 줄에만 들어간다 (text.ts putPiece)
 */
export function SpecEdit({ title, body, line, opts, onBody, onSave }: { title: string; body: string; /** 읽던 자리의 글 */ line: string | undefined; opts: RenderOptions; onBody(body: string): void; onSave(): void }) {
  const [open, setOpen] = useState<Open | null>(null), host = useRef<HTMLElement>(null)
  // 고치는 동안 나머지 칸은 연 때의 글로 그린다: 칸의 자리가 글자마다 움직이지 않는다
  const shown = open?.base ?? body, pieces = useMemo(() => specPieces(shown), [shown])
  useEffect(() => {
    const key = line && bare(line).slice(0, 14)
    if (key) [...host.current?.querySelectorAll('.ad-part-text :is(h3, h4, p, li)') ?? []].find((x) => bare(x.textContent ?? '').includes(key))?.scrollIntoView({ block: 'center' })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 열 때만 읽던 자리로 간다
  }, [])
  const start = (key: string, make: (base: string) => Omit<Open, 'key' | 'base'>) => setOpen({ key, base: body, ...make(body) })
  // 다른 칸을 고치던 중이면 그 칸의 글이 본문에 들어간 뒤라 자리를 다시 찾는다: 같은 칸의 몇째 토막인지는 그대로다
  const editPiece = (n: number, i: number) => start(`${n}-${i}`, (base) => { const p: SpecPiece | undefined = specPieces(base).filter((x) => x.n === n)[i]; return p ? { text: p.text, put: (s) => putPiece(base, p, s) } : { text: '', put: (s) => (s.trim() ? addPiece(base, n, s) : base) } })
  const editor = (o: Open, name: string) => <div className="ad-part-edit" data-ui="칸 편집기">
    <ConceptEditor key={o.key} initial={o.text} options={opts} editView="live" label={name} hint={t('이 칸의 글을 적습니다.', 'Write this part.')} onChange={(s) => onBody(o.put(s))} onSave={onSave} onCancel={() => setOpen(null)} />
    <div className="ad-btns"><Button sm data-ui="칸 수정 끝내기" onClick={() => setOpen(null)}>{t('수정 완료', 'Done')}</Button></div>
  </div>
  const pencil = (key: string, name: string, run: () => void) => open?.key !== key && <IconButton sm data-ui="칸 고치기" className="tip-end" data-tip={t('이 칸 수정', 'Edit this part')} aria-label={`${name} · ${t('수정', 'Edit')}`} onClick={run}>{Icon.pencil}</IconButton>
  const part = (n: number) => {
    const name = PART_NAMES[REPORT_PARTS[n - 1]!], mine = pieces.filter((p) => p.n === n), empty = mine.every((p) => !p.text.trim() && !p.title)
    // 읽는 화면처럼 「자세한 내용」의 없는 칸은 보이지 않는다. 토막이 하나면 연필은 칸 제목 옆에 있다
    if (n > BRIEF_COUNT && !mine.length) return null
    const one = mine.length < 2 && !mine[0]?.title
    return <div key={n} className="ad-part" data-ui="명세의 칸" data-ui-item={REPORT_PARTS[n - 1]}>
      <h2 className="ad-part-head"><span><span className="ad-part-n">{n}</span>{name}</span>{one && n !== APPROVAL && pencil(`${n}-0`, name, () => editPiece(n, 0))}</h2>
      <div className="ad-part-text">
        {n === APPROVAL && <p className="muted">{t('승인 단추가 적는 기록입니다. 「전체 글」에서만 고칩니다.', 'The approval buttons write this record. Edit it only in Whole doc.')}</p>}
        {open?.key === `${n}-0` && !mine.length ? editor(open, name) : empty && open?.key !== `${n}-0` ? <p className="muted">{t('적혀 있지 않음', 'Not written')}</p>
          : mine.map((p, i) => { const key = `${n}-${i}`; return <Fragment key={key}>
            {!one && <h3 className="ad-part-head"><span>{p.title ?? (i ? '' : name)}</span>{n !== APPROVAL && pencil(key, p.title ?? name, () => editPiece(n, i))}</h3>}
            {open?.key === key ? editor(open, p.title ?? name) : <ObsidianMarkdown text={p.text} options={opts} />}
          </Fragment> })}
      </div>
    </div>
  }
  return <div className="scroll"><article ref={host} className="page-body about ad-doc" data-ui="칸별 수정">
    <header><h1 className="h-title">{title}</h1></header>
    <section className="ad-parts" data-ui="승인할 내용"><p className="ad-parts-name">{t('승인할 내용', 'What you approve')}</p>{REPORT_PARTS.slice(0, BRIEF_COUNT).map((_, i) => part(i + 1))}</section>
    <section className="ad-parts" data-ui="자세한 내용"><p className="ad-parts-name">{t('자세한 내용', 'Details')}</p>{REPORT_PARTS.slice(BRIEF_COUNT).map((_, i) => part(BRIEF_COUNT + i + 1))}</section>
  </article></div>
}

import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { descriptionCount, PROJECT_DESCRIPTION_MAX } from '@rw/core'
import { conceptsApi, papersApi, type PaperSearch } from './api'
import { cx } from './parts/cx'
import { t } from './i18n'
import { Icon } from './icons'
import type { Material } from './newProject'
import { matchPaper } from './paperPick'
import { shortAuthors, SOURCE } from './paperPick'
import { IconButton } from './parts/Button'
import { ListArea } from './parts/ListArea'
import { Popover } from './parts/Popover'
import { LowSetRow } from './parts/SetRow'
import { qk } from './queries'

const WAIT = 450, EACH = 5
type Hit = { m: Material; meta: string }
const KIND: Record<Material['kind'], string> = { paper: t('논문', 'Paper'), web: t('논문', 'Paper'), concept: t('개념노트', 'Concept note'), file: t('파일', 'File') }
const ICON: Record<Material['kind'], ReactNode> = { paper: Icon.paper, web: Icon.paper, concept: Icon.concept, file: Icon.pdf }
const same = (a: Material, b: Material) => a.name === b.name

/** 참고 자료 (명세 171): 한 칸에서 내 라이브러리의 논문 · 개념노트와 인터넷의 논문을 찾고, 파일은 붙이거나 끌어다 놓는다. 고른 것은 프로젝트를 만든 뒤에 넣는다 */
function Materials({ value, disabled, onChange }: { value: Material[]; disabled: boolean; onChange(next: Material[]): void }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [drop, setDrop] = useState(false)
  const [late, setLate] = useState('')
  const [found, setFound] = useState<{ q: string; r: PaperSearch }>()
  const bar = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null)
  const q = text.trim()
  useEffect(() => { const timer = setTimeout(() => setLate(q), WAIT); return () => clearTimeout(timer) }, [q])
  useEffect(() => {
    if (late.length < 2) return
    let live = true
    papersApi.search(late).catch((): PaperSearch => ({ drive: [], web: [], offline: true })).then((r) => { if (live) setFound({ q: late, r }) })
    return () => { live = false }
  }, [late])
  const papers = useQuery({ queryKey: qk.papers, queryFn: () => papersApi.list().catch(() => null), enabled: open }).data?.papers ?? []
  const concepts = useQuery({ queryKey: ['new-project-concepts', late], queryFn: () => conceptsApi.list({ q: late, scope: 'shared', limit: EACH }).then((r) => r.items, () => []), enabled: open }).data ?? []
  const web = q.length >= 2 && found?.q === q ? found.r : undefined
  const waiting = q.length >= 2 && !web

  // 최근에 더한 논문부터
  const lib: Hit[] = [
    ...[...papers].sort((a, b) => b.added - a.added).filter((p) => !q || matchPaper(p, q)).slice(0, EACH).map((p): Hit => ({ m: { kind: 'paper', id: p.key, name: p.title }, meta: [shortAuthors(p.authors), p.year].filter(Boolean).join(' · ') })),
    ...(late === q ? concepts : []).slice(0, q ? EACH : 2).map((c): Hit => ({ m: { kind: 'concept', id: c.id, name: c.title }, meta: KIND.concept })),
  ]
  const net: Hit[] = (web?.web ?? []).map((w) => ({ m: { kind: 'web', id: w.id, name: w.title }, meta: [shortAuthors(w.authors), w.year, SOURCE[w.source]].filter(Boolean).join(' · ') }))
  const has = (m: Material) => value.some((x) => same(x, m))
  const toggle = (m: Material) => onChange(has(m) ? value.filter((x) => !same(x, m)) : [m, ...value])
  const addFiles = (files: File[]) => {
    const fresh = files.filter((f, i) => !value.some((x) => x.name === f.name) && files.findIndex((x) => x.name === f.name) === i)
    if (fresh.length) onChange([...fresh.map((file): Material => ({ kind: 'file', file, name: file.name })), ...value])
    setOpen(false)
  }
  const close = () => { setOpen(false); setText('') }
  const files = (e: DragEvent) => !disabled && [...e.dataTransfer.types].includes('Files')
  const group = (name: string, hits: Hit[]) => hits.length > 0 && <div role="group" aria-label={name}>
    <div className="np-hit-h">{name}</div>
    {hits.map(({ m, meta }) => { const on = has(m); return (
      <button key={`${m.kind}:${m.kind === 'file' ? m.name : m.id}`} type="button" role="option" aria-selected={on} className="np-hit" data-ui="찾은 자료" data-ui-item={m.name} title={`${m.name}\n${meta}`} onClick={() => { toggle(m); input.current?.focus() }}>
        <span className="fv-ic" aria-hidden>{ICON[m.kind]}</span><span className="np-hit-n">{m.name}</span><span className="np-hit-m">{meta}</span><span className="fv-ic np-hit-c" aria-hidden>{on ? Icon.check : Icon.plus}</span>
      </button>
    ) })}
  </div>
  return (
    <section className={cx('np-refs', drop && 'drop')} data-ui="참고 자료" onDragOver={(e) => { if (files(e)) { e.preventDefault(); setDrop(true) } }} onDragLeave={(e) => { if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDrop(false) }}
      onDrop={(e) => { if (!files(e)) return; e.preventDefault(); setDrop(false); addFiles([...e.dataTransfer.files]) }}>
      <div className="np-refs-h"><b>{t('참고 자료 (선택)', 'References (optional)')}{value.length > 0 && ` ${value.length}`}</b><span className="muted">{t('에이전트가 먼저 읽습니다. 파일은 끌어다 놓아도 됩니다', 'The agent reads these first. You can also drop files here')}</span></div>
      <div className="set-rows low">
        <div className="np-find" ref={bar}>
          <label className="np-find-box"><span className="fv-ic" aria-hidden>{Icon.search}</span>
            <input ref={input} value={text} autoComplete="off" data-ui="참고 자료 찾기" placeholder={t('내 라이브러리와 인터넷에서 검색 · 제목, 저자, arXiv 번호, DOI', 'Search my library and the internet · title, author, arXiv number, DOI')} aria-label={t('참고 자료 검색', 'Search references')}
              onClick={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true) }} onKeyDown={(e) => {
                if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); close() }
                else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); const first = [...lib, ...net].find((h) => !has(h.m)); if (open && q && first) toggle(first.m) }
              }} />
          </label>
          <label className="np-clip"><span className="fv-ic" aria-hidden>{Icon.clip}</span>{t('파일 첨부', 'Attach files')}
            <input type="file" multiple data-ui="파일 첨부" aria-label={t('파일 첨부', 'Attach files')} onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
          </label>
        </div>
        {open && (lib.length > 0 || net.length > 0 || !!q) && <Popover anchor={bar} align="start" follow matchWidth escape={false} className="np-hits" role="listbox" aria-label={t('찾은 자료', 'Search results')} data-ui="찾은 자료 목록" onClose={close}>
          {group(t('내 라이브러리', 'My library'), lib)}
          {group(t('인터넷', 'Internet'), net)}
          {waiting ? <div className="np-hit-h" role="status">{t('인터넷에서 찾는 중…', 'Searching the internet…')}</div>
            : web?.offline ? <div className="np-hit-h">{t('인터넷에서 찾지 못했습니다. 연결을 확인해 주세요', 'Could not search the internet. Check the connection')}</div>
            : !lib.length && !net.length && <div className="np-hit-h">{t('찾은 것이 없습니다', 'Nothing found')}</div>}
        </Popover>}
        {value.length
          ? <div className="np-list" tabIndex={0} role="group" aria-label={t('추가한 자료', 'Added references')}>{value.map((m) => (
            <LowSetRow key={`${m.kind}:${m.name}`} ui="추가한 자료" item={m.name} icon={<span className="fv-ic" aria-hidden>{ICON[m.kind]}</span>} name={m.name} desc={KIND[m.kind]}>
              <IconButton type="button" sm aria-label={t(`${m.name} 제거`, `Remove ${m.name}`)} title={t('제거', 'Remove')} onClick={() => onChange(value.filter((x) => x !== m))}>×</IconButton>
            </LowSetRow>
          ))}</div>
          : <p className="np-none muted">{t('추가한 자료가 여기에 쌓입니다', 'Added references appear here')}</p>}
      </div>
    </section>
  )
}

/** 새 프로젝트 창의 둘째 화면 「시작 준비」: 설명과 참고 자료. 모두 비워 두어도 된다. 자료가 많아도 설명 칸의 높이는 그대로이고 목록만 구른다 */
export function NewProjectStart({ about, materials, disabled, onAbout, onMaterials, review, draft }: { review?: ReactNode; draft?: boolean; about: string; materials: Material[]; disabled: boolean; onAbout(v: string): void; onMaterials(v: Material[]): void }) {
  const n = descriptionCount(about)
  return <>
    <label className="td-f np-about">
      <span className="td-lab"><span>{draft ? t('중앙이 정리한 프로젝트 설명 · 초안', 'Project description · Draft from Central') : t('프로젝트에 대한 설명 (선택)', 'About the project (optional)')}</span><span className={cx('td-n', n > PROJECT_DESCRIPTION_MAX && 'over')}>{n.toLocaleString('en')} / {PROJECT_DESCRIPTION_MAX.toLocaleString('en')}</span></span>
      <ListArea className="td-in td-ta" rows={4} value={about} data-ui="새 프로젝트 설명" placeholder={t('배경, 하려는 일, 범위를 자유롭게. 비워 두어도 됩니다', 'Background, what you want to do, scope. You can leave it empty')} onText={onAbout} />
    </label>
    {review}
    <Materials value={materials} disabled={disabled} onChange={onMaterials} />
  </>
}

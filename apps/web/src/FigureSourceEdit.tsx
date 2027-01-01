// 그림 원본을 앱 안에서 고치기와 새 tikz 그림 (명세 92 PR 2). 편집 창은 작업물과 같은 TextEditDialog
import { LIBRARY_RID } from '@rw/core'
import { LIBRARY_SCOPE } from '@rw/core/contract/figures'
import { useRef, useState } from 'react'
import { figuresApi, type FigureRow } from './api'
import { TextEditDialog } from './TextEditDialog'
import { forgetFigures } from './figureEmbed'
import { AddRow } from './parts/AddRow'
import { Button } from './parts/Button'
import { t } from './i18n'
import { redrawTikz } from './FigurePreview'
import { TexAsk } from './texStatus'
import { TikzPreview } from './TikzCanvas'

/** 앱에서 고치는 그림 원본: tikz(.tikz · .tex)와 svg */
export const canEditSource = (f: Pick<FigureRow, 'kind'>) => f.kind === 'tikz' || f.kind === 'svg'

/**
 * 새 tikz 그림의 틀 (명세 92): 맨 위에 이름 붙인 값(모양 · 색 · 간격)을 모아, 한 곳만 바꾸면 그림 전체가 따라 바뀐다.
 * \documentclass 없이 tikzpicture 하나(앱이 standalone으로 감싼다, docs/repo-format.md §8). 에이전트 초안도 같은 꼴(PR 3)
 */
export function tikzTemplate(): string {
  return [
    t('% 이름 붙인 값: 여기만 바꾸면 그림 전체가 따라 바뀝니다', '% Named values: change them here and the whole figure follows'),
    '\\tikzset{',
    '  box/.style={draw, rounded corners=2pt, minimum width=2cm, minimum height=8mm, font=\\small},',
    '  arrow/.style={-{Stealth}, thick},',
    '}',
    '\\colorlet{main}{blue!60!black}',
    '\\def\\gap{3.5}',
    '',
    '\\begin{tikzpicture}',
    '  \\node[box] (a) at (0,0) {A};',
    '  \\node[box] (b) at (\\gap,0) {B};',
    '  \\draw[arrow, main] (a) -- (b);',
    '\\end{tikzpicture}',
    '',
  ].join('\n')
}

/** 새 그림 파일 이름: 적은 이름 + .tikz (이미 .tikz면 그대로) */
export function tikzFileName(name: string): string {
  const n = name.trim().replace(/[\\/:*?"<>|]/g, '-')
  return /\.tikz$/i.test(n) ? n : `${n}.tikz`
}

export function FigureSourceEdit({ fig, onSaved, onClose }: { fig: Pick<FigureRow, 'id' | 'name' | 'file' | 'kind'>; onSaved(m: string): void; onClose(): void }) {
  const ext = fig.kind === 'svg' ? 'svg' : 'tikz'
  const scope = fig.id.split('/')[0]!, shared = scope === LIBRARY_SCOPE // id는 <scope>/<파일 이름>
  const save = async (base: { hash: string }, text: string) => {
    await figuresApi.saveSource(fig.id, base.hash, text)
    forgetFigures()
    onSaved(t(`그림 「${fig.name}」의 원본을 저장했습니다`, `Saved the source of "${fig.name}"`))
  }
  return <TextEditDialog title={t(`원본 수정: ${fig.file}`, `Edit source: ${fig.file}`)} ui="그림 원본 고치기" ext={ext} name={fig.name} at={shared ? { rid: LIBRARY_RID, path: `figures/${fig.file}` } : { rid: scope, path: `workbench/figures/${fig.file}` }}
    load={() => figuresApi.source(fig.id)} save={save} onClose={onClose} saveLabel={t('저장', 'Save')}
    // 고치면 옆 그림이 바뀐다 (명세 92 PR 4). 저장한 그림은 dvisvgm으로 바꾸므로, 빠진 패키지를 묻는 줄은 그대로 둔다 (12/14 시안 2)
    side={ext === 'tikz' ? (text) => <TikzPreview name={fig.name} text={text} /> : undefined}
    top={ext === 'tikz' ? <TexAsk use="tikz" onDone={redrawTikz} /> : undefined}
    hint={ext === 'tikz'
      ? t('맨 위의 이름 붙인 값만 바꿔도 그림 전체가 따라 바뀝니다. 저장하면 그림과 이 그림을 넣은 노트가 새 그림을 보입니다. 앞 내용은 git 기록에 남습니다.', 'Changing the named values at the top changes the whole figure. After saving, the figure and the notes that embed it show the new version. Earlier content stays in the git history.')
      : t('저장하면 그림과 이 그림을 넣은 노트가 새 그림을 보입니다. 앞 내용은 git 기록에 남습니다.', 'After saving, the figure and the notes that embed it show the new version. Earlier content stays in the git history.')} />
}

/** 「새 그림」: 이름을 받아 틀로 <이름>.tikz를 지금 고른 칸에 만들고 편집 창을 연다 */
export function NewTikzFigure({ look, scope, scopeLabel, onSaved, onAdded }: { look: 'card' | 'row'; scope: string; scopeLabel: string; onSaved(m: string): void; onAdded(id: string): void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<{ id: string; file: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const create = async () => {
    if (!name.trim() || busy) return
    const file = tikzFileName(name)
    setBusy(true); setErr('')
    try {
      const { id } = await figuresApi.upload(new File([tikzTemplate()], file), scope)
      // 그림으로 옮기면 이 칸이 사라져 수정 창이 열리지 않는다. 그래서 창을 닫은 뒤에 옮긴다 (Mac 확인 #1246)
      forgetFigures()
      setMade({ id, file }); setOpen(false); setName('')
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return <>
    <AddRow card={look === 'card'} className="fg-add" ui="새 그림" error={err} onClick={() => { setOpen(true); requestAnimationFrame(() => input.current?.focus()) }}
      label={t('새 tikz 그림', 'New tikz figure')} hint={t(`이름을 적으면 틀을 만들고 수정 창을 엽니다 · ${scopeLabel}에 둠`, `Name it to start from a template · goes to ${scopeLabel}`)}>
      {open ? <form className="fg-new" onSubmit={(e) => { e.preventDefault(); void create() }}>
        <input ref={input} className="fg-rs-input" data-ui="새 그림 이름" aria-label={t('새 그림 이름', 'New figure name')} placeholder={t('이름 (예: 흐름도)', 'Name (e.g. flow)')} value={name} disabled={busy}
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); setName('') } }} />
        <Button sm primary type="submit" data-ui="새 그림 만들기" disabled={!name.trim() || busy}>{t('만들기', 'Create')}</Button>
        <Button sm type="button" onClick={() => { setOpen(false); setName('') }}>{t('취소', 'Cancel')}</Button>
      </form> : undefined}
    </AddRow>
    {made && <FigureSourceEdit fig={{ id: made.id, name: made.file.replace(/\.tikz$/i, ''), file: made.file, kind: 'tikz' }} onSaved={onSaved} onClose={() => { setMade(null); onAdded(made.id) }} />}
  </>
}

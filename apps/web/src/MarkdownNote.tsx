import type { EditBlocks, OtherBlocks } from './BlockMenu'
import { useEffect, useMemo, useRef, useState } from 'react'
import { sectionOf } from './conceptSection'
import type { EditView } from './NoteToolbar'
import { openCite, publishToc } from './noteScreen'
import { useCitesInView } from './NoteCites'
import { headingTitle } from './pageToc'
import { conceptsApi, docsApi, type BibEntry, type ResearchApi } from './api'
import { ConceptEditor } from './ConceptEditor'
import { COMMON_COMMANDS, type Command } from './conceptCommands'
import { OPTIONAL_AUX_NOTE_COMMANDS } from './auxNoteCommands'
import { useConceptRender } from './conceptRender'
import { CITE_EVENT, citeKeys } from './citeKeys'
import { loadCitedBib } from './citedBib'
import { openBlock, useProjectBlocks } from './noteBlocks'
import { withEmbeds, type RenderOptions } from './ObsidianMarkdown'
import { NoteMarkdown } from './NoteMarkdown'
import { go } from './router'
import { outputPressed } from './outputMention'
import { useOutputs } from './outputsView'
import { goNewTab } from './workspaceTabs'
import { NoteAsk, type CommentTarget, type TextFound } from './Comments'
import { askConfirm } from './askText'
import { t } from './i18n'
import { findBlock, frontMatterEnd } from '@rw/core'
import { NoteHistoryBody, openBlockHistory, pickedFor, useNoteHistory } from './NoteHistory'
import { NoteSuggestions } from './NoteSuggestions'
import { useReviewTargetOwner } from './suggestionView'

/**
 * 연구노트·보조 노트의 Markdown + KaTeX 본문 (10/4 결정: 개념노트와 같은 형식과 편집기).
 * 읽기가 기본이고, 고치기를 누르면 개념노트 편집기(바로 보기, "/"·⌘K 명령, [[ ]]·[@ ] 찾기)가 열린다.
 * 머리말(--- … ---)은 여기서 고치지 않는다: 저장할 때 그 글자를 그대로 앞에 붙인다.
 */

/** 틀이 넣는 절 제목: 화면 언어를 따른다 (영어 화면에서 한국어 제목이 들어가지 않게). 앱은 이 제목을 뜻으로 읽지 않는다 */
const H = {
  goal: t('목표', 'Goal'), progress: t('진행', 'Progress'), result: t('결과', 'Result'), open: t('남은 문제', 'Open problems'), next: t('이어지는 노트', 'Next notes'),
  claim: t('주장', 'Claim'), proof: t('증명', 'Proof'), left: t('남은 것', 'Left to do'), calc: t('계산', 'Calculation'),
}

/** 같은 프로젝트의 다른 노트에 있는 블록 끼워 넣기 (명세 123). 고르면 ![[노트#^이름표]]가 된다 */
const EMBED_COMMAND: Command = { label: t('블록 끼워 넣기', 'Embed block'), detail: t('다른 노트의 Theorem · Definition', 'Theorem or definition from another note'), tpl: '![[${}]]', then: 'block' }

/** 연구노트 틀 (10/4): 절은 ## 제목. 커지면 하위 노트 대신 이어지는 노트를 따로 만든다 */
export const RESEARCH_NOTE_COMMANDS: Command[] = [
  { label: t('노트 틀', 'Note outline'), detail: `${H.goal} · ${H.progress} · ${H.result} · ${H.open}`, tpl: `## ${H.goal}\n\n\${}\n\n## ${H.progress}\n\n## ${H.result}\n\n## ${H.open}\n` },
  { label: t('목표', 'Goal'), detail: `## ${H.goal}`, tpl: `## ${H.goal}\n\n\${}` },
  { label: t('결과', 'Result'), detail: `## ${H.result}`, tpl: `## ${H.result}\n\n\${}` },
  { label: t('남은 문제', 'Open problems'), detail: `## ${H.open}`, tpl: `## ${H.open}\n\n- \${}` },
  { label: t('이어지는 노트', 'Next notes'), detail: `## ${H.next} [[ ]]`, tpl: `## ${H.next}\n\n- [[\${}]]`, then: 'link' },
  { label: t('증명', 'Proof'), detail: t('**Proof.** … ∎ (접힘)', '**Proof.** … ∎ (folded)'), tpl: '**Proof.** ${} ∎' },
  EMBED_COMMAND,
  ...COMMON_COMMANDS,
]

/** 보조 노트 틀: 주장 하나 (보조정리·유도·계산·열린 문제) */
export const AUX_NOTE_COMMANDS: Command[] = [
  { label: t('주장 노트 틀', 'Claim note outline'), detail: `${H.claim} · ${H.proof} · ${H.left}`, tpl: `## ${H.claim}\n\n\${}\n\n## ${H.proof}\n\n**Proof.** ∎\n\n## ${H.left}\n` },
  { label: t('주장', 'Claim'), detail: `## ${H.claim}`, tpl: `## ${H.claim}\n\n\${}` },
  { label: t('증명', 'Proof'), detail: t('**Proof.** … ∎ (접힘)', '**Proof.** … ∎ (folded)'), tpl: '**Proof.** ${} ∎' },
  { label: t('계산', 'Calculation'), detail: `## ${H.calc}`, tpl: `## ${H.calc}\n\n$$\n\${}\n$$` },
  ...OPTIONAL_AUX_NOTE_COMMANDS,
  EMBED_COMMAND,
  ...COMMON_COMMANDS,
]


/** 기호 모음(공유 기호 파일) + 이 노트에서 처음 나온 순서의 인용 번호 + bib의 제목 (프로젝트 bib, 없으면 공유 라이브러리) */
export function useNoteRender(text: string, rapi: ResearchApi, rid?: string): RenderOptions {
  const base = useConceptRender(rid)
  const [bib, setBib] = useState<BibEntry[] | null>(null)
  const keys = useMemo(() => citeKeys(text), [text])
  const keyList = keys.join(',')
  useEffect(() => { void loadCitedBib(rapi, keyList ? keyList.split(',') : []).then(setBib) }, [rapi, keyList])
  return useMemo(() => {
    const byKey = new Map((bib ?? []).map((e) => [e.key, e]))
    return {
      ...base,
      // 예전 LaTeX 노트에서 옮긴 명령 가운데 KaTeX에 없는 것 (파일은 그대로 두고 그릴 때만)
      macros: { '\\Tilde': '\\tilde', ...base.macros },
      cite: (k: string) => { const i = keys.indexOf(k); return i >= 0 ? String(i + 1) : '?' },
      citeTitle: (k: string) => { const e = byKey.get(k); return e ? [e.author?.split(/\s+and\s+/)[0], e.year, e.title].filter(Boolean).join(' · ') : k },
    }
  }, [base, keys, bib])
}

/** [[링크]]를 누르면 그 개념노트를 이 프로젝트 작업 화면에서 연다 */
export function followLink(rid: string, e: React.MouseEvent): void {
  const link = (e.target as HTMLElement).closest('.ob-link')?.getAttribute('title')
  const target = link?.replace(/#.*$/, '').split('/').pop()
  const cite = (e.target as HTMLElement).closest('.ob-cite')
  if (cite) {
    e.preventDefault()
    // [1]을 누르면 그 논문을 고른다: 본문 아래 붙박이 「인용한 논문」 칸이 있으면 거기서(10/7 19:42), 없으면 정보 칸의 「인용한 논문」 보기에서 (명세 70 정보 패널)
    const key = cite.getAttribute('data-keys')?.split(' ')[0]
    const box = (e.currentTarget as HTMLElement).querySelector('.cited')
    if (key && box) box.dispatchEvent(new CustomEvent(CITE_EVENT, { detail: key }))
    else if (key) openCite(key)
    return
  }
  if (!target) return
  // 없는 이름이면 그 이름으로 개념노트 탭을 연다: 탭이 「아직 없는 노트」 화면을 보인다 (11/30 결정 2 B)
  // [[노트#절]]은 그 절로 (명세 58)
  void conceptsApi.resolve(target).then((r) => { const section = r ? sectionOf(link) : undefined; go({ page: 'concept', rid, id: r?.id ?? target, ...(section && { section }) }) }).catch(() => {})
}

/** 끼워 넣은 블록의 띠에 있는 노트 이름을 누르거나 Enter: 원래 블록으로 (명세 123) */
function followEmbed(e: React.MouseEvent | React.KeyboardEvent, open: (ref: string) => void): boolean {
  const ref = e.target instanceof Element ? e.target.closest('.nb-from')?.closest<HTMLElement>('[data-ref]')?.dataset.ref : undefined
  if (!ref || ('key' in e && e.key !== 'Enter')) return false
  e.preventDefault()
  e.stopPropagation()
  open(ref)
  return true
}

/** 노트 속 작업물 칩을 누르거나 Enter: 그 작업물을 탭으로. 나눈 화면이면 옆 칸에(openRoute), 아니면 노트 탭을 그대로 둔 새 탭으로 */
function followOutput(rid: string, e: React.MouseEvent | React.KeyboardEvent): boolean {
  const id = outputPressed({ target: e.target, ...('key' in e && { key: e.key }) })
  if (!id) return false
  e.preventDefault()
  e.stopPropagation()
  goNewTab({ page: 'output', rid, id })
  return true
}

/**
 * 본문 읽기·고치기. text는 파일 전체, onSave는 파일 전체를 받는다 (머리말은 지금 파일의 것 그대로).
 * editing은 바깥이 가진다 (노트 머리줄의 고치기).
 * view·onDraft를 주면 노트 머리줄이 보기를 바꾸고 고칠 때마다 파일 전체를 받아 저절로 저장한다 (10/5 노트 머리줄 "편집 완료").
 */
export function MarkdownNoteBody({ rid, text, rapi, kind, editing, onSave, onCancel, empty, head, footer, cites, file, target, view, onDraft, onBlock, tocOwner, found }: {
  rid: string; text: string; rapi: ResearchApi; kind: 'note' | 'aux'; editing: boolean
  /** 글을 골라 남기는 질문의 대상 (Comments.tsx) */
  target?: CommentTarget | null
  /** 연구노트 파일 (그 폴더의 그림을 보여 줄 때) */
  file?: string
  onSave(full: string): void; onCancel(): void
  /** 본문이 비었을 때 읽기 화면에 보일 말 */
  empty?: string
  /** 본문 위에 함께 스크롤할 것 (노트 머리: 제목과 상태) */
  head?: React.ReactNode
  /** 본문 끝에 함께 스크롤할 것 */
  footer?: React.ReactNode
  /** 정보 칸 「인용한 논문」 목록 (명세 70 정보 패널): 본문 스크롤 칸과 지금 보이는지를 받아 그린다 */
  cites?(root: React.RefObject<HTMLDivElement | null>, active: boolean): React.ReactNode
  view?: EditView
  onDraft?(full: string): void
  /** 읽기 화면에서 블록의 ⋯ 메뉴로 고치기 (명세 123). 파일 전체를 받아 고치는 함수를 넘긴다. 없으면 메뉴를 두지 않는다 */
  onBlock?: EditBlocks
  /** 이 노트가 지금 칸에서 보이면 그 탭 key: 왼쪽 사이드바 맨 아래 절 목차에 알린다 */
  tocOwner?: string | null
  /** 본문 찾기로 연 줄 (읽기 화면에서 그 자리로 내려 찾는 말을 잠깐 칠한다) */
  found?: TextFound
}) {
  const start = frontMatterEnd(text)
  const body = text.slice(start)
  const blocks = useProjectBlocks(file ? rid : undefined)
  const block = useMemo(() => (file ? (ref: string) => blocks && findBlock(blocks, ref, file) : undefined), [blocks, file])
  const base = useNoteRender(useMemo(() => withEmbeds(body, block), [body, block]), rapi, rid)
  const outputs = useOutputs(rid).data?.outputs
  const options = useMemo(() => {
    const names = new Map(outputs?.filter((o) => !o.missing).map((o) => [o.id, o.name]))
    return { ...base, block, output: (id: string) => names.get(id) }
  }, [base, block, outputs])
  const openRef = (ref: string) => { const b = block?.(ref); if (b) openBlock(rid, b) }
  const others = useMemo((): OtherBlocks | undefined => (file && blocks ? { doc: file, blocks, label: docsApi(rid).labelBlock } : undefined), [file, blocks, rid])
  // 원고 그림 API는 연구·계산 노트만 받는다. 보조 노트의 로컬 그림은 읽기처럼 파일 위젯으로 둔다.
  const asset = useMemo(() => (file && kind === 'note' ? (name: string) => rapi.noteAssetUrl(file, name) : undefined), [file, kind, rapi])
  const editBlock = onBlock && ((change: (src: string) => string | null) => onBlock((full) => {
    const at = frontMatterEnd(full), next = change(full.slice(at))
    return next === null ? null : full.slice(0, at) + next
  }))
  const scroller = useRef<HTMLDivElement>(null)
  useNoteSections(scroller, editing ? null : tocOwner ?? null, body)
  // 본문에 지금 보이는 인용을 「인용한 논문」 목록에 알린다 (파란 점)
  const citesActive = !!cites && !!tocOwner
  useCitesInView(scroller, citesActive && !editing)
  const citeList = cites?.(scroller, citesActive)
  // 수정 검토 칸이 볼 문서 (12/1): 고른 칸에 보이는 노트만 알린다. 고치는 중에도 칸은 그대로다
  const reviewDoc = useMemo(() => (file && tocOwner ? { scope: rid, file } : null), [rid, file, tocOwner])
  useReviewTargetOwner(reviewDoc)
  // 버전 기록에서 커밋을 고르면 본문 대신 그 버전과 바뀐 곳 (11/16 시안 2절 ③′)
  const history = useNoteHistory()
  if (!editing && file && pickedFor(history, `${rid}/${file}`).length) return <NoteHistoryBody rid={rid} file={file} options={options} asset={asset} head={head} />
  if (editing) {
    const front = text.slice(0, frontMatterEnd(text))
    return (
      <div className="md-note-editing" onClick={(e) => { if (!followEmbed(e, openRef)) followOutput(rid, e) }} onKeyDown={(e) => { followOutput(rid, e) }}>
        {head}
        {citeList}
        <NoteAsk rid={rid} target={target ?? null} source={text} contentOffset={start}><ConceptEditor initial={body} options={options} notePreview asset={asset} rid={rid} doc={file} editView={view ?? 'live'}
          commands={kind === 'note' ? RESEARCH_NOTE_COMMANDS : AUX_NOTE_COMMANDS}
          label={t('노트 본문', 'Note body')}
          hint={kind === 'note' ? t('## 제목으로 절을 나눕니다. "/"로 틀과 수식을 넣을 수 있습니다.', 'Split sections with ## headings. Type "/" to insert outlines and math.') : t('주장 하나를 적습니다. "/"로 틀과 수식을 넣을 수 있습니다.', 'Write one claim. Type "/" to insert outlines and math.')}
          onChange={onDraft && ((b) => onDraft(front + b))}
          onSave={(b) => onSave(front + b)}
          onCancel={(dirty) => {
            // 저절로 저장하는 화면에서는 Esc가 "편집 완료"이다
            if (onDraft) return onCancel()
            void (async () => { if (!dirty || await askConfirm({ title: t('고친 내용을 버릴까요?', 'Discard your edits?'), hint: t('저장하지 않은 고침이 사라집니다.', 'Unsaved edits will be lost.'), ok: t('버리기', 'Discard') })) onCancel() })()
          }} /></NoteAsk>
      </div>
    )
  }
  return (
    <div ref={scroller} className="scroll md-note-read" onClick={(e) => { if (!followEmbed(e, openRef) && !followOutput(rid, e)) followLink(rid, e) }} onKeyDown={(e) => { if (!followEmbed(e, openRef)) followOutput(rid, e) }} data-ui="노트 본문">
      {head}
      <div className="page-body cn-body md-note-body">
        {body.trim() ? <NoteAsk rid={rid} target={target ?? null} source={text} contentOffset={start} found={found}><NoteMarkdown text={body} options={options} asset={asset} onBlock={editBlock} otherBlocks={others} openRef={openRef} onBlockHistory={file ? (b) => openBlockHistory(rid, file, b) : undefined} /></NoteAsk> : <p className="muted">{empty ?? t('아직 본문이 없습니다. 수정을 눌러 적습니다.', 'No text yet. Click Edit to write.')}</p>}
        {file && <NoteSuggestions rid={rid} file={file} body={scroller} />}
        {footer}
        {citeList}
      </div>
    </div>
  )
}

/**
 * 읽는 본문의 절(h2·h3)을 왼쪽 사이드바 맨 아래 목차에 알린다 (10/5 시안 "절 목차": 스크롤을 따라 지금 절 표시, 누르면 그 절로).
 * owner가 null이면(다른 칸·탭) 알리지 않는다. 작업 보고서도 같은 목차를 쓴다(heads: 절 제목을 고르는 선택자, 제목의 offsetParent는 scroller)
 */
export function useNoteSections(scroller: React.RefObject<HTMLDivElement | null>, owner: string | null, body: string, heads$ = '.md-note-body h2, .md-note-body h3') {
  useEffect(() => {
    const el = scroller.current
    if (!owner || !el) return
    let heads: HTMLElement[] = []
    const jump = (i: number) => { const h = heads[i]; if (h) el.scrollTo({ top: h.offsetTop - 8, behavior: 'smooth' }) }
    const update = () => {
      heads = [...el.querySelectorAll<HTMLElement>(heads$)]
      const y = el.scrollTop + 24
      let current = heads.length ? 0 : -1
      heads.forEach((h, i) => { if (h.offsetTop <= y) current = i })
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4 && heads.length) current = heads.length - 1
      publishToc({ owner, current, jump, sections: heads.map((h) => ({ title: headingTitle(h), level: h.tagName === 'H2' ? 2 : 3 })) }, owner)
    }
    // 수식·그림이 늦게 그려져 높이가 바뀌므로 잠깐 뒤에도 다시 잰다
    const t = window.setTimeout(update, 300)
    update()
    el.addEventListener('scroll', update, { passive: true })
    return () => { window.clearTimeout(t); el.removeEventListener('scroll', update); publishToc(null, owner) }
  }, [scroller, owner, body, heads$])
}

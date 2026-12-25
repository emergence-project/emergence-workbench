import { InfoOrAgent } from './AgentSide'
import { PaperTitle } from './PaperTitle'
import { PdfElsewhere } from './PdfElsewhere'
import { SubjectNames, SubjectPicker, useSubjects } from './SubjectPicker'
import { subjectsApi } from './api/subjects'
import { useEffect, useState } from 'react'
import { api, papersApi, type ArxivCandidate, type PaperRow } from './api'
import { go } from './router'
import { BasicInfo, InfoActs, InfoFacts, lastChangeText, useLastChange } from './DocInfo'
import { Icon } from './icons'
import { openPdf, type Ctx } from './PaperTable'
import { t } from './i18n'
import { useRightHiddenOwner, useRightSlotsOwner, type RightMode } from './noteScreen'
import { Select } from './parts/Select'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { LibraryAgent } from './LibraryAgent'

/** 목록이 바뀌면 사이드바와 본문이 함께 다시 읽는다 */
export const PAPERS_CHANGED = 'rw-papers-changed'
export const CHANGED = PAPERS_CHANGED
export const announce = () => window.dispatchEvent(new Event(CHANGED))
/** 논문 목록의 오른쪽 사이드바 정보 칸: 고른 논문 (11/29 틀: 머리줄은 「정보」, 여닫기는 오른쪽 레일 · 상단바 단추. 에이전트 대화와는 오른쪽 레일로 오간다) */
export function PaperSide({ paper, projects, ctx, onSaved }: { paper: PaperRow | undefined; projects: { id: string; title: string }[]; ctx: Ctx; onSaved(m: string): void }) {
  return (
    <InfoOrAgent ui="논문 정보" infoClass="pl-rs" ownSlots={false} onSaved={onSaved} agent={<LibraryAgent onSaved={onSaved} />}>
      <PaperInfoPane paper={paper} projects={projects} ctx={ctx} onSaved={onSaved} />
    </InfoOrAgent>
  )
}

/**
 * 머리줄(「정보」와 수정 연필)과 고른 논문의 정보. 목록의 오른쪽 칸과 연 논문의 정보 칸이 함께 쓴다.
 * 11/30 「값만 보이고 연필로 고치기」: 분류 · 프로젝트는 평소 값만 보이고, 연필을 켜야 고르기가 나온다.
 * 둘 다 고르는 즉시 저장하는 칸이라 연필을 끌 때 저장할 것(보내지 않은 글)이 없다 — 연필은 고치기 단추를 보이고 감출 뿐이다.
 */
export function PaperInfoPane({ paper, projects, ctx, opened, headClass, onSaved }: {
  paper: PaperRow | undefined; projects: { id: string; title: string }[]; ctx: Ctx; opened?: boolean
  /** 머리줄에 더할 class (연 논문의 칸은 kh-info-head) */
  headClass?: string
  onSaved(m: string): void
}) {
  const [editing, setEditing] = useState(false)
  useEffect(() => setEditing(false), [paper?.key])
  return <>
    <div className={`rs-head rs-name${headClass ? ` ${headClass}` : ''}`} data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{t('정보', 'Info')}</span>
      {paper && <IconButton on={editing} data-ui="정보 고치기" aria-pressed={editing}
        data-tip={editing ? t('편집 완료', 'Done editing') : t('수정 — 분류와 프로젝트', 'Edit subjects and projects')} aria-label={t('수정 — 분류와 프로젝트', 'Edit subjects and projects')}
        onClick={() => setEditing((on) => !on)}>{Icon.pencil}</IconButton>}
    </div>
    {paper && <PaperInfo paper={paper} projects={projects} ctx={ctx} opened={opened} editing={editing} onSaved={onSaved} />}
  </>
}

const AGENT_ONLY: RightMode[] = ['agent'], INFO_AND_AGENT: RightMode[] = ['info', 'agent']
/** 논문 목록의 오른쪽 칸 목록: 고른 논문이 있을 때만 정보 칸이 있다 (11/28 틀 「내용이 없는 칸은 버튼을 보이지 않는다, 빈 칸을 열어 두지 않는다」).
 *  사이드바가 열려 있어도 보일 것이 없으면(hidden) 오른쪽 레일은 어느 칸에도 불을 켜지 않는다 */
export function PaperListSlots({ picked, hidden }: { picked: boolean; hidden: boolean }) {
  useRightSlotsOwner(picked ? INFO_AND_AGENT : AGENT_ONLY)
  useRightHiddenOwner(hidden)
  return null
}

/** PDF가 없고 arXiv 번호가 있으면 받는다: 첫 논문 PDF 폴더에 <키>.pdf로 (10/7 19:12 "논문 추가 요청") */
function FetchPdf({ paper, onSaved }: { paper: PaperRow; onSaved(m: string): void }) {
  const [busy, setBusy] = useState(false)
  const fetchPdf = async () => {
    setBusy(true)
    try {
      const r = await papersApi.add(paper.eprint!)
      onSaved(r.pdf ? t(`PDF를 받았습니다 — ${paper.title}`, `Downloaded the PDF: ${paper.title}`) : r.pdfError ? t(`PDF를 받지 못했습니다 — ${r.pdfError}`, `Could not download the PDF: ${r.pdfError}`) : t('먼저 설정 › 논문 PDF 폴더를 정해 주세요', 'First set Settings › Paper PDF folder'))
      announce()
    } catch (e) { onSaved(t(`PDF를 받지 못했습니다 — ${(e as Error).message}`, `Could not download the PDF: ${(e as Error).message}`)) } finally { setBusy(false) }
  }
  return <Button sm primary disabled={busy} title={t(`arXiv ${paper.eprint}에서 PDF를 받아 논문 PDF 폴더에 둡니다`, `Download the PDF from arXiv ${paper.eprint} into the paper PDF folder`)} onClick={() => void fetchPdf()}>{busy ? t('받는 중…', 'Downloading…') : t('arXiv에서 PDF 받기', 'Download PDF from arXiv')}</Button>
}

/** arXiv 번호가 없는 논문의 arXiv 판 후보 (10/11 12:46): 맞는 것을 골라야 bib에 적는다. 잘못 이어지지 않게 저절로 적지 않는다 */
function FindArxiv({ paper, onClose, onSaved }: { paper: PaperRow; onClose(): void; onSaved(m: string): void }) {
  const [list, setList] = useState<ArxivCandidate[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  useEffect(() => {
    let live = true
    papersApi.findArxiv(paper.key).then((r) => { if (live) setList(r.candidates) }, (e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [paper.key])
  const choose = async (c: ArxivCandidate) => {
    setBusy(c.eprint)
    try { await papersApi.setEprint(paper.key, c.eprint); onSaved(t(`arXiv 번호를 적었습니다 — ${c.eprint}`, `Saved the arXiv number: ${c.eprint}`)); announce(); onClose() }
    catch (e) { onSaved(t(`arXiv 번호를 적지 못했습니다 — ${(e as Error).message}`, `Could not save the arXiv number: ${(e as Error).message}`)) } finally { setBusy('') }
  }
  return (
    <div className="pl-ax" data-ui="arXiv 후보">
      <div className="pl-ax-head"><span className="rs-label">{t('arXiv 후보', 'arXiv candidates')}</span><span className="sp" /><IconButton aria-label={t('닫기', 'Close')} data-tip={t('닫기', 'Close')} onClick={onClose}>{Icon.x}</IconButton></div>
      {error ? <p className="pl-ax-msg bad">{error}</p>
        : !list ? <p className="pl-ax-msg muted">{t('찾는 중…', 'Searching…')}</p>
        : !list.length ? <p className="pl-ax-msg muted">{t('arXiv에서 맞는 논문을 찾지 못했습니다.', 'No matching paper found on arXiv.')}</p>
        : list.map((c) => (
          <div key={c.eprint} className="pl-ax-row">
            <div className="pl-ax-title">{c.title}</div>
            <div className="pl-ax-sub muted">{c.authors.slice(0, 3).join(', ')}{c.authors.length > 3 ? ' …' : ''}{c.year ? ` · ${c.year}` : ''}</div>
            <div className="pl-ax-acts">
              <TextButton href={`https://arxiv.org/abs/${c.eprint}`} target="_blank" rel="noreferrer">arXiv {c.eprint}</TextButton>
              {c.match === 'doi' && <span className="muted">{t('DOI 같음', 'Same DOI')}</span>}
              <span className="sp" />
              <Button sm disabled={!!busy} onClick={() => void choose(c)}>{busy === c.eprint ? t('적는 중…', 'Saving…') : t('이 번호 적기', 'Use this number')}</Button>
            </div>
          </div>
        ))}
    </div>
  )
}

/**
 * 고른 논문의 정보 (11/30 문서 정보 칸 한 양식, 사용자 결정 「화면 결정 모음」 8d–8f):
 * 맨 위 공통 절 「기본정보」(이름 · 종류 · 파일 · 고친 때. 논문은 본문에 큰 제목이 없어 이름을 보인다),
 * 그 아래 논문만의 절 「서지」(저자 · 연도 · 출처 · arXiv · DOI · PDF)와 「연결」(분류 · 프로젝트 · 기록). 모두 한 줄 값이라 접지 않는다.
 * 빈 칸은 숨기고, 연필을 켜면 고칠 수 있는 빈 칸(분류 · 프로젝트)만 「없음 ＋」로 보인다. PDF 열기 · 받기 · arXiv 찾기는 PDF 칸 안.
 */
export function PaperInfo({ paper, projects, ctx, opened, editing = false, onSaved }: { paper: PaperRow; projects: { id: string; title: string }[]; ctx: Ctx; opened?: boolean; editing?: boolean; onSaved(m: string): void }) {
  const { tree } = useSubjects()
  const [adding, setAdding] = useState(false)
  const [finding, setFinding] = useState(false)
  useEffect(() => { setFinding(false); setAdding(false) }, [paper.key])
  useEffect(() => { if (!editing) setAdding(false) }, [editing])
  // 고친 때: 그 논문이나 papers.yaml(hash)이 바뀌면 다시 받는다
  const last = useLastChange(`${paper.key}|${paper.subjectsHash}|${paper.eprint ?? ''}`, () => papersApi.lastChange(paper.key))
  const manual = paper.projects.filter((p) => !paper.autoProjects.includes(p))
  const save = async (next: string[]) => {
    try { await papersApi.setProjects(paper.key, next); announce() } catch (e) { onSaved(t(`프로젝트를 바꾸지 못했습니다: ${(e as Error).message}`, `Could not change projects: ${(e as Error).message}`)) }
  }
  const free = projects.filter((p) => !paper.projects.includes(p.id))
  const hasPdf = paper.pdf.where !== 'none'
  const pdfActs = [
    !opened && hasPdf && <Button key="open" sm primary title={paper.pdf.where === 'cloud' ? t('클라우드에만 있으면 여는 동안 이 컴퓨터가 받아 옵니다', 'If it is only in the cloud, this computer downloads it while opening') : undefined} onClick={() => openPdf(paper)}>{t('열기', 'Open')}</Button>,
    !opened && !hasPdf && paper.eprint && <FetchPdf key="fetch" paper={paper} onSaved={onSaved} />,
    !paper.eprint && paper.kind === 'paper' && !finding && <TextButton key="find" title={t('제목과 첫 저자로 arXiv 판을 찾습니다. 고른 번호만 references.bib에 적습니다', 'Search arXiv by title and first author. Only the number you choose is written to references.bib')} onClick={() => setFinding(true)}>{t('arXiv 찾기', 'Find on arXiv')}</TextButton>,
    !paper.eprint && !paper.doi && !hasPdf && <PdfElsewhere key="elsewhere" title={paper.title} />,
  ].filter(Boolean)
  const pdf = <>
    {hasPdf
      ? <span className="mono" title={paper.pdf.file}>{paper.pdf.file?.split('/').filter(Boolean).pop()}{paper.pdf.where === 'cloud' ? t(' (클라우드)', ' (cloud)') : ''}</span>
      : <span className="muted">{t('없음', 'None')}</span>}
    {pdfActs.length > 0 && <InfoActs>{pdfActs}</InfoActs>}
  </>
  // 문헌노트 (12/12 시안 3판): 문헌 라이브러리에서 만든다. 문헌노트 화면은 프로젝트 안에서 열리므로 이 논문의 프로젝트(없으면 첫 프로젝트)에서 연다
  const home = paper.projects[0] ?? projects[0]?.id
  const [making, setMaking] = useState(false)
  const openNote = (id: string) => { if (home) go({ page: 'paper', rid: home, id }) }
  const makeNote = () => {
    setMaking(true)
    api.createPaper(null, paper.key).then((r) => { if (r.created) onSaved(t('문헌노트를 만들었습니다', 'Created the literature note')); announce(); openNote(r.id) })
      .catch((err: Error) => onSaved(err.message)).finally(() => setMaking(false))
  }
  const note = paper.note
    ? (home ? <TextButton onClick={() => openNote(paper.note!)}>{t('열기', 'Open')}</TextButton> : <span className="muted">{t('있음', 'Yes')}</span>)
    : <Button sm disabled={making} title={t('요약 · 핵심 주장 · 방법 · 질문 틀로 공유 라이브러리에 만듭니다', 'Creates it in the shared library with summary, key claims, method and questions')} onClick={makeNote}>{making ? t('만드는 중', 'Creating') : t('＋ 만들기', '＋ Create')}</Button>
  const subjectIds = tree?.enabled ? (paper.subjects ?? []).filter((id) => tree.items.some((s) => s.id === id)) : []
  const subjects = !tree?.enabled ? undefined
    : editing ? <SubjectPicker key={paper.key} tree={tree} value={paper.subjects ?? []} onChange={async (ids) => {
      try { await subjectsApi.paper(paper.key, ids, paper.subjectsHash!); onSaved(t('분류를 고쳤습니다', 'Updated subjects')) } finally { announce() }
    }} />
    : subjectIds.length > 0 ? <SubjectNames tree={tree} value={subjectIds} /> : undefined
  const chips = (
    <span className="pl-rs-chips">
      {paper.projects.map((id) => (
        <Tag key={id} label title={paper.autoProjects.includes(id) ? t('이 프로젝트의 bib에 있어서 자동으로 이어졌습니다', 'Linked automatically because it is in this project\'s bib') : undefined}>
          {ctx.projectTitle(id)}
          {editing && !paper.autoProjects.includes(id) && <button className="pl-chip-x" aria-label={t(`${ctx.projectTitle(id)} 제거`, `Remove ${ctx.projectTitle(id)}`)} onClick={() => void save(manual.filter((x) => x !== id))}>×</button>}
        </Tag>
      ))}
      {editing && !paper.projects.length && <span className="muted">{t('없음', 'None')}</span>}
      {editing && free.length > 0 && !adding && <Button sm onClick={() => setAdding(true)}>{t('＋ 추가', '＋ Add')}</Button>}
      {editing && adding && (
        <Select autoFocus value="" aria-label={t('프로젝트 고르기', 'Choose project')} onBlur={() => setAdding(false)} onChange={(e) => { setAdding(false); if (e.target.value) void save([...manual, e.target.value]) }}>
          <option value="">{t('프로젝트 고르기', 'Choose project')}</option>
          {free.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </Select>
      )}
    </span>
  )
  return (
    <div className={`rs-scroll note-info pl-rs-body${editing ? ' editing' : ''}`}>
      <BasicInfo
        name={<PaperTitle title={paper.title} />}
        kind={paper.kind === 'book' ? t('책', 'Book') : t('논문', 'Paper')}
        file={<><code>references.bib</code> · <code title={t('references.bib에서 이 논문의 키', 'The key of this paper in references.bib')}>{paper.key}</code></>}
        changed={lastChangeText(last)}
      />
      <InfoFacts label={t('서지', 'Citation')} ui="서지" rows={[
        ['저자', t('저자', 'Authors'), paper.authors.join(', ')],
        ['연도', t('연도', 'Year'), paper.year],
        ['출처', t('출처', 'Venue'), paper.venue],
        ['arXiv', 'arXiv', paper.eprint && <TextButton href={`https://arxiv.org/abs/${paper.eprint}`} target="_blank" rel="noreferrer">{paper.eprint}</TextButton>],
        ['DOI', 'DOI', paper.doi && <TextButton href={`https://doi.org/${paper.doi}`} target="_blank" rel="noreferrer">{paper.doi}</TextButton>],
        ['PDF', 'PDF', pdf],
      ]} />
      {finding && !paper.eprint && <FindArxiv key={paper.key} paper={paper} onClose={() => setFinding(false)} onSaved={onSaved} />}
      <InfoFacts label={t('연결', 'Connections')} ui="연결" rows={[
        ['분류', t('분류', 'Subject'), subjects],
        ['프로젝트', t('프로젝트', 'Projects'), (editing || paper.projects.length > 0) && chips],
        ['문헌노트', t('문헌노트', 'Literature note'), note],
        ['기록', t('기록', 'Records'), paper.comments > 0 && t(`${paper.comments}개${paper.waiting ? ` · 답 기다리는 질문 ${paper.waiting}` : ''}`, `${paper.comments}${paper.waiting ? ` · questions awaiting answers ${paper.waiting}` : ''}`)],
      ]} />
    </div>
  )
}

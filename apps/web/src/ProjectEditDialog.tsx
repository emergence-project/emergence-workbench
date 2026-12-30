import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { api, ConflictError, LIMITS, type ProjectColor, type ResearchApi, type ResearchListItem, type ResearchSummary } from './api'
import { CardEditDialog } from './CardEditDialog'
import { CardImageField, CardImagePicker } from './CardImagePicker'
import { ProjectCard } from './HomeProjectCard'
import { charCount, PROJECT_DESCRIPTION_MAX, type ProjectFormats } from '@rw/core'
import type { InfoPatch } from '@rw/core/contract/projectInfoCard'
import { PROJECT_SUMMARY_MAX, type InfoBody, type ProjectChatStart } from '@rw/core/contract/research'
import { useKinds } from './KindPick'
import { builtInKind, kindId, kindName, kindRowName } from './projectProfile'
import { ProjectStartRows } from './StartRows'
import { ListArea } from './parts/ListArea'
import { isDialogHostDisplayed } from './dialogVisibility'
import { autoProjectColor, PROJECT_COLOR_HEX, PROJECT_COLOR_LABEL, projectColor, projectColorChoices } from './format'
import { formatsPatch, ProjectFormatFields } from './madeFormats'
import { projectTextState, readProjectEditSnapshot } from './projectEdit'
import { ProjectProfileFields, ProjectRailCheck, type ProfilePatch } from './ProjectProfileFields'
import { t } from './i18n'
import { forgetKept, useKept } from './keptEdit'

/**
 * 프로젝트 첫 화면과 정보 화면의 공용 고치기 창: 이름 · 설명 · 시작일 · 카드 그림(research.yaml)과
 * 유형 · 분야 · 진행 상태 · 색 · 새 대화의 시작 값(이 컴퓨터의 설정)을 함께 고친다. 카드 그림 · 색 · 시작일은 오른쪽 미리보기 바로 아래에 있다 (10/10 A안). 읽은 값과 해시를 짝지어 바깥 수정을 보호한다.
 */
export function ProjectEditDialog({ rapi, summary, listed, all, pc, last, draft, onProfile, onChanged, onSaved, onDone }: {
  rapi: ResearchApi
  /** 에이전트가 제안한 값으로 채워 연다 (AgentInfoCard.tsx, 12/23). id = 카드, note = 창에 보일 알림 */
  draft?: { id: string; values: InfoPatch; note?: string }
  summary: ResearchSummary
  listed: ResearchListItem
  all: ResearchListItem[]
  pc: string
  last?: number
  onProfile(patch: ProfilePatch, message: string): Promise<void>
  onChanged(): void
  onSaved(message: string): void
  onDone(): void
}) {
  // Esc · 취소로 닫아도 고치던 칸이 남는다 (keptEdit.ts)
  // 제안으로 연 창의 고침은 카드마다 따로 남긴다: 사용자가 이 창에서 고치던 것과 섞이지 않게
  const scope = `project:${listed.id}${draft ? `:card:${draft.id}` : ''}`
  const opened = summary.research
  const v = draft?.values
  const [title, setTitle] = useKept(scope, 'title', v?.title ?? opened.title)
  const [question, setQuestion] = useKept(scope, 'question', v?.question ?? opened.question)
  const [brief, setBrief] = useKept(scope, 'summary', v?.summary ?? opened.summary ?? '')
  const [started, setStarted] = useKept(scope, 'started', opened.started)
  const [image, setImage] = useKept(scope, 'image', v?.image ?? opened.image ?? '')
  // 고유 폴더는 에이전트가 제안했을 때만 보이는 칸이다 (12/28): 한 줄에 하나
  const [folders, setFolders] = useKept(scope, 'folders', (v?.folders ?? []).join('\n'))
  // 에이전트가 만드는 형식: 고른 칸만 있다 (명세 163)
  const [formats, setFormats] = useKept<ProjectFormats>(scope, 'formats', opened.outputFormats ?? {})
  // 파일을 읽은 뒤 견줄 열 때의 값과 칸 설정 함수, 제안한 값 (처음 그린 때의 것으로 충분하다)
  const atOpen = useRef({ opened, v, setTitle, setQuestion, setBrief, setStarted, setImage, setFormats })
  const kinds = useKinds()
  const [pickingImage, setPickingImage] = useState(false)
  const [profile, setProfile] = useKept<{ /** 고른 유형의 id. null이면 그대로 */ kindId: string | null; chat: ProjectChatStart; fields: string[]; state: ResearchListItem['state']; rail: boolean; color: ProjectColor | null }>(scope, 'profile', { kindId: v?.kind ?? null, chat: listed.chat ?? {}, fields: v?.fields ?? listed.fields, state: v?.state ?? listed.state, rail: listed.rail, color: v?.color !== undefined ? v.color : listed.color ?? null })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const base = useRef({ ...summary.research, image: summary.research.image ?? '' })
  const [baseHash, setBaseHash] = useState<string | null>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const loaded = !!baseHash
  useEffect(() => {
    if (loaded && isDialogHostDisplayed(nameInput.current)) nameInput.current?.focus()
  }, [loaded])
  useEffect(() => {
    let active = true
    setBaseHash(null)
    readProjectEditSnapshot(rapi).then(({ research, hash }) => {
      if (!active) return
      base.current = { ...research, image: research.image ?? '' }
      // 고치던 칸은 그대로 두고, 파일에서 바뀐 칸만 새 값으로 (되살린 고침이 바깥 수정을 덮지 않게)
      const fresh = (now: string, was: string, set: Dispatch<SetStateAction<string>>) => set((cur) => (cur === was || now !== was ? now : cur))
      const { opened: was0, v: put, setTitle: sT, setQuestion: sQ, setBrief: sB, setStarted: sS, setImage: sI, setFormats: sF } = atOpen.current
      // 제안으로 채운 칸은 제안한 값을 그대로 둔다 (다른 곳에서 바뀌었으면 draft.note가 알린다)
      if (put?.title === undefined) fresh(research.title, was0.title, sT)
      if (put?.question === undefined) fresh(research.question, was0.question, sQ)
      if (put?.summary === undefined) fresh(research.summary ?? '', was0.summary ?? '', sB)
      if (put?.image === undefined) fresh(research.image ?? '', was0.image ?? '', sI)
      fresh(research.started, was0.started, sS)
      if (JSON.stringify(research.outputFormats) !== JSON.stringify(was0.outputFormats)) sF(research.outputFormats ?? {})
      setBaseHash(hash)
    }).catch((e: Error) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [rapi])
  const { counts, valid } = projectTextState(title, question, base.current ? { title: base.current.title, description: base.current.question } : undefined)
  const briefCount = charCount(brief), briefOk = briefCount <= PROJECT_SUMMARY_MAX
  const typeId = profile.kindId ?? kindId(listed, kinds), typeRow = kinds?.find((k) => k.id === typeId)
  const typeName = typeRow ? kindRowName(typeRow) : profile.kindId ?? kindName(listed)
  const canSave = !busy && !!baseHash && valid && briefOk
  const saving = useRef(false)
  const save = async () => {
    if (!canSave || saving.current) return
    const trimmed = title.replace(/\s+/g, ' ').trim()
    if (!trimmed) { setError(t('이름이 비어 있습니다', 'The name is empty')); return }
    saving.current = true
    setBusy(true); setError(null)
    try {
      const info: { title?: string; question?: string; summary?: string; started?: string; image?: string; folders?: string[]; outputFormats?: InfoBody['outputFormats'] } = {}
      const lines = folders.split('\n').map((x) => x.trim()).filter(Boolean)
      if (v?.folders && lines.join('\n') !== (base.current.folders ?? []).join('\n')) info.folders = lines
      if (trimmed !== base.current.title) info.title = trimmed
      if (question.trim() !== base.current.question) info.question = question.trim()
      if (brief.trim() !== (base.current.summary ?? '')) info.summary = brief.trim()
      if (started.trim() !== base.current.started) info.started = started.trim()
      if (image.trim() !== base.current.image) info.image = image.trim()
      const made = formatsPatch(base.current.outputFormats ?? {}, formats)
      if (made) info.outputFormats = made
      if (Object.keys(info).length) {
        if (!baseHash) throw new Error(t('research.yaml을 아직 읽지 못했습니다. 잠시 뒤 다시 저장해 주세요', 'research.yaml has not been read yet. Try saving again in a moment'))
        const r = await rapi.setInfo(info, baseHash)
        // 다음 저장(아래 유형 저장이 실패해 다시 누를 때)은 방금 쓴 것을 기준으로
        setBaseHash(r.hash)
        const { outputFormats: _, ...text } = info
        base.current = { ...base.current, ...text, outputFormats: formats }
        onChanged()
      }
      const patch: ProfilePatch = {}
      if (typeId !== kindId(listed, kinds)) { if (builtInKind(typeId)) patch.kind = typeId; else patch.kindName = typeId }
      if (JSON.stringify(profile.chat) !== JSON.stringify(listed.chat ?? {})) patch.chat = Object.keys(profile.chat).length ? profile.chat : null
      if (profile.fields.join('\u0000') !== listed.fields.join('\u0000')) patch.fields = profile.fields
      if (profile.state !== listed.state) patch.state = profile.state
      if (profile.rail !== listed.rail) patch.rail = profile.rail
      if (profile.color !== (listed.color ?? null)) patch.color = profile.color
      if (Object.keys(patch).length) await onProfile(patch, t('저장했습니다 — 유형 · 분야 · 진행 상태는 이 컴퓨터의 설정에', 'Saved. Type, field and status go to this computer\'s settings'))
      else if (Object.keys(info).length) onSaved(t('저장했습니다 — workbench/research.yaml', 'Saved to workbench/research.yaml'))
      forgetKept(scope)
      onDone()
    } catch (e) {
      setError(e instanceof ConflictError ? t('다른 곳에서 research.yaml이 바뀌었습니다. 다시 열어 고쳐 주세요', 'research.yaml changed elsewhere. Reopen it and edit again') : (e as Error).message)
    } finally { saving.current = false; setBusy(false) }
  }
  const auto = autoProjectColor(listed.id, all)
  const shown = profile.color ? projectColor(listed.id, profile.color) : auto
  const swatches = (
    <span className="td-sws" role="radiogroup" aria-label={t('프로젝트 색', 'Project color')}>
      <button type="button" role="radio" aria-checked={!profile.color} className={`td-sw-auto${profile.color ? '' : ' on'}`} style={{ ['--sw' as string]: auto }}
        title={t('자동: 다른 프로젝트와 겹치지 않는 색', 'Auto: a color no other project uses')} onClick={() => setProfile((cur) => ({ ...cur, color: null }))}><i aria-hidden />{t('자동', 'Auto')}</button>
      {projectColorChoices(all.filter((r) => r.id !== listed.id), profile.color).map((c) => (
        <button key={c} type="button" role="radio" aria-checked={profile.color === c} className={`td-sw solid${profile.color === c ? ' on' : ''}`} style={{ ['--sw' as string]: PROJECT_COLOR_HEX[c] }}
          aria-label={`${t('프로젝트 색', 'Project color')}: ${PROJECT_COLOR_LABEL[c]}`} title={PROJECT_COLOR_LABEL[c]} onClick={() => setProfile((cur) => ({ ...cur, color: c }))} />
      ))}
    </span>
  )
  return (<>
    <CardEditDialog title={t('프로젝트 수정', 'Edit project')} location={`${t('홈', 'Home')} › ${summary.research.title}`} pc={shown} ui="프로젝트 고치기 칸"
      className="project-dialog" canSave={canSave} onClose={() => { if (!saving.current) onDone() }} onSave={() => void save()} preview={
        <ProjectCard preview pc={shown} r={{ ...listed, ...profile, kindName: typeName, color: profile.color ?? undefined, title: title.trim() }} question={brief.trim() || question} image={image.trim()}
          last={last} />
      } lower={
        <fieldset className="td-fields" disabled={busy || !baseHash}>
          <ProjectProfileFields kind={typeId} kindName={typeName} fields={profile.fields} state={profile.state} all={all}
            onChange={(p) => setProfile((cur) => ({ ...cur, ...p }))} onKind={(id) => setProfile((cur) => ({ ...cur, kindId: id }))} />
        </fieldset>
      } wide={
        <fieldset className="td-fields" disabled={busy || !baseHash}><ProjectFormatFields value={formats} onChange={setFormats} />
          <div className="set-rows" data-ui="프로젝트 새 대화 설정"><ProjectStartRows value={profile.chat} onChange={(chat) => setProfile((cur) => ({ ...cur, chat }))} /></div></fieldset>
      } foot={
        <fieldset className="td-fields" disabled={busy || !baseHash}>
          <ProjectRailCheck state={profile.state} rail={profile.rail} onChange={(p) => setProfile((cur) => ({ ...cur, ...p }))} />
        </fieldset>
      } look={<>
        <div className="td-row">
          <span className="td-rl">{t('카드 그림', 'Card image')}</span>
          <CardImageField value={image} legacyUrl={api.imageUrl(listed.id, image)} ui="프로젝트 카드 그림" disabled={busy || !baseHash} onOpen={() => setPickingImage(true)} onChange={setImage} />
        </div>
        <div className="td-row" data-ui="프로젝트 색">
          <span className="td-rl">{t('색', 'Color')}</span>
          {swatches}
        </div>
        <label className="td-row">
          <span className="td-rl">{t('시작일', 'Start date')}</span>
          <input type="date" className="td-in" value={started} disabled={busy || !baseHash} aria-label={t('시작일', 'Start date')} data-ui="프로젝트 시작일" onChange={(e) => setStarted(e.target.value)} />
        </label>
      </>}>
      <fieldset className="td-fields" disabled={busy || !baseHash}>
        <label className="td-f">
          <span className="td-lab"><span>{t('이름', 'Name')}</span><span className={`td-n${counts.title > LIMITS.title ? ' over' : ''}`}>{counts.title} / {LIMITS.title}</span></span>
          <input ref={nameInput} className="td-in" value={title} aria-label={t('프로젝트 이름', 'Project name')} data-ui="프로젝트 이름" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="td-f">
          <span className="td-lab"><span>{t('짧은 설명', 'Short description')}</span><span className={`td-n${briefOk ? '' : ' over'}`}>{briefCount} / {PROJECT_SUMMARY_MAX}</span></span>
          <input className="td-in" value={brief} aria-label={t('짧은 설명', 'Short description')} data-ui="프로젝트 짧은 설명" placeholder={t('선택 · 카드에 보입니다', 'Optional · shown on the card')} onChange={(e) => setBrief(e.target.value)} />
        </label>
        <label className="td-f grow">
          <span className="td-lab"><span>{t('설명', 'Description')}</span><span className={`td-n${counts.description > PROJECT_DESCRIPTION_MAX ? ' over' : ''}`}>{counts.description.toLocaleString('en')} / {PROJECT_DESCRIPTION_MAX.toLocaleString('en')}</span></span>
          {/* The @ · [[ menu is ListArea's own (RefMenu.tsx). A second menu drawn here would open beside it and lose the keys to it */}
          <div className="note-link-area"><ListArea grow rid={listed.id} className="td-in td-ta" rows={4} value={question} aria-label={t('설명', 'Description')} data-ui="프로젝트 설명" placeholder={t('이 프로젝트의 목표 · 범위 · 지금 단계. ‘- ’로 목록, $…$로 수식, @로 노트 링크.', 'The goal, scope and current stage of this project. ‘- ’ for a list, $…$ for math, @ for a note link.')}
            onText={setQuestion} /></div>
        </label>
        {v?.folders && <label className="td-f">
          <span className="td-lab"><span>{t('고유 폴더', 'Own folders')}</span></span>
          <textarea className="td-in td-ta" rows={3} value={folders} aria-label={t('고유 폴더', 'Own folders')} data-ui="프로젝트 고유 폴더" placeholder={t('한 줄에 하나: 폴더 — 설명', 'One per line: folder — description')} onChange={(e) => setFolders(e.target.value)} />
        </label>}
      </fieldset>
      {!baseHash && !error && <p className="td-help" role="status">{t('프로젝트 정보를 읽는 중…', 'Reading project info…')}</p>}
      {draft?.note && <p className="td-err" role="status" data-ui="제안과 달라진 칸">{draft.note}</p>}
      {error && <p className="td-err" role="alert">{error}</p>}
    </CardEditDialog>
    {pickingImage && <CardImagePicker rid={listed.id} project={title} pc={pc} value={image} onChange={setImage} onClose={() => setPickingImage(false)} />}
  </>)
}

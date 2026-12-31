import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { charCount } from '@rw/core'
import { PROJECT_SUMMARY_MAX } from '@rw/core/contract/research'
import { api, FolderTaken, githubRepos, inspectFolder, LIMITS, pickFolder, type ProjectColor, type ResearchListItem } from './api'
import { useProjectHandoff } from './ProjectHandoff'
import { CardImageField, CardImagePicker } from './CardImagePicker'
import { homeShort } from './EnvNetwork'
import { FolderIcon } from './fileIcons'
import { flash } from './flash'
import { projectColorChoices, PROJECT_COLOR_HEX, PROJECT_COLOR_LABEL } from './format'
import { ProjectCard } from './HomeProjectCard'
import { t } from './i18n'
import { KindPick, useKinds } from './KindPick'
import { cloneOnce, cloneTaken, createProject, draftKey, draftValid, failedText, fillProject, folderErrors, foundIn, freshDraft, newDrafts, openFound, touched, type Draft, type Source } from './newProject'
import { NewProjectAdvanced } from './NewProjectAdvanced'
import { NewProjectStart } from './NewProjectStart'
import { AddRow } from './parts/AddRow'
import { Button, TextButton } from './parts/Button'
import { cx } from './parts/cx'
import { Dialog } from './parts/Dialog'
import { ListArea } from './parts/ListArea'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { PickChip } from './parts/PickChip'
import { LowSetRow } from './parts/SetRow'
import { usePhone } from './phoneLayout'
import { ProjectFields } from './ProjectFields'
import { builtInKind, kindId, kindName, kindRowName } from './projectProfile'
import { RecentlyRemoved } from './projectRemove'
import { qk } from './queries'
import { RepoPick } from './RepoPick'
import type { RegisterDraft } from './router'

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** 폴더 이름 (경로의 끝) */
const nameOf = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p
/** 한글 조합을 끝내는 Enter는 보내지 않는다 (조합 중 Enter가 두 번 들어오는 브라우저가 있다) */
const enter = (e: KeyboardEvent, ok: boolean, run: () => void) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (ok) run() } }
/** 글자 수: 한도에 가까울 때만 보인다 */
const NEAR = 20
function Near({ n, max }: { n: number; max: number }) {
  return n >= max - NEAR ? <span className={cx('td-n', n > max && 'over')}>{n} / {max}</span> : null
}

/**
 * 새 프로젝트 (명세 171, 12/30 정한 시안): 기본 정보 → 시작 준비 → 고급 설정(들르지 않아도 된다). 제목만 꼭 적는다.
 * 「에이전트와 만들기」는 만든 뒤 주 대화를 열고(how = 'agent'), 「바로 만들기」는 첫 화면을 연다.
 * 폴더는 한 줄이다: 처음에는 제목 이름의 새 폴더이고, ⋯에서 저장 위치 · 이 컴퓨터 폴더 · GitHub 저장소로 바꾼다. 저장소는 만들 때 받는다.
 * 고른 곳에 프로젝트가 이미 있으면 그 내용을 고칠 수 없게 보이고, 새로 만들지 않고 그대로 연다
 */
export function RegisterDialog({ sandbox, onClose, onRegistered, tutorial, single = tutorial, draft }: {
  sandbox?: boolean; onClose(): void
  /** 만들었거나 열었거나 되돌렸다. how = 'agent'면 주 대화를 연다 */
  onRegistered(id: string, how?: 'agent', context?: string): void
  /** 시작하기 ②에서 연 창: 첫 화면에서 바로 만든다 */
  tutorial?: boolean
  /** 만드는 버튼을 「만들기」 하나로: 다음 일이 이미 정해진 곳(시작하기, 중앙의 프로젝트 제안 카드) */
  single?: boolean
  /** 에이전트 답의 링크나 제안이 채운 칸 (12/14 피드백 14:44). 만들기는 사용자가 누른다 */
  draft?: RegisterDraft
}) {
  const client = useQueryClient(), phone = usePhone()
  const key = draftKey(draft)
  const [first] = useState(() => freshDraft(draft))
  const [d, setD] = useState<Draft>(() => ({ ...(newDrafts.get(key) ?? first), step: 1 }))
  const set = (patch: Partial<Draft>) => setD((cur) => ({ ...cur, ...patch }))
  /** wait = 저장소를 받는 중, fail = 받지 못함, make = 만드는 중 */
  const [run, setRun] = useState<'wait' | 'fail' | 'make'>()
  const [error, setError] = useState('')
  /** 받지 못한 까닭의 원문 (안내에 가리키면 보인다) */
  const [why, setWhy] = useState('')
  const [choosing, setChoosing] = useState(false)
  const [over, setOver] = useState<'repo' | 'image' | 'removed'>()
  /** 경로 적기: 폰이거나 폴더 고르기 창을 띄우지 못하는 컴퓨터에서만 */
  const [typed, setTyped] = useState<{ what: 'pick' | 'parent'; text: string }>()
  const live = useRef(true), made = useRef(false)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  useEffect(() => { if (made.current) return; if (touched(d, first)) newDrafts.set(key, d); else newDrafts.delete(key) }, [d, first, key])

  const all = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches ?? []
  const place = useQuery({ queryKey: qk.githubRepos, queryFn: githubRepos }).data
  const removed = useQuery({ queryKey: qk.removedProjects, queryFn: () => api.removedProjects() }).data?.removed ?? []
  const kinds = useKinds()

  const src = d.source, found = foundIn(src), errors = folderErrors(src)
  const home = (src.kind === 'folder' ? src.ins.home : undefined) ?? place?.home
  const short = (p: string) => (home ? homeShort(home, p) : p)
  const parent = d.parent ?? place?.parent
  // 있는 프로젝트를 고르면 그 내용을 보이고, 다른 폴더로 바꾸면 적던 것이 돌아온다 (적던 것은 d에 그대로 있다)
  const kindNow = kinds?.find((k) => k.id === d.kind)
  const shown = found
    ? { title: found.title, summary: found.summary || found.question, kind: found.kind ?? 'research' as const, kindName: found.kindName, fields: found.fields ?? [], image: '' }
    : { title: d.title, summary: d.summary, kind: d.kind === 'work' ? 'work' as const : 'research' as const, kindName: kindNow ? kindRowName(kindNow) : builtInKind(d.kind) ? undefined : d.kind, fields: d.fields, image: d.image }
  const color = found ? found.color : d.color
  const auto = projectColorChoices(all)[0]!
  const colors = found ? [color ?? auto] : projectColorChoices(all, d.color)
  const pc = color ? PROJECT_COLOR_HEX[color] : PROJECT_COLOR_HEX[auto]
  const busy = run === 'wait' || run === 'make'
  const handoff = useProjectHandoff(!found && !single && d.step === 2 && !d.about, d.title.trim(), d.summary.trim(), about => set({ about }))
  const can = !handoff.pending && !busy && !choosing && (found ? !errors.length : draftValid(d))

  /** 폴더를 바꾼다. 비어 있거나 앞서 폴더 이름으로 채운 제목만 새 이름으로 채운다 */
  const move = (source: Source, name = '') => {
    setRun(undefined); setError(''); setTyped(undefined); setOver(undefined)
    setD((cur) => { const mine = !!cur.title.trim() && cur.title !== cur.filled; return { ...cur, source, ...(!mine && { title: name || first.title, filled: name || undefined }) } })
  }
  /** 새 프로젝트로 이어 갈 수 있는 폴더면 true. 이미 프로젝트가 있거나 등록할 수 없으면 그 내용을 보이고 멈춘다 */
  const pick = async (path: string): Promise<boolean> => {
    setError('')
    try { const ins = await inspectFolder(path), source: Source = { kind: 'folder', ins }, there = !!foundIn(source); move(source, there ? '' : ins.suggestedTitle); return !there && !folderErrors(source).length } catch (e) { setError(messageOf(e)); return false }
  }
  const settle = (what: 'pick' | 'parent', path: string) => { if (what === 'pick') return void pick(path); setTyped(undefined); set({ parent: path }) }
  const finder = async (what: 'pick' | 'parent') => {
    const start = what === 'pick' && src.kind === 'folder' ? src.ins.path : parent
    if (phone) return setTyped({ what, text: start ?? '' })
    setChoosing(true); setError('')
    try { const r = await pickFolder(start); if (r.path) settle(what, r.path) } catch (e) { setError(messageOf(e)); setTyped({ what, text: start ?? '' }) } finally { setChoosing(false) }
  }

  const close = () => { if (run !== 'make') onClose() }
  /** 끝났다: 적던 것을 지우고 그 프로젝트로 */
  const finish = (rid: string, how?: 'agent') => {
    made.current = true; newDrafts.delete(key)
    if (d.imageFile) URL.revokeObjectURL(d.image)
    void client.invalidateQueries({ queryKey: qk.projectKinds })
    onRegistered(rid, how, how === 'agent' ? d.about.trim().slice(0, 2000) : undefined)
  }
  const make = async (how?: 'agent') => {
    if (!can) return
    let now = d
    setError('')
    if (now.source.kind === 'repo') {
      const { url, repo, parent: into } = now.source
      setRun('wait')
      try {
        const source: Source = { kind: 'folder', ins: await inspectFolder((await cloneOnce(url, into)).path), repo }
        now = { ...now, source }
      } catch (e) {
        if (live.current) { setRun('fail'); setError(e instanceof FolderTaken ? t(`${short(into)}/${nameOf(repo)} 폴더가 이미 있어 받지 않았습니다. 그 폴더를 고르거나 받을 폴더를 바꿔 주세요`, `${short(into)}/${nameOf(repo)} already exists, so nothing was cloned. Pick that folder or change where to clone`) : t(`${repo} 저장소를 받지 못했습니다. 인터넷 연결과 저장소 권한을 확인해 주세요`, `Could not clone ${repo}. Check the internet connection and your access to the repository`)); setWhy(messageOf(e)) }
        return
      }
      // 받는 사이 창을 닫았으면 여기서 멈춘다. 받은 폴더는 적던 것에 이어, 다시 열면 또 받지 않는다
      if (!live.current) { newDrafts.set(key, now); return }
      cloneTaken(url, into)
      set({ source: now.source })
      // 받기 전에 GitHub에 묻지 못한 저장소: 받아 보니 프로젝트가 있으면 만들지 않고 그 내용을 보인다
      if (!found && foundIn(now.source)) { set({ step: 1 }); return setRun(undefined) }
    }
    setRun('make')
    try {
      const ins = now.source.kind === 'folder' ? now.source.ins : undefined
      if (ins && foundIn(now.source)) return finish(await openFound(ins))
      const { rid, failed: unset } = await createProject(now, now.color ?? auto)
      const failed = [...unset, ...await fillProject(rid, now)]
      if (failed.length) flash(failedText(failed))
      finish(rid, how)
    } catch (e) { setError(messageOf(e)); setRun(undefined) }
  }

  // ---------- 폴더 줄 ----------
  const item = {
    parent: { label: t('저장 위치 바꾸기…', 'Change where it is saved…'), ui: '저장 위치 바꾸기', onClick: () => void finder('parent') },
    pick: { label: src.kind === 'folder' && !src.repo ? t('다른 폴더 고르기…', 'Choose another folder…') : t('이 컴퓨터 폴더 고르기…', 'Choose a folder on this computer…'), ui: '이 컴퓨터 폴더 고르기', onClick: () => void finder('pick') },
    repo: { label: src.kind === 'repo' || (src.kind === 'folder' && src.repo) ? t('다른 저장소 고르기…', 'Choose another repository…') : t('GitHub 저장소 고르기…', 'Choose a GitHub repository…'), ui: 'GitHub 저장소 고르기', onClick: () => setOver('repo') },
    fresh: { label: t('새 폴더로 만들기', 'Make a new folder'), ui: '새 폴더로 만들기', onClick: () => move({ kind: 'new' }) },
  } satisfies Record<string, MoreItem>
  const fromRepo = src.kind === 'repo' || (src.kind === 'folder' && !!src.repo)
  const items: MoreItem[] = src.kind === 'new'
    ? [item.parent, item.pick, item.repo, ...(removed.length ? [{ label: t('제거한 프로젝트 되돌리기…', 'Restore a removed project…'), ui: '제거한 프로젝트 되돌리기', divider: true, onClick: () => setOver('removed') }] : [])]
    : fromRepo ? [item.repo, item.pick, item.fresh] : [item.pick, item.repo, item.fresh]
  const row = src.kind === 'new'
    ? { name: d.title.trim() || t('제목과 같은 이름', 'Same name as the title'), desc: parent ? t(`만들 때 ${short(parent)}에 새 폴더로 만듭니다`, `A new folder is made in ${short(parent)} when you create the project`) : t('만들 때 새 폴더로 만듭니다', 'A new folder is made when you create the project') }
    : src.kind === 'repo'
      ? { name: src.repo, desc: ((at: string) => run === 'wait' ? t(`${at}에 받는 중입니다`, `Cloning into ${at}`) : found ? t(`이미 이 앱의 프로젝트입니다. ${at}에 받아 내용 그대로 엽니다`, `Already a project of this app. It is cloned into ${at} and opened as it is`) : t(`만들 때 ${at}에 받습니다`, `Cloned into ${at} when you create the project`))(`${short(src.parent)}/${nameOf(src.repo)}`) }
      : { name: src.repo ?? nameOf(src.ins.path), desc: ((at: string) => found ? t(`이미 이 앱의 프로젝트입니다. ${at}에 있는 내용 그대로 엽니다`, `Already a project of this app. ${at} is opened as it is`) : src.repo ? t(`이미 있는 ${at} 폴더를 씁니다`, `Uses the ${at} folder already here`) : t(`${at} · 있던 파일은 그대로 두고 workbench/ 폴더만 더합니다`, `${at} · Existing files stay; only a workbench/ folder is added`))(short(src.ins.path)) }
  const folder = (
    <div className="np-fold" data-ui="프로젝트 폴더">
      <span className="np-label">{t('폴더', 'Folder')}</span>
      {typed
        ? <AddRow ui="폴더 경로 적기" label="" error={error || undefined}>
          <input className="mono" autoFocus value={typed.text} aria-label={typed.what === 'pick' ? t('폴더 경로', 'Folder path') : t('저장 위치', 'Where to save')} placeholder="/Users/…/my-project" onChange={(e) => setTyped({ ...typed, text: e.target.value })} onKeyDown={(e) => enter(e, !!typed.text.trim(), () => settle(typed.what, typed.text.trim()))} />
          <Button sm disabled={!typed.text.trim()} onClick={() => settle(typed.what, typed.text.trim())}>{t('확인', 'OK')}</Button>
          <Button sm onClick={() => { setTyped(undefined); setError('') }}>{t('취소', 'Cancel')}</Button>
        </AddRow>
        : <div className="set-rows low"><LowSetRow ui="폴더 줄" item={row.name} icon={<FolderIcon open={false} />} name={row.name} desc={row.desc}>
          <MoreMenu small tip={t('폴더 더 보기', 'More folder options')} ui="폴더 더 보기" disabled={busy || choosing} items={items} />
        </LowSetRow></div>}
    </div>
  )

  // ---------- 화면 ----------
  const next = async () => {
    // 적고 「확인」을 누르지 않은 폴더 경로도 쓴다. 전에는 말없이 버리고 새 폴더를 만들었다
    const path = typed?.text.trim()
    if (typed && path) {
      if (typed.what === 'pick') { setChoosing(true); const ok = await pick(path); setChoosing(false); if (!ok) return } else settle('parent', path)
      if (tutorial) return // 바뀐 폴더 줄을 보고 「만들기」를 누른다
    }
    if (tutorial || found) void make(); else { setTyped(undefined); set({ step: 2 }) }
  }
  const preview: ResearchListItem = { id: 'new', path: '', tags: [], available: true, state: 'active', rail: false, title: shown.title.trim() || t('제목', 'Title'), kind: shown.kind, ...(shown.kindName && { kindName: shown.kindName }), fields: shown.fields }
  const basics = (
    <div className={cx('np-basic', !!found && 'fixed')}>
      <dl className="np-form">
        <dt>{t('제목', 'Title')}</dt>
        <dd className="np-count"><input autoFocus className="td-in" value={shown.title} disabled={!!found} data-ui="새 프로젝트 제목" aria-label={t('제목', 'Title')} placeholder={t('예: 조선 후기 대외 무역', 'For example: Trade in the late Joseon period')} onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => enter(e, can, () => void next())} />
          {!found && <Near n={charCount(d.title)} max={LIMITS.title} />}</dd>
        <dt>{t('짧은 설명', 'Short description')}</dt>
        <dd className="np-count np-line"><ListArea className="td-in" value={shown.summary} disabled={!!found} data-ui="새 프로젝트 짧은 설명" aria-label={t('짧은 설명', 'Short description')} placeholder={t('선택 · 카드에 보입니다', 'Optional · shown on the card')} onText={(v) => set({ summary: v.replace(/\s*\n\s*/g, ' ') })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault() }} />
          {!found && <Near n={charCount(d.summary)} max={PROJECT_SUMMARY_MAX} />}</dd>
        <dt>{t('유형', 'Type')}</dt>
        <dd><KindPick value={kindId({ kind: shown.kind, kindName: found ? shown.kindName : builtInKind(d.kind) ? undefined : d.kind }, kinds)} name={kindName(shown)} disabled={!!found} onChange={(kind) => set({ kind })} /></dd>
        <dt>{t('분야', 'Fields')}</dt>
        <dd><ProjectFields fields={shown.fields} all={all} disabled={!!found} onChange={(fields) => set({ fields })} /></dd>
      </dl>
      <div className="np-side">
        <div className="td-card"><ProjectCard preview pc={pc} r={preview} question={shown.summary} image={shown.image || undefined} last={Date.now()} /></div>
        <div className="np-look" role="group" aria-label={t('카드 그림과 색', 'Card image and color')}>
          <span className="np-label">{t('그림 (선택)', 'Image (optional)')}</span>
          {found ? <span className="muted">{t('프로젝트를 열면 보입니다', 'Shown when the project opens')}</span>
            : d.image ? <CardImageField value={d.image} name={d.imageFile?.name} ui="새 프로젝트 카드 그림" onOpen={() => setOver('image')} onChange={() => set({ image: '', imageFile: undefined })} />
            : <PickChip data-ui="새 프로젝트 카드 그림" onClick={() => setOver('image')}>{t('＋ 그림 추가', '＋ Add image')}</PickChip>}
          <span className="np-label">{t('색', 'Color')}</span>
          <span className="td-sws" role="radiogroup" aria-label={t('프로젝트 색', 'Project color')} data-ui="프로젝트 색">
            {colors.map((c) => { const on = PROJECT_COLOR_HEX[c] === pc; return (
              <button key={c} type="button" role="radio" aria-checked={on} disabled={!!found} className={cx('td-sw solid', on && 'on')} style={{ ['--sw' as string]: PROJECT_COLOR_HEX[c] }} title={on && !color ? t(`${PROJECT_COLOR_LABEL[c]} (자동)`, `${PROJECT_COLOR_LABEL[c]} (auto)`) : PROJECT_COLOR_LABEL[c]}
                aria-label={`${t('프로젝트 색', 'Project color')}: ${PROJECT_COLOR_LABEL[c]}`} onClick={() => set({ color: c })} />
            ) })}
            {!found && d.color && <TextButton sm title={t('다른 프로젝트와 겹치지 않는 색', 'A color no other project uses')} onClick={() => set({ color: null })}>{t('자동', 'Auto')}</TextButton>}
          </span>
        </div>
      </div>
    </div>
  )
  const step = found ? 1 : d.step
  const repoName = src.kind === 'new' ? '' : src.repo ?? ''
  const notice: ReactNode = run === 'wait'
    ? <div className="notes np-run" role="status" data-ui="받는 중 안내"><span>{t(`${repoName} 저장소를 받는 중입니다. 다 받으면 프로젝트가 열립니다`, `Cloning ${repoName}. The project opens when it is done`)}</span></div>
    : run === 'fail' && <div className="notes err np-run" role="alert" data-ui="받지 못함 안내"><span title={why || undefined}>{error}</span>
      {step !== 1 && <Button sm onClick={() => { setRun(undefined); setError(''); set({ step: 1 }) }}>{t('폴더 바꾸기', 'Change folder')}</Button>}</div>
  const wait = run === 'wait' ? t('받는 중…', 'Cloning…') : run === 'make' ? (found ? t('여는 중…', 'Opening…') : t('만드는 중…', 'Creating…')) : null
  const cancel = <Button disabled={run === 'make'} onClick={close}>{t('취소', 'Cancel')}</Button>
  const footer = found ? <>{cancel}<Button primary data-ui="프로젝트 열기" disabled={!can} onClick={() => void make()}>{wait ?? t('프로젝트 열기', 'Open project')}</Button></>
    : step === 1 ? <>{cancel}{tutorial
      ? <Button primary data-ui="만들기" disabled={!can} onClick={() => void make()}>{wait ?? t('만들기', 'Create')}</Button>
      : <Button primary data-ui="다음" disabled={!can} onClick={() => void next()}>{t('다음', 'Next')}</Button>}</>
    : <>
      {step === 2 && <Button className="np-left" data-ui="고급 설정" disabled={busy || handoff.pending} onClick={() => set({ step: 3 })}>{t('고급 설정', 'Advanced')}</Button>}
      <Button data-ui="뒤로" disabled={busy} onClick={() => set({ step: step === 3 ? 2 : 1 })}>{t('뒤로', 'Back')}</Button>
      {single
        ? <Button primary data-ui="만들기" disabled={!can} onClick={() => void make()}>{wait ?? t('만들기', 'Create')}</Button>
        : <>
          <Button data-ui="바로 만들기" disabled={!can} onClick={() => void make()}>{t('바로 만들기', 'Create')}</Button>
          <Button primary data-ui="에이전트와 만들기" disabled={!can} onClick={() => void make('agent')}>{wait ?? t('에이전트와 만들기', 'Create with the agent')}</Button>
        </>}
    </>
  const name = found ? t('이미 있는 프로젝트', 'Existing project') : step === 1 ? t('기본 정보', 'Basics') : step === 2 ? t('시작 준비', 'Getting ready') : t('고급 설정', 'Advanced')
  const sub = sandbox ? <span title={t('예제 모드에서 만든 프로젝트는 예제 설정에만 남고, 쓰는 앱에는 나오지 않습니다', 'Projects made in sample mode stay in the sample settings and do not appear in the real app')}>{t(`${name} · 예제 모드`, `${name} · Sample mode`)}</span> : name
  const warnings = src.kind === 'folder' && !found && !errors.length ? src.ins.warnings : []
  return <>
    <Dialog title={t('새 프로젝트', 'New project')} ui="연구 등록" className={cx('topic-dialog np-dialog', `np-step-${step}`)} band={{ pc, sub }} onClose={close} footer={footer}>
      {notice}
      <fieldset className="np-body" disabled={busy}>
        {step === 1 ? <>
          {basics}
          {folder}
          {(errors.length > 0 || warnings.length > 0) && <div className={`notes ${errors.length ? 'err' : 'warn'}`}><ul>{(errors.length ? errors : warnings).map((e) => <li key={e}>{e}</li>)}</ul></div>}
        </> : step === 2 ? <NewProjectStart review={handoff.notice} draft={handoff.value !== undefined} about={handoff.value ?? d.about} materials={d.materials} disabled={busy} onAbout={handoff.onChange} onMaterials={(materials) => set({ materials })} />
          : <NewProjectAdvanced d={d} disabled={busy} set={set} />}
      </fieldset>
      {error && !typed && run !== 'fail' && <p className="error-text reg-hint" role="alert">{error}</p>}
    </Dialog>
    {over === 'repo' && <RepoPick pc={pc} parent={src.kind === 'repo' ? src.parent : d.parent} home={home} onClose={() => setOver(undefined)} onPick={(s) => move(s, foundIn(s) || s.kind === 'new' ? '' : nameOf(s.repo ?? ''))} />}
    {over === 'image' && <CardImagePicker rid="" project={d.title.trim() || t('새 프로젝트', 'New project')} pc={pc} value={d.image} onClose={() => setOver(undefined)} onChange={(image) => set({ image, imageFile: undefined })}
      onFile={(file) => set({ imageFile: file, image: `${URL.createObjectURL(file)}${/\.pdf$/i.test(file.name) ? '#pdf' : ''}` })} />}
    {over === 'removed' && <Dialog title={t('제거한 프로젝트 되돌리기', 'Restore a removed project')} ui="제거한 프로젝트" onClose={() => setOver(undefined)} footer={<Button onClick={() => setOver(undefined)}>{t('닫기', 'Close')}</Button>}><RecentlyRemoved onRestored={(id) => onRegistered(id)} /></Dialog>}
  </>
}

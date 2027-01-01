import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { LibraryRepo } from '@rw/core/contract/library'
import { api, conceptsApi, figuresApi, type FigureBrief, type LibraryInfo, type RepoInfo } from './api'
import { LibraryGitRow } from './LibraryGitRow'
import { LIBRARY_REPO_KEY, stoppedOf, type LibraryStopped } from './librarySync'
import { plural, t } from './i18n'
import { LibraryDocsSection } from './LibraryDocs'
import { LibraryPlaces } from './LibraryPlaces'
import { LibraryPathRow } from './LibraryPathRow'
import { SetRow } from './parts/SetRow'
import { Banner } from './parts/Banner'
import { SecHead } from './parts/PageHead'

/** 이 쪽의 절. 옛 주소(폴더 · 지식 · 논문 · 그림의 절)는 그 내용이 옮겨 간 절을 연다 (명세 172) */
const SECTION_OF: Record<string, string> = {
  'library-places': 'library-places', 'library-text': 'library-text', 'library-docs': 'library-docs',
  'library-papers': 'library-places', 'library-folder': 'library-text', 'library-knowledge': 'library-text', 'library-figures': 'library-text',
}
export const isLibrarySection = (part: string): boolean => Object.hasOwn(SECTION_OF, part)

/** 설정 › 라이브러리: 저장 위치를 고르고(LibraryPlaces, 명세 172), 폴더와 Git, 무엇이 얼마나 있는지 본다 */
export function LibrarySettings({ onSaved, section }: { onSaved(message: string): void; section?: string }) {
  const [info, setInfo] = useState<LibraryInfo | null>(null)
  const [repo, setRepo] = useState<RepoInfo | null>(null)
  const [gitMissing, setGitMissing] = useState(false)
  const [figures, setFigures] = useState<FigureBrief | null>(null)
  const [conceptTotal, setConceptTotal] = useState<number>()
  const [errors, setErrors] = useState<string[]>([])
  const [loaded, setLoaded] = useState(false)
  const [stopped, setStopped] = useState<LibraryStopped>(null)
  const showRepo = useCallback((r: LibraryRepo) => { setRepo(r.repo); setGitMissing(!!r.gitMissing); setStopped(stoppedOf(r)) }, [])
  const reloadRepo = useCallback(() => conceptsApi.libraryRepoState().then(showRepo, () => { setRepo(null); setStopped(null) }), [showRepo])
  const queries = useQueryClient()
  // 라이브러리 폴더를 바꾼 횟수: 바뀌면 아래를 다시 읽는다
  const [epoch, setEpoch] = useState(0)
  useEffect(() => {
    let active = true
    // KnowledgeList의 라이브러리 정보와 같은 색인 집계: 빈 노트 포함, 옛 LaTeX 노트 제외.
    void Promise.allSettled([api.library(), conceptsApi.libraryRepoState(), figuresApi.brief(1), conceptsApi.list({ showEmpty: true, limit: 1 })]).then(([library, git, brief, concepts]) => {
      if (!active) return
      if (library.status === 'fulfilled') setInfo(library.value)
      if (git.status === 'fulfilled') showRepo(git.value)
      if (brief.status === 'fulfilled') setFigures(brief.value)
      if (concepts.status === 'fulfilled') setConceptTotal(concepts.value.total)
      setErrors([library, git, brief, concepts].flatMap((r, i) => r.status === 'rejected'
        ? [t(`${['라이브러리', 'Git 상태', '그림 수', '개념노트 수'][i]}를 읽지 못했습니다: ${String(r.reason instanceof Error ? r.reason.message : r.reason)}`, `Could not read ${['library', 'Git status', 'figure count', 'concept note count'][i]}: ${String(r.reason instanceof Error ? r.reason.message : r.reason)}`)] : []))
      setLoaded(true)
    })
    return () => { active = false }
  }, [showRepo, epoch])
  useEffect(() => {
    // 절을 고른 주소일 때만 옮긴다(쪽 전체의 주소는 section이 'library'다): 늘 옮기면 다 읽은 순간 화면이 움직여, 그새 연 저장 위치 메뉴가 닫혔다
    if (loaded && section && isLibrarySection(section)) document.getElementById(SECTION_OF[section]!)?.scrollIntoView({ block: 'start' })
  }, [section, loaded])

  return (
    <div className="library-settings" data-ui="라이브러리 관리 묶음">
      {errors.map((error) => <Banner key={error} danger>{error}</Banner>)}
      <LibraryPlaces onSaved={onSaved} onChanged={() => void reloadRepo()} />
      {/* 줄 카드 (11/29 결정 안 A: 설정의 절은 모두 「이름 + 한 줄 설명 + 값」) */}
      <section id="library-text" data-ui="라이브러리 폴더">
        <SecHead><h2>{t('라이브러리 폴더', 'Library folder')}</h2></SecHead>
        <p className="set-desc">{t('노트와 기록이 들어 있는 이 컴퓨터의 폴더입니다.', 'The folder on this computer that holds the notes and records.')}</p>
        <div className="set-rows">
          <LibraryPathRow onSaved={onSaved} onChanged={() => setEpoch((n) => n + 1)} />
          {info?.path && <LibraryGitRow loaded={loaded} repo={repo} gitMissing={gitMissing} stopped={stopped} onStarted={(message) => { onSaved(message); void reloadRepo() }}
            onMerged={(r) => { showRepo(r); onSaved(stopped !== 'diverged' ? t('라이브러리를 GitHub에 올렸습니다', 'Pushed the library to GitHub') : t('라이브러리를 GitHub와 합쳤습니다', 'Merged the library with GitHub')); void queries.invalidateQueries({ queryKey: LIBRARY_REPO_KEY }) }}
            onMergeFailed={() => void conceptsApi.libraryRepoState().then((r) => { showRepo(r); queries.setQueryData(LIBRARY_REPO_KEY, r) /* 알림 종도 같은 상태를 말한다 */ }, () => { /* 다시 읽지 못하면 앞의 안내와 단추를 그대로 둔다 */ })} />}
          {/* 수를 읽은 뒤에만 줄을 그린다 (그 전에 빈 값의 줄을 두지 않는다) */}
          {conceptTotal !== undefined && <SetRow ui="개념노트 수" name={t('개념노트', 'Concept notes')}><span className="muted">{t(`${conceptTotal}개`, plural(conceptTotal, 'note'))}</span></SetRow>}
          {figures && <SetRow ui="그림 수" name={t('그림', 'Figures')}><span className="muted">{t(`공용 ${figures.store.library}개 · 프로젝트 ${figures.store.projects}곳에 ${figures.store.inProjects}개`, `${figures.store.library} shared · ${figures.store.inProjects} in ${plural(figures.store.projects, 'project')}`)}</span></SetRow>}
          {info && <SetRow ui="Obsidian Study" name="Obsidian Study" desc={info.study ? <ReadOnlyPath label={t('Obsidian Study 경로', 'Obsidian Study path')} path={info.study} /> : t('연결되지 않았습니다.', 'Not linked.')}>
            {info.study && <span className="muted nowrap">{t('읽기 전용 원본', 'Read-only source')}</span>}
          </SetRow>}
        </div>
      </section>

      <LibraryDocsSection onSaved={onSaved} />
    </div>
  )
}

function ReadOnlyPath({ label, path }: { label: string; path: string }) {
  return <div className="library-path-row mono" aria-label={label} title={path}>{path}</div>
}

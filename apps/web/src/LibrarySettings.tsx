import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { LibraryRepo } from '@rw/core/contract/library'
import { api, conceptsApi, figuresApi, type FigureBrief, type LibraryInfo, type RepoInfo } from './api'
import { LIBRARY_REPO_KEY, LibraryGitRow, type LibraryStopped } from './LibraryGitRow'
import { PdfFolderSettings } from './PdfFolderSettings'
import { plural, t } from './i18n'
import { LibraryDocsSection } from './LibraryDocs'
import { LibraryLink } from './LibraryLink'
import { SetRow } from './parts/SetRow'
import { Button } from './parts/Button'
import { Banner } from './parts/Banner'
import { SecHead } from './parts/PageHead'

export const LIBRARY_SECTIONS = [
  { id: 'library-folder', label: t('라이브러리 폴더', 'Library folder') },
  { id: 'library-knowledge', label: t('지식', 'Knowledge') },
  { id: 'library-docs', label: t('운영 문서', 'Operating documents') },
  { id: 'library-papers',label: t('논문', 'Papers') },
  { id: 'library-figures', label: t('그림', 'Figures') },
] as const

/** 기존 읽기 API만 사용한다. 라이브러리 경로를 쓰는 공개 API는 없다. */
export function LibrarySettings({ onSaved, section }: { onSaved(message: string): void; section?: string }) {
  const [info, setInfo] = useState<LibraryInfo | null>(null)
  const [repo, setRepo] = useState<RepoInfo | null>(null)
  const [gitMissing, setGitMissing] = useState(false)
  const [figures, setFigures] = useState<FigureBrief | null>(null)
  const [conceptTotal, setConceptTotal] = useState<number>()
  const [errors, setErrors] = useState<string[]>([])
  const [loaded, setLoaded] = useState(false)
  const [foldersLoaded, setFoldersLoaded] = useState(false)
  const onFoldersReady = useCallback(() => setFoldersLoaded(true), [])
  const [stopped, setStopped] = useState<LibraryStopped>(null)
  const showRepo = useCallback((r: LibraryRepo) => { setRepo(r.repo); setGitMissing(!!r.gitMissing); setStopped(r.diverged ? 'diverged' : r.notPushed ? 'notPushed' : null) }, [])
  const reloadRepo = useCallback(() => conceptsApi.libraryRepoState().then(showRepo, () => { setRepo(null); setStopped(null) }), [showRepo])
  const queries = useQueryClient()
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
  }, [showRepo])
  useEffect(() => {
    if (loaded && foldersLoaded) document.getElementById(section === 'library' || !section ? 'library-folder' : section)?.scrollIntoView({ block: 'start' })
  }, [section, loaded, foldersLoaded])

  return (
    <div className="library-settings" data-ui="라이브러리 관리 묶음">
      {errors.map((error) => <Banner key={error} danger>{error}</Banner>)}
      {/* 절마다 설명 한 줄 + 줄 카드 (11/29 결정 안 A: 설정의 절은 모두 「이름 + 한 줄 설명 + 값」 줄 카드) */}
      <section id="library-folder" data-ui="라이브러리 폴더">
        <SecHead><h2>{t('라이브러리 폴더', 'Library folder')}</h2></SecHead>
        <p className="set-desc">{t('글과 작은 그림을 Git으로 보관하는 공유 라이브러리입니다.', 'A shared library that keeps text and small figures in Git.')}</p>
        <div className="set-rows">
          <SetRow ui="라이브러리 경로" name={t('경로', 'Path')}
            desc={info?.path ? <ReadOnlyPath label={t('라이브러리 경로', 'Library path')} path={info.path} />
              : !loaded ? t('라이브러리를 읽는 중…', 'Reading the library…') : info ? t('라이브러리 폴더가 연결되지 않았습니다.', 'No library folder is linked.') : t('라이브러리 경로를 확인할 수 없습니다.', 'Could not find the library path.')}>
            <span className="nowrap tip-end" data-tip={t('앱 설정 파일 config.yaml의 library:', 'library: in the app settings file config.yaml')}><LibraryLink /></span>
          </SetRow>
          {info?.path && <LibraryGitRow loaded={loaded} repo={repo} gitMissing={gitMissing} stopped={stopped} onStarted={(message) => { onSaved(message); void reloadRepo() }}
            onMerged={(r) => { showRepo(r); onSaved(stopped === 'notPushed' ? t('라이브러리를 GitHub에 올렸습니다', 'Pushed the library to GitHub') : t('라이브러리를 GitHub와 합쳤습니다', 'Merged the library with GitHub')); void queries.invalidateQueries({ queryKey: LIBRARY_REPO_KEY }) }}
            onMergeFailed={() => void conceptsApi.libraryRepoState().then((r) => { showRepo(r); queries.setQueryData(LIBRARY_REPO_KEY, r) /* 알림 종도 같은 상태를 말한다 */ }, () => { /* 다시 읽지 못하면 앞의 안내와 단추를 그대로 둔다 */ })} />}
        </div>
      </section>

      <section id="library-knowledge" data-ui="지식 저장">
        <SecHead><h2>{t('지식', 'Knowledge')}</h2></SecHead>
        <p className="set-desc">{t('개념노트는 라이브러리의 ', 'Concept notes are kept in Git in the library\'s ')}<code>concepts/</code>{t('에 Git으로 보관합니다.', '.')}</p>
        <div className="set-rows">
          {/* 수를 읽은 뒤에만 줄을 그린다 (그 전에 빈 값의 줄을 두지 않는다) */}
          {conceptTotal !== undefined && <SetRow ui="개념노트 수" name={t('개념노트', 'Concept notes')}><span className="muted">{t(`${conceptTotal}개`, plural(conceptTotal, 'note'))}</span></SetRow>}
          {info && <SetRow ui="Obsidian Study" name="Obsidian Study" desc={info.study ? <ReadOnlyPath label={t('Obsidian Study 경로', 'Obsidian Study path')} path={info.study} /> : t('연결되지 않았습니다.', 'Not linked.')}>
            {info.study && <span className="muted nowrap">{t('읽기 전용 원본', 'Read-only source')}</span>}
          </SetRow>}
        </div>
      </section>

      <LibraryDocsSection onSaved={onSaved} />

      <section id="library-papers" data-ui="논문 PDF 폴더 묶음">
        <SecHead><h2>{t('논문', 'Papers')}</h2></SecHead>
        <p className="set-desc">{t('참고문헌 ', 'References ')}<code>references.bib</code>{t('는 라이브러리에 Git으로 보관하고, PDF는 아래 폴더에 둡니다.', ' are kept in Git in the library; PDFs go in the folders below.')}</p>
        <PdfFolderSettings onSaved={onSaved} onReady={onFoldersReady} />
      </section>

      <section id="library-figures" data-ui="그림 저장">
        <SecHead><h2>{t('그림', 'Figures')}</h2></SecHead>
        <p className="set-desc">{t('tikz · svg 원본과 작은 그림(한 장 1MB 아래)은 Git으로 보관합니다.', 'tikz and svg sources and small figures (under 1 MB each) are kept in Git.')}</p>
        <div className="set-rows">
          {figures && <SetRow ui="그림 수" name={t('보관한 그림', 'Stored figures')}><span className="muted">{t(`공용 ${figures.store.library}개 · 프로젝트 ${figures.store.projects}곳에 ${figures.store.inProjects}개`, `${figures.store.library} shared · ${figures.store.inProjects} in ${plural(figures.store.projects, 'project')}`)}</span></SetRow>}
          {['iCloud', 'Google Drive'].map((cloud) => (
            <SetRow key={cloud} ui="그림 폴더 연결" item={cloud} className="library-cloud-row" name={cloud} desc={t('연결 안 함', 'Not linked')}>
              <span className="tip-end" data-tip={t('사진 · 스캔 폴더 연결은 나중에 지원합니다', 'Linking photo and scan folders is coming later')}>
                <Button disabled>{t('연결하기', 'Link')}</Button>
              </span>
            </SetRow>
          ))}
        </div>
      </section>
    </div>
  )
}

function ReadOnlyPath({ label, path }: { label: string; path: string }) {
  return <div className="library-path-row mono" aria-label={label} title={path}>{path}</div>
}

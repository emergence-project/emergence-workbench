import { useQuery } from '@tanstack/react-query'
import type { ResearchApi } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { TextButton } from './parts/Button'
import { useRepoInfo } from './projectQueries'
import { qk } from './queries'
import { githubName, repoDocCounts } from './repoDocs'
import { go } from './router'

/** 프로젝트 정보 「들어 있는 것」의 저장소 줄 (12/23): 앱이 만든 것 밖의 문서 수와 저장소 화면, GitHub 주소. GitHub 원격이 없으면 그 줄은 없다 */
export function ProjectRepoRows({ rid, rapi }: { rid: string; rapi: ResearchApi }) {
  const tree = useQuery({ queryKey: qk.repoTree(rid), queryFn: () => rapi.repoTree() })
  const web = useRepoInfo(rapi).data?.remote?.web
  const github = githubName(web)
  const docs = tree.data && repoDocCounts(tree.data.files)
  return <>
    <dt>{t('저장소 문서', 'Repository documents')}</dt>
    <dd><span title={t('workbench/ 폴더 밖의 Markdown · TeX · PDF 파일', 'Markdown, TeX and PDF files outside the workbench/ folder')}>
      {docs
        // 파일이 너무 많아 목록이 잘렸으면 센 수가 전부가 아니다
        ? docs.total ? <>{docs.total}{tree.data?.truncated && '+'} <span className="muted">({docs.kinds.map((k) => `${k.name} ${k.count}`).join(' · ')})</span></> : <span className="muted">{t('없음', 'None')}</span>
        : <span className="muted">{tree.isError ? t('읽지 못함', 'Could not read') : '…'}</span>}
      <span className="muted"> · </span><TextButton onClick={() => go({ page: 'repo', rid })}>{t('저장소 보기', 'Open repository')} ›</TextButton>
    </span></dd>
    {github && web && <>
      <dt>GitHub</dt>
      <dd><span><TextButton href={web} target="_blank" rel="noreferrer" title={t('브라우저에서 열기', 'Open in the browser')}>{github} <span className="ico" aria-hidden>{Icon.external}</span></TextButton></span></dd>
    </>}
  </>
}

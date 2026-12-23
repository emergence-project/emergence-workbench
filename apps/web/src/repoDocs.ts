import type { RepoTree } from './api'

const KINDS = [
  { name: 'Markdown', ext: /\.(md|markdown)$/i },
  { name: 'TeX', ext: /\.tex$/i },
  { name: 'PDF', ext: /\.pdf$/i },
] as const

/** 프로젝트 정보 「저장소 문서」의 수: 앱이 따로 세는 workbench/ 밖의 Markdown · TeX · PDF 파일. 없는 종류는 뺀다 */
export function repoDocCounts(files: RepoTree['files']): { total: number; kinds: { name: string; count: number }[] } {
  const own = files.filter((f) => !f.path.startsWith('workbench/'))
  const kinds = KINDS.map((k) => ({ name: k.name, count: own.filter((f) => k.ext.test(f.path)).length })).filter((k) => k.count > 0)
  return { total: kinds.reduce((n, k) => n + k.count, 0), kinds }
}

/** GitHub 원격의 「계정/저장소」. GitHub가 아니거나 원격이 없으면 null */
export function githubName(web: string | null | undefined): string | null {
  return /^https:\/\/github\.com\/([^/]+\/[^/]+?)\/?$/.exec(web ?? '')?.[1] ?? null
}

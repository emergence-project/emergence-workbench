// 내려받은 앱을 처음 켤 때 (11/8 "GitHub도 에이전트도 모르는 친구가 처음부터 쉽게"):
// 공유 라이브러리와 논문 PDF 폴더를 문서 폴더에 저절로 만들어, 설정을 몰라도 바로 논문을 넣고 읽게 한다.
//   <문서>/EmergenceWorkbench/library   공유 라이브러리 (templates/shared-library 틀)
//   <문서>/EmergenceWorkbench/papers    논문 PDF 폴더
//   <문서>/EmergenceWorkbench/<프로젝트> 「새로 만들기」의 기본 자리 (clone.ts defaultCloneDir)
// 라이브러리를 이미 정했거나(없어진 경로 포함) 프로젝트가 하나라도 있으면 아무것도 하지 않는다: 쓰던 사람의 설정은 건드리지 않는다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isLatexSafePath } from './fsutil.js'
import { git, gitUsable, GIT_TIMEOUT } from './git.js'
import type { Registry } from './registry.js'

/**
 * 내려받은 앱이 쓰는 기본 폴더: 문서 폴더(없으면 집 폴더) 안 EmergenceWorkbench.
 * 윈도우의 짧은 이름(C:\\Users\\RUNNER~1)은 긴 이름으로 바꾼다. 그래도 LaTeX가 읽지 못하는 경로(사용자 이름에 공백 등)면
 * 윈도우는 드라이브 바로 아래(C:\\EmergenceWorkbench)를 쓴다. 맥 · 리눅스는 그대로 돌려주고 prepareStarter가 건너뛴다.
 */
export function starterFolder(home = os.homedir(), platform: NodeJS.Platform = process.platform, drive = process.env.SystemDrive ?? 'C:'): string {
  const docs = path.join(home, 'Documents')
  const parent = fs.existsSync(docs) ? docs : home
  let real = parent
  try { real = fs.realpathSync.native(parent) } catch { /* 없으면 그대로 */ }
  const inDocs = path.join(real, 'EmergenceWorkbench')
  if (platform !== 'win32' || isLatexSafePath(inDocs, platform)) return inDocs
  return path.join(drive.endsWith(path.sep) ? drive : drive + path.sep, 'EmergenceWorkbench')
}

/**
 * 방금 만든 라이브러리 폴더를 git 저장소로 시작한다 (12/1): 첫 커밋에 틀의 파일을 담아, 그 뒤 사용자가 쓴 문단과 에이전트가 쓴 문단을 이력으로 가른다.
 * git이 없거나(설치판은 git에 기대지 않는다, .agents/reference/release-contract.md) 어느 단계든 실패하면 그대로 둔다: 라이브러리는 git 없이도 쓰이고,
 * 그때 에이전트의 고침은 주인을 모르는 문단이라 제안으로 간다. 커밋 이름은 git.ts가 주는 것(git 설정, 없으면 앱이 정한 이름)을 그대로 쓴다. git 저장소가 됐는가
 */
export async function startLibraryRepo(library: string, envPath?: string): Promise<boolean> {
  try {
    if (fs.existsSync(path.join(library, '.git')) || !await gitUsable(envPath)) return false
    // 다른 저장소 안의 폴더면 그 안에 저장소를 또 만들지 않는다
    if (await git(library, ['rev-parse', '--show-toplevel'], { timeout: GIT_TIMEOUT.read }).catch(() => '')) return false
    await git(library, ['init', '--quiet', '-b', 'main'])
    await git(library, ['add', '--', '.'])
    await git(library, ['commit', '--quiet', '-m', 'Start from Emergence Workbench'])
    return true
  } catch { return fs.existsSync(path.join(library, '.git')) }
}

/** 처음 켠 때만 라이브러리 · PDF 폴더를 만들고 설정에 적는다. 만든 라이브러리 경로, 하지 않았으면 null */
export async function prepareStarter(registry: Registry, template: string, home = os.homedir(), platform: NodeJS.Platform = process.platform, drive?: string): Promise<string | null> {
  if (registry.librarySet !== undefined || registry.list().length > 0) return null
  const base = starterFolder(home, platform, drive)
  // 라이브러리 경로는 LaTeX가 읽으므로 공백 등이 있으면 쓸 수 없다: 그때는 설정 › 라이브러리 관리에서 고르게 둔다
  if (!isLatexSafePath(base, platform)) return null
  const library = path.join(base, 'library')
  const papers = path.join(base, 'papers')
  // 이미 있는 폴더는 그대로 쓴다: 사용자 폴더에 .git을 몰래 만들지 않는다. 새로 만든 것만 git 저장소로 시작한다
  if (!fs.existsSync(library)) {
    fs.cpSync(template, library, { recursive: true })
    await startLibraryRepo(library)
  }
  fs.mkdirSync(papers, { recursive: true })
  registry.setLibrary(library)
  if (!registry.pdfFoldersSetByUser) registry.setPdfFolders([papers])
  return library
}

// ---------- 프로젝트 등록 창 (서버 routes/researches.ts의 GitHub 목록) ----------
import type { Cloned, GitHubProject, GitHubRepoList, Inspection, NewProjectBody, PickedFolder, PickFolderBody, RegisterBody } from '@rw/core/contract/register'
import type { ProjectKindBody, ProjectKindList, RegisteredResearch, ResearchListItem } from '@rw/core/contract/research'
import { json, req, send } from './http'

export type { FoundProject, GitHubRepoItem, GitHubRepoList, Inspection } from '@rw/core/contract/register'

export const githubRepos = async (): Promise<GitHubRepoList> => json(await req('/api/researches/github-repos'))
/** 맥의 Finder 폴더 고르기 창. 취소하면 path: null. what: 창의 안내 글을 정한다 (papers = 논문 PDF를 둘 폴더) */
export const pickFolder = async (start?: string, what?: PickFolderBody['what']): Promise<PickedFolder> => json(await req('/api/researches/pick-folder', send('POST', { ...(start && { start }), ...(what && { what }) })))
/** 저장소 없이 새로 시작: 폴더를 만들고 git 저장소로 시작한 뒤 등록한다 */
export const newProject = async (body: NewProjectBody): Promise<ResearchListItem> => json(await req('/api/researches/new', send('POST', body)))
/** 고른 저장소에 이 앱의 프로젝트가 이미 있는지 받기 전에 묻는다. asked: false면 묻지 못한 것이라 받은 뒤 inspectFolder로 다시 본다 */
export const githubProject = async (url: string): Promise<GitHubProject> => json(await req('/api/researches/github-project', send('POST', { url })))
/** 받을 자리에 같은 이름의 폴더가 이미 있다 */
export class FolderTaken extends Error {}
export const cloneRepo = async (url: string, parent: string): Promise<Cloned> => {
  const res = await req('/api/researches/clone', send('POST', { url, parent }))
  if (res.status === 409) throw new FolderTaken()
  return json(res)
}
export const inspectFolder = async (path: string): Promise<Inspection> => json(await req('/api/researches/inspect', send('POST', { path })))
export const registerProject = async (body: RegisterBody): Promise<RegisteredResearch> => json(await req('/api/researches', send('POST', body)))
/** 유형 목록: 모든 프로젝트가 함께 쓴다 (이 컴퓨터의 설정) */
export const projectKinds = async (): Promise<ProjectKindList> => json(await req('/api/project-kinds'))
export const editProjectKinds = async (body: ProjectKindBody): Promise<ProjectKindList> => json(await req('/api/project-kinds', send('POST', body)))

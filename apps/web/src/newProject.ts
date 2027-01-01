// 새 프로젝트 창(RegisterDialog.tsx, 명세 171)이 쥐는 값과, 그 값으로 프로젝트를 만드는 일
import { charCount, descriptionCount, parseCardFigureRef, PROJECT_DESCRIPTION_MAX, type ProjectFormats } from '@rw/core'
import { PROJECT_SUMMARY_MAX, type ProjectChatStart } from '@rw/core/contract/research'
import { api, cloneRepo, figuresApi, LIMITS, newProject, papersApi, registerProject, req, type FoundProject, type Inspection, type ProjectColor } from './api'
import { t } from './i18n'
import { PAPERS_CHANGED } from './papersChanged'
import { builtInKind } from './projectProfile'
import type { RegisterDraft } from './router'
import { draftMap } from './unsent'

/** 프로젝트를 둘 곳: 새 폴더(처음 값) · 이 컴퓨터의 폴더 · 아직 받지 않은 GitHub 저장소. 저장소는 마지막에 만들 때 받는다 */
export type Source =
  | { kind: 'new' }
  /** repo: 받아 둔 저장소를 골랐으면 주인/이름 */
  | { kind: 'folder'; ins: Inspection; repo?: string }
  /** found: 그 저장소에 이미 있는 프로젝트. GitHub에 묻지 못했으면 받은 뒤에 다시 본다 */
  | { kind: 'repo'; url: string; repo: string; parent: string; found?: FoundProject }

/** 참고 자료 하나. 논문은 라이브러리의 키, 인터넷에서 찾은 논문은 더할 때 보낼 번호(arXiv · DOI), 개념노트는 그 id */
export type Material = { kind: 'paper' | 'web' | 'concept'; id: string; name: string } | { kind: 'file'; file: File; name: string }

export interface Draft {
  title: string
  /** 폴더 이름으로 채운 제목. 폴더를 바꾸면 이것만 새로 채운다 (사용자가 적은 제목은 둔다) */
  filled?: string
  summary: string
  /** 유형의 id (projectProfile.ts kindId) */
  kind: string
  fields: string[]
  /** null = 자동 */
  color: ProjectColor | null
  image: string
  /** 컴퓨터에서 고른 그림: 만든 뒤에 올린다. image는 그 blob 주소 */
  imageFile?: File
  source: Source
  /** 새 폴더를 만들 위치를 바꿨을 때 */
  parent?: string
  about: string
  materials: Material[]
  rules: string
  chat: ProjectChatStart
  /** 결과물 파일 형식을 직접 고른다 */
  picking: boolean
  formats: ProjectFormats
  template: string
  step: 1 | 2 | 3
}

export const freshDraft = (d?: RegisterDraft): Draft => ({
  title: d?.title ?? '', summary: '', kind: 'research', fields: [], color: null, image: '', source: { kind: 'new' }, ...(d?.parent && { parent: d.parent }),
  about: d?.goal ?? '', materials: [], rules: '', chat: {}, picking: false, formats: {}, template: '', step: 1,
})

/** 창을 닫았다 다시 열어도 적던 것이 남는다 (앱을 새로 열면 없어진다). 제안 카드에서 연 창은 그 제안마다 따로 */
export const newDrafts = draftMap<Draft>()
export const draftKey = (d?: RegisterDraft): string => (d ? JSON.stringify(d) : 'new')
export const touched = (d: Draft, first: Draft): boolean => d.materials.length > 0 || JSON.stringify({ ...d, step: 1 }) !== JSON.stringify(first)

/** 고른 곳에 이미 있는 프로젝트. 있으면 새로 만들지 않고 그대로 연다 */
export const foundIn = (s: Source): FoundProject | undefined =>
  s.kind === 'repo' ? s.found : s.kind === 'folder' && (s.ins.project || s.ins.hasWorkbench || s.ins.alreadyRegistered) ? s.ins.project ?? { title: s.ins.title ?? s.ins.suggestedTitle, question: '' } : undefined

/** 등록할 수 없는 폴더의 까닭. 이미 등록한 폴더는 그 프로젝트를 열면 되니 까닭이 아니다 */
export const folderErrors = (s: Source): string[] => (s.kind === 'folder' && !s.ins.alreadyRegistered ? s.ins.errors : [])

export const draftValid = (d: Draft): boolean =>
  !!d.title.trim() && charCount(d.title) <= LIMITS.title && charCount(d.summary) <= PROJECT_SUMMARY_MAX && descriptionCount(d.about) <= PROJECT_DESCRIPTION_MAX && !folderErrors(d.source).length

/** 라이브러리의 공용 서식은 모두 이어 둔다 (빼고 더하는 것은 만든 뒤 LaTeX 설정에서) */
const libraryPreambles = (): Promise<string[]> => req('/api/library').then((r) => r.json()).then((l: { preambles?: { name: string }[] }) => (l.preambles ?? []).map((p) => p.name), () => [])

/** 있던 프로젝트를 연다: 이 앱의 목록에 있으면 그 id, 없으면 내용을 고치지 않고 목록에만 더한다 */
export const openFound = async (ins: Inspection): Promise<string> => ins.alreadyRegistered ?? (await registerProject({ path: ins.path })).id

/** 프로젝트를 만든다. color = 창에 보인 색 (자동이면 그때 고른 색을 적어, 만든 뒤에도 본 것과 같다) */
export async function createProject(d: Draft, color: ProjectColor | undefined): Promise<{ rid: string; failed: string[] }> {
  const concepts = d.materials.flatMap((m) => (m.kind === 'concept' ? [m.id] : []))
  const setup = {
    title: d.title.trim(), ...(d.about.trim() && { question: d.about.trim() }), ...(d.summary.trim() && { summary: d.summary.trim() }),
    ...(builtInKind(d.kind) ? { kind: d.kind } : { kindName: d.kind }), ...(d.fields.length && { fields: d.fields }), ...(color && { color }),
    ...(parseCardFigureRef(d.image) && { image: d.image }), ...(d.template && { latexTemplate: d.template }),
    ...(d.picking && Object.keys(d.formats).length && { outputFormats: d.formats }), ...(d.rules.trim() && { rules: d.rules.trim() }),
    ...(concepts.length && { concepts }), ...(Object.keys(d.chat).length && { chat: d.chat }),
  }
  if (d.source.kind !== 'folder') return { rid: (await newProject({ ...setup, ...(d.parent && { parent: d.parent }) })).id, failed: [] }
  const { ins } = d.source
  const made = await registerProject({ ...setup, path: ins.path, createWorkbench: true, libraryPreambles: await libraryPreambles(), repoPreambles: ins.repoPreambles })
  return { rid: made.id, failed: made.unset ?? [] }
}

/** 만든 프로젝트에 그림과 참고 자료를 넣는다. 하나가 실패해도 나머지는 넣고, 넣지 못한 것의 이름과 까닭을 돌려준다 */
export async function fillProject(rid: string, d: Draft): Promise<string[]> {
  const failed: string[] = []
  const each = async (name: string, run: () => Promise<unknown>) => { try { await run() } catch (e) { failed.push(`${name} (${e instanceof Error ? e.message : String(e)})`) } }
  const rapi = api.research(rid)
  const { imageFile } = d
  if (imageFile) await each(imageFile.name, async () => {
    const fig = await figuresApi.upload(imageFile, rid)
    await rapi.setInfo({ image: `figure:${fig.id}` }, (await rapi.project()).hash)
  })
  for (const m of d.materials) if (m.kind === 'file') await each(m.name, () => rapi.uploadMaterial(m.file))
  const papers = d.materials.flatMap((m) => (m.kind === 'paper' || m.kind === 'web' ? [{ ...m, kind: m.kind }] : []))
  if (papers.length) {
    let list = await papersApi.list().then((l) => l.papers, () => [])
    for (const m of papers) await each(m.name, async () => {
      const key = m.kind === 'web' ? (await papersApi.add(m.id)).key : m.id
      if (m.kind === 'web') list = (await papersApi.list()).papers
      await papersApi.setProjects(key, [...new Set([...(list.find((p) => p.key === key)?.projects ?? []), rid])])
    })
    window.dispatchEvent(new Event(PAPERS_CHANGED))
  }
  return failed
}

export const failedText = (failed: string[]): string => t(`프로젝트는 만들었지만 넣지 못한 것이 있습니다: ${failed.join(', ')}`, `The project was created, but these were not added: ${failed.join(', ')}`)

/** 받고 있는 저장소. 받는 사이 창을 닫았다 다시 열어 눌러도 또 받지 않고 그것을 기다린다 */
const cloning = new Map<string, Promise<{ path: string }>>()
const cloneKey = (url: string, parent: string) => `${url}\n${parent}`
export function cloneOnce(url: string, parent: string): Promise<{ path: string }> {
  const key = cloneKey(url, parent), at = cloning.get(key)
  if (at) return at
  const got = cloneRepo(url, parent)
  cloning.set(key, got)
  got.catch(() => cloning.delete(key))
  return got
}
/** 받은 폴더를 창이 넘겨받았다: 다음에 고르면 새로 받는다 */
export const cloneTaken = (url: string, parent: string): void => { cloning.delete(cloneKey(url, parent)) }

/** GitHub 저장소 주소에서 주인과 이름 (https://github.com/이름/저장소와 그 안의 쪽, git@github.com:…, 이름/저장소) */
export function repoAddress(text: string): { owner: string; name: string } | null {
  const s = text.trim()
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:[/?#].*)?$/.exec(s)
    ?? /^(?:git@github\.com:)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/*$/.exec(s)
  return m ? { owner: m[1]!, name: m[2]! } : null
}

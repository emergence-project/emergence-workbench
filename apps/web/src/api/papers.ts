// ---------- 논문 라이브러리 (서버 routes/papers.ts) ----------
import type { HighlightColor } from '@rw/core/contract/comments'
import type { ArxivCandidates, EprintSet, LibraryBib, PaperAdded, PaperBrief, PaperFolders, PaperList, PaperOpened, PaperPeek, PaperInterests, PaperProjects, PaperRecommend, PaperSearch } from '@rw/core/contract/papers'
import type { FileLastChange } from '@rw/core/contract/history'
import { enc, json, req, send } from './http'

export type { ArxivCandidate, PdfWhere, PaperRow, PaperProject, PaperList, PaperBrief, PaperFolder, PaperAdded, PaperSearch, PaperPick, PaperRecommend, PaperPeek } from '@rw/core/contract/papers'
export type PaintColor = HighlightColor

export const papersApi = {
  list: () => req('/api/papers').then((r) => json<PaperList>(r)),
  brief: (recent = 8) => req(`/api/papers/brief?recent=${recent}`).then((r) => json<PaperBrief>(r)),
  setProjects: (key: string, projects: string[]) => req(`/api/papers/${enc(key)}/projects`, send('PUT', { projects })).then((r) => json<PaperProjects>(r)),
  /** 고른 키의 references.bib 항목 (없는 키는 빠진다) */
  bib: (keys: string[]) => req(`/api/papers/bib?keys=${enc(keys.join(','))}`).then((r) => json<LibraryBib>(r)),
  pdfUrl: (key: string) => `/api/papers/${enc(key)}/pdf`,
  /** 정보 칸 · 참고 자료에서 본 논문도 최근 확인한 논문에 (11/5) */
  markOpened: (key: string) => req(`/api/papers/${enc(key)}/opened`, send('POST', {})).then((r) => json<PaperOpened>(r)),
  /** 넣기 전에 읽어 보기 (11/5): 정보와 arXiv PDF 주소 */
  peek: (id: string) => req(`/api/papers/peek?id=${enc(id)}`).then((r) => json<PaperPeek>(r)),
  peekPdfUrl: (id: string) => `/api/papers/peek/pdf?id=${enc(id)}`,
  add: (id: string) => req('/api/papers', send('POST', { id })).then((r) => json<PaperAdded>(r)),
  /** 추천 논문: 최근 연 · 더한 논문과 가까운 새 논문 (Semantic Scholar) */
  recommend: () => req('/api/papers/recommend').then((r) => json<PaperRecommend>(r)),
  /** 추천의 관심 분야 (라이브러리 분류 가운데 고른 것, 11/20) */
  setInterests: (interests: string[], baseHash: string) => req('/api/papers/interests', send('PUT', { interests, baseHash })).then((r) => json<PaperInterests>(r)),
  /** 찾기의 바깥 결과: PDF 폴더에만 있는 PDF와 인터넷 */
  search: (q: string) => req(`/api/papers/search?q=${enc(q)}`).then((r) => json<PaperSearch>(r)),
  /** PDF 폴더의 PDF를 라이브러리에 더한다 (파일은 그대로) */
  addFile: (file: string) => req('/api/papers/file', send('POST', { file })).then((r) => json<PaperAdded>(r)),
  /** 정보 칸 「기본정보」의 고친 때: references.bib · papers.yaml의 그 항목을 마지막으로 고친 커밋과 커밋 전 고침 (11/30 8e) */
  lastChange: (key: string) => req(`/api/papers/${enc(key)}/last`).then((r) => json<FileLastChange>(r)),
  findArxiv: (key: string) => req(`/api/papers/${enc(key)}/arxiv`).then((r) => json<ArxivCandidates>(r)),
  setEprint: (key: string, eprint: string) => req(`/api/papers/${enc(key)}/eprint`, send('PUT', { eprint })).then((r) => json<EprintSet>(r)),
  upload: (file: File, id?: string) => req(`/api/papers/upload?name=${enc(file.name)}${id ? `&id=${enc(id)}` : ''}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: file }).then((r) => json<PaperAdded>(r)),
  folders: () => req('/api/papers/folders').then((r) => json<PaperFolders>(r)),
  setFolders: (folders: string[]) => req('/api/papers/folders', send('PUT', { folders })).then((r) => json<PaperFolders>(r)),
}

// ---------- 그림 라이브러리 (서버 routes/figures.ts) ----------
import type { FigureAdded, FigureBrief, FigureImportBody, FigureList, FigureOk, FigureOutputList, FigureSourceText } from '@rw/core/contract/figures'
import type { OutputDrawing } from '@rw/core/contract/outputs'
import type { FileLastChange } from '@rw/core/contract/history'
import { enc, json, req, send } from './http'

export type { FigureKind, FigureUse, FigureRow, FigureBrief, FigureList, FigureOutput, FigureOutputList } from '@rw/core/contract/figures'
/** 공용 그림의 scope (계약 LIBRARY_SCOPE와 같다. 화면 번들에 zod를 넣지 않으려고 값은 여기 둔다) */
export const LIBRARY_SCOPE = 'library'

export const figuresApi = {
  list: () => req('/api/figures').then((r) => json<FigureList>(r)),
  /** 정보 칸 「기본정보」의 고친 때: 그림 파일과 figures.yaml의 그 그림 항목을 마지막으로 고친 커밋과 커밋 전 고침 (11/30 8e) */
  lastChange: (id: string) => req(`/api/figures/last?id=${enc(id)}`).then((r) => json<FileLastChange>(r)),
  brief: (recent = 8) => req(`/api/figures/brief?recent=${recent}`).then((r) => json<FigureBrief>(r)),
  /** 그림 파일 (tikz는 SVG로 바꾼 것). v: 고친 때 (캐시 깨기) */
  fileUrl: (id: string, v?: number) => `/api/figures/file?id=${enc(id)}${v ? `&v=${Math.round(v)}` : ''}`,
  upload: (file: File, scope: string) => req(`/api/figures/upload?scope=${enc(scope)}&name=${enc(file.name)}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: file })
    .then((r) => json<FigureAdded>(r)),
  /** 그림 원본 글과 hash (tikz · svg, 명세 92) */
  source: (id: string) => req(`/api/figures/source?id=${enc(id)}`).then((r) => json<FigureSourceText>(r)),
  /** 그림 원본 고치기 (사용자만, 명세 92): 읽은 뒤 바뀌었으면 ConflictError */
  saveSource: (id: string, baseHash: string, text: string) => req('/api/figures/source', send('PUT', { id, baseHash, text })).then((r) => json<FigureSourceText>(r)),
  /** 저장하기 전의 tikz 글 그리기 (사용자만, 명세 92 PR 4) */
  preview: (text: string) => req('/api/figures/preview', send('POST', { text })).then((r) => json<OutputDrawing>(r)),
  setMeta: (id: string, patch: { name?: string; description?: string }) => req('/api/figures/meta', send('PATCH', { id, ...patch })).then((r) => json<FigureOk>(r)),
  /** 공용 그림 삭제 (명세 51 A): baseHash = 목록 행의 subjectsHash (figures.yaml hash) */
  remove: (id: string, baseHash: string) => req('/api/figures', send('DELETE', { id, baseHash })).then((r) => json<FigureOk>(r)),
  /** 그림 형식인 프로젝트 작업물 (12/9 라이브러리 › 작업물 › 프로젝트별): 가져옴(pulled) · 새 버전 있음(newer) */
  outputs: () => req('/api/figures/outputs').then((r) => json<FigureOutputList>(r)),
  /** 작업물의 지금 판을 공용 그림으로 가져오기 (replace: 이 작업물에서 가져온 그림을 새 판으로 바꾼다) */
  importOutput: (body: FigureImportBody) => req('/api/figures/import', send('POST', body)).then((r) => json<FigureAdded>(r)),
  /** 원본 고치기 (맥 기본 앱) · Finder에서 보기 */
  open: (id: string, reveal = false) => req('/api/figures/open', send('POST', { id, reveal })).then((r) => json<FigureOk>(r)),
}

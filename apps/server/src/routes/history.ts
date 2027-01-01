// 파일 이력 (11/16 시안 N7ik 2절 ③′): 노트 머리줄 시계 → 오른쪽 사이드바의 커밋 목록, 고른 커밋의 전 · 후 글
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/history'
import { replies } from '../contract.js'
import { blockMarkOf, fileChange, fileVersions, noteHistory, noteLastChange, savedState } from '../fileHistory.js'
import { repoRelative } from '../repoFiles.js'
import type { RouteContext } from './context.js'

export function registerHistory(app: FastifyInstance, ctx: RouteContext): void {
  app.get<{ Params: { rid: string }; Querystring: { path?: string; n?: string; kind?: string; title?: string; label?: string } }>('/api/researches/:rid/history', replies(C.FileHistory), async (req): Promise<C.FileHistory> => {
    const root = ctx.repoPath(req.params.rid)
    return noteHistory(root,repoRelative(root, req.query.path ?? ''), blockMarkOf(req.query))
  })
  // 문서 정보 칸 「고친 때」 (11/30 8e): 마지막 커밋과 커밋하지 않은 고침
  app.get<{ Params: { rid: string }; Querystring: { path?: string } }>('/api/researches/:rid/history/last', replies(C.FileLastChange), async (req): Promise<C.FileLastChange> => {
    const root = ctx.repoPath(req.params.rid)
    return noteLastChange(root, repoRelative(root, req.query.path ?? ''))
  })
  // 병합 편집기의 「언제 · 누가」: 지금 저장본을 쓴 때와 마지막 커밋 · 브랜치
  app.get<{ Params: { rid: string }; Querystring: { path?: string } }>('/api/researches/:rid/history/saved', replies(C.FileSaved), async (req): Promise<C.FileSaved> => {
    const root = ctx.repoPath(req.params.rid)
    return savedState(root, path.join(root, repoRelative(root, req.query.path ?? '')))
  })
  // 이력 카드의 본문줄 (12/1): 커밋 하나가 바꾼 곳과 늘고 준 줄 수. 카드가 보일 때 그 커밋만 읽는다
  app.get<{ Params: { rid: string }; Querystring: { path?: string; commit?: string } }>('/api/researches/:rid/history/change', replies(C.FileChange), async (req): Promise<C.FileChange> => {
    const root = ctx.repoPath(req.params.rid)
    const commit = req.query.commit ?? ''
    if (!/^[0-9a-f]{7,40}$/i.test(commit)) return { added: 0, removed: 0, places: [], more: 0 }
    return fileChange(root, repoRelative(root, req.query.path ?? ''), commit)
  })
  app.get<{ Params: { rid: string }; Querystring: { path?: string; to?: string; from?: string } }>('/api/researches/:rid/history/versions', replies(C.FileVersions), async (req): Promise<C.FileVersions> => {
    const root = ctx.repoPath(req.params.rid)
    const rev = (s?: string) => (s && /^[0-9a-f]{4,40}$/i.test(s) ? s : undefined)
    const to = rev(req.query.to)
    if (!to) return { before: '', after: '', found: false }
    return fileVersions(root, repoRelative(root, req.query.path ?? ''), to, rev(req.query.from))
  })
}

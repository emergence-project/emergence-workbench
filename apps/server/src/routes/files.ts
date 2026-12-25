// 기록 글 속 저장소 경로 열기 (10/19): 찾기 · 원본 · 맥 앱으로 열기. 프로젝트 정보 › 파일의 목록 (10/21)
import type { FastifyInstance } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import * as C from '@rw/core/contract/research'
import { appChatRoots, appChatTree, findAppChatFile, isAppChatFiles } from '../appChatFiles.js'
import { parseBody, replies } from '../contract.js'
import { contentTypeOf, openWithSystem } from '../materials.js'
import { findRepoCommits, findRepoFile, listRepoTree, readRepoText, repoFileKind, repoRelative } from '../repoFiles.js'
import { OUTPUT_FRAME_CSP, outputFrame } from '../outputFrame.js'
import { assertRealInside, WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'
import { t } from '../i18n.js'

export function registerFiles(app: FastifyInstance, ctx: RouteContext): void {
  // 앱 고치기 대화의 파일 (appChatFiles.ts). 예제 모드는 작업 폴더가 비어 있어 앱 소개가 읽는 저장소에서 찾는다
  const chatRoots = (rid: string) => appChatRoots(rid, path.join(ctx.opts.configDir, 'agent-worktrees'), ctx.opts.appRepo?.root ?? ctx.opts.aboutRepo?.root)
  const find = async (rid: string, asked: string): Promise<Awaited<ReturnType<typeof findAppChatFile>>> => {
    if (isAppChatFiles(rid)) return findAppChatFile(chatRoots(rid), asked)
    const root = ctx.repoPath(rid)
    return { root, found: await findRepoFile(root, asked) }
  }
  /** 프로젝트 정보 › 파일: 저장소의 파일 목록과 커밋 안 한 변경 (10/21) */
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/files', replies(C.RepoTree), async (req): Promise<C.RepoTree> => {
    const { rid } = req.params
    return isAppChatFiles(rid) ? appChatTree(chatRoots(rid)) : listRepoTree(ctx.repoPath(rid))
  })
  /** 적힌 경로를 찾는다. body=1이면 글 파일의 내용도 (링크를 그릴 때는 찾기만) */
  app.get<{ Params: { rid: string }; Querystring: { path?: string; body?: string } }>('/api/researches/:rid/file', replies(C.RepoFile), async (req): Promise<C.RepoFile> => {
    const { root, found } = await find(req.params.rid, req.query.path ?? '')
    if (req.query.body !== '1' || !root) return found
    const body = await readRepoText(root, found)
    return body ? { ...found, ...body } : found
  })
  /** 노트에 적힌 커밋 번호(sha=a,b) 가운데 GitHub에서 열리는 것 */
  app.get<{ Params: { rid: string }; Querystring: { sha?: string } }>('/api/researches/:rid/commits', replies(C.RepoCommits), async (req): Promise<C.RepoCommits> =>
    findRepoCommits(ctx.repoPath(req.params.rid), (req.query.sha ?? '').split(',')))
  /** 지금 있는 파일의 원본 (PDF · 그림을 탭에 그릴 때). ?view=frame: 웹 쪽을 작업물 탭과 같은 가둔 틀로 (outputFrame.ts) */
  app.get<{ Params: { rid: string }; Querystring: { path?: string; view?: string } }>('/api/researches/:rid/file/raw', async (req, reply) => {
    const { rid } = req.params
    let root: string, asked = req.query.path ?? ''
    if (isAppChatFiles(rid)) {
      const at = await findAppChatFile(chatRoots(rid), asked)
      if (!at.root || at.found.status === 'deleted') throw new WorkbenchError(404, t('저장소에 없는 파일', 'File not in the repository'))
      root = at.root; asked = at.found.path
    } else root = ctx.repoPath(rid)
    // 링크를 따라간 실제 파일도 저장소 안이어야 한다 (보안 검토 L1)
    const file = assertRealInside(root, path.join(root, repoRelative(root, asked)), t('저장소에 없는 파일', 'File not in the repository'))
    if (req.query.view !== undefined) {
      if (req.query.view !== 'frame' || repoFileKind(file) !== 'html') throw new WorkbenchError(400, t('웹 쪽만 이렇게 봅니다', 'Only web pages are shown this way'))
      reply.header('content-security-policy', OUTPUT_FRAME_CSP).header('x-dns-prefetch-control', 'off').header('referrer-policy', 'no-referrer').header('cache-control', 'no-store')
      return reply.type('text/html; charset=utf-8').send(outputFrame(await fs.promises.readFile(file, 'utf8')))
    }
    return reply.type(contentTypeOf(file)).header('cache-control', 'no-store').send(fs.createReadStream(file))
  })
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/file/open', replies(C.Ok), async (req): Promise<C.Ok> => {
    const root = ctx.repoPath(req.params.rid)
    const file = assertRealInside(root, path.join(root, repoRelative(root, parseBody(C.RepoFileOpen, req.body).path)), t('저장소에 없는 파일', 'File not in the repository'))
    await openWithSystem(file)
    return { ok: true as const }
  })
}

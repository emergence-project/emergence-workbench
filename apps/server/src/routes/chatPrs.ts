// 대화가 만들었거나 말한 PR (chatPrs.ts). 읽기만 한다
import type { FastifyInstance } from 'fastify'
import { repoWeb } from '@rw/core'
import { ChatPrs } from '@rw/core/contract/chatPrs'
import { prInfo } from '../aboutChecks.js'
import { outsideApp } from '../adminApp.js'
import { chatPrs, prAsker, specsByPr, type ChatPrSource, type PrFacts } from '../chatPrs.js'
import { replies } from '../contract.js'
import { git } from '../git.js'
import { realGh } from '../repoStatus.js'
import { shownDocs } from './appVersion.js'
import type { RouteContext } from './context.js'

/** main의 기록과 앱 문서의 목록을 다시 읽기까지 */
const FACTS_MS = 60_000

export function registerChatPrs(app: FastifyInstance, chats: { prSource(id: string): Promise<ChatPrSource> }, opts: RouteContext['opts']): void {
  const repo = outsideApp(opts) ? undefined : opts.appRepo ?? opts.aboutRepo
  // 예제 모드와 시험은 GitHub에 묻지 않는다
  const ask = prAsker(opts.appRepo && realGh, repo?.root ?? '')
  async function read(): Promise<PrFacts> {
    if (!repo) return { repo: null, merged: new Map(), specs: new Map() }
    const [remote, main, docs] = await Promise.all([
      git(repo.root, ['remote', 'get-url', 'origin']).catch(() => null),
      prInfo(repo.root, 'refs/remotes/origin/main'),
      shownDocs(app, { opts }).then((d) => d.docs, () => []),
    ])
    return { repo: repoWeb(remote), merged: new Map(Object.entries(main.prTitles).map(([n, title]) => [Number(n), title])), specs: specsByPr(docs) }
  }
  let had: { at: number; facts: Promise<PrFacts> } | undefined
  const factsNow = (): Promise<PrFacts> => (had && Date.now() - had.at < FACTS_MS ? had : (had = { at: Date.now(), facts: read() })).facts

  app.get<{ Params: { id: string } }>('/api/agent-chats/:id/prs', replies(ChatPrs), async (req): Promise<ChatPrs> =>
    ({ prs: await chatPrs(await chats.prSource(req.params.id), await factsNow(), ask) }))
}

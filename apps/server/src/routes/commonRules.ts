// 설정 › 에이전트 › 공통 규칙 (2026-10-18 사용자 승인 시안 "설정 › 에이전트 › 공통 규칙"): 모든 연구 저장소의 에이전트가 먼저 읽는 규칙 파일 하나를
// 앱에서 읽고 고친다. 저장하면 그 자체가 사용자 확인이라 머리말을 확정(accepted)과 오늘 날짜로 적고,
// 개인 저장소 사본이면 먼저 받은 뒤 그 파일만 올린다(pathsync.ts). 올리지 못하면 파일은 이 컴퓨터에 남고 다음 저장 때 다시 올린다.
import fs from 'node:fs'
import { assertPrivateRemote } from '../personalRepo.js'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import YAML from 'yaml'
import { frontMatter } from '@rw/core'
import * as C from '@rw/core/contract/settings'
import { parseBody, replies } from '../contract.js'
import { commonRulesPath } from '../agentRules.js'
import { homeShort } from '../agentPaths.js'
import { hashOf, isInside, localDate, writeAtomic } from '../fsutil.js'
import { pendingPaths, publishPaths } from '../pathsync.js'
import { pullPersonal } from '../personalRepo.js'
import { ConflictError, WorkbenchError } from '../workbench.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'
import { t } from '../i18n.js'

const MESSAGE = 'Update common research rules'

/** 머리말을 뗀 본문과 머리말 값 몇 개 */
export function readCommonRules(text: string): Pick<C.CommonRulesView, 'status' | 'updated' | 'count' | 'sections' | 'body'> {
  const f = frontMatter(text)
  let head: Record<string, unknown> = {}
  try { const v = f ? YAML.parse(f.yaml) as unknown : null; if (v && typeof v === 'object' && !Array.isArray(v)) head = v as Record<string, unknown> } catch { /* 머리말을 읽지 못하면 값 없이 */ }
  const str = (v: unknown) => typeof v === 'string' ? v : v instanceof Date ? localDate(v) : null
  const body = f ? f.body.replace(/^\r?\n/, '') : text
  return {
    status: str(head.status), updated: str(head.updated),
    count: body.split('\n').filter((l) => /^\d+\.\s/.test(l)).length,
    sections: body.split('\n').filter((l) => /^##\s+\S/.test(l)).map((l) => l.replace(/^##\s+/, '').trim()),
    body,
  }
}

/** 저장할 글: 머리말(다른 칸은 그대로)에 확정 · 오늘을 적고 본문을 붙인다 */
export function writeCommonRules(before: string, body: string, today: string): string {
  const f = frontMatter(before)
  const doc = f ? YAML.parseDocument(f.yaml) : new YAML.Document({ title: '연구 공통 규칙', created: today })
  if (!doc.contents || !YAML.isMap(doc.contents)) doc.contents = doc.createNode({}) as typeof doc.contents
  doc.set('status', 'accepted')
  doc.set('updated', today)
  doc.set('reviewed-by', '사용자')
  doc.set('reviewed-at', today)
  const clean = body.replace(/\r\n/g, '\n').replace(/\s+$/, '')
  return `---\n${doc.toString({ lineWidth: 0 })}---\n\n${clean}\n`
}

/** 개인 저장소 사본 안의 규칙 파일이면 그 저장소 기준 경로로 올린다. 아니면 이 컴퓨터에만 둔다 */
export interface RuleFile { abs: string; repo: string | null; rel: string | null }
export function ruleFileAt(abs: string, personalDir: string | undefined): RuleFile {
  const repo = personalDir && isInside(personalDir, abs) ? personalDir : null
  return { abs, repo, rel: repo ? path.relative(repo, abs).split(path.sep).join('/') : null }
}
export const readRuleFile = (w: RuleFile): string => { try { return fs.readFileSync(w.abs, 'utf8') } catch { return '' } }
/** 이 컴퓨터에만 있고 아직 GitHub에 올리지 못했나 */
export async function ruleFileUnpublished(w: RuleFile): Promise<boolean> {
  if (!w.repo || !w.rel) return false
  try { return (await pendingPaths(w.repo, [w.rel])).length > 0 } catch { return false /* git을 읽지 못하면 모름 */ }
}

/** 규칙 파일 하나를 저장하는 길 (공통 규칙과 명세 157의 내 글이 함께 쓴다): 먼저 받고, 그새 바뀌었으면 멈추고, 그 파일만 올린다. 올리지 않는 모드면 null */
export async function saveRuleFile(w: RuleFile, baseHash: string, make: (before: string) => string, o: { message: string; saved: string; pushed: string }): Promise<C.CommonRulesSaved['published']> {
  // 다른 맥이나 에이전트가 올린 것을 먼저 받는다. 받지 못해도 쓰기는 하고, 올리기가 GitHub와 부딪히면 멈춘다
  if (w.repo) await pullPersonal(w.repo)
  const before = readRuleFile(w)
  if (hashOf(before) !== baseHash) throw new ConflictError(t('그새 규칙 파일이 바뀌었습니다. 다시 읽어 주세요', 'The rules file changed in the meantime. Reload it'), hashOf(before))
  fs.mkdirSync(path.dirname(w.abs), { recursive: true })
  writeAtomic(w.abs, make(before))
  if (!w.repo || !w.rel) return null
  try {
    await assertPrivateRemote(w.repo)
    const r = await publishPaths(w.repo, [w.rel], { message: o.message })
    return { pushed: r.pushed, message: r.pushed ? o.pushed : o.saved }
  } catch (e) {
    return { pushed: false, message: t(`저장했지만 GitHub에 올리지 못했습니다. 파일은 이 컴퓨터에 남아 다음 저장 때 다시 올립니다: ${(e as Error).message}`, `Saved, but could not push to GitHub. The file stays on this computer and is pushed with the next save: ${(e as Error).message}`) }
  }
}

/** 공통 규칙을 읽고 저장하는 길: 설정 화면과, 중앙의 지침 제안 카드를 사용자가 승인했을 때(agentCentral.ts)가 함께 쓴다 */
export function commonRulesStore({ registry, opts }: Pick<RouteContext, 'registry' | 'opts'>): { view(): Promise<C.CommonRulesView>; save(body: string, baseHash: string): Promise<C.CommonRulesSaved> } {
  const where = () => {
    const abs = commonRulesPath(registry.configDir)
    if (!abs) throw new WorkbenchError(404, t('공통 규칙을 둘 설정 폴더가 없습니다', 'There is no settings folder for the common rules'))
    return ruleFileAt(abs, opts.personalDir)
  }
  const view = async (): Promise<C.CommonRulesView> => {
    const w = where()
    const text = readRuleFile(w)
    return { file: homeShort(w.abs), exists: !!text, hash: hashOf(text), unpublished: !!text && await ruleFileUnpublished(w), ...readCommonRules(text) }
  }

  const save = async (body: string, baseHash: string): Promise<C.CommonRulesSaved> => {
    if (!body.trim()) throw new WorkbenchError(400, t('빈 규칙은 저장하지 않습니다', 'Empty rules are not saved'))
    const published = await saveRuleFile(where(), baseHash, (before) => writeCommonRules(before, body, localDate()), {
      message: MESSAGE, saved: t('공통 규칙을 저장했습니다', 'Saved the common rules'), pushed: t('공통 규칙을 저장하고 GitHub에 올렸습니다', 'Saved the common rules and pushed them to GitHub'),
    })
    return { view: await view(), published }
  }
  return { view, save }
}

export function registerCommonRules(app: FastifyInstance, ctx: RouteContext): void {
  const store = commonRulesStore(ctx)
  app.get('/api/settings/common-rules', replies(C.CommonRulesView), async (): Promise<C.CommonRulesView> => store.view())
  app.put('/api/settings/common-rules', replies(C.CommonRulesSaved), async (req): Promise<C.CommonRulesSaved> => {
    // 저장이 곧 사용자의 확인이라 화면의 사용자만. 에이전트는 지침 제안 카드로 낸다 (agentCentral.ts)
    if (!fromScreen(req)) throw new WorkbenchError(403, t('공통 규칙은 사용자가 설정 화면에서만 고칩니다', 'Only you can edit the common rules, in Settings'))
    const { body, baseHash } = parseBody(C.CommonRulesBody, req.body)
    return store.save(body, baseHash)
  })
}

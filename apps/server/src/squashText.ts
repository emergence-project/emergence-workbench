/**
 * PR을 squash로 합칠 때 넘기는 커밋 글 (12/29 피드백 「PR 합치기」).
 * 글을 넘기지 않으면 GitHub이 짓고, 브랜치 커밋의 작성자를 이메일과 함께 Co-authored-by 줄로 적는다. 넘기면 덧붙이지 않는다.
 * 본문은 합치는 순간의 PR 설명이다 (1/2 피드백 「app_merge」: 커밋 글을 이으면, app_submit으로 설명에서 뺀 문장이 앞 커밋의 글에서 되살아나고 같은 설명이 되풀이됐다).
 * 커밋에서는 공동 작성자와 가릴 이메일, 그리고 커밋 글에 적는 「소개: 그대로」 줄(업데이트 이력이 main에서 읽는다, appupdate.ts)만 가져온다.
 * 설명이 빈 PR만 GitHub의 기본 꼴을 따른다: 커밋이 하나면 그 설명, 여럿이면 `* 커밋 글`을 잇는다. 합치기 커밋은 뺀다
 */
import { z } from 'zod'
import type { Gh } from './ciShot.js'
import { prView } from './ghRest.js'

const Row = z.object({ message: z.string(), emails: z.array(z.string().nullable()), merge: z.boolean() })
const Described = z.object({ body: z.string().nullish() })
/** 공개해도 되는 주소: GitHub의 noreply와 도구의 noreply(Claude) */
const open = (email: string) => /@users\.noreply\.github\.com$|^noreply@/i.test(email.trim())
const ABOUT_SAME = /^(?:소개: 그대로|About: unchanged).*$/gm

export async function squashText(gh: Gh, dir: string, number: number): Promise<string> {
  const out = await gh(dir, ['api', '--paginate', `repos/{owner}/{repo}/pulls/${number}/commits?per_page=100`, '--jq',
    '.[] | {message: .commit.message, emails: [.commit.author.email, .commit.committer.email], merge: ((.parents | length) > 1)} | @json'])
  const rows = out.split('\n').filter((l) => l.trim()).map((l) => Row.parse(JSON.parse(l)))
  const described = Described.parse(await prView(gh, dir, number, 'body')).body ?? ''
  // 긴 주소부터 지운다: 짧은 주소가 긴 주소의 뒷부분이면 긴 주소의 앞부분이 남는다
  const hidden = [...new Set(rows.flatMap((r) => r.emails).filter((e): e is string => !!e?.trim() && !open(e)).map((e) => e.toLowerCase()))].sort((a, b) => b.length - a.length)
  const by = new Map<string, string>()
  const clean = (message: string) => {
    const kept = message.split(/\r?\n/).filter((line) => {
      const m = /^\s*([\w-]+-by):.*<([^<>]*)>\s*$/i.exec(line)
      if (!m) return true
      if (!open(m[2]!)) return false
      if (m[1]!.toLowerCase() !== 'co-authored-by') return true
      if (!by.has(m[2]!.toLowerCase())) by.set(m[2]!.toLowerCase(), line.trim())
      return false
    }).join('\n').trim()
    return hidden.reduce((s, e) => s.replace(new RegExp(e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '(이메일)'), kept)
  }
  const texts = rows.filter((r) => !r.merge).map((r) => clean(r.message)).filter(Boolean)
  const body = clean(described)
  let text: string
  if (body) {
    const same = body.match(ABOUT_SAME) ? undefined : texts.flatMap((s) => s.match(ABOUT_SAME) ?? []).at(-1)
    text = same ? `${body}\n\n${same}` : body
  } else text = texts.length === 1 ? texts[0]!.replace(/^[^\n]*\n+/, '') : texts.map((s) => `* ${s}`).join('\n\n')
  // 빈 글을 넘기면 GitHub이 제 글을 쓸 수 있어, 설명이 없으면 제목을 넘긴다
  return [text || `#${number}`, ...(by.size ? [...(!body && texts.length > 1 ? ['---------'] : []), [...by.values()].join('\n')] : [])].join('\n\n')
}

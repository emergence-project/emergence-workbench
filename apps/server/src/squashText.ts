/**
 * PR을 squash로 합칠 때 넘기는 커밋 글 (12/29 피드백 「PR 합치기」).
 * 글을 넘기지 않으면 GitHub이 짓고, 브랜치 커밋의 작성자를 이메일과 함께 Co-authored-by 줄로 적는다. 넘기면 덧붙이지 않는다.
 * GitHub의 기본 꼴을 따른다: 커밋이 하나면 그 설명, 여럿이면 `* 커밋 글`을 잇고, 끝에 공동 작성자. 합치기 커밋은 뺀다
 */
import { z } from 'zod'
import type { Gh } from './ciShot.js'

const Row = z.object({ message: z.string(), emails: z.array(z.string().nullable()), merge: z.boolean() })
/** 공개해도 되는 주소: GitHub의 noreply와 도구의 noreply(Claude) */
const open = (email: string) => /@users\.noreply\.github\.com$|^noreply@/i.test(email.trim())

export async function squashText(gh: Gh, dir: string, number: number): Promise<string> {
  const out = await gh(dir, ['api', '--paginate', `repos/{owner}/{repo}/pulls/${number}/commits?per_page=100`, '--jq',
    '.[] | {message: .commit.message, emails: [.commit.author.email, .commit.committer.email], merge: ((.parents | length) > 1)} | @json'])
  const rows = out.split('\n').filter((l) => l.trim()).map((l) => Row.parse(JSON.parse(l)))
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
  // 빈 글을 넘기면 GitHub이 제 글을 쓸 수 있어, 설명이 없으면 제목을 넘긴다
  const text = texts.length === 1 ? texts[0]!.replace(/^[^\n]*\n+/, '') : texts.map((s) => `* ${s}`).join('\n\n')
  return [text || `#${number}`, ...(by.size ? [...(texts.length > 1 ? ['---------'] : []), [...by.values()].join('\n')] : [])].join('\n\n')
}

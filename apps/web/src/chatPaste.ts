import { parseRoute, type Route } from './router'

/**
 * 앱 안 링크를 복사해 에이전트 입력란에 붙이면 이름만 남고 갈 곳이 사라지던 것 (12/23 피드백 「복사 첨부도 안 돼」).
 * 클립보드의 HTML에서 앱 안 링크(#/…)를 찾아 글 속 그 이름을 [이름](#/…)로 바꾼다. 나머지 글은 보통 붙여넣기와 같다.
 */

/** 링크 기호 뒤의 단어 잇기 (linkMark.tsx). 복사한 글에 딸려 온다 */
const JOINER = '\u2060'
const bare = (s: string) => s.replaceAll(JOINER, '').trim()

export type PastedLink = { name: string; to: string }

/** 주소가 이 앱의 화면이면 #/… */
function appHash(url: string, base: string): string | undefined {
  try { const u = new URL(url, base); return u.origin === new URL(base).origin && u.hash.startsWith('#/') ? u.hash : undefined } catch { return undefined }
}

/** 복사한 HTML 속 앱 안 링크들 (글의 차례대로) */
export function linksIn(html: string, base = location.href): PastedLink[] {
  if (!html.includes('#/')) return []
  return [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a[href]')].flatMap((a) => {
    const to = appHash(a.getAttribute('href') ?? '', base), name = bare(a.textContent ?? '')
    return to && name ? [{ name, to }] : []
  })
}

const markdown = ({ name, to }: PastedLink) => `[${name.replace(/[[\]]/g, '')}](${to.replaceAll('(', '%28').replaceAll(')', '%29')})`

/**
 * 붙일 글: 링크 이름 자리에 [이름](#/…). 링크 이름과 같은 보통 글을 잘못 바꾸지 않게, 기호가 붙은 이름이거나 복사한 것이 그 링크 하나일 때만 바꾼다.
 * 이 앱의 주소 하나면 함께 복사된 이름(대화의 「링크 복사」, copyChatLink.ts)을, 없으면 화면 이름(nameOf)을 붙인다
 */
export function pastedText(plain: string, links: PastedLink[], nameOf: (r: Route) => string | undefined, base = location.href): string {
  const only = /^\S+$/.test(plain.trim()) && /^https?:/.test(plain.trim()) ? appHash(plain.trim(), base) : undefined
  if (only) return markdown(links.find((l) => l.to === only && !/^https?:/.test(l.name)) ?? { name: nameOf(parseRoute(only)) ?? only, to: only })
  if (links.length === 1 && bare(plain) === links[0]!.name) return markdown(links[0]!)
  let out = '', rest = plain
  for (const l of links) {
    const at = rest.indexOf(JOINER + l.name)
    if (at === -1) continue
    out += rest.slice(0, at) + markdown(l)
    rest = rest.slice(at + JOINER.length + l.name.length)
  }
  return (out + rest).replaceAll(JOINER, '')
}

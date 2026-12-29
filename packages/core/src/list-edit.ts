/**
 * 글 입력칸의 목록 쓰기 (Claude 채팅 입력처럼). "- ", "* ", "1. "로 시작한 줄에서
 *   Enter: 다음 항목을 잇는다 (번호는 하나 늘린다). 빈 항목에서 Enter면 기호를 지워 목록을 끝낸다.
 *   Tab / Shift+Tab: 그 줄을 두 칸 들여쓰기 / 내어쓰기 (memo-markdown의 깊이 = 앞 공백 2칸마다 하나).
 * 목록 줄이 아니면 null을 돌려 입력칸이 원래대로 처리한다.
 */
export interface ListEdit { value: string; start: number; end: number }

const ITEM = /^(\s*)([-*•]|\d+[.)]) (.*)$/
const INDENT = '  '

function lineAt(value: string, pos: number): { from: number; to: number; text: string } {
  const from = value.lastIndexOf('\n', pos - 1) + 1
  const nl = value.indexOf('\n', pos)
  const to = nl === -1 ? value.length : nl
  return { from, to, text: value.slice(from, to) }
}

export function listKey(value: string, start: number, end: number, key: 'Enter' | 'Tab', shift = false): ListEdit | null {
  const line = lineAt(value, start)
  const m = ITEM.exec(line.text)
  if (!m) return null
  const [, indent, mark, body] = m as unknown as [string, string, string, string]
  if (key === 'Tab') {
    // 여러 줄을 골랐으면 고른 줄마다 (목록이 아닌 줄은 그대로)
    const last = lineAt(value, Math.max(start, end - (end > start && value[end - 1] === '\n' ? 1 : 0)))
    const lines = value.slice(line.from, last.to).split('\n')
    let delta0 = 0
    let total = 0
    const out = lines.map((l, i) => {
      if (!ITEM.test(l)) return l
      if (!shift) { if (i === 0) delta0 = INDENT.length; total += INDENT.length; return INDENT + l }
      const cut = l.startsWith(INDENT) ? INDENT.length : l.startsWith(' ') || l.startsWith('\t') ? 1 : 0
      if (i === 0) delta0 = -cut
      total -= cut
      return l.slice(cut)
    })
    const next = value.slice(0, line.from) + out.join('\n') + value.slice(last.to)
    return { value: next, start: Math.max(line.from, start + delta0), end: Math.max(line.from, end + total) }
  }
  if (start !== end) return null
  if (!body.trim() && start >= line.from + indent.length + mark.length + 1) {
    // 빈 항목: 들여쓴 항목이면 한 단계 내어쓰고, 맨 바깥이면 기호를 지워 목록을 끝낸다
    const replaced = indent.length >= INDENT.length ? `${indent.slice(INDENT.length)}${mark} ` : ''
    const next = value.slice(0, line.from) + replaced + value.slice(line.to)
    const pos = line.from + replaced.length
    return { value: next, start: pos, end: pos }
  }
  const num = /^(\d+)([.)])$/.exec(mark)
  const nextMark = num ? `${Number(num[1]) + 1}${num[2]}` : mark
  const insert = `\n${indent}${nextMark} `
  const next = value.slice(0, start) + insert + value.slice(end)
  const pos = start + insert.length
  return { value: next, start: pos, end: pos }
}

/**
 * 글머리 보이기 (11/30 피드백 「대화 입력란에서 - 를 치면 Claude 앱처럼 글머리 목록」): 줄 맨 앞(들여쓰기 뒤)의 「-」 · 「*」 다음에 빈칸을 치면
 * 그 기호를 「•」로 바꾼다. 커서는 start 에 있고 빈칸은 아직 들어가지 않았다. 바꿀 것이 아니면 null (빈칸은 입력칸이 그대로 넣는다)
 */
export function bulletOnSpace(value: string, start: number, end: number): ListEdit | null {
  if (start !== end) return null
  const line = lineAt(value, start)
  const before = value.slice(line.from, start)
  const m = /^(\s*)[-*]$/.exec(before)
  if (!m || value.slice(start, line.to).length) return null
  const next = `${value.slice(0, line.from)}${m[1]}• ${value.slice(start)}`
  const pos = line.from + m[1]!.length + 2
  return { value: next, start: pos, end: pos }
}

/** 보낼 때: 화면에서만 보이던 글머리 「• 」를 마크다운 「- 」로 되돌린다 (들여쓰기는 그대로) */
export const bulletsToMarkdown = (text: string): string => text.replace(/^(\s*)• /gm, '$1- ')

/**
 * 입력란에 넣을 때: 저장된 마크다운 목록 「- 」를 글머리 「• 」로 보인다 (12/1 피드백 「- 가 바뀌지 않고 아랫줄에 반복」: 되살린 초안 · 고치기로 연 글도 친 글과 같게).
 * 「* 」는 바꾸지 않는다: 보낼 때 「- 」로 돌아가 사용자가 쓴 기호가 바뀌므로. bulletsToMarkdown(markdownToBullets(x))는 x 그대로다(줄 맨 앞에 「• 」를 손으로 쓴 글만 빼고)
 */
export const markdownToBullets = (text: string): string => text.replace(/^(\s*)- /gm, '$1• ')

/**
 * 붙여 넣는 글의 목록도 「• 」로 (12/26 사용자 결정). before = 입력란에서 커서 앞의 글.
 * 줄 가운데에 붙이면 첫 줄은 목록 줄이 되지 않으므로 그대로 둔다: 바꾸면 되돌릴 때 「- 」로 돌아가지 못하고 •가 저장된다
 */
export const pastedBullets = (before: string, text: string): string => atLineStart(before, text, markdownToBullets)

/** 입력란에서 복사 · 잘라 내는 글: 보이던 「• 」를 보낼 때와 같은 「- 」로. before = 입력란에서 고른 글 앞의 글 */
export const copiedBullets = (before: string, text: string): string => atLineStart(before, text, bulletsToMarkdown)

/** 목록 기호를 바꾼다. 줄 가운데에서 시작하는 글의 첫 줄은 목록 줄이 아니므로 그대로 둔다 */
function atLineStart(before: string, text: string, change: (s: string) => string): string {
  if (/^[^\S\n]*$/.test(before.slice(before.lastIndexOf('\n') + 1))) return change(text)
  const nl = text.indexOf('\n')
  return nl === -1 ? text : text.slice(0, nl + 1) + change(text.slice(nl + 1))
}

/** 줄 앞의 들여쓰기와 목록 기호. 굵게는 그 뒤의 글만 감싼다 */
const LEAD = /^\s*(?:(?:[-*•]|\d+[.)]) )?/

/**
 * 굵게(**) · 코드(`)를 켜고 끈다 (⌘B · ⌘E). 고른 글은 감싸고 고른 채로 두며, 이미 감싼 글이면 벗긴다.
 * 고른 글이 없으면 빈 짝 가운데에 커서를 둔다. 한 번 더 누르면 빈 짝을 지우고, 닫는 기호 앞이면 그 뒤로 나간다.
 * 굵게와 코드는 한 줄 안에서만 읽히므로(memo-markdown.ts), 여러 줄이면 굵게는 줄마다, 코드는 코드 블록으로 감싼다
 */
export function toggleMark(value: string, start: number, end: number, mark: '**' | '`'): ListEdit {
  const n = mark.length
  const put = (from: number, to: number, text: string, s: number, e: number): ListEdit => ({ value: value.slice(0, from) + text + value.slice(to), start: s, end: e })
  if (start === end) {
    if (value.slice(start, start + n) === mark) return value.slice(start - n, start) === mark && start >= n ? put(start - n, start + n, '', start - n, start - n) : { value, start: start + n, end: start + n }
    return put(start, start, mark + mark, start + n, start + n)
  }
  const raw = value.slice(start, end)
  if (raw.trim().includes('\n')) {
    const from = value.lastIndexOf('\n', start - 1) + 1
    if (mark === '`') {
      const nl = value.indexOf('\n', value[end - 1] === '\n' ? end - 1 : end), to = nl === -1 ? value.length : nl
      const text = value.slice(from, to)
      return put(from, to, `\`\`\`\n${text}\n\`\`\``, from + 4, from + 4 + text.length)
    }
    const lines = raw.split('\n').map((line, i) => {
      const lead = i === 0 && start > from ? '' : LEAD.exec(line)![0]
      return { lead, body: line.slice(lead.length).trimEnd() }
    })
    const bold = (s: string) => s.length > 4 && s.startsWith('**') && s.endsWith('**')
    const off = lines.every((l) => !l.body || bold(l.body))
    const text = lines.map((l) => l.lead + (!l.body ? '' : off ? l.body.slice(2, -2) : bold(l.body) ? l.body : `**${l.body}**`)).join('\n')
    return put(start, end, text, start, start + text.length)
  }
  // 고른 글의 앞뒤 빈칸은 기호 밖에 둔다
  const s = start + raw.length - raw.trimStart().length, e = end - (raw.length - raw.trimEnd().length)
  if (s >= e) return { value, start, end }
  const text = value.slice(s, e)
  if (s >= n && value.slice(s - n, s) === mark && value.slice(e, e + n) === mark) return put(s - n, e + n, text, s - n, e - n)
  if (text.length > 2 * n && text.startsWith(mark) && text.endsWith(mark)) return put(s, e, text.slice(n, -n), s, e - 2 * n)
  return put(s, e, mark + text + mark, s + n, e + n)
}

/** 글을 고른 채 " · ` · * 를 치면 지우지 않고 그 기호로 감싼다 (* 를 두 번 치면 굵게). 고른 글이 없으면 null */
export function wrapOnKey(value: string, start: number, end: number, key: string): ListEdit | null {
  if (start === end || !['"', '`', '*'].includes(key)) return null
  if (key === '`' && value.slice(start, end).trim().includes('\n')) return toggleMark(value, start, end, '`')
  return { value: value.slice(0, start) + key + value.slice(start, end) + key + value.slice(end), start: start + 1, end: end + 1 }
}

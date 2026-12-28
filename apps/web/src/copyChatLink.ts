import type { Chat } from './api'
import { copyText } from './CodeBlock'
import { flash } from './flash'
import { t } from './i18n'

type Named = Pick<Chat, 'id' | 'title'>

/** 대화의 앱 안 주소 */
export const chatHash = (id: string) => `#/agent/${id}`

/** 링크 이름으로 쓰는 대화 제목. [ ] · 수식 · 코드 기호는 링크를 깨뜨리므로 뺀다 */
export const chatLinkName = (chat: Named) => chat.title.replace(/[[\]\\`$<>*\s]+/g, ' ').trim() || chat.id

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')

/**
 * 「링크 복사」가 클립보드에 넣는 것: 글로는 주소, HTML로는 대화 제목이 이름인 링크.
 * 대화 입력란은 둘을 함께 읽어 [제목](#/agent/…)로 붙인다 (chatPaste.ts). 글만 받는 곳에는 주소가 들어간다
 */
export function chatLinkParts(chat: Named, base = location.href): { plain: string; html: string } {
  const plain = new URL(chatHash(chat.id), base).href
  return { plain, html: `<a href="${escape(plain)}">${escape(chatLinkName(chat))}</a>` }
}

async function write({ plain, html }: { plain: string; html: string }): Promise<boolean> {
  try {
    const blob = (type: string, s: string) => new Blob([s], { type })
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob('text/plain', plain), 'text/html': blob('text/html', html) })])
    return true
  } catch { return copyText(plain) } // 두 꼴로 쓰지 못하는 브라우저 · http로 연 화면에서는 주소만
}

/** 대화 링크 복사 (대화 머리줄 ⋯ · 「이 대화」 기본정보의 링크 줄, 12/28) */
export async function copyChatLink(chat: Named): Promise<void> {
  if (await write(chatLinkParts(chat))) flash(t('링크를 복사했습니다', 'Link copied'))
  else flash(t('복사하지 못했습니다', 'Could not copy'), undefined, { error: true })
}

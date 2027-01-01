// 대화 답 · 메모의 ``` 코드 블록 (memo.tsx의 MemoText). 「복사」는 블록 전체를, 셸 명령 블록의 「터미널에서 실행」은
// 이 화면을 보는 컴퓨터의 터미널(오른쪽 사이드바 › 터미널)에 넣기만 한다: Enter는 사용자가 누른다 (11/19 "대화중에 터미널 실행 · 복사가 쉽게")
import { useContext, useState } from 'react'
import { copyText } from './clipboard'
import { t } from './i18n'
import { Icon } from './icons'
import { putInTerminal, TerminalChatContext, useTerminalAvailable } from './TerminalPane'

/** 터미널에 넣을 수 있는 블록의 언어 (표시가 없는 블록도) */
const SHELL_LANGS = new Set(['', 'sh', 'bash', 'zsh', 'shell', 'console', 'terminal'])

/** 터미널에 넣을 명령. 셸 블록이 아니면 null. console 블록은 `$ ` · `% `로 시작하는 줄만 (프롬프트를 떼고), 그런 줄이 없으면 전체 */
export function shellCommand(lang: string, text: string): string | null {
  if (!SHELL_LANGS.has(lang) || !text.trim()) return null
  if (lang !== 'console') return text
  const cmds = text.split('\n').flatMap((l) => { const m = /^\s*[$%] (.*)$/.exec(l); return m ? [m[1]!] : [] })
  return cmds.length ? cmds.join('\n') : text
}

export function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const terminal = useTerminalAvailable(), chat = useContext(TerminalChatContext)
  const cmd = terminal ? shellCommand(lang, text) : null
  const copy = () => void copyText(text).then((ok) => { if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500) } })
  return (
    <div className="memo-pre" data-ui="코드 블록">
      <div className="memo-pre-bar">
        <span className="memo-pre-lang">{lang}</span>
        <span className="sp" />
        <button className="memo-pre-btn" data-ui="코드 복사" onClick={copy}>{copied ? Icon.check : Icon.copy}{copied ? t('복사함', 'Copied') : t('복사', 'Copy')}</button>
        {cmd !== null && <button className="memo-pre-btn" data-ui="터미널에서 실행" title={chat ? t('이 컴퓨터의 터미널에 넣습니다. 확인하고 Enter를 누르면 실행되고, 끝나면 이 대화가 결과를 읽습니다', 'Puts it in this computer\'s terminal. Check it, then press Enter to run. This conversation reads the result when it ends') : t('이 컴퓨터의 터미널에 넣습니다. 확인하고 Enter를 눌러 실행하세요', 'Puts it in this computer\'s terminal. Check it, then press Enter to run')} onClick={() => putInTerminal(cmd, chat)}>{t('터미널에서 실행', 'Run in terminal')}</button>}
      </div>
      <pre><code>{text}</code></pre>
    </div>
  )
}

// 논문 PDF 본문 읽기 (명세 87 PR 2, 87-1): bib 키로 PDF(papers.ts readyPaperPdf)의 글을 쪽 머리와 함께 돌려준다. 읽기만 한다.
// 한 번에 6만 자까지: 넘으면 그 앞 쪽에서 끊고 next로 이어 읽을 쪽을 알린다. 한 쪽이 6만 자를 넘으면 그 쪽을 자른다
import type { PaperText } from '@rw/core/contract/papers'
import { t } from './i18n.js'
import { pdfPages } from './pdfText.js'
import { readyPaperPdf } from './papers.js'
import type { Registry } from './registry.js'
import { WorkbenchError } from './workbench.js'

export const PAPER_TEXT_MAX = 60_000

export function pagesText(key: string, pages: readonly string[], from = 1, to = pages.length, max = PAPER_TEXT_MAX): PaperText {
  const total = pages.length
  if (!total) throw new WorkbenchError(422, t(`${key}의 PDF에서 글을 뽑지 못했습니다 (그림으로만 된 PDF일 수 있습니다)`, `No text could be taken from the PDF of ${key} (it may be scanned images only)`))
  const a = Math.max(1, Math.min(from, total)), b = Math.max(a, Math.min(to, total))
  let text = '', last = a - 1
  for (let n = a; n <= b; n++) {
    const part = `${n > a ? '\n\n' : ''}[page ${n}]\n${pages[n - 1]!.trim()}`
    if (text.length + part.length > max) {
      // 첫 쪽부터 넘치면 그 쪽만 잘라 준다 (다음은 그 다음 쪽)
      if (n === a) { text = `${part.slice(0, max)}\n… (page ${n} cut)`; last = n }
      break
    }
    text += part; last = n
  }
  return { key, pages: total, from: a, to: last, text, ...(last < b && { next: last + 1 }) }
}

export async function paperText(registry: Registry, key: string, from?: number, to?: number): Promise<PaperText> {
  const file = await readyPaperPdf(registry, key)
  return pagesText(key, await pdfPages(file), from, to)
}

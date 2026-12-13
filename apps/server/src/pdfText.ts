// PDF 쪽마다 글 뽑기 (unpdf). 친구 질문(codexCli.ts fileText)과 논문 본문 읽기(명세 87 PR 2, read_paper_text)가 같이 쓴다.
// 같은 파일(경로 · 바뀐 때 · 크기)을 거듭 읽으면 뽑아 둔 글을 쓴다: 에이전트가 쪽을 나눠 읽을 때 PDF를 다시 풀지 않게
import fs from 'node:fs'

const KEEP = 4
const cache = new Map<string, string[]>()

export async function pdfPages(file: string): Promise<string[]> {
  const st = fs.statSync(file)
  const id = `${file}\0${st.mtimeMs}\0${st.size}`
  const hit = cache.get(id)
  if (hit) { cache.delete(id); cache.set(id, hit); return hit }
  const { extractText, getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(fs.readFileSync(file)))
  const { text } = await extractText(pdf, { mergePages: false })
  cache.set(id, text)
  while (cache.size > KEEP) cache.delete(cache.keys().next().value!)
  return text
}

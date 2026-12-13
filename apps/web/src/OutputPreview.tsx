// 작업물 미리보기 (12/2 「작업물 · Outputs」): 카드의 미리보기 칸과 정보 칸 맨 위가 함께 쓴다
import { outputsApi, type OutputRow, type OutputVersion } from './api'
import { AgentTag, agentFace, UserTag } from './parts/NameTag'
import { AgentLogo } from './agentLogos'
import { Icon } from './icons'
import { t } from './i18n'

/** 표 미리보기: 앞 9줄 · 6칸 (csv는 쉼표, tsv는 탭. 따옴표 안 쉼표는 나누지 않는다) */
export function tableOf(text: string, ext: string, rows = 9, cols = 6): string[][] {
  const sep = ext === 'tsv' ? '\t' : ','
  const split = (line: string): string[] => {
    if (sep === '\t') return line.split('\t')
    const out: string[] = []
    let cur = '', quoted = false
    for (const ch of line) {
      if (ch === '"') quoted = !quoted
      else if (ch === sep && !quoted) { out.push(cur); cur = '' }
      else cur += ch
    }
    out.push(cur)
    return out
  }
  return text.split(/\r?\n/).filter((l) => l.trim()).slice(0, rows).map((l) => split(l).slice(0, cols).map((c) => c.trim()))
}

/** 글 미리보기: 마크다운이면 첫 제목을 굵게, 나머지는 문단 몇 개 */
function TextSheet({ text }: { text: string }) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 14)
  return <div className="out-sheet">{lines.map((l, i) => /^#{1,6}\s/.test(l)
    ? <b key={i}>{l.replace(/^#{1,6}\s+/, '')}</b>
    : <p key={i}>{l.replace(/^\s*[-*]\s+/, '· ').replace(/\*\*|__/g, '')}</p>)}</div>
}

/** 웹 쪽 앞부분 → 제목과 글 (태그 · 스크립트 · 스타일을 뺀다) */
export function pageText(html: string): string {
  const title = /<title[^>]*>([^<]*)/i.exec(html)?.[1]?.trim()
  const body = html.replace(/<(script|style|head|title)\b[^>]*>[\s\S]*?(<\/\1>|$)/gi, ' ').replace(/<(h[1-6])[^>]*>/gi, '\n# ').replace(/<\/(h[1-6]|p|div|li|tr)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>?/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  return [...(title && !body.some((l) => l.replace(/^# /, '') === title) ? [`# ${title}`] : []), ...body].join('\n')
}

/** 미리보기에 쓰는 칸만 (라이브러리 › 작업물의 카드도 같은 미리보기를 쓴다) */
export type OutputPreviewData = Pick<OutputRow, 'id' | 'updated' | 'preview' | 'ext'> & Partial<Pick<OutputRow, 'text' | 'missing'>>

export function OutputPreview({ rid, o }: { rid: string; o: OutputPreviewData }) {
  const url = outputsApi(rid).fileUrl(o.id, undefined, o.updated)
  if (o.missing || o.preview === 'none') return <div className="out-pv out-pv-none"><span className="out-pv-ico" aria-hidden>{Icon.outputs}</span><span>{o.missing ? t('파일이 폴더에 없음', 'File missing from the folder') : t('미리보기 없음', 'No preview')}</span></div>
  if (o.preview === 'image') return <div className="out-pv out-pv-img"><img src={url} alt="" loading="lazy" draggable={false} /></div>
  // 웹 쪽(시안)은 틀을 띄우지 않고 앞부분의 글만 줄인 창 모양으로 (스크립트 · 바깥 요청 없이). 실제 모양은 「열기」로
  if (o.preview === 'html') return <div className="out-pv out-pv-doc"><div className="out-page"><span className="out-page-bar" aria-hidden><i /><i /><i /></span><TextSheet text={pageText(o.text ?? '')} /></div></div>
  if (o.preview === 'table') {
    const rows = tableOf(o.text ?? '', o.ext)
    return <div className="out-pv out-pv-doc"><div className="out-table"><table><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => i === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>)}</tr>)}</tbody></table></div></div>
  }
  return <div className="out-pv out-pv-doc"><TextSheet text={o.text ?? ''} /></div>
}

/** 판을 건넨 이: 「나」(폴더에서 고친 판) 또는 대화(이름은 툴팁) */
export function VersionWho({ v, compact = false }: { v: OutputVersion; compact?: boolean }) {
  if (v.by === 'me') return <UserTag />
  // 카드 하단줄: 로고 하나만 (이름 · 대화 이름은 툴팁)
  const face = compact ? agentFace(v.agent ?? v.by) : null
  if (face?.kind) return <span className="name-tag" title={[face.name, v.title && t(`건넨 대화 「${v.title}」`, `Handed over by "${v.title}"`)].filter(Boolean).join(' · ')}><AgentLogo agent={face.kind} /></span>
  return <AgentTag by={v.agent ?? v.by} tip={v.title ? t(`건넨 대화 「${v.title}」`, `Handed over by "${v.title}"`) : undefined} />
}

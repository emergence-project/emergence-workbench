/**
 * 부품으로 조립한 카드 (명세 176): screen_show는 대화에 카드 하나를 놓는다. 답을 기다리지 않고 저장소에 아무것도 쓰지 않는다.
 * 보이지 않을 자료나 없는 근거가 있으면 카드를 놓지 않고, 무엇이 틀렸는지 모두 모아 에이전트에게 돌려준다.
 */
import crypto from 'node:crypto'
import { LIBRARY_RID } from '@rw/core'
import type { ScreenAskBody, ScreenPage, ScreenShow, ScreenShown } from '@rw/core/contract/screenCard'
import { now } from './agentChatsBase.js'
import { TaskCardChats, repoFileThere, type TaskDoor } from './agentTaskCard.js'
import { t } from './i18n.js'
import { listOutputs } from './outputs.js'
import { WorkbenchError, type Workbench } from './workbench.js'

const PICTURE = /\.(png|jpe?g|gif|webp|svg|pdf)$/i
/** 미리보기 글은 없어도 화면이 그리는 형식 */
const DRAWN = new Set(['pdf', 'tikz'])

/** 「경로#3」을 찾는다. 보일 수 없으면 까닭(글) */
export function findShow(wb: Workbench, asked: string, outputs: ReturnType<typeof listOutputs>['outputs']): ScreenShow | string {
  const m = /^(.*?)#(\d+)$/.exec(asked), at = m ? Number(m[2]) : undefined, name = (m?.[1] ?? asked).trim().replace(/^\.\//, '')
  if (at === 0) return `${asked}: slides and pages are counted from 1`
  const o = outputs.find((x) => x.id === name || `${x.folder}${x.name}` === name || x.folder === `${name.replace(/\/$/, '')}/`)
  const path = o ? `${o.folder}${o.name}` : name
  if (o ? o.missing : !repoFileThere(wb, path)) return `${asked}: no such file in this repository`
  if (o ? o.preview === 'none' && !DRAWN.has(o.ext) : !PICTURE.test(path)) return `${asked}: ${o ? 'the app cannot draw this format' : 'only an output, a picture or a PDF can be shown. Put another file in from, or hand it over with output_add first'}`
  if (at && !(o?.slides || /\.pdf$/i.test(path))) return `${asked}: only HTML slides and PDFs take #number`
  return { path, ...(o && { output: o.id }), ...(at && { at }) }
}

export abstract class ScreenChats extends TaskCardChats {
  screenShow(id: string, b: ScreenAskBody, door: TaskDoor): ScreenShown {
    const refusal = t('프로젝트와 지식 라이브러리의 대화만 카드를 보입니다', 'Only a conversation of a project or the knowledge library can show a card')
    const c = this.must(id).rid === LIBRARY_RID ? this.must(id) : this.mustProject(id, refusal)
    if (c.asked || c.machine) throw new WorkbenchError(403, refusal)
    const wb = door.wbOf(c.rid), wrong: string[] = []
    const outputs = c.rid !== LIBRARY_RID && b.pages.some((p) => p.show) ? listOutputs(wb).outputs : []
    const pages = b.pages.map(({ show, ...p }, i): ScreenPage => {
      const bad = (why: string) => { wrong.push(`page ${i + 1}: ${why}`) }
      if (!show && !p.text) bad('needs show or text')
      const from = [...new Set(p.from ?? [])], missing = this.missingRefs(wb, c.rid, from, door, true)
      if (missing.length) bad(`these sources do not exist: ${missing.join(', ')}. Use a file path from the top of the repository, [[concept note name]] or [@bib key]`)
      const got = show ? findShow(wb, show, outputs) : undefined
      if (typeof got === 'string') bad(got)
      return { ...p, from: from.length ? from : undefined, ...(got && typeof got !== 'string' && { show: got }) }
    })
    if (wrong.length) throw new WorkbenchError(400, t(`카드를 보이지 않았습니다. ${wrong.join(' / ')}`, `No card was shown. ${wrong.join(' / ')}`))
    const card = crypto.randomBytes(6).toString('hex')
    this.push(c, { kind: 'screen', at: now(), id: card, rid: c.rid, title: b.title, pages })
    return { card, title: b.title, pages: pages.length }
  }
}

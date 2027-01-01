import type { EditorView } from '@codemirror/view'
import { figuresApi } from './api'
import { forgetFigures } from './figureEmbed'
import { flash } from './flash'
import { t } from './i18n'

const formats: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' }
export const pictureTypes = '.png,.jpg,.jpeg,.svg'
export function pictureName(file: Pick<File, 'name' | 'type'>, suffix: string): string | undefined {
  const ext = file.name.split('.').pop()?.toLowerCase()
  const format = file.type ? formats[file.type.toLowerCase()] : ext && /^(png|jpe?g|svg)$/.test(ext) ? ext : undefined
  if (!format) return
  // Each paste of a Windows snip can be named image.png. Do not alias an older picture.
  const stem = file.name.replace(/\.[^.]+$/, '').normalize('NFC').replace(/[^\p{L}\p{N}_ -]+/gu, '-').trim().slice(0, 72)
  return (stem || 'image') + '-' + suffix + '.' + format
}

/**
 * 붙여넣은 것이 글인가. Excel · Word는 표와 글을 복사할 때 그 모양의 그림도 함께 준다: 글(text/plain)과 서식(text/html)이 모두 있으면 글로 붙인다.
 * 그림만 복사하면 글이 없고, 파일을 복사하면 이름만 있고 서식이 없다
 */
export const pastesText = (d: Pick<DataTransfer, 'getData'>): boolean => !!d.getData('text/plain').trim() && !!d.getData('text/html').trim()

export function pictureBlock(doc: string, at: number, files: string[]) {
  const before = doc.slice(0, at), after = doc.slice(at)
  const pad = (s: string) => !s || s.endsWith('\n\n') ? '' : s.endsWith('\n') ? '\n' : '\n\n'
  return pad(before) + files.map(f => '![[' + f + ']]').join('\n\n') + (after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n')
}

export interface PendingPicture { at: number }

// The editor maps each pending position through later edits. Never send a late result to another note.
export async function addPictures(view: EditorView, scope: string, files: File[], point: PendingPicture, active: () => boolean) {
  const added: string[] = []
  const errors: string[] = []
  for (const file of files) {
    if (!active()) break
    const name = pictureName(file, Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join(''))
    if (!name || !file.size) {
      errors.push(t(`‘${file.name}’은 비어 있거나 지원하지 않는 형식입니다. PNG, JPG, SVG를 선택하세요.`, `‘${file.name}’ is empty or unsupported. Choose PNG, JPG or SVG.`))
      continue
    }
    try {
      await figuresApi.upload(new File([file], name, { type: file.type }), scope)
      added.push(name)
    } catch (e) { errors.push(file.name + ' — ' + (e instanceof Error ? e.message : String(e))) }
  }
  if (added.length) {
    forgetFigures()
    if (active()) {
      const at = point.at, insert = pictureBlock(view.state.doc.toString(), at, added)
      const follow = view.state.selection.main.empty && view.state.selection.main.head === at
      view.dispatch({ changes: { from: at, insert }, ...(follow && { selection: { anchor: at + insert.length }, scrollIntoView: true }), userEvent: 'input.picture' })
    } else errors.push(t('수정을 마쳐 본문에는 넣지 않았습니다. 그림 목록에서 복사할 수 있습니다.', 'The editor closed. Copy the saved picture from Figures.'))
  }
  if (errors.length) flash(errors.join('\n'), undefined, { error: true })
}

// 대화 입력란의 첨부 칩을 눌러 펼쳐 보는 칸 (11/30 피드백 09:23 「첨부를 눌러도 볼 수 없다」, 시안 1절 안 B). 칩 자체는 ChatComposer의 chip
import type { Attach, ImageIn } from './api'
import { ATTACH_NAME } from './ChatComposer'
import { t } from './i18n'
import { uiShown } from './uiNames'

/** 입력란에 붙인 첨부 하나의 열쇠 (딸린 그림을 찾고 칩을 펼칠 때) */
export const attachKey = (a: Attach) => `${a.kind}\u0000${a.ref}\u0000${a.text ?? a.label}`

/** 펼친 첨부 칩: 그림 · 경로 · 전문과 「그림 빼기 · 첨부 지우기」 (11/30 시안 1절 안 B) */
export function ChipPeek({ id, auto, attach, images, onDropImage, onRemove }: {
  id: string; auto?: Attach; attach: Attach[]; images: (ImageIn & { name: string; of?: string })[]; onDropImage(of: string): void; onRemove(): void
}) {
  const a = id === 'auto' ? auto : id.startsWith('a:') ? attach.find((x) => attachKey(x) === id.slice(2)) : undefined
  const im = id.startsWith('i:') ? images[Number(id.slice(2))] : a ? images.find((x) => x.of === attachKey(a)) : undefined
  if (!a && !im) return null
  const [head, ...rest] = (a?.text ?? '').split('\n')
  return (
    <div className="ac-chip-pop" role="dialog" data-ui="첨부 펼침" aria-label={a ? ATTACH_NAME[a.kind] : t('그림', 'Image')}>
      {im && <img src={`data:${im.type};base64,${im.data}`} alt={im.name} />}
      {a && <div className="ac-chip-pop-path">{a.kind === 'element' ? uiShown(head ?? a.label) : a.ref}</div>}
      {a && (a.kind === 'element' ? rest.join('\n') : a.text) && <div className="ac-chip-pop-text">{a.kind === 'element' ? rest.join('\n') : a.text}</div>}
      <div className="ac-chip-pop-bar"><span className="sp" />
        {a && im && <button type="button" className="a" onClick={() => onDropImage(attachKey(a))}>{t('그림 제거', 'Remove picture')}</button>}
        <button type="button" className="a" onClick={onRemove}>{t('첨부 제거', 'Remove attachment')}</button>
      </div>
    </div>
  )
}

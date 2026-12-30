import { describe, expect, it, vi } from 'vitest'
import { pictureBlock, pictureName } from './notePictures'

vi.mock('./api', () => ({ figuresApi: {} }))
vi.mock('./figureEmbed', () => ({ forgetFigures: vi.fn() }))
vi.mock('./flash', () => ({ flash: vi.fn() }))

describe('Markdown pictures', () => {
  it('keeps repeated clipboard names distinct and strips link delimiters', () => {
    const clip = { name: 'image.png', type: 'image/png' }
    expect(pictureName(clip, 'a')).toBe('image-a.png')
    expect(pictureName(clip, 'b')).toBe('image-b.png')
    expect(pictureName({ name: '그림[1].JPEG', type: '' }, 'a')).toBe('그림-1--a.jpeg')
    expect(pictureName({ name: 'text.png', type: 'text/plain' }, 'a')).toBeUndefined()
  })
  it('places pictures on separate lines and leaves room to type at the end', () => {
    expect(pictureBlock('ab', 1, ['a.png', 'b.jpg'])).toBe('\n\n![[a.png]]\n\n![[b.jpg]]\n\n')
    expect(pictureBlock('a\n\n', 3, ['a.png'])).toBe('![[a.png]]\n\n')
  })
})

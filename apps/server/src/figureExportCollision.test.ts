import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { figureEmbedResolver } from './figureEmbeds.js'
import { pathKeyOf } from './manuscript.js'
import { exportNotes } from './noteExport.js'
import { app, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const LOCAL = Buffer.from('local original\r\n')
const SHARED = Buffer.from('library original\r\n')
const REF = 'figure-library/library/picture.png'
const SOURCE = `![[${REF}]]\n\n![](${REF})\n![[Shared picture]]\nAfter picture\n\n![](note-assets/kept.png)\n\n\`\`\`tex\n\\includegraphics{${REF}}\n\`\`\`\n`
const write = (file: string, data: Buffer | string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data) }

/** stored zip을 읽으면서 중복 파일 이름도 확인한다. */
function zipEntries(zip: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>()
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const size = zip.readUInt32LE(at + 18), nameSize = zip.readUInt16LE(at + 26), extraSize = zip.readUInt16LE(at + 28)
    const full = zip.subarray(at + 30, at + 30 + nameSize).toString()
    const name = full.slice(full.indexOf('/') + 1)
    const start = at + 30 + nameSize + extraSize
    expect(entries.has(name)).toBe(false)
    entries.set(name, zip.subarray(start, start + size))
    at = start + size
  }
  return entries
}

describe('내보낸 그림 경로 충돌', () => {
  it.each(['one', 'many'] as const)('%s: 로컬 그림과 라이브러리 원본을 각각 보존한다', (kind) => {
    const library = path.join(tmp, `collision-library-${kind}`)
    write(path.join(library, 'figures/picture.png'), SHARED)
    write(path.join(library, 'figures/figures.yaml'), 'picture.png: {name: Shared picture}\n')
    app.registry.setLibrary(library)
    const note = path.join(repo, `workbench/notes/collision-${kind}/note.md`)
    const dir = path.dirname(note)
    const content = SOURCE
    write(note, content)
    write(path.join(dir, 'note.yaml'), 'name: Collision\n')
    write(path.join(dir, REF), LOCAL)
    write(path.join(dir, 'note-assets/kept.png'), 'already used prefix')
    const wb = app.registry.get('sample-research')
    const latex = { template: app.registry.template('article'), figures: figureEmbedResolver(app.registry, 'sample-research') }
    const keys = [pathKeyOf(path.relative(repo, note))]
    if (kind === 'many') {
      const second = path.join(repo, 'workbench/notes/collision-other/note.md')
      write(second, 'Other note\n')
      write(path.join(path.dirname(second), 'note.yaml'), 'name: Other\n')
      keys.push(pathKeyOf(path.relative(repo, second)))
    }
    const result = exportNotes(wb, keys, latex)
    const entries = zipEntries(result.zip)
    const body = entries.get(kind === 'many' ? 'notes/collision/body.tex' : 'main.tex')!.toString()
    const assetPrefix = 'note-assets-2/'
    expect(body.match(new RegExp(`\\\\includegraphics\\[width=0.8\\\\linewidth\\]\\{${assetPrefix}${REF}\\}`, 'g'))).toHaveLength(2)
    expect(body).toContain(`\\begin{center}\n\\includegraphics[width=0.8\\linewidth]{${REF}}\n\\end{center}`)
    expect(body).toContain(`\\includegraphics[width=0.8\\linewidth]{${assetPrefix}${REF}}\n\\begin{center}`)
    expect(body).toContain('\\end{center}\nAfter picture')
    expect(body).toContain(`\\begin{verbatim}\n\\includegraphics{${REF}}\n\\end{verbatim}`)
    expect(entries.get(REF)).toEqual(SHARED)
    const localPrefix = kind === 'many' ? 'notes/collision/' : ''
    expect(entries.get(`${localPrefix}${assetPrefix}${REF}`)).toEqual(LOCAL)
    if (kind === 'many') expect(entries.has(`notes/collision/${REF}`)).toBe(false)
    expect(fs.readFileSync(path.join(dir, REF))).toEqual(LOCAL)
    expect(fs.readFileSync(path.join(library, 'figures/picture.png'))).toEqual(SHARED)
    expect(fs.readFileSync(note, 'utf8')).toBe(content)
  })

  it('내보내기의 그림은 프로젝트 안의 파일만 쓴다', () => {
    const dir = path.join(repo, 'workbench/notes/export-inside')
    write(path.join(dir, 'note.md'), '![](mine.png)\n\n![](linked.png)\n\n![[linked]]\n\n![](shared.png)\n')
    write(path.join(dir, 'note.yaml'), 'name: Inside\n')
    write(path.join(repo, 'export-pictures/mine.png'), LOCAL)
    write(path.join(tmp, 'export-other/other.png'), SHARED)
    fs.symlinkSync(path.join(repo, 'export-pictures/mine.png'), path.join(dir, 'mine.png'))
    fs.symlinkSync(path.join(tmp, 'export-other/other.png'), path.join(dir, 'linked.png'))
    const library = path.join(tmp, 'export-library')
    write(path.join(library, 'pictures/shared.png'), SHARED)
    app.registry.setLibrary(library)
    fs.symlinkSync(path.join(library, 'pictures/shared.png'), path.join(dir, 'shared.png'))
    const latex = { template: app.registry.template('article'), figures: figureEmbedResolver(app.registry, 'sample-research'), libraryBib: path.join(library, 'references.bib') }
    const entries = zipEntries(exportNotes(app.registry.get('sample-research'), [pathKeyOf(path.relative(repo, path.join(dir, 'note.md')))], latex).zip)
    expect(entries.get('mine.png')).toEqual(LOCAL)
    expect(entries.has('linked.png')).toBe(false)
    expect(entries.get('main.tex')!.toString()).not.toContain(']{linked.png}')
    // 컴파일처럼 라이브러리의 것은 넣고, 빠진 것은 README가 알린다
    expect(entries.get('shared.png')).toEqual(SHARED)
    expect(entries.get('README.txt')!.toString()).toContain('- Inside: linked.png\n- Inside: linked\n')
    expect(entries.get('README.txt')!.toString()).not.toContain('- Inside: mine.png')
  })

  it.each(['one', 'many'] as const)('%s: 코드와 숨긴 메모 안의 그림 문법은 묶음에도 README에도 넣지 않는다', (kind) => {
    const dir = path.join(repo, `workbench/notes/export-code-${kind}`)
    write(path.join(dir, 'note.md'), [
      '![](used.png)', '', '글 속 ![](inline.png) 그림', '', '- ![[listed.png]]', '',
      '```md', '![x](../code-out.png)', '![](code-in.png)', '![[../code-out.png]]', '```', '',
      '글 속 코드 `![x](../span-out.png)`', '', '<!-- ![x](../memo-out.png) -->', '', '![](../real-out.png)', '',
    ].join('\n'))
    write(path.join(dir, 'note.yaml'), 'name: Code\n')
    for (const f of ['used', 'inline', 'listed', 'code-in']) write(path.join(dir, `${f}.png`), LOCAL)
    for (const f of ['code-out', 'span-out', 'memo-out', 'real-out']) write(path.join(dir, `../${f}.png`), LOCAL)
    const keys = [pathKeyOf(path.relative(repo, path.join(dir, 'note.md')))]
    if (kind === 'many') {
      const second = path.join(repo, 'workbench/notes/export-code-other/note.md')
      write(second, 'Other note\n')
      write(path.join(path.dirname(second), 'note.yaml'), 'name: Other\n')
      keys.push(pathKeyOf(path.relative(repo, second)))
    }
    const latex = { template: app.registry.template('article'), figures: figureEmbedResolver(app.registry, 'sample-research') }
    const entries = zipEntries(exportNotes(app.registry.get('sample-research'), keys, latex).zip)
    const prefix = kind === 'many' ? 'notes/code/' : ''
    for (const f of ['used', 'inline', 'listed']) expect(entries.get(`${prefix}${f}.png`)).toEqual(LOCAL)
    expect(entries.has(`${prefix}code-in.png`)).toBe(false)
    const readme = entries.get('README.txt')!.toString()
    expect(readme).toContain('- Code: ../real-out.png\n')
    expect(readme).not.toMatch(/code-out|span-out|memo-out/)
  })
})

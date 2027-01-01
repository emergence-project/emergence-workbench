// Use a disposable Workbench sample server. File writes are confined to its sample project.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

const url = new URL(process.argv[2] ?? '')
assert(['127.0.0.1', 'localhost'].includes(url.hostname))
const sample = await (await fetch(new URL('/api/researches', url))).json()
assert.equal(sample.sandbox, true)
const browser = await caseBrowser(chromium)
const context = await browser.newContext({ viewport: { width: 1260, height: 840 } })
const page = await context.newPage()
try {
  page.setDefaultTimeout(15000)
  const file = 'workbench/notes/kempe-recoloring/note.md'
  const rid = sample.researches[0].id
  await page.goto(new URL('#/r/' + rid + '/w/' + encodeURIComponent(file), url).href)
  await page.locator('[data-ui="고치기"]').filter({visible:true}).first().click()
  const editor = page.locator('.cn-edit .cm-content').first()
  await editor.waitFor()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 160
    canvas.height = 60
    const c = canvas.getContext('2d')
    if (!c) throw new Error('No canvas context')
    c.fillStyle = '#007766'
    c.fillRect(0, 0, 160, 60)
    return canvas.toDataURL().split(',')[1]
  })
  /** @type {string[]} */
  const uploaded = []
  assert(png)
  page.on('response', async r => {
    if (r.url().includes('/api/figures/upload?')) {
      assert.equal(r.ok(), true, await r.text())
      uploaded.push((await r.json()).id.split('/').at(-1))
    }
  })
  await editor.click()
  await page.keyboard.press('Control+End')
  const picker = page.waitForEvent('filechooser')
  await page.locator('[data-ui="노트 그림 삽입"]').click()
  await (await picker).setFiles({ name: '도표.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.waitForFunction(() => document.querySelector('.cn-edit [role=status]')?.textContent && !document.querySelector('.cn-edit [role=status]')?.textContent.includes('저장 중'))
  for (const type of ['paste', 'drop']) {
    const accepted = await editor.evaluate((el, { type, png }) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([Uint8Array.from(atob(png), x => x.charCodeAt(0))], 'image.png', { type: 'image/png' }))
      const options = { bubbles: true, cancelable: true }
      const r = el.getBoundingClientRect()
      const event = type === 'paste'
        ? new ClipboardEvent(type, { ...options, clipboardData: transfer })
        : new DragEvent(type, { ...options, dataTransfer: transfer, clientX: r.left + 10, clientY: Math.max(130, r.top + 20) })
      return !el.dispatchEvent(event)
    }, { type, png })
    assert(accepted, type)
    await page.waitForFunction(() => !document.querySelector('.cn-edit [role=status]')?.textContent.includes('저장 중'))
  }
  await page.keyboard.press('Control+s')
  const note = sample.researches[0].path + '/' + file
  const { readFile } = await import('node:fs/promises')
  for (let attempt = 0; attempt < 60; attempt++) {
    const body = await readFile(note, 'utf8')
    if (uploaded.length === 3 && uploaded.every(name => body.includes('![[' + name + ']]'))) break
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  const body = await readFile(note, 'utf8')
  assert.equal(new Set(uploaded).size, 3)
  for (const name of uploaded) assert.equal(body.split('![[' + name + ']]').length, 2, name)
  await page.reload()
  await page.waitForFunction(() => [...document.images].filter(i => i.src.includes('/api/figures/file') && i.naturalWidth === 160).length >= 3)
  console.log('PASS picker, paste, drop, distinct filenames, saved references and images after reload')
} catch (error) {
  await page.screenshot({ path: 'shots/note-pictures-failure.png' })
  throw error
} finally { await browser.close() }

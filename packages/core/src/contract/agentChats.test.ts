import { describe, expect, it } from 'vitest'
import { CentralMessageBody, ChatMessageBody, NewChatBody } from './agentChats.js'

// 글 없이 첨부만 보내기 (12/24 피드백 「첨부만으로는 보내지지 않음」): 글이나 첨부 하나는 있어야 한다
describe('chat message needs text or an attachment', () => {
  const note = { kind: 'note', ref: 'a.md', label: 'A' }
  const image = { type: 'image/png', data: 'AAAA' }
  it('accepts attachments or images without text', () => {
    expect(ChatMessageBody.safeParse({ text: '', attach: [note] }).success).toBe(true)
    expect(ChatMessageBody.safeParse({ text: '  ', images: [image] }).success).toBe(true)
    expect(NewChatBody.safeParse({ rid: 'r', text: '', images: [image] }).success).toBe(true)
    expect(CentralMessageBody.safeParse({ text: '', attach: [note] }).success).toBe(true)
  })
  it('refuses a message with nothing in it', () => {
    expect(ChatMessageBody.safeParse({ text: '  ' }).success).toBe(false)
    expect(ChatMessageBody.safeParse({ text: '', attach: [], images: [] }).success).toBe(false)
    expect(NewChatBody.safeParse({ rid: 'r', text: '' }).success).toBe(false)
    expect(CentralMessageBody.safeParse({ text: '' }).success).toBe(false)
  })
})

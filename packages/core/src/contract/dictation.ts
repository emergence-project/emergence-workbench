import { z } from 'zod'
export const DictationSetup = z.object({ supported: z.boolean(), ready: z.boolean() }).strict()
export type DictationSetup = z.infer<typeof DictationSetup>
export const DictationText = z.object({ text: z.string(), fix: z.string() }).strict()
export type DictationText = z.infer<typeof DictationText>

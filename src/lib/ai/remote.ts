/** Calls the `ai` Supabase Edge Function, which talks to Claude on the server. */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiApi } from './types'

const MAX_BYTES = 8 * 1024 * 1024

async function toBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export function createRemoteAi(sb: SupabaseClient): AiApi {
  const call = async <T>(action: string, payload: unknown): Promise<T> => {
    const { data, error } = await sb.functions.invoke('ai', { body: { action, payload } })
    if (error) throw new Error(error.message)
    if (data?.error) throw new Error(data.error)
    return data.result as T
  }
  return {
    live: true,
    async sortDocument({ file, file_name, mime, client_id }) {
      // The server reads this client's open checklist itself, as the signed-in user.
      const readable = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime)
      const data = readable && file.size <= MAX_BYTES ? await toBase64(file) : null
      return call('sort_document', { client_id, file_name, mime, data })
    },
    draftReminder: (input) => call('draft_reminder', input),
    askAssistant: (input) => call('ask_assistant', input),
  }
}

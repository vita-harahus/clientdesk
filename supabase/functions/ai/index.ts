/**
 * Edge Function "ai": the only place that holds the Anthropic API key.
 * Secrets: ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (required, a current Claude model id).
 * Deploy: supabase functions deploy ai
 *
 * It acts as the signed-in person, so Row Level Security limits every read: a client can only
 * ask about their own company, an accountant only about their own clients.
 */
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import { askAssistant, draftReminder, RefusedError, sortDocument } from './handlers.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Per-user limit in memory; resets when the function restarts. Stops a stuck button burning credits.
const LIMIT = 40
const WINDOW_MS = 10 * 60 * 1000
const calls = new Map<string, number[]>()
function overLimit(userId: string) {
  const now = Date.now()
  const recent = (calls.get(userId) ?? []).filter((t) => now - t < WINDOW_MS)
  recent.push(now)
  calls.set(userId, recent)
  return recent.length > LIMIT
}

const WHO_CAN: Record<string, string[]> = {
  sort_document: ['admin', 'accountant', 'client'],
  draft_reminder: ['admin', 'accountant'],
  ask_assistant: ['client'],
}
const MAX_BASE64 = Math.ceil((8 * 1024 * 1024 * 4) / 3) + 4

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'AI is not set up on the server yet.' }, 500)
  const model = Deno.env.get('ANTHROPIC_MODEL')
  if (!model) return json({ error: 'AI is not set up on the server yet.' }, 500)

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: auth } = await sb.auth.getUser()
  if (!auth.user) return json({ error: 'Please sign in.' }, 401)
  const { data: me } = await sb.from('profiles').select('role, full_name, client_id').eq('id', auth.user.id).single()

  let body: { action?: string; payload?: Record<string, unknown> }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Bad request' }, 400)
  }
  const action = body.action ?? ''
  const p = body.payload ?? {}
  if (!WHO_CAN[action]) return json({ error: 'Unknown action' }, 400)
  if (!me || !WHO_CAN[action].includes(me.role)) return json({ error: 'Your role cannot use this.' }, 403)
  if (overLimit(auth.user.id)) return json({ error: 'Too many AI requests. Try again in a few minutes.' }, 429)

  // RLS returns the client row only if this person may see it. Staff must also have passed 2FA.
  const clientId = String(p.client_id ?? me.client_id ?? '')
  const { data: client } = await sb
    .from('clients')
    .select('id, company_name, accountant_id')
    .eq('id', clientId)
    .maybeSingle()
  if (!client) return json({ error: 'Client not found.' }, 404)

  const ctx = { client: new Anthropic(), model }
  try {
    if (action === 'sort_document') {
      const data = typeof p.data === 'string' && p.data.length <= MAX_BASE64 ? p.data : null
      const { data: periods } = await sb
        .from('periods')
        .select('id, label')
        .eq('client_id', client.id)
        .neq('status', 'filed')
      const labels = new Map((periods ?? []).map((x) => [x.id, x.label]))
      const { data: items } = await sb
        .from('checklist_items')
        .select('id, title, doc_type, period_id, status')
        .in('period_id', [...labels.keys()])
        .in('status', ['missing', 'needs_replacement'])
      return json({
        result: await sortDocument(ctx, {
          file_name: String(p.file_name ?? ''),
          mime: String(p.mime ?? ''),
          data,
          items: (items ?? []).map((i) => ({
            id: i.id,
            title: i.title,
            doc_type: i.doc_type,
            period_label: labels.get(i.period_id) ?? '',
          })),
        }),
      })
    }

    if (action === 'draft_reminder') {
      return json({
        result: await draftReminder(ctx, {
          company_name: client.company_name,
          contact_name: String(p.contact_name ?? ''),
          accountant_name: me.full_name,
          period_label: String(p.period_label ?? ''),
          due_date: String(p.due_date ?? ''),
          missing: ((p.missing as string[]) ?? []).map(String),
          replace: ((p.replace as { title: string; note: string }[]) ?? []).map((r) => ({
            title: String(r?.title ?? ''),
            note: String(r?.note ?? ''),
          })),
        }),
      })
    }

    const { data: faq } = await sb.from('faq_entries').select('question, answer')
    return json({
      result: await askAssistant(ctx, {
        question: String(p.question ?? ''),
        company_name: client.company_name,
        faq: faq ?? [],
      }),
    })
  } catch (e) {
    if (e instanceof RefusedError) return json({ error: e.message }, 422)
    console.error(e)
    return json({ error: 'The AI request failed. Please try again.' }, 502)
  }
})

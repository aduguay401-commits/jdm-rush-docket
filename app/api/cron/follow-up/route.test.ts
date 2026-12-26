import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as scheduled } from './route'
import { POST as manual } from '../../admin/remind/[id]/route'

const mocks = vi.hoisted(() => ({ client: vi.fn(), send: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.client }))
vi.mock('@/lib/supabase/server', () => ({ createServerClient: mocks.client }))
vi.mock('@/lib/admin/auth', () => ({ requireAdminOrAgent: async () => true }))
vi.mock('@/lib/nurture/preferences', () => ({ weeklyEnabled: () => false }))
vi.mock('@/lib/pipeline/automation', () => ({ automationState: async () => 'allow' }))
vi.mock('@/lib/email', () => ({ sendEmail: mocks.send }))

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'test')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.invalid')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test')
  vi.stubEnv('FROM_EMAIL', 'sender@example.invalid')
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network request') }))
  mocks.send.mockResolvedValue({ error: null })
})

afterEach(() => {
  expect(fetch).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

const open = { question_text: 'Which trim?', answer_text: null, answered_at: null }
const cases = [
  { status: 'new', questions: [open], sequence: 'A', link: null },
  { status: 'questions_sent', questions: [], sequence: 'A', link: null },
  { status: 'questions_sent', questions: [{ ...open, question_text: ' ' }], sequence: 'A', link: null },
  { status: 'questions_sent', questions: [{ ...open, answer_text: 'GT' }], sequence: 'A', link: null },
  { status: 'questions_sent', questions: [open], sequence: 'A', link: '/questions/ask' },
  { status: 'report_sent', questions: [open], sequence: 'B', link: '/report/view' },
  { status: 'decision_made', questions: [open], sequence: 'C', link: '/report/view' },
]

describe.each(['manual', 'scheduled'])('%s reminders', mode => {
  it.each(cases)('$status with $questions links to $link', async ({ status, questions, sequence, link }) => {
    const docket = {
      id: 'docket', status, customer_email: 'qa@example.invalid',
      questions_url_token: 'ask', report_url_token: 'view', marcus_questions: questions,
    }
    const due = { id: 'sequence', docket_id: docket.id, sequence_type: sequence, step: 1 }
    mocks.client.mockReturnValue({
      from(table: string) {
        return {
          select() { return this }, eq() { return this }, update() { return this },
          lte() { return this }, or() { return this }, order() { return this },
          limit() { return table === 'follow_up_sequences' ? { data: [due] } : this },
          in: async () => ({ data: [docket] }),
          maybeSingle: async () => ({ data: table === 'dockets' ? docket : table === 'email_log' ? null : due }),
          insert: async () => ({ error: null }),
        }
      },
    })
    const request = new Request('https://example.invalid', { headers: { authorization: 'Bearer test' } })
    const result = mode === 'manual'
      ? await manual(request, { params: Promise.resolve({ id: docket.id }) })
      : await scheduled(request)
    expect(result.status).toBe(200)
    expect(mocks.send).toHaveBeenCalledTimes(1)
    const [mail] = mocks.send.mock.calls[0]
    for (const body of [mail.html, mail.text]) {
      expect(body).not.toMatch(/register|create an account|\/account/i)
      if (link) expect(body).toContain(link)
      if (sequence === 'A') expect(body).toMatch(/reply to this email/i)
      if (link !== '/questions/ask') expect(body).not.toMatch(/\/questions\/|answer these/i)
    }
  })
})

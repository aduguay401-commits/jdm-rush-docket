import { describe, expect, it } from 'vitest'
import { qualifyBrief, briefSummary } from './qualification'
import { sortDocketsByUrgency } from './dashboardDisplay'
import { briefMetrics } from './briefMetrics'

const base = {
  customer_first_name: 'Sample', customer_last_name: 'Buyer', customer_phone: '+12045550123',
  customer_email: 'qa@example.invalid', destination_city: 'Winnipeg, MB',
  budget: '$20,000–$29,999', vehicle_description: 'Forester', preferred_contact: 'WhatsApp',
  contact_permission: 'yes', best_contact_time: 'Evenings', transmission: 'Manual', timeline: 'Ready now',
}
describe('Sourcing readiness', () => {
  it.each([
    ['Ready now', 'Hot'], ['Within 30 days', 'Warm'], ['In 1–3 months', 'Interested'],
    ['In 3–6 months', 'Future buyer'], ['Just researching', 'Researching'],
  ])('calculates %s independently of supplied rank', (timeline, readiness) => {
    expect(qualifyBrief({ ...base, timeline, readiness: 'fake' })?.readiness).toBe(readiness)
  })
  it('flags a ready buyer needing budget guidance for review', () => {
    expect(qualifyBrief({ ...base, budget: 'I need guidance' })?.readiness).toBe('Warm')
    expect(briefSummary({ lead_source_detail: qualifyBrief(base) })).toBe('Hot · WhatsApp · Evenings · Manual')
  })
  it.each(['customer_email', 'customer_phone', 'customer_first_name', 'customer_last_name', 'destination_city',
    'budget', 'timeline', 'preferred_contact', 'contact_permission', 'vehicle_description'])('requires %s', key => {
    expect(qualifyBrief({ ...base, [key]: '' })).toBeNull()
  })
  it.each(['+12222222222', '+3333333333', '555'])('rejects invalid phone %s', customer_phone => {
    expect(qualifyBrief({ ...base, customer_phone })).toBeNull()
  })
  const now = Date.parse('2026-12-16T12:00:00Z')
  const lead = (id: string, readiness: string, days: number) => ({
    id, created_at: new Date(now - days * 86400000).toISOString(), status: 'new',
    customer_first_name: '', customer_last_name: '', lead_source_detail: { readiness },
  })
  it('preserves incoming questions ahead of hot leads, then new leads by readiness', () => {
    const question = { ...lead('question', 'Researching', 3), customer_questions: [{ question_text: 'Any updates?', created_at: new Date(now).toISOString() }] }
    const rows = [lead('later', 'Future buyer', 0), lead('hot', 'Hot', 2), question, lead('warm', 'Warm', 1)]
    expect(sortDocketsByUrgency(rows).map(d => d.id)).toEqual(['question', 'hot', 'warm', 'later'])
  })
  it('counts only new briefs in the 30-day window and separates engagement from deposits', () => {
    expect(briefMetrics([
      { ...lead('a', 'Hot', 5), deposit_paid: true },
      { ...lead('b', 'Interested', 1), customer_questions: [{ question_text: 'Price?' }] },
      lead('c', 'Warm', 31), lead('legacy', '', 1),
    ], now)).toEqual({ total: 2, nearTerm: 1, engaged: 1, deposits: 1 })
  })
})

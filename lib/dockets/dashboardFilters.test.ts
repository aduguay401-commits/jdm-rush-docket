import { describe, it, expect } from 'vitest'
import { briefMetrics, metricLabels, type Metric } from './briefMetrics'
import { matchesFilters, emptyFilters, requestLine } from './dashboardFilters'
import { getStatusDisplay, getDocketTriageBucket, waitingForResearcher } from './dashboardDisplay'

const now = Date.parse('2026-12-16T17:00:00Z')
const buyer = {
  id: '1', created_at: new Date(now).toISOString(), status: 'new',
  customer_first_name: 'Alex', customer_last_name: 'Sample', customer_email: 'alex@example.invalid',
  customer_phone: '+12045550123', vehicle_year: '2005–2009', vehicle_make: null, vehicle_model: null,
  vehicle_description: 'Toyota Crown', destination_city: 'Winnipeg', destination_province: 'MB',
  budget_bracket: '$20,000–$29,999', is_flagged: false, lead_source_detail: { readiness: 'Hot' },
}
const researcher = { ...buyer, lead_source_detail: { readiness: 'Researching' } }
const reply = { ...researcher, customer_questions: [{ created_at: buyer.created_at, question_text: 'How soon?' }] }
describe('Docket tools', () => {
  it.each(['SAMPLE Alex', '(204) 555-0123', 'alex@example.invalid', '2005 Crown', 'Winnipeg toyota', 'mb'])('matches %s', query => {
    expect(matchesFilters(buyer, { ...emptyFilters, query }, now)).toBe(true)
  })
  it('includes unclassified leads until a readiness or 30-day filter is selected', () => {
    const old = { ...buyer, lead_source_detail: null, customer_id: 'claimed' }
    expect(matchesFilters(old, emptyFilters, now)).toBe(true)
    expect(matchesFilters(old, { ...emptyFilters, readiness: 'Hot' }, now)).toBe(false)
    expect(matchesFilters(old, { ...emptyFilters, metric: 'total' }, now)).toBe(false)
  })
  it('combines pinned, readiness and search filters', () => {
    const filters = { ...emptyFilters, query: 'Crown', flagged: true, readiness: 'Hot' }
    expect(matchesFilters(buyer, filters, now)).toBe(false)
    expect(matchesFilters({ ...buyer, is_flagged: true }, filters, now)).toBe(true)
    expect(matchesFilters({ ...researcher, is_flagged: true }, filters, now)).toBe(false)
  })
  it('matches counts to filtered records at the inclusive 30-day boundary', () => {
    const day = 86400000
    const rows = [buyer, reply, { ...buyer, deposit_paid: true, created_at: new Date(now - 30 * day).toISOString() },
      ...[-30 * day - 1, 1].map(offset => ({ ...buyer, created_at: new Date(now + offset).toISOString() })),
      { ...buyer, created_at: 'invalid' }]
    const counts = briefMetrics(rows, now)
    expect(counts).toEqual({ total: 3, nearTerm: 2, engaged: 1, deposits: 1 })
    for (const metric of Object.keys(metricLabels) as Metric[]) {
      expect(rows.filter(d => matchesFilters(d, { ...emptyFilters, metric }, now))).toHaveLength(counts[metric])
    }
  })
  it('shows free-text vehicle requests when structured make and model are absent', () => {
    expect(requestLine(buyer)).toBe('2005–2009 Toyota Crown · Winnipeg, MB · $20,000–$29,999')
  })
  it('holds research-only outreach until the buyer engages', () => {
    expect(waitingForResearcher(researcher)).toBe(true)
    expect(getStatusDisplay(researcher).text).toContain('Wait for a reply')
    expect(getDocketTriageBucket(researcher)).toBe('working')
    expect(getDocketTriageBucket(reply)).toBe('needs_you')
    expect(getStatusDisplay(reply).text).toContain('Reply')
    expect(getDocketTriageBucket(buyer)).toBe('needs_you')
  })
})

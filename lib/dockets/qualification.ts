export const priorities = ['Hot', 'Warm', 'Interested', 'Future buyer', 'Researching'] as const
export type Priority = typeof priorities[number]

const timelinePriorities = new Map<string, Priority>([
  ['Ready now', 'Hot'],
  ['Within 30 days', 'Warm'],
  ['In 1–3 months', 'Interested'],
  ['In 3–6 months', 'Future buyer'],
  ['Just researching', 'Researching'],
])
const budgets = [
  'Under $10,000', '$10,000–$14,999', '$15,000–$19,999', '$20,000–$29,999',
  '$30,000–$49,999', '$50,000+', 'I need guidance',
]
const channels = ['Email', 'Phone call', 'Text message', 'WhatsApp']

export const guidance: Record<Priority, string> = {
  Hot: 'Contact promptly and confirm the landed budget against available cars.',
  Warm: 'Follow up personally and clarify any budget questions.',
  Interested: 'Share a shortlist and agree on the next check-in.',
  'Future buyer': 'Agree on a future check-in before starting a detailed search.',
  Researching: 'Check guide delivery. Wait for a reply before personal outreach.',
}

// The public website sends a versioned brief. Existing direct integrations
// (including authenticated Rush conversations) retain their existing contract.
export function qualifyBrief(data: Record<string, unknown>) {
  const value = (key: string) => typeof data[key] === 'string' ? data[key].trim() : ''
  const timeline = value('timeline')
  const budget = value('budget')
  const method = value('preferred_contact')
  const priority = timelinePriorities.get(timeline)
  const phone = value('customer_phone')
  if (!priority || !budgets.includes(budget) || !channels.includes(method) ||
    data.contact_permission !== 'yes' || !value('customer_first_name') || !value('customer_last_name') ||
    !value('vehicle_description') || !value('destination_city') ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value('customer_email')) ||
    /^(\d)\1+$/.test(phone.replace(/^\+1?/, '')) ||
    !/^\+(?:1[2-9]\d{2}[2-9]\d{6}|[2-9]\d{6,14})$/.test(phone)) return null

  // A budget range alone cannot prove a car is affordable. Flag guidance
  // requests for review instead of inventing a market-price threshold.
  const readiness: Priority = priority === 'Hot' && budget === 'I need guidance' ? 'Warm' : priority
  return {
    readiness, preferred_contact: method, best_contact_time: value('best_contact_time'),
    transmission: value('transmission'), desired_mileage: value('desired_mileage'),
    contact_permission: 'request_only', brief_version: '2',
  }
}

interface Lead {
  lead_source_detail?: Record<string, unknown> | null
}
export function readinessOf(lead: Lead): Priority | undefined {
  return priorities.find(p => p === lead.lead_source_detail?.readiness)
}

export function readinessRank(lead: Lead): number {
  const priority = readinessOf(lead)
  return priority ? priorities.indexOf(priority) : 1.5
}

export function briefSummary(lead: Lead): string {
  const detail = lead.lead_source_detail
  const priority = readinessOf(lead)
  if (!priority || !detail) return ''
  return [priority, detail.preferred_contact, detail.best_contact_time, detail.transmission, detail.desired_mileage]
    .filter(value => typeof value === 'string' && value).join(' · ')
}

import { matchesMetric, type BriefRecord, type Metric } from './briefMetrics'
import { readinessOf } from './qualification'

export interface SearchableDocket extends BriefRecord {
  customer_first_name: string | null
  customer_last_name: string | null
  customer_email: string | null
  customer_phone: string | null
  vehicle_year: string | null
  vehicle_make: string | null
  vehicle_model: string | null
  vehicle_description: string | null
  destination_city: string | null
  destination_province: string | null
  budget_bracket: string | null
  is_flagged: boolean | null
}

export interface DashboardFilters {
  query: string
  readiness: string
  metric: Metric | null
  flagged: boolean
}

export const emptyFilters: DashboardFilters = { query: '', readiness: '', metric: null, flagged: false }

export function matchesFilters(d: SearchableDocket, filters: DashboardFilters, now: number) {
  if (filters.metric && !matchesMetric(d, now, filters.metric)) return false
  if (filters.flagged && !d.is_flagged) return false
  if (filters.readiness && readinessOf(d) !== filters.readiness) return false
  const query = filters.query.trim().toLowerCase()
  if (!query) return true
  if (/^[+()\d .-]+$/.test(query) && query.replace(/\D/g, '').length >= 5) {
    return !!d.customer_phone?.replace(/\D/g, '').includes(query.replace(/\D/g, ''))
  }
  const text = [d.customer_first_name, d.customer_last_name, d.customer_email, d.customer_phone,
    d.vehicle_year, d.vehicle_make, d.vehicle_model, d.vehicle_description, d.destination_city,
    d.destination_province].join(' ').toLowerCase()
  return query.split(/\s+/).every(term => text.includes(term))
}

export function requestLine(d: SearchableDocket) {
  const model = [d.vehicle_make, d.vehicle_model].filter(Boolean).join(' ')
  const vehicle = [d.vehicle_year, model || d.vehicle_description].filter(Boolean).join(' ')
  const destination = [d.destination_city, d.destination_province].filter(Boolean).join(', ')
  return [vehicle, destination, d.budget_bracket].filter(Boolean).join(' · ')
}

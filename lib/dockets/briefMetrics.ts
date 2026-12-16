import { hasCustomerEngagement, type DocketTemperatureInput } from './dashboardDisplay'
import { readinessOf } from './qualification'

export interface BriefRecord extends DocketTemperatureInput {
  created_at: string
  lead_source_detail?: Record<string, unknown> | null
  deposit_paid?: boolean | null
}

export const metricLabels = {
  total: 'Requests',
  nearTerm: 'Hot or warm',
  engaged: 'Docket replies',
  deposits: 'Deposits paid',
}

export type Metric = keyof typeof metricLabels

// The totals and their drill-downs must use the same cohort and event definitions.
export function matchesMetric(docket: BriefRecord, now: number, metric: Metric) {
  const created = Date.parse(docket.created_at)
  const priority = readinessOf(docket)
  if (!priority || !Number.isFinite(created) || created < now - 30 * 86400000 || created > now) return false
  switch (metric) {
    case 'total': return true
    case 'nearTerm': return priority === 'Hot' || priority === 'Warm'
    case 'engaged': return hasCustomerEngagement(docket)
    case 'deposits': return docket.deposit_paid === true
  }
}

export function briefMetrics(dockets: BriefRecord[], now: number) {
  const counts = { total: 0, nearTerm: 0, engaged: 0, deposits: 0 }
  for (const docket of dockets) {
    for (const key of Object.keys(counts) as Metric[]) {
      if (matchesMetric(docket, now, key)) counts[key]++
    }
  }
  return counts
}

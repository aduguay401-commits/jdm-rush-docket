import { hasCustomerEngagement, type DocketTemperatureInput } from './dashboardDisplay'
import { readinessOf } from './qualification'

interface BriefRecord extends DocketTemperatureInput {
  created_at: string
  lead_source_detail?: Record<string, unknown> | null
  deposit_paid?: boolean | null
}

export function briefMetrics(dockets: BriefRecord[], now: number) {
  const cutoff = now - 30 * 86400000
  const briefs = dockets.filter(docket => {
    const created = Date.parse(docket.created_at)
    return created >= cutoff && created <= now && !!readinessOf(docket)
  })
  return {
    total: briefs.length,
    nearTerm: briefs.filter(d => ['Hot', 'Warm'].includes(readinessOf(d) ?? '')).length,
    engaged: briefs.filter(hasCustomerEngagement).length,
    deposits: briefs.filter(d => d.deposit_paid).length,
  }
}

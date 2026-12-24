// SQL migration note:
// ALTER TABLE dockets ADD COLUMN IF NOT EXISTS vehicle_description TEXT;
// SQL migration note:
// ALTER TABLE dockets ADD COLUMN IF NOT EXISTS additional_info JSONB;

import { saveHandoff } from '@/lib/pipeline/handoff'
import { PipelineError } from '@/lib/pipeline/contract'
import { routeIntake } from "@/lib/pipeline/intakeRouting"
import { qualifyBrief, guidance } from '@/lib/dockets/qualification'
import { sendEmail } from '@/lib/email'
import {
  renderAdamWhatsAppLineHtml,
  renderAdamWhatsAppLineText,
  renderRushWhatsAppLineHtml,
  renderRushWhatsAppLineText,
} from '@/lib/rush'

import {
  buildAccountRegisterUrl,
  renderAccountUpsellEmailFooter,
  renderAccountUpsellEmailTextFooter,
} from '@/lib/customer/AccountUpsell'
import { fetchJPYtoCAD } from '@/lib/exchangeRate'
import { escapeHtml } from '@/lib/html'
import { createServerClient } from '@/lib/supabase/server'
import {
  INTAKE_GUARDRAILS,
  detectHoneypotOrTooFast,
  getIntakeClientIp,
  isIpRateLimited,
  normalizeEmail,
  countRecentDocketsForEmail,
  appendNoteToNewestDocketForEmail,
  isUnderWelcomeEmailCap,
} from "@/lib/intake/guardrails";
import { randomUUID } from "node:crypto";
import { savedLeadResponse } from '@/lib/intake/saved-lead-response';
import { sendWhatsAppNotification } from '@/lib/whatsapp'
import { postLeadToRush, rushWillEmail } from '@/lib/rushLead'
import { normalizePhoneToE164 } from '@/lib/sms'
import { getAppBaseUrl, getCustomerHomeBaseUrl } from '@/lib/urls'
import { enrollForWeeklyMatches, formConsent } from '@/lib/nurture/enroll'

type IntakePayload = {
  customer_first_name?: string
  customer_last_name?: string
  customer_email?: string
  customer_phone?: string
  vehicle_year?: string
  vehicle_make?: string
  vehicle_model?: string
  vehicle_description?: string
  budget?: string
  budget_bracket?: string
  destination_city?: string
  destination_province?: string
  vehicle_type?: string
  duty_type?: string
  timeline?: string
  additional_notes?: string
  selected_path?: string
  selected_private_dealer_option?: number | null
  desired_mileage?: string
  intended_use?: string
  who_for?: string
  right_hand_drive?: string
  ready_to_purchase?: string
  imported_before?: string
  decision_factor?: string
  how_heard?: string
  [key: string]: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function formDataToObject(formData: FormData): IntakePayload {
  const object: IntakePayload = {}

  for (const [key, value] of formData.entries()) {
    object[key] = typeof value === 'string' ? value : value.name
  }

  return object
}

function parseUrlEncoded(rawText: string): IntakePayload {
  const params = new URLSearchParams(rawText)
  const object: IntakePayload = {}

  for (const [key, value] of params.entries()) {
    object[key] = value
  }

  return object
}

function extractPayload(body: unknown): IntakePayload {
  if (!isRecord(body)) {
    return {}
  }

  const wrappedPayload = body.payload
  if (isRecord(wrappedPayload)) {
    return wrappedPayload as IntakePayload
  }

  const wrappedData = body.data
  if (isRecord(wrappedData)) {
    return wrappedData as IntakePayload
  }

  return body as IntakePayload
}

async function parseIntakeBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? ''

  if (contentType.includes('application/json')) {
    const text = await request.text()
    const trimmedText = text.trim()

    if (!trimmedText) {
      return {}
    }

    try {
      return JSON.parse(trimmedText)
    } catch {
      return parseUrlEncoded(trimmedText)
    }
  }

  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    const formData = await request.formData()
    return formDataToObject(formData)
  }

  const text = await request.text()
  const trimmedText = text.trim()

  if (!trimmedText) {
    return {}
  }

  try {
    return JSON.parse(trimmedText)
  } catch {
    return parseUrlEncoded(trimmedText)
  }
}

function toOptionalNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }

  return null
}

function toOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function toAdditionalInfoValue(value: unknown): string | number | boolean | null {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : null
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value
  }

  return null
}

function buildAdditionalInfo(payload: IntakePayload): Record<string, string | number | boolean> | null {
  const entries: Array<[string, string | number | boolean | null]> = [
    ['mileage', toAdditionalInfoValue(payload.desired_mileage)],
    ['intended_use', toAdditionalInfoValue(payload.intended_use)],
    ['who_for', toAdditionalInfoValue(payload.who_for)],
    ['right_hand_drive', toAdditionalInfoValue(payload.right_hand_drive)],
    ['ready_to_purchase', toAdditionalInfoValue(payload.ready_to_purchase)],
    ['imported_before', toAdditionalInfoValue(payload.imported_before)],
    ['decision_factor', toAdditionalInfoValue(payload.decision_factor)],
    ['how_heard', toAdditionalInfoValue(payload.how_heard)],
  ]

  const additionalInfo = Object.fromEntries(
    entries.filter(([, value]) => value !== null)
  ) as Record<string, string | number | boolean>

  return Object.keys(additionalInfo).length > 0 ? additionalInfo : null
}

async function hasAdditionalInfoColumn(
  supabase: ReturnType<typeof createServerClient>
): Promise<boolean> {
  const { error } = await supabase.from('dockets').select('additional_info').limit(1)

  if (!error) {
    return true
  }

  if (
    typeof error.message === 'string' &&
    error.message.toLowerCase().includes('additional_info')
  ) {
    return false
  }

  return false
}

export async function POST(request: Request) {
  try {
    const body = await parseIntakeBody(request)
    const payload = extractPayload(body)

    // ── Layer 1: honeypot + fill-time → silent discard (bot learns nothing) ──
    const l1 = detectHoneypotOrTooFast(payload as Record<string, unknown>)
    if (l1.discard) {
      console.warn(`[Guardrail L1] intake silent-discard (${l1.reason})`)
      return Response.json({ success: true, docketId: randomUUID() })
    }

    // Older open tabs may still post a pre-chat capture. Only the relay
    // can establish a real WhatsApp lead through its authenticated wa: key.
    const clientIp = getIntakeClientIp(request)
    const isRushWhatsApp = (clientIp ?? '').startsWith('wa:')
    if (!isRushWhatsApp && ['Rush WhatsApp handoff', 'Rush bubble handoff', 'Rush page handoff'].includes(String(payload.how_heard))) {
      return Response.json({ success: true, skipped: true })
    }

    const customerEmail = toOptionalString(payload.customer_email)

    if (!customerEmail) {
      return Response.json(
        { success: false, error: 'Missing required fields', missingFields: ['customer_email'] },
        { status: 400 }
      )
    }

    const qualification = payload.brief_version === '2' ? qualifyBrief(payload) : null
    if (payload.brief_version !== undefined && !qualification) {
      return Response.json({ success: false, error: 'Please complete the vehicle, budget, timing and contact details.' }, { status: 400 })
    }
    const researching = qualification?.readiness === 'Researching'
    const priorityLine = qualification
      ? `${qualification.readiness} · ${qualification.preferred_contact}${qualification.best_contact_time ? ' · ' + qualification.best_contact_time : ''}`
      : ''
    const nextAction = qualification ? guidance[qualification.readiness] : ''

    // Bridge traffic has already created or matched an order. Never let a late
    // LangFlow tool call fall through to the old create-and-email workflow.
    if (isRushWhatsApp && process.env.PIPELINE_COMMS_ENABLED === 'true' &&
        process.env.DOCKET_PIPELINE_ENABLED === 'true') {
      if (!process.env.INTAKE_PROXY_SECRET ||
          request.headers.get('x-intake-proxy-secret') !== process.env.INTAKE_PROXY_SECRET ||
          request.headers.get('x-intake-client-ip') !== clientIp) return Response.json({ success: false }, { status: 403 })
      try {
        const docketId = await saveHandoff(clientIp!.slice(3), payload)
        return Response.json({ success: true, pipeline: true, docketId })
      } catch (error) {
        return Response.json({ success: false, pipeline: true }, {
          status: error instanceof PipelineError ? error.status : 503,
        })
      }
    }

    const exchange = await fetchJPYtoCAD()
    const supabase = createServerClient()

    // ── Layers 2 & 3: per-IP rate limit + per-email daily docket cap ──
    const normalizedEmail = normalizeEmail(customerEmail)
    if (await isIpRateLimited(supabase, clientIp, '/api/system/intake', normalizedEmail)) {
      return Response.json(
        { success: false, error: 'Too many requests — please try again shortly or email us at support@jdmrushimports.ca.' },
        { status: 429 },
      )
    }

    if (normalizedEmail) {
      const recentDocketCount = await countRecentDocketsForEmail(supabase, normalizedEmail)
      if (recentDocketCount != null && recentDocketCount >= INTAKE_GUARDRAILS.EMAIL_DAILY_DOCKETS) {
        const vehicleForNote =
          toOptionalString(payload.vehicle_description) ??
          ([toOptionalString(payload.vehicle_make), toOptionalString(payload.vehicle_model)].filter(Boolean).join(' ') || 'vehicle')
        const note = `[Repeat Find-My-JDM submission ${new Date().toISOString()}] ${vehicleForNote}. ${qualification ? priorityLine + ' · ' + payload.budget + ' · ' + payload.destination_city + ' · ' + payload.customer_phone + '. ' : ''}(Daily new-docket cap reached; logged here instead of creating another docket.)`
        const appendedId = await appendNoteToNewestDocketForEmail(supabase, normalizedEmail, note)
        console.warn('[Guardrail L3] intake daily docket cap reached — note appended, no new docket')
        return savedLeadResponse(request, appendedId)
      }
    }

    const shouldStoreAdditionalInfo = await hasAdditionalInfoColumn(supabase)
    const rawDestinationCity = toOptionalString(payload.destination_city)
    const providedDestinationProvince = toOptionalString(payload.destination_province)
    let destinationCity = rawDestinationCity
    let destinationProvince = providedDestinationProvince

    if (!destinationProvince && rawDestinationCity?.includes(',')) {
      const [cityPart, provincePart] = rawDestinationCity.split(',', 2).map((part) => part.trim())
      destinationCity = cityPart || null
      destinationProvince = provincePart || null
    }

    const additionalInfo = qualification
      ? { ...buildAdditionalInfo(payload), ...qualification }
      : buildAdditionalInfo(payload)
    const customerFirstName = toOptionalString(payload.customer_first_name)
    const customerLastName = toOptionalString(payload.customer_last_name)
    const customerPhoneRaw = toOptionalString(payload.customer_phone)
    const customerPhone = customerPhoneRaw ? normalizePhoneToE164(customerPhoneRaw) : null
    const vehicleYear = toOptionalString(payload.vehicle_year)
    const vehicleMake = toOptionalString(payload.vehicle_make)
    const vehicleModel = toOptionalString(payload.vehicle_model)
    const vehicleDescription = toOptionalString(payload.vehicle_description)
    const budgetBracket = toOptionalString(qualification ? payload.budget : payload.budget_bracket ?? payload.budget)
    const timeline = toOptionalString(payload.timeline)
    const additionalNotes = toOptionalString(payload.additional_notes)
    const selectedPath = toOptionalString(payload.selected_path)
    const selectedPrivateDealerOption = toOptionalNumber(payload.selected_private_dealer_option)

    const docketInsert = {
      status: 'new' as const,
      customer_first_name: customerFirstName,
      customer_last_name: customerLastName,
      customer_email: customerEmail,
      customer_phone: customerPhone,
      vehicle_year: vehicleYear,
      vehicle_make: vehicleMake,
      vehicle_model: vehicleModel,
      vehicle_description: vehicleDescription,
      budget_bracket: budgetBracket,
      destination_city: destinationCity,
      destination_province: destinationProvince,
      vehicle_type: toOptionalString(payload.vehicle_type),
      duty_type: toOptionalString(payload.duty_type),
      timeline,
      additional_notes: additionalNotes,
      selected_path: selectedPath,
      selected_private_dealer_option: selectedPrivateDealerOption,
      lead_source: isRushWhatsApp ? 'rush_whatsapp' : 'find_my_jdm',
      lead_source_set_at: new Date().toISOString(),
      lead_source_detail: {
        route: '/api/system/intake',
        ...(qualification ? { ...qualification, permission_at: new Date().toISOString() } : {}),
        ...(isRushWhatsApp ? { channel: 'whatsapp', agent: 'rush' } : {}),
      },
      ...(shouldStoreAdditionalInfo && additionalInfo ? { additional_info: additionalInfo } : {}),
      exchange_rate_at_report: exchange.rate,
      exchange_rate_date: exchange.date,
    }

    const { data: docket, error: insertError } = await supabase
      .from('dockets')
      .insert(docketInsert)
      .select('id, questions_url_token')
      .single()

    if (insertError || !docket) {
      return Response.json(
        {
          success: false,
          error: insertError?.message ?? 'Failed to create docket',
        },
        { status: 500 }
      )
    }

    if (qualification && formConsent(request, payload.marketing_consent, isRushWhatsApp)) {
      await enrollForWeeklyMatches(request, docket.id).catch(() => {
        console.error('[Intake] Weekly enrollment failed', { docketId: docket.id })
      })
    }

    const fromEmail = process.env.FROM_EMAIL
    const devMode = process.env.DEV_MODE === 'true'
    const marcusEmail = devMode ? process.env.ADMIN_EMAIL : process.env.MARCUS_EMAIL
    const marcusCCEmail = devMode ? null : process.env.MARCUS_CC_EMAIL
    const adminEmail = process.env.ADMIN_EMAIL
    const customerOriginalEmail = customerEmail
    const customerRecipientEmail = devMode ? adminEmail : customerOriginalEmail

    if (!fromEmail) {
      return Response.json(
        { success: false, error: 'Email configuration is missing' },
        { status: 500 }
      )
    }
    const fullName = `${customerFirstName ?? ''} ${customerLastName ?? ''}`.trim()
    const customerFirstNameForEmail = customerFirstName ?? 'there'
    const customerHomeBaseUrl = docket.questions_url_token
      ? getCustomerHomeBaseUrl(docket.questions_url_token)
      : null
    const customerAccountUrl = buildAccountRegisterUrl({
      email: customerOriginalEmail,
      nextPath: docket.questions_url_token ? `/questions/${docket.questions_url_token}` : '/account',
    })
    const makeModelForSummary = [vehicleMake, vehicleModel].filter(Boolean).join(' ')
    const vehicleForSummary =
      vehicleDescription ?? (makeModelForSummary.length > 0 ? makeModelForSummary : 'N/A')
    const destinationForSummary =
      [destinationCity, destinationProvince].filter(Boolean).join(', ') || 'N/A'
    const timelineForSummary = timeline ?? 'N/A'
    const budgetForSummary = budgetBracket ?? 'N/A'
    const customerDevPrefix =
      devMode && customerOriginalEmail
        ? `[DEV MODE — This email would normally go to: ${customerOriginalEmail}]\n\n`
        : ''
    const marcusOriginalEmail = process.env.MARCUS_EMAIL ?? null
    const marcusDevPrefix =
      devMode && marcusOriginalEmail
        ? `[DEV MODE — This email would normally go to: ${marcusOriginalEmail}]\n\n`
        : ''

    if (!customerHomeBaseUrl) {
      console.warn('[Intake] Missing questions_url_token for customer answer link', {
        docketId: docket.id,
      })
    }

    // Hand website leads to Rush (rush-relay emailchan) BEFORE the
    // confirmation, so the confirmation can say Rush is already on it. Rush
    // waits ~60 s and then replies inside this confirmation's thread. Only an
    // "accepted" verdict changes the copy: outside-market, opted-out, repeat
    // or a relay outage keep the classic confirmation. Never fails the intake.
    // Send a transactional receipt for every brief. Reserve automated matching
    // emails for buyers who chose email and are in an active buying window.
    const routing = await routeIntake(docket.id, additionalNotes)
    const rushPost = routing.stop || isRushWhatsApp || (qualification && (
      qualification.preferred_contact !== 'Email' || researching || qualification.readiness === 'Future buyer'
    ))
      ? ({ result: 'skipped' } as const)
      : await postLeadToRush({
          docket_id: docket.id,
          email: customerEmail,
          first_name: customerFirstName,
          last_name: customerLastName,
          phone: customerPhone,
          vehicle_year: vehicleYear,
          vehicle_make: vehicleMake,
          vehicle_model: vehicleModel,
          vehicle_description: vehicleDescription,
          budget: budgetBracket,
          destination_city: destinationCity,
          destination_province: destinationProvince,
          timeline,
          additional_notes: additionalNotes,
          additional_info: additionalInfo,
          lead_source: 'find_my_jdm',
        })
    const rushEmailing = rushWillEmail(rushPost)

    // ── Layer 4: welcome-email cap — skip the customer welcome (not the docket) beyond cap ──
    const underWelcomeCap = await isUnderWelcomeEmailCap(supabase, normalizedEmail)
    // Email 1: Customer Welcome
    if (underWelcomeCap) {
    try {
      const subject = `I got your JDM request, ${customerFirstNameForEmail}`
      const devModeBannerHtml =
        devMode && customerOriginalEmail
          ? `<div style='margin: 0 0 20px; background: #2a130a; border: 1px solid #E55125; border-radius: 8px; padding: 12px; color: #f8d1c5; font-size: 13px;'>[DEV MODE] This email would normally go to: ${escapeHtml(customerOriginalEmail)}</div>`
          : ''
      // When Rush is emailing them, this email is the short hand-off: Rush's
      // reply lands in this same thread within minutes, so it must not
      // promise a report "within a few days" or a separate questions page.
      const introCopy = qualification
        ? 'Thanks for sharing your plans with JDM Rush Imports. Here is your request summary.'
        : rushEmailing
        ? 'Got it — thanks for trusting JDM Rush with your search.'
        : 'Thanks for trusting me and the JDM Rush team with your search. I have your request and I am reviewing it with our team in Japan now.'
      const nextCopy = researching
        ? 'Start with our first-time buyer guide at https://www.jdmrushimports.ca/new-to-jdm and the import calculator below. Reply when you are ready to discuss a search.'
        : qualification && !rushEmailing
        ? `Our team will follow up by ${qualification.preferred_contact} about your request. Reply here if you need to update your preferences.`
        : rushEmailing
        ? 'Rush, our AI car finder, is already searching Japan for you and will reply right here shortly — usually within minutes — with live matches and landed prices. Just reply to his email to keep the hunt going.'
        : 'I will start researching options for you. If I need more details, I will reach out with quick questions. Otherwise, expect your custom JDM report within a few days.'
      const whatsAppLineHtml = rushEmailing ? renderAdamWhatsAppLineHtml() : renderRushWhatsAppLineHtml()
      const whatsAppLineText = rushEmailing ? renderAdamWhatsAppLineText() : renderRushWhatsAppLineText()
      const answerLinkHtml = customerHomeBaseUrl && !rushEmailing && !researching
        ? `<p style='color: #cccccc; font-size: 15px; line-height: 1.7; margin: 0 0 20px 0;'>
    If I need more detail, I will send a few quick questions here:
    <a href='${escapeHtml(customerHomeBaseUrl)}' target='_blank' style='color: #E55125; font-weight: 700; text-decoration: none;'>Answer these</a>.
  </p>
  <p style='color: #888888; font-size: 13px; line-height: 1.6; margin: 0 0 28px 0;'>No login required for that reply page.</p>`
        : ''
      const answerLinkText = customerHomeBaseUrl && !rushEmailing && !researching
        ? `If I need more detail, I will send a few quick questions here.

Answer these: ${customerHomeBaseUrl}

---`
        : ''
      const accountFooterHtml = renderAccountUpsellEmailFooter({ registerUrl: customerAccountUrl })
      const accountFooterText = renderAccountUpsellEmailTextFooter({ registerUrl: customerAccountUrl })
      const bodySnapshot = `<div style='font-family: sans-serif; max-width: 600px; margin: 0 auto; background: #0d0d0d; color: #ffffff; padding: 40px 32px; border-radius: 12px;'>
  ${devModeBannerHtml}
  <img src='https://scfezjqjbzqbtfsveedl.supabase.co/storage/v1/object/public/docket-files/Assets/JDMRUSH_Imports_RGB_Colour-white_png.png' alt='JDM Rush Imports' style='height: 50px; margin-bottom: 32px; display: block;' />
  <h1 style='font-size: 24px; font-weight: 700; line-height: 1.3; margin: 0 0 16px 0;'>I got your JDM request, ${escapeHtml(customerFirstNameForEmail)}</h1>
  <p style='color: #cccccc; font-size: 15px; line-height: 1.7; margin: 0 0 24px 0;'>
    ${escapeHtml(introCopy)}
  </p>
  <div style='background: #1a1a1a; border-radius: 10px; padding: 20px; margin: 24px 0;'>
    <p style='font-size: 13px; color: #E55125; font-weight: 700; letter-spacing: 0.08em; margin: 0 0 12px 0;'>YOUR REQUEST SUMMARY</p>
    <p style='font-size: 14px; color: #aaaaaa; margin: 4px 0;'><strong style='color: #ffffff;'>Vehicle Request:</strong> ${escapeHtml(vehicleForSummary)}</p>
    <p style='font-size: 14px; color: #aaaaaa; margin: 4px 0;'><strong style='color: #ffffff;'>Destination:</strong> ${escapeHtml(destinationForSummary)}</p>
    <p style='font-size: 14px; color: #aaaaaa; margin: 4px 0;'><strong style='color: #ffffff;'>Budget:</strong> ${escapeHtml(budgetForSummary)}</p>
    <p style='font-size: 14px; color: #aaaaaa; margin: 4px 0;'><strong style='color: #ffffff;'>Timeline:</strong> ${escapeHtml(timelineForSummary)}</p>
  </div>
  ${answerLinkHtml}
  <hr style='border: 0; border-top: 1px solid #2a2a2a; margin: 30px 0;' />
  <p style='font-size: 18px; color: #ffffff; font-weight: 700; margin: 0 0 10px 0;'>What happens next</p>
  <p style='color: #cccccc; font-size: 15px; line-height: 1.7;'>
    ${researching
      ? "Start with our <a href='https://www.jdmrushimports.ca/new-to-jdm' style='color:#ff906b'>first-time buyer’s guide</a> and the import calculator below. Reply when you are ready to discuss a search."
      : escapeHtml(nextCopy)}
  </p>
  <p style='font-size: 14px; line-height: 1.7; margin: 18px 0 28px 0;'>
    <a href='https://www.jdmrushimports.ca/import-calculator' style='color: #E55125; text-decoration: none;'>Try the Import Calculator →</a>
  </p>
  <p style='color: #cccccc; font-size: 15px; line-height: 1.7; margin: 0 0 16px 0;'>
    Questions? Just reply to this email.
  </p>
  <p style='color: #cccccc; font-size: 15px; line-height: 1.7; margin: 0 0 16px 0;'>
    ${whatsAppLineHtml}
  </p>
  <p style='color: #cccccc; font-size: 15px; line-height: 1.7; margin: 0 0 28px 0;'>
    — Adam
  </p>
  ${accountFooterHtml}
  <p style='color: #888888; font-size: 14px; margin-top: 32px; line-height: 1.6;'>
    <a href='mailto:support@jdmrushimports.ca' style='color: #E55125;'>support@jdmrushimports.ca</a>
  </p>
</div>`
      const textBody = `${customerDevPrefix}I got your JDM request, ${customerFirstNameForEmail}

${introCopy}

Your request:
- Vehicle: ${vehicleForSummary}
- Destination: ${destinationForSummary}
- Budget: ${budgetForSummary}
- Timeline: ${timelineForSummary}
${answerLinkText}

What happens next:
${nextCopy}

Try the Import Calculator: https://www.jdmrushimports.ca/import-calculator

Questions? Just reply to this email.

${whatsAppLineText}

— Adam

${accountFooterText}

support@jdmrushimports.ca`
      const sendResult = await sendEmail({
        from: `Adam · JDM Rush <${fromEmail}>`,
        to: customerRecipientEmail ?? adminEmail ?? 'adam@jdmrushimports.ca',
        subject,
        html: bodySnapshot,
        text: textBody,
      })

      if (sendResult.error) {
        console.error('[Email #1 Send Error]', {
          docketId: docket.id,
          recipient: customerRecipientEmail ?? adminEmail ?? 'adam@jdmrushimports.ca',
          error: sendResult.error,
        })
        return Response.json({ success: false, error: 'Failed to send email' }, { status: 500 })
      }

      const { error: emailLogError } = await supabase.from('email_log').insert({
        docket_id: docket.id,
        email_type: 'email_1_customer_welcome',
        recipient_email: customerRecipientEmail ?? adminEmail ?? 'adam@jdmrushimports.ca',
        subject,
        body_snapshot: bodySnapshot,
      })

      if (emailLogError) {
        return Response.json({ success: false, error: emailLogError.message }, { status: 500 })
      }
    } catch (error) {
      console.error('[Email #1 Send Error]', {
        docketId: docket.id,
        recipient: customerRecipientEmail ?? adminEmail ?? 'adam@jdmrushimports.ca',
        error,
      })
      return Response.json({ success: false, error: 'Failed to send email' }, { status: 500 })
    }
    } else {
      console.warn('[Guardrail L4] intake welcome-email cap reached — customer welcome skipped for this address')
    }

    // Live staff routing replaces the legacy notifications, including Marcus WhatsApp.
    if (routing.live && !routing.adminFallback) return savedLeadResponse(request, docket.id)

    // Email 2: Marcus Notification
    if (!routing.live) try {
      const subject = `${qualification ? '[' + qualification.readiness + '] ' : ''}New Lead: ${fullName || 'Intake Submission'}`
      const bodySnapshot = `${marcusDevPrefix}New intake submitted.

Docket ID: ${docket.id}
Customer: ${fullName}
Email: ${payload.customer_email}
Phone: ${payload.customer_phone ?? 'N/A'}
Vehicle: ${vehicleForSummary}
Timeline: ${payload.timeline ?? 'N/A'}

${qualification ? priorityLine + '\n' + nextAction : 'Please review and begin follow-up.'}`
      const sendResult = await sendEmail({
        from: fromEmail,
        to: marcusEmail ?? adminEmail ?? 'adam@jdmrushimports.ca',
        ...(marcusCCEmail ? { cc: marcusCCEmail } : {}),
        subject,
        text: bodySnapshot,
      })

      if (sendResult.error) {
        console.error('[Intake Marcus Notification Send Error]', {
          docketId: docket.id,
          recipient: marcusEmail ?? adminEmail ?? 'adam@jdmrushimports.ca',
          error: sendResult.error,
        })
        return Response.json({ success: false, error: 'Failed to send email' }, { status: 500 })
      }

      if (!researching) await sendWhatsAppNotification(
        `🚗 ${priorityLine ? priorityLine + ' — ' : ''}New Lead: ${customerFirstName ?? ''} ${customerLastName ?? ''} - ${vehicleForSummary}. Log in to review: ${getAppBaseUrl()}/agent/login`
      )

      const { error: emailLogError } = await supabase.from('email_log').insert({
        docket_id: docket.id,
        email_type: 'email_1_marcus_notification',
        recipient_email: marcusEmail ?? adminEmail ?? 'adam@jdmrushimports.ca',
        subject,
        body_snapshot: bodySnapshot,
      })

      if (emailLogError) {
        return Response.json({ success: false, error: emailLogError.message }, { status: 500 })
      }
    } catch (error) {
      console.error('[Intake Marcus Notification Send Error]', {
        docketId: docket.id,
        recipient: marcusEmail ?? adminEmail ?? 'adam@jdmrushimports.ca',
        error,
      })
      return Response.json({ success: false, error: 'Failed to send email' }, { status: 500 })
    }

    // Email 3: Admin Notification
    try {
      const subject = `${qualification ? '[' + qualification.readiness + '] ' : ''}New Docket — ${fullName || 'Unknown Customer'} / ${vehicleForSummary}`
      const infoLines = Object.entries(additionalInfo ?? {})
        .map(([k, v]) => `${k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())}: ${v}`)
      const bodySnapshot = [
        `New ${isRushWhatsApp ? 'Rush WhatsApp' : 'website'} lead${rushEmailing ? ' — Rush is emailing them' : ''}.`,
        ...(priorityLine ? [priorityLine, nextAction] : []),
        '',
        `Customer: ${fullName || 'N/A'}`,
        `Email: ${payload.customer_email}`,
        `Phone: ${customerPhone ?? 'not given'}`,
        `Vehicle: ${vehicleForSummary}`,
        ...(vehicleDescription ? [`Description: ${vehicleDescription}`] : []),
        `Budget: ${budgetBracket ?? 'not given'}`,
        `Delivery: ${[destinationCity, destinationProvince].filter(Boolean).join(', ') || 'not given'}`,
        `Timeline: ${timeline ?? 'not given'}`,
        ...(additionalNotes ? ['', `Notes: ${additionalNotes}`] : []),
        ...(infoLines.length ? ['', ...infoLines] : []),
        '',
        `Docket: ${getAppBaseUrl()}/agent/docket/${docket.id}`,
        `Docket ID: ${docket.id}`,
        `Exchange Rate (JPY/CAD): ${exchange.rate} (${exchange.date})`,
      ].join('\n')
      const sendResult = await sendEmail({
        from: fromEmail,
        to: adminEmail ?? 'adam@jdmrushimports.ca',
        subject,
        text: bodySnapshot,
      })

      if (sendResult.error) {
        console.error('[Intake Admin Notification Send Error]', {
          docketId: docket.id,
          recipient: adminEmail ?? 'adam@jdmrushimports.ca',
          error: sendResult.error,
        })
        return Response.json({ success: false, error: 'Failed to send email' }, { status: 500 })
      }

      const { error: emailLogError } = await supabase.from('email_log').insert({
        docket_id: docket.id,
        email_type: 'email_1_admin_notification',
        recipient_email: adminEmail ?? 'adam@jdmrushimports.ca',
        subject,
        body_snapshot: bodySnapshot,
      })

      if (emailLogError) {
        return Response.json({ success: false, error: emailLogError.message }, { status: 500 })
      }
    } catch (error) {
      console.error('[Intake Admin Notification Send Error]', {
        docketId: docket.id,
        recipient: adminEmail ?? 'adam@jdmrushimports.ca',
        error,
      })
      return Response.json({ success: false, error: 'Failed to send email' }, { status: 500 })
    }

    return savedLeadResponse(request, docket.id)
  } catch (error) {
    console.error('[Intake] Error:', error)
    return Response.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

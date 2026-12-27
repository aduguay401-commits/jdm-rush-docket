import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  sendEmail: vi.fn(),
  sendWhatsAppNotification: vi.fn(),
  fetchJPYtoCAD: vi.fn(),
  isIpRateLimited: vi.fn(),
  countRecentDocketsForEmail: vi.fn(),
  appendNoteToNewestDocketForEmail: vi.fn(),
  isUnderWelcomeEmailCap: vi.fn(),
  insertDocket: vi.fn(),
  insertEmailLog: vi.fn(),
}));

// Keep the actual honeypot, timing, and authenticated-IP logic. Replace every
// database/network/email boundary; these tests must never contact live intake.
vi.mock('server-only', () => ({}));
vi.mock('@/lib/email', () => ({ sendEmail: mocks.sendEmail }));
vi.mock('@/lib/whatsapp', () => ({ sendWhatsAppNotification: mocks.sendWhatsAppNotification }));
vi.mock('@/lib/exchangeRate', () => ({ fetchJPYtoCAD: mocks.fetchJPYtoCAD }));
vi.mock('@/lib/supabase/server', () => ({ createServerClient: mocks.createServerClient }));
vi.mock('@/lib/urls', () => ({
  getAppBaseUrl: () => 'https://example.invalid',
  getNurtureOptInUrl: () => 'https://example.invalid/weekly',
}));
vi.mock('@/lib/rushLead', () => ({
  postLeadToRush: async () => null,
  rushWillEmail: () => false,
}));
vi.mock('@/lib/intake/guardrails', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/intake/guardrails')>(),
  isIpRateLimited: mocks.isIpRateLimited,
  countRecentDocketsForEmail: mocks.countRecentDocketsForEmail,
  appendNoteToNewestDocketForEmail: mocks.appendNoteToNewestDocketForEmail,
  isUnderWelcomeEmailCap: mocks.isUnderWelcomeEmailCap,
}));

import { POST } from './route';
import { POST as quote } from '../quote/route';

const docketId = '11111111-2222-4333-8444-555555555555';
function intakeRequest(payload: Record<string, unknown> = {}, authenticated = true) {
  return new Request('https://example.invalid/api/system/intake', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authenticated ? {
        'x-intake-proxy-secret': 'test-only-secret',
        'x-intake-client-ip': '203.0.113.9',
      } : {}),
    },
    body: JSON.stringify({
      customer_email: 'qa@example.invalid',
      vehicle_description: 'Honda Acty',
      form_rendered_at: String(Date.now() - 10000),
      ...payload,
    }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('INTAKE_PROXY_SECRET', 'test-only-secret');
  vi.stubEnv('FROM_EMAIL', 'sender@example.invalid');
  vi.stubEnv('ADMIN_EMAIL', 'admin@example.invalid');
  vi.stubEnv('MARCUS_EMAIL', 'agent@example.invalid');
  vi.stubEnv('MARCUS_CC_EMAIL', '');
  vi.stubEnv('DEV_MODE', 'false');
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network request in isolated intake test'); }));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.fetchJPYtoCAD.mockResolvedValue({ rate: 0.009, date: '2026-10-04' });
  mocks.isIpRateLimited.mockResolvedValue(false);
  mocks.countRecentDocketsForEmail.mockResolvedValue(0);
  mocks.appendNoteToNewestDocketForEmail.mockResolvedValue(docketId);
  mocks.isUnderWelcomeEmailCap.mockResolvedValue(true);
  mocks.sendEmail.mockResolvedValue({ error: null });
  mocks.sendWhatsAppNotification.mockResolvedValue(undefined);
  mocks.insertEmailLog.mockResolvedValue({ error: null });
  mocks.insertDocket.mockReturnValue({
    select: () => ({ single: async () => ({ data: { id: docketId, questions_url_token: 'test-token' }, error: null }) }),
  });
  mocks.createServerClient.mockReturnValue({
    rpc: async (name:string) => ({data:name==="can_offer_free_trial"}),
    from: (table: string) => {
      if (table === 'dockets') return {
        select: () => ({
          limit: async () => ({ error: null }),
          eq: async () => ({ data: [{ marketing_unsubscribe_token: 'test-weekly' }], error: null }),
        }),
        insert: mocks.insertDocket,
      };
      if (table === 'lead_saved_searches') return { insert: async () => ({ error: null }) };
      if (table === 'email_log') return { insert: mocks.insertEmailLog };
      throw new Error(`Unexpected database table: ${table}`);
    },
  });
});

afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('customer receipts', () => {
  it.each(['intake', 'quote'])('keeps %s replies in the email thread', async (source) => {
    vi.stubEnv('NURTURE_OPTIN_ENABLED', 'true');
    vi.stubEnv('WEEKLY_MATCHES_ENABLED', 'false');
    const response = source === 'intake' ? await POST(intakeRequest()) : await quote(
      new Request('https://example.invalid/api/system/quote', {
        method: 'POST',
        body: JSON.stringify({
          email: 'qa@example.invalid', make: 'Honda', model: 'Acty',
          vehiclePriceJPY: 950000, destinationCity: 'Winnipeg',
        }),
      }),
    );
    expect(response.status).toBe(200);
    const receipt = mocks.sendEmail.mock.calls.find(([mail]) => mail.to === 'qa@example.invalid')?.[0];
    for (const body of [receipt?.html, receipt?.text]) {
      expect(body).toMatch(/reply to this email/i);
      expect(body).toMatch(/Honda Acty/i);
      expect(body).not.toMatch(/register|create an account|answer these|\/(questions|account|customer)\//i);
      if (source === 'quote') expect(body).toContain('https://example.invalid/weekly');
    }
  });
});

describe('intake POST saved-lead receipt integration', () => {
  it.each(['honeypot', 'too_fast'])('never emits a receipt for a real %s discard', async (kind) => {
    const response = await POST(intakeRequest(kind === 'honeypot'
      ? { company_website: 'https://bot.invalid' }
      : { form_rendered_at: String(Date.now()) }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, docketId: expect.any(String) });
    expect(response.headers.has('x-jdm-saved-docket-id')).toBe(false);
    expect(mocks.createServerClient).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.sendWhatsAppNotification).not.toHaveBeenCalled();
  });

  it('emits a receipt after a normal saved intake with mocked notifications', async () => {
    const response = await POST(intakeRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, docketId });
    expect(response.headers.get('x-jdm-saved-docket-id')).toBe(docketId);
    expect(mocks.insertDocket).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ customer_email: 'qa@example.invalid' }));
    expect(mocks.sendEmail).toHaveBeenCalledTimes(3);
    expect(mocks.insertEmailLog).toHaveBeenCalledTimes(3);
    expect(mocks.sendWhatsAppNotification).toHaveBeenCalledTimes(1);
  });

  it('keeps the public response unchanged for an unauthenticated saved intake', async () => {
    const response = await POST(intakeRequest({}, false));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, docketId });
    expect(response.headers.has('x-jdm-saved-docket-id')).toBe(false);
  });

  it('emits the existing docket receipt when a capped submission saves a note', async () => {
    mocks.countRecentDocketsForEmail.mockResolvedValue(4);
    const response = await POST(intakeRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, docketId });
    expect(response.headers.get('x-jdm-saved-docket-id')).toBe(docketId);
    expect(mocks.appendNoteToNewestDocketForEmail).toHaveBeenCalledWith(expect.anything(), 'qa@example.invalid', expect.stringContaining('Honda Acty'));
    expect(mocks.insertDocket).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('does not emit a receipt if a capped submission has no saved docket', async () => {
    mocks.countRecentDocketsForEmail.mockResolvedValue(4);
    mocks.appendNoteToNewestDocketForEmail.mockResolvedValue(null);
    const response = await POST(intakeRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, docketId: null });
    expect(response.headers.has('x-jdm-saved-docket-id')).toBe(false);
  });

  it('does not emit a receipt for a failed database insert', async () => {
    mocks.insertDocket.mockReturnValue({ select: () => ({ single: async () => ({ data: null, error: { message: 'Test database failure' } }) }) });
    const response = await POST(intakeRequest());
    expect(response.status).toBe(500);
    expect(response.headers.has('x-jdm-saved-docket-id')).toBe(false);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('preserves failure behaviour without a receipt if notification fails after save', async () => {
    mocks.sendEmail.mockResolvedValue({ error: 'Test delivery failure' });
    const response = await POST(intakeRequest());
    expect(response.status).toBe(500);
    expect(response.headers.has('x-jdm-saved-docket-id')).toBe(false);
    expect(mocks.insertDocket).toHaveBeenCalledOnce();
  });

  it('does not emit a receipt for a rate-limited request', async () => {
    mocks.isIpRateLimited.mockResolvedValue(true);
    const response = await POST(intakeRequest());
    expect(response.status).toBe(429);
    expect(response.headers.has('x-jdm-saved-docket-id')).toBe(false);
    expect(mocks.insertDocket).not.toHaveBeenCalled();
  });
});

describe('Personalized sourcing and Rush separation', () => {
  const fields = {
    brief_version: '2', customer_first_name: 'Test', customer_last_name: 'Buyer',
    customer_phone: '+12045550123', preferred_contact: 'Phone call', best_contact_time: 'Evenings',
    contact_permission: 'yes', budget: '$20,000–$29,999', timeline: 'Ready now',
    transmission: 'Manual', desired_mileage: '100000 km', destination_city: 'Winnipeg, MB',
  }
  it('stores rank and preferences, and gives staff a matching follow-up instruction', async () => {
    const res = await POST(intakeRequest(fields))
    expect(res.status).toBe(200)
    expect(mocks.insertDocket).toHaveBeenCalledWith(expect.objectContaining({
      lead_source: 'find_my_jdm', customer_phone: fields.customer_phone, destination_city: 'Winnipeg', destination_province: 'MB',
      lead_source_detail: expect.objectContaining({
        readiness: 'Hot', preferred_contact: 'Phone call', best_contact_time: 'Evenings',
        contact_permission: 'request_only', permission_at: expect.any(String), transmission: 'Manual',
      }),
    }))
    expect(mocks.sendEmail.mock.calls[1][0].text).toContain('Hot · Phone call · Evenings')
    expect(mocks.sendEmail.mock.calls[2][0].text).not.toContain('Rush is emailing')
  })
  it('preserves explicit international numbers with ten digits', async () => {
    await POST(intakeRequest({ ...fields, customer_phone: '+3545550123' }))
    expect(mocks.insertDocket).toHaveBeenCalledWith(expect.objectContaining({ customer_phone: '+3545550123' }))
  })
  it('keeps researchers out of immediate matching and WhatsApp alerts', async () => {
    vi.stubEnv('RUSH_LEAD_URL', 'https://example.invalid')
    vi.stubEnv('RUSH_LEAD_SECRET', 'test')
    await POST(intakeRequest({ ...fields, timeline: 'Just researching', preferred_contact: 'Email' }))
    expect(mocks.sendEmail.mock.calls[0][0].text).toContain('/new-to-jdm')
    expect(mocks.sendWhatsAppNotification).not.toHaveBeenCalled()
  })
  it('rejects an incomplete v2 request before creating a record', async () => {
    expect((await POST(intakeRequest({ ...fields, contact_permission: '' }))).status).toBe(400)
    expect(mocks.insertDocket).not.toHaveBeenCalled()
  })
  it.each(['Rush WhatsApp handoff', 'Rush bubble handoff', 'Rush page handoff'])('skips legacy %s clicks', async how_heard => {
    const response = await POST(intakeRequest({ how_heard }))
    expect(response.headers.has('x-jdm-saved-docket-id')).toBe(false)
    expect(mocks.insertDocket).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })
  it('preserves authenticated conversational handoffs without a website brief', async () => {
    const request = intakeRequest()
    request.headers.set('x-intake-client-ip', 'wa:qa-session')
    expect((await POST(request)).status).toBe(200)
    expect(mocks.insertDocket).toHaveBeenCalledWith(expect.objectContaining({ lead_source: 'rush_whatsapp' }))
  })
})

describe("trial receipts",()=>{
  it.each(["quote","intake"])("sends only a verified invitation for an explicit %s choice",async source=>{
    for (const key of ["DOCKET_PIPELINE_ENABLED","PIPELINE_COMMS_ENABLED","WEEKLY_DELIVERY_ENABLED","WEEKLY_TRIALS_ENABLED","WEEKLY_MATCHES_ENABLED"])
      vi.stubEnv(key,"true");
    vi.stubEnv("PIPELINE_QUALIFICATION_MODE","live");
    vi.stubEnv("PIPELINE_QUALIFICATION_FROM","2020-01-01T00:00:00Z");
    vi.stubEnv("NEXT_PUBLIC_APP_URL","https://example.invalid");
    for(const key of ["SMTP_USER","SMTP_PASS","WEEKLY_ASNET_KEY","WEEKLY_READY_SECRET"])
      vi.stubEnv(key,"X".repeat(40));
    vi.stubEnv("WEEKLY_ASNET_URL", "https://relay.example.test/weekly");
    vi.stubEnv("WEEKLY_STOCK_URL", "https://photos.example.test/weekly/inventory.json");
    vi.stubEnv("WEEKLY_PHOTO_ORIGINS", "https://photos.example.test");
    vi.stubEnv("CRON_SECRET", "fixture-cron");
    mocks.sendEmail.mockResolvedValue({error:null,data:{accepted:["qa@example.invalid"]}});
    for (const action of ["request_only","trial"]) {
      mocks.sendEmail.mockClear();
      const req=intakeRequest({
        weekly_matches_version:"weekly-free-v1",weekly_matches_action:action,marketing_consent:action==="trial",
        customer_first_name:"Fixture",customer_last_name:"Buyer",preferred_contact:"Email",
        customer_phone:"+12045550123",timeline:"Just researching",budget:"I need guidance",
        destination_city:"Winnipeg",contact_permission:"yes",brief_version:"2",
        email:"qa@example.invalid", make:"Honda",model:"Acty",vehiclePriceJPY:950000,destinationCity:"Winnipeg",
      });
      const res=await (source==="quote" ? quote(req) : POST(req));
      const body=await res.json();
      expect(res.status,JSON.stringify(body)).toBe(200);
      expect(Boolean(body.weekly_invitation)).toBe(action==="trial");
      const receipt=mocks.sendEmail.mock.calls.find(([m])=>m.to==="qa@example.invalid")?.[0];
      for(const part of [receipt.html,receipt.text]){
        expect(part.includes("https://example.invalid/weekly")).toBe(action==="trial");
        expect(part.includes("11 Humboldt Ave, Winnipeg, MB R3B 0S5, Canada")).toBe(action==="trial");
        expect(part).toContain("/nurture/ready/");
      }
    }
  });
});

// Sends a welcome email when someone joins the bactesign.ai list.
//
// Runs as a Supabase Edge Function, triggered by a database webhook on INSERT into
// public.signups. It lives here, not in the website, because the Resend API key must stay
// private — anything in the site's JavaScript bundle can be read by anyone.
//
// Secrets to set (Supabase Dashboard -> Edge Functions -> signup-welcome -> Secrets):
//   RESEND_API_KEY      required, from resend.com/api-keys
//   SIGNUP_FROM         optional, e.g. "Bactesign <hello@bactesign.ai>"
//                       defaults to Resend's test sender, which works before DNS is set up
//   SIGNUP_HOOK_SECRET  optional but recommended: a random string that the webhook must
//                       send in the x-signup-secret header, so only Supabase can call this
//
// A failure here never loses a signup: the row is already saved before this runs.

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM = Deno.env.get('SIGNUP_FROM') ?? 'Bactesign <onboarding@resend.dev>';
const HOOK_SECRET = Deno.env.get('SIGNUP_HOOK_SECRET') ?? '';
const SITE = 'https://www.bactesign.ai';

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function body(firstName: string) {
  const hello = firstName ? `Hi ${firstName},` : 'Hello,';
  const text = `${hello}

Thanks for signing up to follow Bactesign.

Bactesign reads culture plates automatically: it finds the antibiotic discs, calibrates
to the standard 6 mm disc and measures every inhibition zone, and it reads the keyhole
gradient MIC assay from the concentration scale. The demo is open to try any time:

${SITE}

We'll email occasionally when new assay formats or reader improvements land. Nothing else,
and never shared with anyone.

Bactesign measurements are research measurements, reviewed by a person before they are
saved. No diagnostic interpretation is made.

If you'd rather not hear from us, reply to this email and we'll remove you straight away.

— The Bactesign team`;

  const html = `<!doctype html><html><body style="margin:0;background:#f8faf9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1a3231">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8faf9;padding:28px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e1e8e1;border-radius:10px;padding:30px 32px">
  <tr><td style="font-size:22px;font-weight:700;letter-spacing:-.6px;color:#153b34;padding-bottom:18px">Bactesign</td></tr>
  <tr><td style="font-size:15px;line-height:1.7;padding-bottom:14px">${escape(hello)}</td></tr>
  <tr><td style="font-size:15px;line-height:1.7;padding-bottom:14px">Thanks for signing up to follow Bactesign.</td></tr>
  <tr><td style="font-size:14px;line-height:1.8;color:#5c6f63;padding-bottom:20px">
    Bactesign reads culture plates automatically: it finds the antibiotic discs, calibrates to the
    standard 6&nbsp;mm disc and measures every inhibition zone, and it reads the keyhole gradient MIC
    assay from the concentration scale.</td></tr>
  <tr><td style="padding-bottom:22px">
    <a href="${SITE}" style="display:inline-block;background:#205c46;color:#fff;text-decoration:none;font-size:13px;font-weight:600;padding:12px 20px;border-radius:5px">Open the demo</a></td></tr>
  <tr><td style="font-size:13px;line-height:1.8;color:#5c6f63;padding-bottom:18px">
    We'll email occasionally when new assay formats or reader improvements land. Nothing else, and never shared with anyone.</td></tr>
  <tr><td style="font-size:11px;line-height:1.7;color:#8a988d;border-top:1px solid #eef2ed;padding-top:16px">
    Bactesign measurements are research measurements, reviewed by a person before they are saved. No diagnostic interpretation is made.<br><br>
    If you'd rather not hear from us, reply to this email and we'll remove you straight away.</td></tr>
</table>
</td></tr></table>
</body></html>`;

  return { text, html };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (HOOK_SECRET && req.headers.get('x-signup-secret') !== HOOK_SECRET)
    return new Response('Forbidden', { status: 403 });
  if (!RESEND_API_KEY) return new Response('RESEND_API_KEY is not set', { status: 500 });

  let payload: Record<string, unknown>;
  try { payload = await req.json(); } catch { return new Response('Expected JSON', { status: 400 }); }

  // Database webhooks send { type, table, record, old_record }; a direct call may send the row.
  const row = (payload.record ?? payload) as Record<string, unknown>;
  const email = String(row.email ?? '').trim();
  if (!email.includes('@')) return new Response('No email address in the payload', { status: 400 });
  // Prefer the split column; fall back to the first word of the single name field for
  // rows written before first_name / last_name existed.
  const firstName =
    String(row.first_name ?? '').trim() || (String(row.name ?? '').trim().split(/\s+/)[0] ?? '');

  const { text, html } = body(firstName);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [email], subject: 'Thanks for signing up to Bactesign', text, html }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error('resend failed', res.status, detail);
    return new Response(`Resend returned ${res.status}: ${detail}`, { status: 502 });
  }
  return new Response(JSON.stringify({ sent: true }), { headers: { 'Content-Type': 'application/json' } });
});

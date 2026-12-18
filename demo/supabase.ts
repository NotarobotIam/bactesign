// Minimal Supabase client for the public site's email signup list.
//
// Only one call is needed (insert one row), so this posts straight to PostgREST
// instead of pulling in supabase-js.
//
// The anon key is published with the site on purpose: anyone can read it out of the
// JavaScript bundle. That is safe ONLY because the signups table has row-level
// security with an insert-only policy, so this key can add a row and cannot read,
// change or delete anyone's data. The service_role key must never appear here.

type Env = { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string };
const env = (import.meta as unknown as { env?: Env }).env ?? {};

export const SUPABASE_URL = (env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
export const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY ?? '';
export const signupConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export type SignupInput = { email: string; firstName: string; lastName: string; organization?: string };
export type SignupResult =
  | 'added' | 'already' | 'invalid' | 'invalid-first-name' | 'invalid-last-name' | 'unconfigured' | 'failed';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');

export async function submitSignup(input: SignupInput): Promise<SignupResult> {
  const firstName = tidy(input.firstName);
  const lastName = tidy(input.lastName);
  const email = input.email.trim().toLowerCase();
  if (firstName.length < 1 || firstName.length > 60) return 'invalid-first-name';
  if (lastName.length < 1 || lastName.length > 60) return 'invalid-last-name';
  if (!EMAIL.test(email) || email.length > 254) return 'invalid';
  if (!signupConfigured) return 'unconfigured';

  const body = {
    email,
    first_name: firstName,
    last_name: lastName,
    // Kept alongside the split fields: one display name for exports and the welcome
    // email, and what the original insert policy checks.
    name: `${firstName} ${lastName}`,
    organization: input.organization?.trim().slice(0, 160) || null,
    source: 'bactesign.ai',
  };

  const post = (payload: Record<string, unknown>) =>
    fetch(`${SUPABASE_URL}/rest/v1/signups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        // The key may only insert, so do not ask for the new row back.
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(payload),
    });

  let res: Response;
  try {
    res = await post(body);
    // If the first_name / last_name columns are not in the database yet, send the row
    // the old way rather than losing the signup. Delete this once 0002 has been run.
    if (res.status === 400) {
      const detail = await res.clone().text().catch(() => '');
      if (/first_name|last_name|PGRST204/.test(detail)) {
        const { first_name, last_name, ...legacy } = body;
        res = await post(legacy);
      }
    }
  } catch {
    return 'failed';
  }

  if (res.ok) return 'added';
  // 23505 = unique violation: this address is already on the list. The key cannot read
  // the table, so a duplicate can only be recognised from the insert error.
  if (res.status === 409) return 'already';
  if (res.status === 400) {
    const detail = await res.text().catch(() => '');
    return detail.includes('23505') ? 'already' : 'invalid';
  }
  return 'failed';
}

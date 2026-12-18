'use client';
import { useState } from 'react';
import { signupConfigured, submitSignup, type SignupResult } from './supabase';

// Email signup for the public site. Shown on the Overview page of the demo and inside
// the welcome popup; the private workspace behind Cloudflare Access does not include it.

const MESSAGE: Record<string, string> = {
  added: 'You’re on the list. We’ll be in touch as Bactesign develops.',
  already: 'This address is already on the list — nothing more to do.',
  invalid: 'That email address doesn’t look right. Check it and try again.',
  'invalid-first-name': 'Please enter your first name so we know who we’re writing to.',
  'invalid-last-name': 'Please enter your last name as well.',
  unconfigured: 'The signup list isn’t connected yet. Please try again later.',
  failed: 'We couldn’t reach the signup list. Check your connection and try again.',
};

export function SignupForm({ onDone, autoFocus = false }: { onDone?: () => void; autoFocus?: boolean }) {
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [organization, setOrganization] = useState('');
  const [trap, setTrap] = useState(''); // honeypot: people leave it empty, bots fill it
  const [state, setState] = useState<'idle' | 'sending' | SignupResult>('idle');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state === 'sending') return;
    if (trap) { setState('added'); onDone?.(); return; } // silently drop bot submissions
    setState('sending');
    const result = await submitSignup({ email, firstName, lastName, organization });
    setState(result);
    if (result === 'added' || result === 'already') onDone?.();
  }

  if (state === 'added' || state === 'already')
    return <p className="signup-done" role="status"><span aria-hidden="true">✓</span> {MESSAGE[state]}</p>;

  return (
    <form className="signup-form" onSubmit={submit} noValidate>
      <div className="fields">
        <label>
          First name *
          <input
            type="text" required autoComplete="given-name" value={firstName} maxLength={60} autoFocus={autoFocus}
            placeholder="Jordan" onChange={e => { setFirstName(e.target.value); if (state !== 'idle') setState('idle'); }}
          />
        </label>
        <label>
          Last name *
          <input
            type="text" required autoComplete="family-name" value={lastName} maxLength={60}
            placeholder="Ellis" onChange={e => { setLastName(e.target.value); if (state !== 'idle') setState('idle'); }}
          />
        </label>
      </div>
      <label>
        Email address *
        <input
          type="email" required autoComplete="email" value={email} maxLength={254}
          placeholder="you@lab.org" onChange={e => { setEmail(e.target.value); if (state !== 'idle') setState('idle'); }}
        />
      </label>
      <label>
        Lab or organization
        <input type="text" autoComplete="organization" value={organization} maxLength={160} placeholder="Optional" onChange={e => setOrganization(e.target.value)} />
      </label>
      <label className="signup-trap" aria-hidden="true">
        Leave this field empty
        <input type="text" tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} />
      </label>
      <div className="signup-actions">
        <button className="primary" type="submit" disabled={state === 'sending' || !signupConfigured}>
          {state === 'sending' ? 'Adding you…' : 'Sign up'} <span>↗</span>
        </button>
        <small role="status" aria-live="polite" className={state === 'idle' || state === 'sending' ? '' : 'signup-error'}>
          {state === 'idle' || state === 'sending'
            ? (signupConfigured ? 'We store your address only to send these updates.' : 'The signup list isn’t connected yet.')
            : MESSAGE[state]}
        </small>
      </div>
    </form>
  );
}

export default function Signup() {
  return (
    <section className="panel signup" id="signup">
      <div className="signup-copy">
        <span className="eyebrow">STAY IN THE LOOP</span>
        <h2>Follow Bactesign’s development.</h2>
        <p>
          Occasional email about new assay formats, reader accuracy and early access.
          No sharing with anyone else, and every message has an unsubscribe link.
        </p>
      </div>
      <SignupForm />
    </section>
  );
}

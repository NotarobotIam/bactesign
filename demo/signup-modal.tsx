'use client';
import { useEffect, useRef, useState } from 'react';
import { SignupForm } from './signup';

// Signup popup for the public site.
//   1. On arrival it opens over the page, so the site cannot be scrolled until it is closed.
//   2. "Explore the demo first" closes it and starts a timer.
//   3. After REMIND_AFTER_MS of actual browsing (time with the tab in front), it returns.
//
// Set REQUIRE_SIGNUP to true to make that second prompt impossible to close, so the site
// cannot be used further without signing up. It is false on purpose: a static page cannot
// really enforce this (anyone can bypass it with dev tools or by turning off JavaScript),
// and a wall in front of a demo tends to lose the careful readers it most wants to reach.
const REQUIRE_SIGNUP = false;
const REMIND_AFTER_MS = 2 * 60 * 1000;
const STORE_KEY = 'bactesign.signup.v1';

// localStorage throws in some private-browsing modes, so every access is guarded.
const read = (): string => { try { return localStorage.getItem(STORE_KEY) ?? ''; } catch { return ''; } };
const write = (v: string) => { try { localStorage.setItem(STORE_KEY, v); } catch { /* nothing to do */ } };

type Mode = 'closed' | 'welcome' | 'reminder';

export default function SignupModal() {
  const [mode, setMode] = useState<Mode>('closed');
  const dialog = useRef<HTMLDialogElement>(null);
  const signedUp = useRef(false);

  // open on arrival unless this browser has already signed up
  useEffect(() => {
    const saved = read();
    if (saved.startsWith('done')) { signedUp.current = true; return; }
    const t = setTimeout(() => setMode('welcome'), 600);
    return () => clearTimeout(t);
  }, []);

  // count only the time the tab is actually in front, then prompt once more
  useEffect(() => {
    if (mode !== 'closed' || signedUp.current || read().startsWith('reminded')) return;
    let elapsed = 0;
    const tick = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      elapsed += 1000;
      if (elapsed >= REMIND_AFTER_MS) { clearInterval(tick); write('reminded'); setMode('reminder'); }
    }, 1000);
    return () => clearInterval(tick);
  }, [mode]);

  // drive the native dialog, and stop the page behind it from scrolling
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const open = mode !== 'closed';
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [mode]);

  const locked = REQUIRE_SIGNUP && mode === 'reminder';
  function close() { if (!locked) setMode('closed'); }
  function done() { signedUp.current = true; write('done'); setTimeout(() => setMode('closed'), 2200); }

  const welcome = mode === 'welcome';
  return (
    <dialog
      ref={dialog} className={'signup-modal' + (locked ? ' locked' : '')} aria-labelledby="signup-modal-title"
      onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}
    >
      <div className="signup-modal-body">
        <span className="eyebrow">{welcome ? 'BEFORE YOU START' : 'ENJOYING THE DEMO?'}</span>
        <h2 id="signup-modal-title">Follow Bactesign’s development.</h2>
        <p>
          {welcome
            ? 'Automated plate reading, the keyhole gradient MIC assay and a 12,967-record molecule library — all free to try on this page. Leave your email for occasional updates as it develops.'
            : 'You’ve been exploring for a couple of minutes. Leave your email and we’ll tell you when new assay formats and reader improvements land.'}
        </p>
        <SignupForm onDone={done} autoFocus />
        {!locked && (
          <button className="textbutton signup-skip" type="button" onClick={close}>
            {welcome ? 'Explore the demo first' : 'Keep looking around'}
          </button>
        )}
        <small className="signup-fineprint">
          Occasional email only, never shared, unsubscribe in any message.
          {locked && ' Signing up keeps the demo open.'}
        </small>
      </div>
    </dialog>
  );
}

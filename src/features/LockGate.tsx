import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Lock, ScanFace } from 'lucide-react';
import { Button } from '../components/ui';
import { biometricName, checkPin, clearHidden, clearPinFails, noteHidden, notePinFail, pinWait, readLock, shouldRelock, verifyBiometric, type LockConfig } from '../lib/lock';

export function lockNow() {
  window.dispatchEvent(new Event('grounded:lock-now'));
}

/** Covers the app with a lock screen while locked. The app stays mounted underneath (timers and drafts
 *  keep going) but is inert and hidden from assistive tech, and nothing of it shows on the lock screen. */
export function LockGate({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<LockConfig | null>(() => readLock());
  const [locked, setLocked] = useState<boolean>(() => !!readLock());
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const changed = () => {
      const c = readLock();
      setConfig(c);
      if (!c) setLocked(false);
    };
    const now = () => readLock() && setLocked(true);
    const vis = () => {
      const c = readLock();
      if (document.visibilityState === 'hidden') {
        noteHidden();
        setHidden(true);
      } else {
        setHidden(false);
        if (c && shouldRelock(c)) setLocked(true);
        clearHidden();
      }
    };
    window.addEventListener('grounded:lock-changed', changed);
    window.addEventListener('grounded:lock-now', now);
    document.addEventListener('visibilitychange', vis);
    const hide = () => noteHidden();
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('grounded:lock-changed', changed);
      window.removeEventListener('grounded:lock-now', now);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('pagehide', hide);
    };
  }, []);

  const covered = !!config && (locked || hidden);

  // Sheets and toasts are portaled to <body>, outside the wrapper: make every other layer inert too.
  useEffect(() => {
    if (!covered) return;
    const others = [...document.body.children].filter((el) => el.id !== 'lock-layer' && !el.hasAttribute('inert')) as HTMLElement[];
    others.forEach((el) => {
      el.setAttribute('inert', '');
      el.setAttribute('data-lock-inert', el.getAttribute('aria-hidden') ?? '');
      el.setAttribute('aria-hidden', 'true');
    });
    return () =>
      others.forEach((el) => {
        if (!el.hasAttribute('data-lock-inert')) return;
        const before = el.getAttribute('data-lock-inert');
        el.removeAttribute('inert');
        el.removeAttribute('data-lock-inert');
        if (before) el.setAttribute('aria-hidden', before);
        else el.removeAttribute('aria-hidden');
      });
  }, [covered]);

  return (
    <>
      <div inert={covered || undefined} aria-hidden={covered || undefined} className={covered ? 'invisible' : undefined}>
        {children}
      </div>
      {covered && config &&
        createPortal(
          <div id="lock-layer">{locked ? <LockScreen config={config} onUnlock={() => setLocked(false)} /> : <div className="fixed inset-0 z-[100] bg-forest" aria-hidden />}</div>,
          document.body,
        )}
    </>
  );
}

function LockScreen({ config, onUnlock }: { config: LockConfig; onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(() => pinWait());
  const tried = useRef(false);
  const name = biometricName();

  useEffect(() => {
    if (!wait) return;
    const t = setInterval(() => setWait(pinWait()), 1000);
    return () => clearInterval(t);
  }, [wait]);

  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const bio = useCallback(
    async (auto = false) => {
      // A tap replaces any prompt still waiting (an automatic one may never be answered).
      pending.current?.abort();
      const ac = new AbortController();
      pending.current = ac;
      setError('');
      try {
        if (await verifyBiometric(config, ac.signal)) {
          clearPinFails();
          onUnlock();
        } else if (!ac.signal.aborted) setError(`${name} didn't match. Try again or use your PIN.`);
      } catch {
        if (!ac.signal.aborted && !auto) setError(`${name} was cancelled. Try again or use your PIN.`);
      } finally {
        if (pending.current === ac) pending.current = null;
      }
    },
    [config, name, onUnlock],
  );

  // Offer Face ID straight away once; some browsers need a tap, so the button stays.
  useEffect(() => {
    if (config.credId && !tried.current) {
      tried.current = true;
      void bio(true);
    }
  }, [config.credId, bio]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinWait()) return;
    setBusy(true);
    const ok = await checkPin(config, pin);
    setBusy(false);
    if (ok) {
      clearPinFails();
      onUnlock();
    } else {
      notePinFail();
      setWait(pinWait());
      setPin('');
      setError('That PIN is not right.');
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="lock-title" className="fixed inset-0 z-[100] bg-forest text-white flex items-center justify-center p-6 page-enter" data-testid="lock-screen">
      <div className="w-full max-w-xs text-center">
        <img src="./logo-mark.png" alt="" className="size-20 rounded-full mx-auto mb-5 shadow-lg" />
        <h1 id="lock-title" className="font-serif text-[28px] leading-tight mb-1 inline-flex items-center gap-2">
          <Lock className="size-5 opacity-80" aria-hidden /> Grounded is locked
        </h1>
        <p className="text-white/75 text-[15px] mb-7">Your entries stay hidden until you unlock.</p>
        {config.credId && (
          <Button size="lg" className="w-full mb-6" onClick={() => void bio()}>
            <ScanFace className="size-5" aria-hidden /> Unlock with {name}
          </Button>
        )}
        <form onSubmit={submit} className="space-y-3">
          <label htmlFor="lock-pin" className="block text-[14px] text-white/80">
            {config.credId ? 'Or enter your PIN' : 'Enter your PIN'}
          </label>
          <input
            id="lock-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            pattern="\d*"
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            disabled={!!wait}
            className="w-full h-12 rounded-2xl bg-white/10 border border-white/20 text-center text-[22px] tracking-[0.4em] text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-[var(--sky)]"
            placeholder="••••"
          />
          <Button type="submit" variant="secondary" className="w-full" disabled={busy || pin.length < 4 || !!wait}>
            Unlock
          </Button>
        </form>
        <p role="status" aria-live="polite" className="min-h-[3em] mt-4 text-[14px] text-[#ffd3df]">
          {wait ? `Too many tries. Wait ${Math.ceil(wait / 1000)} s.` : error}
        </p>
      </div>
    </div>
  );
}

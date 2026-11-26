import { useEffect, useState } from 'react';

/**
 * "Install Stridewise on this phone". Android/Chrome: uses the browser's install prompt.
 * iPhone/iPad Safari has no prompt, so it shows the two taps instead (Share, then Add to Home Screen).
 * Hidden once installed, and for 30 days after "Not now". The dismissal is a UI preference, not auth.
 */
type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

const KEY = 'stridewise-install-dismissed';
const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
const isIos = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const dismissedRecently = () => {
  try {
    const t = Number(localStorage.getItem(KEY) ?? 0);
    return Date.now() - t < 30 * 24 * 3600 * 1000;
  } catch {
    return false;
  }
};

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [hidden, setHidden] = useState(() => isStandalone() || dismissedRecently());
  const ios = isIos();

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep it for our own button
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setHidden(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (hidden || (!deferred && !ios)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* private mode: just hide for now */
    }
    setHidden(true);
  };
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === 'accepted') setHidden(true);
  };

  return (
    <aside className="install-card no-print" aria-labelledby="install-h">
      <img src="/icons/icon-192.png" alt="" width="44" height="44" />
      <div className="install-text">
        <strong id="install-h">Install Stridewise on this phone</strong>
        {ios ? (
          <span className="small">
            Tap{' '}
            <svg className="ios-share" viewBox="0 0 24 24" width="16" height="16" aria-label="Share">
              <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>{' '}
            Share, then <strong>Add to Home Screen</strong>. It opens full screen, like an app.
          </span>
        ) : (
          <span className="small">Opens full screen from your home screen, like an app. No app store needed.</span>
        )}
      </div>
      <div className="install-actions">
        {!ios && (
          <button type="button" className="btn btn-primary" onClick={install}>
            Install
          </button>
        )}
        <button type="button" className="btn btn-quiet" onClick={dismiss}>
          Not now
        </button>
      </div>
    </aside>
  );
}

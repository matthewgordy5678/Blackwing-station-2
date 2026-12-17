import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  showAlways?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  showAlways = false,
}) => {
  const { canInstall, isInstalled, isIOS, isAndroid, promptInstall } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    if (!showAlways || compact) return null;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Phone App Installed
      </span>
    );
  }

  // Always show in header on iOS/Android or when native prompt is ready or showAlways is true
  if (!canInstall && !isIOS && !isAndroid && !showAlways) {
    return null;
  }

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://ais-pre-4alaq2n5jkwvt34lvudslb-950207375995.us-east1.run.app';

  const handleClick = async () => {
    if (canInstall) {
      const result = await promptInstall();
      if (result === 'unavailable') {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = () => {
    void navigator.clipboard?.writeText(appUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="Install Blackwing Phone App"
        className={`inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/60 ${
          compact ? 'px-2.5 py-1' : ''
        }`}
      >
        {canInstall ? <Download className="h-3.5 w-3.5" /> : <Smartphone className="h-3.5 w-3.5" />}
        <span>{compact ? 'Phone App' : canInstall ? 'Install App' : 'Install on Phone'}</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install Blackwing Station 2 on your phone"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 text-[var(--bw-text)] shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-red-500 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold">Install Blackwing Station 2 on Your Phone</h3>
                  <p className="text-[11px] text-[var(--bw-muted)]">
                    Runs full-screen like a native phone app with home screen icon &amp; offline caching.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install guide"
                className="rounded p-1 text-[var(--bw-muted)] hover:text-[var(--bw-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-2">
              <div className="text-[11px] font-semibold text-[var(--bw-muted)]">Direct Phone App Link</div>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate font-mono text-[11px] text-sky-600 dark:text-sky-300">
                  {appUrl}
                </code>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] shrink-0"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy Link'}
                </button>
              </div>
            </div>

            {isIOS ? (
              <div className="space-y-1.5 text-xs text-[var(--bw-text-secondary)]">
                <div className="font-semibold text-[var(--bw-text)]">iPhone / iPad (Safari)</div>
                <p>1. Open the link above directly in <strong>Safari</strong>.</p>
                <p>2. Tap the <strong>Share</strong> icon in the bottom toolbar.</p>
                <p>3. Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.</p>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-[var(--bw-text-secondary)]">
                <div className="space-y-1">
                  <div className="font-semibold text-[var(--bw-text)]">Android (Chrome — Installs Like a Native APK)</div>
                  <p>1. Open the link above directly in <strong>Chrome</strong> on your phone.</p>
                  <p>2. Tap the <strong>⋮ menu</strong> (top right) → <strong>Install app</strong> (or <strong>Add to Home screen → Install</strong>).</p>
                  <p>3. Blackwing appears in your Android app drawer with full-screen standalone mode.</p>
                </div>
                <div className="space-y-1 pt-2 border-t border-[var(--bw-border)]">
                  <div className="font-semibold text-[var(--bw-text)]">iPhone / iPad (Safari PWA)</div>
                  <p>Open the link in Safari → tap <strong>Share</strong> → <strong>Add to Home Screen</strong> → <strong>Add</strong> (uses verified 180×180 PNG icon &amp; standalone mode).</p>
                </div>
                <div className="pt-2 border-t border-[var(--bw-border)]">
                  <a
                    href="/api/mobile/android-apk-project.zip"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Free Android APK Build Kit (.zip)
                  </a>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full rounded-lg bg-red-600 py-2 text-xs font-semibold text-white hover:bg-red-500"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};

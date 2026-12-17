import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderSync,
  Laptop,
  Package,
  ShieldCheck,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { DRIVE_APP_TARGETS } from '../../compiler_tools/station2MigrationData';
import { PWAInstallButton } from './PWAInstallButton';
import { SmartStorageAndUpdatesPanel } from './ReliabilitySuitePanels';

interface DownloadsCenterViewProps {
  onOpenDispatchModal: () => void;
}

export const DownloadsCenterView: React.FC<DownloadsCenterViewProps> = ({
  onOpenDispatchModal,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const phoneAppUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://ais-pre-4alaq2n5jkwvt34lvudslb-950207375995.us-east1.run.app';

  const copyPhoneLink = () => {
    void navigator.clipboard?.writeText(phoneAppUrl);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Direct Phone App Install, Free Android APK Builder & Shareable Link Card */}
      <section className="rounded-xl border border-red-500/35 bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-red-500" />
              Android APK App &amp; iPhone App ($0 Free Build — Same Live Hub)
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Install immediately on Android/iPhone as a full-screen PWA, or download the complete free Android Studio / GitHub Actions APK project pre-configured for this exact Blackwing Station 2 URL and Google/Firebase Owner sign-in.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/api/mobile/android-apk-project.zip"
              download="blackwing-station2-android-apk-project.zip"
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 hover:bg-red-500 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download Free Android APK Project (.zip)
            </a>
            <PWAInstallButton showAlways />
            <button
              type="button"
              onClick={copyPhoneLink}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] whitespace-nowrap"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedLink ? 'Phone Link Copied' : 'Copy Phone Link'}
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <code className="font-mono text-sky-700 dark:text-sky-300 break-all">{phoneAppUrl}</code>
          <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
            $0 Cost • Shared Auth &amp; Live Data • Zero Paid Memberships
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
            <div className="font-semibold text-[var(--bw-text)]">Option 1: Free Cloud APK (GitHub Actions)</div>
            <p className="text-[var(--bw-muted)] leading-relaxed">
              Unzip <code className="font-mono">blackwing-station2-android-apk-project.zip</code> into any free GitHub repo and run the included <strong>Build Blackwing Station 2 APK</strong> workflow to download a signed <code className="font-mono">.apk</code> for $0.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
            <div className="font-semibold text-[var(--bw-text)]">Option 2: Build APK on Your Windows PC</div>
            <p className="text-[var(--bw-muted)] leading-relaxed">
              Unzip the project and double-click <code className="font-mono">build_blackwing_apk.bat</code> (uses free Android Studio / Gradle). Copy the generated <code className="font-mono">app-debug.apk</code> to your Android phone and tap Install.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 space-y-1">
            <div className="font-semibold text-[var(--bw-text)]">Option 3: Instant iPhone &amp; Android Install</div>
            <p className="text-[var(--bw-muted)] leading-relaxed">
              Open the URL above in Safari (iPhone → Share → <strong>Add to Home Screen</strong>) or Chrome (Android → <strong>Install App</strong>). Works immediately with push-ready live sync and the Update button.
            </p>
          </div>
        </div>
      </section>

      {/* Multi-Platform Studio App Integration */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Package className="h-5 w-5 text-red-500" />
              Downloads &amp; Multi-Platform App Integration
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              One unified Station 2 codebase synced across Web PWA, Windows Desktop, and Android APK—mapped directly to your My Drive → Blackwing folders.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/package/download"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              <Download className="h-3.5 w-3.5" />
              Download Station 2 ZIP
            </a>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {DRIVE_APP_TARGETS.map((target) => {
            const Icon =
              target.id === 'web-pwa'
                ? FolderSync
                : target.id === 'windows-desktop'
                  ? Laptop
                  : Smartphone;
            return (
              <div
                key={target.id}
                className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-red-500 shrink-0" />
                      <h3 className="text-sm font-bold text-[var(--bw-text)]">{target.name}</h3>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-sky-700 dark:text-sky-300 break-words">
                    {target.driveFolder}
                  </div>
                  <p className="text-xs text-[var(--bw-text-secondary)]">
                    <strong>Install Method:</strong> {target.installMethod}
                  </p>
                  <p className="text-xs text-[var(--bw-muted)]">{target.missingLocalNotice}</p>
                </div>
                <div className="pt-2 border-t border-[var(--bw-border)] flex items-center justify-between gap-2">
                  <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {target.syncStatus}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenDispatchModal}
                    className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
                  >
                    Sync to Drive →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Station 1 Pre-Migration Backup & Direct CLI Downloads */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
              Station 1 Migration Backup &amp; Standalone PC Tools
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Back up Station 1 presets, inspect local Drive Studio app folders, and verify PC connectivity safely.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Non-Destructive
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bw-text)]">
              <Terminal className="h-3.5 w-3.5 text-red-500" />
              1. Back Up &amp; Inventory Station 1 + Drive Folders
            </div>
            <code className="block font-mono text-[11px] text-[var(--bw-text-secondary)] break-all">
              python scripts/bw_station1_migrate_and_backup.py --station1-dir &quot;C:\BO7 Kronos\Blackwing_Station_1&quot; --drive-dir &quot;G:\My Drive\Blackwing&quot;
            </code>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--bw-text)]">
              <Terminal className="h-3.5 w-3.5 text-red-500" />
              2. Audit &amp; Consolidate Duplicate Local Tools (No Deletion)
            </div>
            <code className="block font-mono text-[11px] text-[var(--bw-text-secondary)] break-all">
              python compiler_tools/python/bw_tool_doctor.py --root &quot;C:\BO7 Kronos\tools&quot; --archive-duplicates
            </code>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <a
            href="/api/bo7-tools/upgrader-cli?variant=py"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
          >
            <Download className="h-3.5 w-3.5" />
            Download Upgrader (.py)
          </a>
          <a
            href="/api/bo7-tools/upgrader-cli?variant=bat"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
          >
            <Download className="h-3.5 w-3.5" />
            Download Windows Launcher (.bat)
          </a>
          <a
            href="/api/nexus/drive-packet"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Nexus Exchange JSON
          </a>
        </div>
      </section>

      {/* Phases 7 & 9 — Smart Storage Manager & Automatic Update Manager */}
      <SmartStorageAndUpdatesPanel />
    </div>
  );
};

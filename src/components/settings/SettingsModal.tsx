import { useRef, useState } from 'react';
import { Download, HeartPulse, KeyRound, Lock, Shield, Upload, X } from 'lucide-react';
import type { BrandId, Gender, SchoolId, StudyTrack } from '../../types/domain';
import { useAppState } from '../../state/AppStateContext';
import { RankLogo } from '../brand/RankLogo';
import { healthConnectBridge } from '../../services/healthConnectBridge';
import {
  decryptBackup,
  encryptBackup,
  triggerJsonDownload,
  type EncryptedBackupEnvelope,
} from '../../db/cryptoBackup';
import { cn } from '../../utils/cn';

export function SettingsModal() {
  const {
    bandi,
    strings,
    activeBrand,
    userConfig,
    updateUserConfig,
    settingsOpen,
    setSettingsOpen,
    connectHealthConnect,
    syncHealthConnect,
    buildSnapshot,
    restoreSnapshot,
  } = useAppState();

  const [passphrase, setPassphrase] = useState('');
  const [backupMsg, setBackupMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  if (!settingsOpen) return null;

  const handleExportEncrypted = async () => {
    setBackupMsg(null);
    try {
      const snap = buildSnapshot();
      const encrypted = await encryptBackup(snap, passphrase);
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerJsonDownload(`rankapp-backup-${dateStr}.enc.json`, encrypted);
      setBackupMsg({
        type: 'ok',
        text: 'Backup AES-GCM 256-bit esportato con successo.',
      });
    } catch (err) {
      setBackupMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Errore cifratura backup.',
      });
    }
  };

  const handleRestoreEncrypted = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupMsg(null);
    try {
      const text = await file.text();
      const envelope = JSON.parse(text) as EncryptedBackupEnvelope;
      const snap = await decryptBackup(envelope, passphrase);
      await restoreSnapshot(snap);
      setBackupMsg({
        type: 'ok',
        text: 'Backup decifrato e ripristinato nello store locale!',
      });
    } catch (err) {
      setBackupMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Errore ripristino backup.',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Impostazioni profilo e sicurezza"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-zinc-800 bg-zinc-950 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] text-zinc-100 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-bold">Profilo Concorso & Sicurezza</h2>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            aria-label="Chiudi impostazioni"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Identità App: Nome & Logo configurabili */}
          <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Identità App (Nome & Logo configurabili)
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(['rankapp', 'wakeup'] as BrandId[]).map((id) => {
                const b = strings.brands[id];
                const selected = activeBrand.id === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => updateUserConfig({ brandId: id })}
                    className={cn(
                      'flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition',
                      selected
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800',
                    )}
                  >
                    <RankLogo brandId={id} theme={userConfig.theme} className="h-11 w-11 shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-extrabold">{b.name}</p>
                      <p className="truncate text-[10px] text-zinc-400">{b.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
            <div>
              <label htmlFor="cfg-appname" className="text-xs font-semibold text-zinc-300">
                Nome personalizzato (opzionale — lascia vuoto per default brand)
              </label>
              <input
                id="cfg-appname"
                type="text"
                placeholder={activeBrand.name}
                value={userConfig.customAppName ?? ''}
                onChange={(e) => updateUserConfig({ customAppName: e.target.value })}
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-100"
              />
            </div>
          </div>

          {/* Profilo Bando */}
          <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Parametri Bando (commutazione istantanea)
            </p>

            <div>
              <label htmlFor="cfg-school" className="text-xs font-semibold text-zinc-300">
                Scuola Militare di destinazione
              </label>
              <select
                id="cfg-school"
                value={userConfig.schoolTarget}
                onChange={(e) => updateUserConfig({ schoolTarget: e.target.value as SchoolId })}
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-100"
              >
                {bandi.schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.city} — {s.force})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-xs font-semibold text-zinc-300">Sesso / Contingente</p>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  {(['F', 'M'] as Gender[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => updateUserConfig({ gender: g })}
                      className={cn(
                        'rounded-xl border py-2 text-xs font-bold transition',
                        userConfig.gender === g
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400',
                      )}
                    >
                      {g === 'F' ? 'Femminile' : 'Maschile'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-zinc-300">Indirizzo Liceo</p>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  {(['SCIENTIFICO', 'CLASSICO'] as StudyTrack[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => updateUserConfig({ classTarget: t })}
                      className={cn(
                        'rounded-xl border py-2 text-xs font-bold transition',
                        userConfig.classTarget === t
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400',
                      )}
                    >
                      {t === 'SCIENTIFICO' ? 'Scientifico STEM' : 'Classico'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="cfg-date" className="text-xs font-semibold text-zinc-300">
                Data prima prova selettiva (Countdown Dashboard)
              </label>
              <input
                id="cfg-date"
                type="date"
                value={userConfig.targetDateConcorso}
                onChange={(e) => updateUserConfig({ targetDateConcorso: e.target.value })}
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-100"
              />
            </div>
          </div>

          {/* Health Connect / Apple HealthKit Native */}
          <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400">
              <HeartPulse className="h-3.5 w-3.5 text-emerald-400" />
              Connessione {healthConnectBridge.getHealthProviderName()} (Sonno, HRV, RHR, SpO2)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void connectHealthConnect()}
                className="rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Autorizza Permessi
              </button>
              <button
                type="button"
                onClick={() => void healthConnectBridge.openSettings().then(() => syncHealthConnect())}
                className="rounded-xl border border-zinc-700 bg-zinc-950 py-2.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800"
              >
                Apri {healthConnectBridge.isIOS() ? 'Apple Salute' : 'Health Connect'}
              </button>
            </div>
          </div>

          {/* Readiness Test Override (per testare RF-03 Verde / Ambra / Rosso) */}
          <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Simulatore Readiness (Test Adattamento RF-03)
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { label: 'Auto HC', val: null },
                  { label: 'Verde 82%', val: 82 },
                  { label: 'Ambra 52%', val: 52 },
                  { label: 'Rosso 32%', val: 32 },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => updateUserConfig({ readinessOverride: opt.val })}
                  className={cn(
                    'rounded-xl border py-2 text-[11px] font-bold transition',
                    userConfig.readinessOverride === opt.val
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Gemini BYOK + AI Priority */}
          <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
            <label
              htmlFor="cfg-gemini"
              className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400"
            >
              <KeyRound className="h-3.5 w-3.5 text-sky-400" />
              Gemini API Key (Fallback AI)
            </label>
            <p className="text-[11px] text-zinc-400">
              Priorità automatica: 1) AI nativa on-device (Apple Intelligence su iPhone 16 Pro / iOS 26+) · 2) Chiave Gemini · 3) Piani standard.
            </p>
            <input
              id="cfg-gemini"
              type="password"
              placeholder="AIza... (usata se AI nativa non disponibile)"
              value={userConfig.geminiApiKey}
              onChange={(e) => updateUserConfig({ geminiApiKey: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
            />
          </div>

          {/* RF-10: Backup Cifrato AES-GCM 256-bit */}
          <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400">
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              Backup Cifrato AES-GCM 256-bit (PBKDF2)
            </p>
            <input
              type="password"
              placeholder="Inserisci passphrase (min. 6 caratteri)..."
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExportEncrypted()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
              >
                <Download className="h-3.5 w-3.5" />
                Esporta Cifrato
              </button>
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 py-2.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800"
              >
                <Upload className="h-3.5 w-3.5" />
                Ripristina File
              </button>
            </div>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleRestoreEncrypted(e)}
              className="hidden"
            />
            {backupMsg && (
              <p
                className={cn(
                  'rounded-xl px-3 py-2 text-xs font-semibold',
                  backupMsg.type === 'ok'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-rose-500/15 text-rose-300',
                )}
              >
                {backupMsg.text}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

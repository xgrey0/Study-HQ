import React, { useRef, useState } from 'react';
import {
  Cloud,
  Database,
  Download,
  Monitor,
  Moon,
  Shield,
  Sun,
  Upload,
} from 'lucide-react';
import { ConfirmDialog, PWAInstallButton } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  buildBackupPayload,
  validateAndParseBackup,
  type BackupValidationResult,
} from '../../lib/backup';
import { toLocalDateStr } from '../../lib/dateUtils';
import type {
  AccentColor,
  CalendarViewMode,
  FirstDayOfWeek,
  ThemeMode,
  TimeFormat,
} from '../../types/study';

export const SettingsPage: React.FC = () => {
  const {
    user,
    isDemoMode,
    syncStatus,
    workspace,
    updatePreferences,
    requestBrowserNotifications,
    restoreBackupData,
    loadSampleDataIntoWorkspace,
    notify,
    exitDemoMode,
  } = useWorkspace();

  const prefs = workspace.preferences;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingBackup, setPendingBackup] = useState<BackupValidationResult | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [importing, setImporting] = useState(false);

  const handleExportJson = () => {
    const payload = buildBackupPayload(workspace);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `study-hq-backup-${toLocalDateStr(new Date())}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    notify('success', 'Backup JSON downloaded.');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const result = validateAndParseBackup(text);
    setPendingBackup(result);
    if (!result.ok) {
      notify('error', result.error || 'Backup file failed validation.');
    }
  };

  const executeRestore = async () => {
    if (!pendingBackup?.ok || !pendingBackup.sanitizedData) return;
    setImporting(true);
    try {
      await restoreBackupData(pendingBackup.sanitizedData, restoreMode);
      setPendingBackup(null);
      setConfirmReplaceOpen(false);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
          Preferences sync across signed-in devices via Cloud Firestore
        </p>
        <h2 className="font-editorial text-2xl font-semibold">Settings &amp; Backups</h2>
      </div>

      {/* Appearance & Theme */}
      <section
        className="rounded-2xl border p-5 space-y-5"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
      >
        <h3 className="font-editorial text-lg font-semibold">Appearance &amp; Theme</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <span className="block text-xs font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
              Theme Mode
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'system', label: 'System', icon: Monitor },
                ] as Array<{ id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }>
              ).map((opt) => {
                const Icon = opt.icon;
                const active = prefs.themeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void updatePreferences({ themeMode: opt.id })}
                    className="min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                    }}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
              Accent Palette
            </span>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { id: 'amber', label: 'Amber', swatch: '#E8B45D' },
                  { id: 'violet', label: 'Violet', swatch: '#9D85D8' },
                  { id: 'teal', label: 'Teal', swatch: '#4BA39B' },
                  { id: 'sage', label: 'Sage', swatch: '#68A87E' },
                ] as Array<{ id: AccentColor; label: string; swatch: string }>
              ).map((acc) => {
                const active = prefs.accentColor === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => void updatePreferences({ accentColor: acc.id })}
                    className="min-h-[44px] px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                    }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: acc.swatch }}
                      aria-hidden="true"
                    />
                    <span>{acc.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div>
            <label htmlFor="pref-time-fmt" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Time Format
            </label>
            <select
              id="pref-time-fmt"
              value={prefs.timeFormat}
              onChange={(e) => void updatePreferences({ timeFormat: e.target.value as TimeFormat })}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="24h">24-hour (14:30)</option>
              <option value="12h">12-hour (2:30 PM)</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-week-start" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              First Day of Week
            </label>
            <select
              id="pref-week-start"
              value={prefs.firstDayOfWeek}
              onChange={(e) => void updatePreferences({ firstDayOfWeek: e.target.value as FirstDayOfWeek })}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="monday">Monday</option>
              <option value="sunday">Sunday</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-active-sem" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Active Semester
            </label>
            <select
              id="pref-active-sem"
              value={prefs.activeSemesterId}
              onChange={(e) => void updatePreferences({ activeSemesterId: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Default Active Semester</option>
              {workspace.semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.academicYear})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Study Timer & Weekly Targets */}
      <section
        className="rounded-2xl border p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
      >
        <h3 className="font-editorial text-lg font-semibold">Study Timer &amp; Targets</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div>
            <label htmlFor="pref-focus" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Focus (mins)
            </label>
            <input
              id="pref-focus"
              type="number"
              min={5}
              max={180}
              value={prefs.focusMinutes}
              onChange={(e) =>
                void updatePreferences({
                  focusMinutes: Math.max(5, Math.min(180, Number(e.target.value) || 25)),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="pref-short" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Short Break (mins)
            </label>
            <input
              id="pref-short"
              type="number"
              min={1}
              max={60}
              value={prefs.shortBreakMinutes}
              onChange={(e) =>
                void updatePreferences({
                  shortBreakMinutes: Math.max(1, Math.min(60, Number(e.target.value) || 5)),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="pref-long" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Long Break (mins)
            </label>
            <input
              id="pref-long"
              type="number"
              min={5}
              max={90}
              value={prefs.longBreakMinutes}
              onChange={(e) =>
                void updatePreferences({
                  longBreakMinutes: Math.max(5, Math.min(90, Number(e.target.value) || 15)),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="pref-target" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Weekly Goal (mins)
            </label>
            <input
              id="pref-target"
              type="number"
              min={60}
              max={6000}
              step={30}
              value={prefs.weeklyStudyTargetMinutes}
              onChange={(e) =>
                void updatePreferences({
                  weeklyStudyTargetMinutes: Math.max(
                    60,
                    Math.min(6000, Number(e.target.value) || 900)
                  ),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <label htmlFor="pref-cycles" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Pomodoro Focus Cycles Before Long Break
            </label>
            <input
              id="pref-cycles"
              type="number"
              min={1}
              max={12}
              value={prefs.pomodoroCyclesBeforeLongBreak ?? 4}
              onChange={(e) =>
                void updatePreferences({
                  pomodoroCyclesBeforeLongBreak: Math.max(
                    1,
                    Math.min(12, Number(e.target.value) || 4)
                  ),
                })
              }
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="flex items-end">
            <label
              className="w-full min-h-[44px] px-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(prefs.pomodoroAutoTransition)}
                onChange={(e) =>
                  void updatePreferences({ pomodoroAutoTransition: e.target.checked })
                }
              />
              <span>Auto-start next Pomodoro phase on completion</span>
            </label>
          </div>
        </div>
      </section>

      {/* Calendar & Reminder Defaults */}
      <section
        className="rounded-2xl border p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
      >
        <h3 className="font-editorial text-lg font-semibold">Calendar &amp; Reminders</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label htmlFor="pref-cal-view" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Default Calendar View
            </label>
            <select
              id="pref-cal-view"
              value={prefs.defaultCalendarView || 'week'}
              onChange={(e) =>
                void updatePreferences({ defaultCalendarView: e.target.value as CalendarViewMode })
              }
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="day">Day</option>
              <option value="week">Week</option>
              <option value="month">Month</option>
              <option value="year">Year Overview</option>
              <option value="agenda">Agenda</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-cal-start" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Grid Start Hour (0–22)
            </label>
            <input
              id="pref-cal-start"
              type="number"
              min={0}
              max={22}
              value={prefs.calendarStartHour ?? 7}
              onChange={(e) => {
                const start = Math.max(0, Math.min(22, Number(e.target.value) || 0));
                const end = Math.max(start + 1, prefs.calendarEndHour ?? 22);
                void updatePreferences({ calendarStartHour: start, calendarEndHour: end });
              }}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="pref-cal-end" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Grid End Hour (1–24)
            </label>
            <input
              id="pref-cal-end"
              type="number"
              min={1}
              max={24}
              value={prefs.calendarEndHour ?? 22}
              onChange={(e) => {
                const start = prefs.calendarStartHour ?? 7;
                const end = Math.max(start + 1, Math.min(24, Number(e.target.value) || 22));
                void updatePreferences({ calendarEndHour: end });
              }}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="pref-rem-mins" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Default Event Reminder
            </label>
            <select
              id="pref-rem-mins"
              value={prefs.defaultReminderMinutes ?? 15}
              onChange={(e) =>
                void updatePreferences({ defaultReminderMinutes: Number(e.target.value) })
              }
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value={-1}>None</option>
              <option value={0}>At start time</option>
              <option value={5}>5 minutes before</option>
              <option value={10}>10 minutes before</option>
              <option value={15}>15 minutes before</option>
              <option value={30}>30 minutes before</option>
              <option value={60}>1 hour before</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Optional Browser Notifications:{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {typeof window === 'undefined' || !('Notification' in window)
                ? 'Not supported in this browser (in-app alerts active)'
                : prefs.browserNotificationsEnabled && Notification.permission === 'granted'
                  ? 'Enabled'
                  : 'Off (in-app alerts remain active)'}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            {prefs.browserNotificationsEnabled ? (
              <button
                type="button"
                onClick={() => void updatePreferences({ browserNotificationsEnabled: false })}
                className="min-h-[38px] px-3.5 rounded-xl border text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Disable Browser Alerts
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void requestBrowserNotifications()}
                className="min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary)',
                }}
              >
                Enable Browser Alerts
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Backups & Sample Data */}
      <section
        className="rounded-2xl border p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          <h3 className="font-editorial text-lg font-semibold">JSON Backup &amp; Restore</h3>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Export a complete versioned JSON snapshot of your semesters, courses, tasks, calendar events, exams, revision cards, focus sessions, notes, and reflections.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            <Download className="w-4 h-4" />
            <span>Export JSON Backup</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Upload className="w-4 h-4" />
            <span>Import JSON File</span>
          </button>

          <button
            type="button"
            onClick={() => void loadSampleDataIntoWorkspace()}
            className="min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            Load Sample CS Data
          </button>
        </div>

        {pendingBackup ? (
          <div
            className="rounded-xl border p-4 space-y-3"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: pendingBackup.ok ? 'var(--accent-primary)' : 'var(--status-danger)',
            }}
          >
            {!pendingBackup.ok ? (
              <div className="text-xs" style={{ color: 'var(--status-danger)' }}>
                {pendingBackup.error}
              </div>
            ) : (
              <>
                <div className="text-xs font-semibold">
                  Backup preview (v{pendingBackup.preview?.version})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  <span>Courses: {pendingBackup.preview?.counts.courses}</span>
                  <span>Tasks: {pendingBackup.preview?.counts.tasks}</span>
                  <span>Exams: {pendingBackup.preview?.counts.exams}</span>
                  <span>Notes: {pendingBackup.preview?.counts.notes}</span>
                  <span>Sessions: {pendingBackup.preview?.counts.focusSessions}</span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="radio"
                      name="restore-mode"
                      checked={restoreMode === 'merge'}
                      onChange={() => setRestoreMode('merge')}
                    />
                    <span>Merge (keep existing, update matching IDs)</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="radio"
                      name="restore-mode"
                      checked={restoreMode === 'replace'}
                      onChange={() => setRestoreMode('replace')}
                    />
                    <span>Replace all workspace data</span>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => {
                      if (restoreMode === 'replace') {
                        setConfirmReplaceOpen(true);
                      } else {
                        void executeRestore();
                      }
                    }}
                    className="min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-primary)',
                      color: 'var(--accent-foreground)',
                    }}
                  >
                    {importing ? 'Restoring...' : 'Confirm Restore'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingBackup(null)}
                    className="min-h-[44px] px-3.5 rounded-xl border text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        ) : null}
      </section>

      {/* Install & Cloud Account */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div
          className="rounded-2xl border p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <h3 className="font-editorial text-lg font-semibold">Install on Laptop &amp; iPhone</h3>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Study HQ works as an installable Progressive Web App. On Windows Chrome/Edge, use Install App or the address bar install button. On iPhone 8 Plus Safari, tap Share then Add to Home Screen.
          </p>
          <PWAInstallButton />
        </div>

        <div
          className="rounded-2xl border p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <h3 className="font-editorial text-lg font-semibold">Account &amp; Sync</h3>
          </div>
          <div className="text-xs space-y-1.5" style={{ color: 'var(--text-secondary)' }}>
            <div className="flex items-center gap-2">
              <Cloud className="w-3.5 h-3.5" />
              <span>
                Status:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {isDemoMode ? 'Local Preview (not cloud synced)' : syncStatus}
                </strong>
              </span>
            </div>
            {user ? (
              <p className="font-mono text-[11px] break-all">
                Signed in as {user.email}
              </p>
            ) : null}
            <p className="leading-relaxed">
              Firestore rules restrict every document read and write strictly to your verified user ID. After creating your personal account, you can disable new sign-ups in Firebase Authentication settings.
            </p>
          </div>
          {isDemoMode ? (
            <button
              type="button"
              onClick={exitDemoMode}
              className="min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-foreground)',
              }}
            >
              Sign In for Cloud Sync
            </button>
          ) : null}
        </div>
      </section>

      <ConfirmDialog
        open={confirmReplaceOpen}
        title="Replace Entire Workspace?"
        message="This will permanently overwrite your current courses, tasks, exams, notes, and focus sessions with the imported backup."
        confirmLabel="Replace Workspace"
        onConfirm={() => void executeRestore()}
        onCancel={() => setConfirmReplaceOpen(false)}
      />
    </div>
  );
};

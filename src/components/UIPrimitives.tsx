import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useWorkspace } from '../context/WorkspaceContext';
import type { CourseColor } from '../types/study';

export const COURSE_COLOR_HEX: Record<CourseColor, string> = {
  amber: '#E8B45D',
  violet: '#9D85D8',
  teal: '#4BA39B',
  sage: '#68A87E',
  blue: '#6B9CD2',
  rose: '#D17A7E',
};

export const CourseLabel: React.FC<{
  code: string;
  name?: string;
  color: CourseColor;
}> = ({ code, name, color }) => (
  <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
    <span
      className="inline-block w-2 h-2 rounded-full shrink-0"
      style={{ backgroundColor: COURSE_COLOR_HEX[color] || COURSE_COLOR_HEX.amber }}
      aria-hidden="true"
    />
    <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
      {code}
    </span>
    {name ? <span className="truncate">{name}</span> : null}
  </span>
);

export const ProgressRing: React.FC<{
  percent: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}> = ({ percent, size = 56, strokeWidth = 5, label }) => {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={label || `${clamped}% progress`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 250ms ease' }}
        />
      </svg>
      <span
        className="absolute text-xs font-mono font-semibold tabular-nums"
        style={{ color: 'var(--text-primary)' }}
      >
        {clamped}%
      </span>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, description, actionLabel, onAction }) => (
  <div
    className="rounded-2xl border p-8 text-center flex flex-col items-center justify-center"
    style={{
      backgroundColor: 'var(--bg-card)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <div
      className="w-11 h-11 rounded-xl flex items-center justify-center mb-3"
      style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent-primary)' }}
    >
      {icon}
    </div>
    <h3 className="font-editorial text-lg font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
      {title}
    </h3>
    <p className="text-sm max-w-md mb-5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
      {description}
    </p>
    {actionLabel && onAction ? (
      <button
        type="button"
        onClick={onAction}
        className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer"
        style={{
          backgroundColor: 'var(--accent-primary)',
          color: 'var(--accent-foreground)',
        }}
      >
        {actionLabel}
      </button>
    ) : null}
  </div>
);

export const ModalDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ open, onClose, title, subtitle, children, maxWidthClass = 'max-w-xl' }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border p-5 sm:p-6 shadow-xl`}
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-elevated)',
        }}
      >
        <div className="flex items-start justify-between gap-4 pb-4 mb-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <h2 className="font-editorial text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
              {title}
            </h2>
            {subtitle ? (
              <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center border transition-colors cursor-pointer"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--bg-elevated)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, message, confirmLabel = 'Delete', onConfirm, onCancel }) => (
  <ModalDialog open={open} onClose={onCancel} title={title} maxWidthClass="max-w-md">
    <p className="text-sm leading-relaxed mb-6" style={{ color: 'var(--text-secondary)' }}>
      {message}
    </p>
    <div className="flex items-center justify-end gap-3">
      <button
        type="button"
        onClick={onCancel}
        className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-medium border cursor-pointer"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
          backgroundColor: 'var(--bg-elevated)',
        }}
      >
        Cancel
      </button>
      <button
        type="button"
        onClick={onConfirm}
        className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-white cursor-pointer"
        style={{ backgroundColor: 'var(--status-danger)' }}
      >
        {confirmLabel}
      </button>
    </div>
  </ModalDialog>
);

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-24 w-full' }) => (
  <div
    className={`rounded-2xl border animate-pulse ${className}`}
    style={{
      backgroundColor: 'var(--bg-card)',
      borderColor: 'var(--border-subtle)',
    }}
  />
);

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0"
        style={{
          backgroundColor: 'var(--accent-soft)',
          borderColor: 'var(--accent-primary)',
          color: 'var(--accent-primary)',
        }}
      >
        <Download className="w-4 h-4" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <Smartphone className="w-4 h-4" />
          <span>Add to Home Screen</span>
        </button>

        <ModalDialog
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Install Study HQ on iPhone"
          subtitle="Safari Home Screen Web App"
          maxWidthClass="max-w-sm"
        >
          <ol className="space-y-3 text-sm mb-5" style={{ color: 'var(--text-secondary)' }}>
            <li>1. Tap the Share icon at the bottom of Safari.</li>
            <li>2. Scroll down and tap Add to Home Screen.</li>
            <li>3. Confirm the name Study HQ and tap Add.</li>
          </ol>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            className="w-full py-2.5 min-h-[44px] rounded-xl text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            Got it
          </button>
        </ModalDialog>
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const { isOnline, isCheckingConnection, recheckConnectivity, syncDiagnostic } = useWorkspace();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-5 left-4 z-40 flex items-center gap-2.5 rounded-xl px-3.5 py-2 text-xs font-medium border shadow-lg max-w-md"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--status-warning)',
        color: 'var(--status-warning)',
      }}
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        {syncDiagnostic?.category === 'network'
          ? 'Firebase unreachable — Cloud sync paused until connection returns.'
          : 'Offline — Cloud sync pauses until reconnected.'}
      </span>
      <button
        type="button"
        disabled={isCheckingConnection}
        onClick={() => void recheckConnectivity()}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer shrink-0"
        style={{
          borderColor: 'var(--status-warning)',
          backgroundColor: 'var(--bg-card)',
        }}
      >
        <RefreshCw className={`w-3 h-3 ${isCheckingConnection ? 'animate-spin' : ''}`} />
        <span>{isCheckingConnection ? 'Checking' : 'Retry'}</span>
      </button>
    </div>
  );
};

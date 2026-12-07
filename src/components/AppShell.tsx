import React, { useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  Compass,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatClockSeconds } from '../lib/timerEngine';
import type { NavSection } from '../types/study';
import { OfflineIndicator, PWAInstallButton } from './UIPrimitives';

interface NavItem {
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'workspace' | 'study' | 'system';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Today', icon: LayoutDashboard, group: 'workspace' },
  { id: 'assistant', label: 'AI Assistant', shortLabel: 'Assistant', icon: Sparkles, group: 'workspace' },
  { id: 'tasks', label: 'Task Navigator', shortLabel: 'Tasks', icon: CheckSquare, group: 'workspace' },
  { id: 'calendar', label: 'Calendar', shortLabel: 'Calendar', icon: Calendar, group: 'workspace' },
  { id: 'courses', label: 'Courses & Semester', shortLabel: 'Courses', icon: GraduationCap, group: 'workspace' },
  { id: 'exams', label: 'Exam Center', shortLabel: 'Exams', icon: Compass, group: 'study' },
  { id: 'revision', label: 'Revision Engine', shortLabel: 'Revision', icon: RotateCcw, group: 'study' },
  { id: 'focus', label: 'Focus Room', shortLabel: 'Focus', icon: Timer, group: 'study' },
  { id: 'notes', label: 'Knowledge Vault', shortLabel: 'Notes', icon: FileText, group: 'study' },
  { id: 'analytics', label: 'Progress & Analytics', shortLabel: 'Analytics', icon: BarChart3, group: 'system' },
  { id: 'weekly-reset', label: 'Weekly Reset', shortLabel: 'Reset', icon: RefreshCw, group: 'system' },
  { id: 'settings', label: 'Settings & Backups', shortLabel: 'Settings', icon: Settings, group: 'system' },
];

export const AppShell: React.FC<{
  children: React.ReactNode;
  onQuickAdd: (kind: 'task' | 'exam' | 'event' | 'course' | 'note' | 'focus') => void;
}> = ({ children, onQuickAdd }) => {
  const {
    user,
    isDemoMode,
    syncStatus,
    syncError,
    syncDiagnostic,
    retrySync,
    resolvedTheme,
    toggleDarkLight,
    activeNav,
    setActiveNav,
    setSelectedCourseId,
    setSelectedExamId,
    handleSignOut,
    exitDemoMode,
    toasts,
    dismissToast,
    timerState,
    timerMetrics,
  } = useWorkspace();

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const currentNavItem = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];

  const handleSelectNav = (id: NavSection) => {
    setActiveNav(id);
    if (id !== 'courses') setSelectedCourseId(null);
    if (id !== 'exams') setSelectedExamId(null);
    setMobileMoreOpen(false);
  };

  const renderNavGroup = (group: NavItem['group'], title: string) => (
    <div key={group} className="mb-5">
      <div
        className="px-3 mb-1.5 text-[11px] font-medium tracking-wide"
        style={{ color: 'var(--text-muted)' }}
      >
        {title}
      </div>
      <div className="space-y-0.5">
        {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[42px] rounded-xl text-sm font-medium transition-colors cursor-pointer text-left"
              style={{
                backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const mobilePrimaryTabs: NavSection[] = ['dashboard', 'tasks', 'calendar', 'exams'];

  return (
    <div
      className="min-h-screen flex flex-col lg:flex-row"
      style={{ backgroundColor: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      {/* Desktop Left Sidebar */}
      <aside
        className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r z-30"
        style={{
          backgroundColor: 'var(--bg-secondary)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center border"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--accent-primary)',
              }}
            >
              <BookOpen className="w-4 h-4" />
            </div>
            <span className="font-editorial text-lg font-semibold tracking-tight">Study HQ</span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Primary Navigation">
          {renderNavGroup('workspace', 'Workspace')}
          {renderNavGroup('study', 'Study & Mastery')}
          {renderNavGroup('system', 'Review & Data')}
        </nav>

        {/* Live mini Focus Timer shortcut when active */}
        {timerState.status !== 'idle' ? (
          <div className="px-3 pb-3">
            <button
              type="button"
              onClick={() => handleSelectNav('focus')}
              className="w-full rounded-xl border p-3 flex items-center justify-between text-xs cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--accent-primary)',
              }}
            >
              <span className="font-medium capitalize" style={{ color: 'var(--text-primary)' }}>
                {timerState.timerKind} ({timerState.status === 'running' ? 'Active' : 'Paused'})
              </span>
              <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--accent-primary)' }}>
                {formatClockSeconds(timerMetrics.displaySeconds)}
              </span>
            </button>
          </div>
        ) : null}

        <div className="p-3 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="px-2 py-1 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                {isDemoMode ? 'Demo Workspace' : user?.displayName || user?.email || 'Student'}
              </div>
              <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                {isDemoMode
                  ? 'Local preview (not synced)'
                  : syncStatus === 'synced'
                    ? 'Cloud synced'
                    : syncStatus === 'syncing'
                      ? 'Syncing...'
                      : syncStatus === 'offline'
                        ? 'Offline'
                        : syncStatus === 'error'
                          ? 'Sync error'
                          : 'Connected'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label={isDemoMode ? 'Exit demo and sign in' : 'Sign out'}
              title={isDemoMode ? 'Exit demo and sign in' : 'Sign out'}
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center border cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
                backgroundColor: 'var(--bg-card)',
              }}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen min-w-0">
        {/* Top Bar (Desktop h-16, Mobile compact h-[52px]) */}
        <header
          className="sticky top-0 z-30 h-[52px] lg:h-16 px-4 lg:px-8 border-b flex items-center justify-between gap-3 pt-safe"
          style={{
            backgroundColor: 'var(--bg-main)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="font-editorial text-lg lg:text-2xl font-semibold truncate">
              {currentNavItem.label}
            </h1>
            {isDemoMode ? (
              <button
                type="button"
                onClick={exitDemoMode}
                className="hidden sm:inline-flex items-center text-xs underline cursor-pointer whitespace-nowrap shrink-0"
                style={{ color: 'var(--accent-primary)' }}
              >
                Demo Mode · Sign in to sync
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={toggleDarkLight}
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
              className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border inline-flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span className="hidden md:inline">{resolvedTheme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setQuickAddOpen((v) => !v)}
                aria-expanded={quickAddOpen}
                aria-label="Quick Add"
                className="min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-foreground)',
                }}
              >
                <Plus className="w-4 h-4" />
                <span>Quick Add</span>
              </button>

              {quickAddOpen ? (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setQuickAddOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    className="absolute right-0 mt-2 w-52 rounded-2xl border p-1.5 z-50"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      boxShadow: 'var(--shadow-elevated)',
                    }}
                  >
                    {[
                      { id: 'task', label: 'New Task' },
                      { id: 'exam', label: 'New Exam' },
                      { id: 'event', label: 'New Calendar Event' },
                      { id: 'course', label: 'New Course' },
                      { id: 'note', label: 'New Note' },
                      { id: 'focus', label: 'Start Focus Session' },
                    ].map((action) => (
                      <button
                        key={action.id}
                        type="button"
                        onClick={() => {
                          setQuickAddOpen(false);
                          onQuickAdd(action.id as 'task' | 'exam' | 'event' | 'course' | 'note' | 'focus');
                        }}
                        className="w-full text-left px-3 py-2.5 min-h-[40px] rounded-xl text-sm font-medium transition-colors cursor-pointer hover:opacity-80"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </header>

        {/* Sync Error Recovery Banner */}
        {syncStatus === 'error' && syncError ? (
          <div
            role="alert"
            className="mx-4 lg:mx-8 mt-4 rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
            style={{
              backgroundColor: 'var(--status-danger-soft)',
              borderColor: 'var(--status-danger)',
              color: 'var(--status-danger)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="break-words">
                <strong>
                  {syncDiagnostic?.category === 'permission'
                    ? 'Firestore permission denied'
                    : syncDiagnostic?.category === 'config'
                      ? 'Firebase configuration error'
                      : syncDiagnostic?.category === 'auth'
                        ? 'Authentication session error'
                        : syncDiagnostic?.category === 'quota'
                          ? 'Firebase quota limit'
                          : 'Cloud sync error'}
                  :
                </strong>{' '}
                {syncError}
              </span>
            </div>
            <button
              type="button"
              onClick={retrySync}
              className="px-3 py-1.5 rounded-lg font-semibold border cursor-pointer shrink-0"
              style={{
                borderColor: 'var(--status-danger)',
                backgroundColor: 'var(--bg-card)',
              }}
            >
              Retry Sync
            </button>
          </div>
        ) : null}

        {/* Page Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-5 lg:py-7 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (56px height, total sticky <= 15% of iPhone 8 Plus viewport) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t pb-safe"
        style={{
          backgroundColor: 'var(--bg-secondary)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="grid grid-cols-5 h-14">
          {mobilePrimaryTabs.map((id) => {
            const item = NAV_ITEMS.find((n) => n.id === id)!;
            const Icon = item.icon;
            const isActive = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectNav(id)}
                className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] cursor-pointer"
                style={{ color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)' }}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium leading-none">{item.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            aria-label="More sections"
            className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] cursor-pointer"
            style={{
              color: !mobilePrimaryTabs.includes(activeNav)
                ? 'var(--accent-primary)'
                : 'var(--text-secondary)',
            }}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] font-medium leading-none">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Drawer Sheet */}
      {mobileMoreOpen ? (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="All Sections"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMoreOpen(false);
          }}
        >
          <div
            className="w-full rounded-t-2xl border-t p-5 pb-safe max-h-[82vh] overflow-y-auto"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between mb-4">
              <span className="font-editorial text-lg font-semibold">All Academic Tools</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close navigation menu"
                className="min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-secondary)',
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 mb-5">
              {NAV_ITEMS.filter((i) => !mobilePrimaryTabs.includes(i.id)).map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className="flex items-center gap-2.5 p-3 min-h-[48px] rounded-xl border text-left text-sm font-medium cursor-pointer"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: isActive ? 'var(--accent-primary)' : 'var(--border-subtle)',
                      color: isActive ? 'var(--accent-primary)' : 'var(--text-primary)',
                    }}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[44px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-2"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              >
                <LogOut className="w-4 h-4" />
                <span>{isDemoMode ? 'Sign In to Sync' : 'Sign Out'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Toast Stack */}
      <div className="fixed bottom-16 left-3 right-3 sm:bottom-auto sm:left-auto sm:top-16 sm:right-4 z-50 space-y-2 sm:max-w-sm sm:w-full pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 shadow-lg"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor:
                toast.kind === 'error'
                  ? 'var(--status-danger)'
                  : toast.kind === 'success'
                    ? 'var(--status-success)'
                    : 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      <OfflineIndicator />
    </div>
  );
};

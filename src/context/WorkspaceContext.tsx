import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { User } from 'firebase/auth';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { DEFAULT_PREFERENCES, mergeWorkspaceData } from '../lib/backup';
import {
  findDueEventReminders,
  type DueReminderAlert,
} from '../lib/calendarEngine';
import { toLocalDateStr } from '../lib/dateUtils';
import { createDemoWorkspace, createEmptyWorkspace } from '../lib/demoSeed';
import {
  computeActiveElapsedMs,
  computeTimerDisplay,
  createDefaultTimerState,
  getNextPomodoroPhase,
  resolveSessionDurationMinutes,
  type PersistentTimerState,
  type TimerDisplayMetrics,
} from '../lib/timerEngine';
import { generateRecordId, sanitizeAssistantName, sanitizeLanguage } from '../lib/validation';
import {
  classifyFirebaseError,
  logFirebaseDiagnostic,
  type FirebaseDiagnostic,
} from '../lib/firebaseDiagnostics';
import { useSystemThemeListener } from '../hooks/useTheme';
import { useConnectivityStatus } from '../hooks/useOnlineStatus';
import { auth, firebaseConfigValidation } from '../services/firebase';
import {
  ensureUserDocuments,
  firestoreRepo,
  saveUserPreferences,
  subscribeToWorkspace,
} from '../services/studyRepository';
import {
  DEFAULT_ASSISTANT_NAME,
  type AppLanguage,
  type CalendarEvent,
  type CalendarViewMode,
  type Course,
  type Exam,
  type ExamTopic,
  type FocusSession,
  type FocusSessionType,
  type FocusTimerKind,
  type NavSection,
  type Note,
  type RevisionItem,
  type Semester,
  type StudyHQBackup,
  type StudyWorkspaceData,
  type Task,
  type ThemeMode,
  type UserCalendar,
  type UserPreferences,
  type WeeklyReflection,
} from '../types/study';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'demo';

const TIMER_STORAGE_KEY = 'studyhq-focus-timer-v2';
const LEGACY_TIMER_STORAGE_KEY = 'studyhq-focus-timer-v1';
const DEMO_STORAGE_KEY = 'studyhq-demo-workspace-v1';
const LANGUAGE_STORAGE_KEY = 'studyhq-lang';

function loadInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    return sanitizeLanguage(localStorage.getItem(LANGUAGE_STORAGE_KEY), 'en');
  } catch {
    return 'en';
  }
}

function loadInitialTimerState(): PersistentTimerState {
  const base = createDefaultTimerState(DEFAULT_PREFERENCES);
  try {
    const rawV2 = localStorage.getItem(TIMER_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<PersistentTimerState>;
      return {
        ...base,
        ...parsed,
        targetSeconds:
          typeof parsed.targetSeconds === 'number' && parsed.targetSeconds > 0
            ? parsed.targetSeconds
            : (parsed.targetMinutes ?? base.targetMinutes) * 60,
      };
    }
    const rawV1 = localStorage.getItem(LEGACY_TIMER_STORAGE_KEY);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as Partial<PersistentTimerState>;
      return {
        ...base,
        ...parsedV1,
        timerKind: 'pomodoro',
        targetSeconds: (parsedV1.targetMinutes ?? base.targetMinutes) * 60,
      };
    }
    return base;
  } catch {
    return base;
  }
}

function playGentleChime() {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.56);
    window.setTimeout(() => void ctx.close().catch(() => {}), 700);
  } catch {
    // Ignore audio context restrictions
  }
}

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info';
  text: string;
}

export interface CalendarJumpRequest {
  date: string;
  view?: CalendarViewMode;
  nonce: number;
}

interface WorkspaceContextValue {
  authReady: boolean;
  user: User | null;
  isDemoMode: boolean;
  isLoadingData: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
  syncDiagnostic: FirebaseDiagnostic | null;
  isOnline: boolean;
  isCheckingConnection: boolean;
  resolvedTheme: 'dark' | 'light';
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  selectedCourseId: string | null;
  setSelectedCourseId: (id: string | null) => void;
  selectedExamId: string | null;
  setSelectedExamId: (id: string | null) => void;
  calendarJumpRequest: CalendarJumpRequest | null;
  navigateToCalendarDate: (date: string, view?: CalendarViewMode) => void;
  clearCalendarJumpRequest: () => void;
  workspace: StudyWorkspaceData;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (kind: ToastMessage['kind'], text: string) => void;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  handleSignOut: () => Promise<void>;
  retrySync: () => void;
  recheckConnectivity: () => Promise<boolean>;

  // Preferences, Theme, Language & Assistant Identity
  language: AppLanguage;
  dir: 'ltr' | 'rtl';
  setLanguage: (lang: AppLanguage) => Promise<void>;
  assistantName: string;
  updatePreferences: (
    patch: Partial<Omit<UserPreferences, 'ownerId' | 'createdAt' | 'updatedAt'>>
  ) => Promise<void>;
  toggleDarkLight: () => void;

  // Multi-calendar CRUD
  saveCalendar: (calendar: UserCalendar, isNew?: boolean) => Promise<void>;
  deleteCalendar: (id: string) => Promise<void>;
  toggleCalendarVisibility: (id: string) => Promise<void>;
  restoreAllCalendarsVisibility: () => Promise<void>;
  setDefaultCalendar: (id: string) => Promise<void>;

  // Reminders
  dueReminders: DueReminderAlert[];
  dismissReminderAlert: (alertKey: string) => void;
  requestBrowserNotifications: () => Promise<boolean>;

  // CRUD Actions
  saveSemester: (semester: Semester, isNew?: boolean) => Promise<void>;
  deleteSemester: (id: string) => Promise<void>;
  saveCourse: (course: Course, isNew?: boolean) => Promise<void>;
  deleteCourse: (id: string) => Promise<void>;
  saveTask: (task: Task, isNew?: boolean) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  bulkCompleteTasks: (taskIds: string[]) => Promise<void>;
  bulkDeleteTasks: (taskIds: string[]) => Promise<void>;
  saveEvent: (event: CalendarEvent, isNew?: boolean) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;
  excludeEventOccurrence: (event: CalendarEvent, dateToExclude: string) => Promise<void>;
  detachEventOccurrence: (
    originalEvent: CalendarEvent,
    occurrenceDate: string,
    updatedEvent: CalendarEvent
  ) => Promise<void>;
  saveExam: (exam: Exam, isNew?: boolean) => Promise<void>;
  deleteExam: (id: string) => Promise<void>;
  saveExamTopic: (topic: ExamTopic, isNew?: boolean) => Promise<void>;
  deleteExamTopic: (id: string) => Promise<void>;
  saveRevisionItem: (item: RevisionItem, isNew?: boolean) => Promise<void>;
  deleteRevisionItem: (id: string) => Promise<void>;
  saveFocusSession: (session: FocusSession, isNew?: boolean) => Promise<void>;
  deleteFocusSession: (id: string) => Promise<void>;
  saveNote: (note: Note, isNew?: boolean) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  saveWeeklyReflection: (reflection: WeeklyReflection, isNew?: boolean) => Promise<void>;
  restoreBackupData: (incoming: StudyHQBackup['data'], mode: 'replace' | 'merge') => Promise<void>;
  loadSampleDataIntoWorkspace: () => Promise<void>;

  // Persistent Focus Timer (Pomodoro + Countdown + Stopwatch)
  timerState: PersistentTimerState;
  timerMetrics: TimerDisplayMetrics;
  timerRemainingSeconds: number;
  timerElapsedSeconds: number;
  setTimerConfig: (
    patch: Partial<
      Pick<
        PersistentTimerState,
        | 'mode'
        | 'targetMinutes'
        | 'targetSeconds'
        | 'courseId'
        | 'taskId'
        | 'examTopicId'
        | 'notes'
        | 'cyclesBeforeLongBreak'
        | 'autoTransition'
      >
    >
  ) => void;
  setTimerKind: (kind: FocusTimerKind) => void;
  setCountdownDuration: (totalSeconds: number) => void;
  skipPomodoroPhase: () => void;
  startTimer: () => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  resetTimer: () => void;
  completeTimerSession: (options?: { fromAutoComplete?: boolean }) => Promise<boolean>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    isOnline,
    isChecking: isCheckingConnection,
    connectionDiagnostic,
    recheckConnectivity,
    reportNetworkFailure,
    reportConnectivityRestored,
  } = useConnectivityStatus();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  });

  const [workspace, setWorkspace] = useState<StudyWorkspaceData>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        try {
          const saved = sessionStorage.getItem(DEMO_STORAGE_KEY);
          if (saved) {
            const parsed = JSON.parse(saved) as StudyWorkspaceData;
            if (!Array.isArray(parsed.calendars) || parsed.calendars.length === 0) {
              const seeded = createDemoWorkspace('demo_student');
              return { ...parsed, calendars: seeded.calendars };
            }
            return parsed;
          }
        } catch {
          // ignore
        }
        return createDemoWorkspace('demo_student');
      }
    }
    return createEmptyWorkspace('');
  });

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(isDemoMode ? 'demo' : 'idle');
  const [syncError, setSyncError] = useState<string | null>(
    firebaseConfigValidation.diagnostic?.userMessage ?? null
  );
  const [syncDiagnostic, setSyncDiagnostic] = useState<FirebaseDiagnostic | null>(
    firebaseConfigValidation.diagnostic
  );
  const [syncEpoch, setSyncEpoch] = useState(0);

  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [calendarJumpRequest, setCalendarJumpRequest] = useState<CalendarJumpRequest | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [language, setLanguageState] = useState<AppLanguage>(loadInitialLanguage);

  const dir: 'ltr' | 'rtl' = language === 'ar' || language === 'ckb' ? 'rtl' : 'ltr';
  const assistantName = sanitizeAssistantName(
    workspace.preferences.assistantName,
    DEFAULT_ASSISTANT_NAME
  );

  // Sync HTML dir/lang + localStorage whenever active language changes
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('dir', dir);
      document.documentElement.setAttribute('lang', language);
    }
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // ignore
    }
  }, [language, dir]);

  // Sync language state from loaded Firestore/demo workspace preferences when signed in or in demo
  useEffect(() => {
    if (!isDemoMode && (!user || !user.emailVerified)) return;
    if (workspace.preferences.language) {
      const normalized = sanitizeLanguage(workspace.preferences.language, 'en');
      setLanguageState((prev) => (prev === normalized ? prev : normalized));
    }
  }, [isDemoMode, user, workspace.preferences.language]);

  const resolvedTheme = useSystemThemeListener(
    workspace.preferences.themeMode,
    workspace.preferences.accentColor
  );

  const notify = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = generateRecordId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigateToCalendarDate = useCallback((date: string, view?: CalendarViewMode) => {
    setCalendarJumpRequest({ date, view, nonce: Date.now() });
    setActiveNav('calendar');
  }, []);

  const clearCalendarJumpRequest = useCallback(() => {
    setCalendarJumpRequest(null);
  }, []);

  // Persist demo workspace in sessionStorage so reload during preview keeps edits
  useEffect(() => {
    if (isDemoMode) {
      try {
        sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(workspace));
      } catch {
        // ignore
      }
    }
  }, [isDemoMode, workspace]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser && firebaseUser.emailVerified) {
        setIsDemoMode(false);
      }
    });
    return unsub;
  }, []);

  // Subscribe to Firestore when authenticated and verified
  useEffect(() => {
    if (!authReady || isDemoMode || !user || !user.emailVerified) {
      if (isDemoMode) setSyncStatus('demo');
      return;
    }

    if (!firebaseConfigValidation.valid && firebaseConfigValidation.diagnostic) {
      setIsLoadingData(false);
      setSyncStatus('error');
      setSyncDiagnostic(firebaseConfigValidation.diagnostic);
      setSyncError(firebaseConfigValidation.diagnostic.userMessage);
      return;
    }

    let cancelled = false;
    let unsubFirestore: (() => void) | null = null;

    setIsLoadingData(true);
    setSyncStatus('syncing');
    setSyncError(null);
    setSyncDiagnostic(null);

    ensureUserDocuments(user)
      .then(() => {
        if (cancelled) return;
        setWorkspace(createEmptyWorkspace(user.uid));
        unsubFirestore = subscribeToWorkspace(user.uid, {
          onSectionUpdate: (key, value) => {
            setWorkspace((prev) => ({
              ...prev,
              [key]: value,
            }));
            setIsLoadingData(false);
            setSyncError(null);
            setSyncDiagnostic(null);
            setSyncStatus('synced');
            reportConnectivityRestored();
          },
          onError: (err) => {
            const diagnostic = classifyFirebaseError(err, {
              hostname: typeof window !== 'undefined' ? window.location.hostname : '',
            });
            logFirebaseDiagnostic('Firestore Subscription', diagnostic);
            setIsLoadingData(false);
            setSyncDiagnostic(diagnostic);
            setSyncError(diagnostic.userMessage);
            if (diagnostic.category === 'network') {
              reportNetworkFailure(diagnostic);
              setSyncStatus('offline');
            } else {
              setSyncStatus('error');
            }
          },
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const diagnostic = classifyFirebaseError(err, {
          hostname: typeof window !== 'undefined' ? window.location.hostname : '',
        });
        logFirebaseDiagnostic('Firestore Initialization', diagnostic);
        setIsLoadingData(false);
        setSyncDiagnostic(diagnostic);
        setSyncError(diagnostic.userMessage);
        if (diagnostic.category === 'network') {
          reportNetworkFailure(diagnostic);
          setSyncStatus('offline');
        } else {
          setSyncStatus('error');
        }
      });

    return () => {
      cancelled = true;
      if (unsubFirestore) unsubFirestore();
    };
  }, [
    authReady,
    user,
    isDemoMode,
    syncEpoch,
    reportConnectivityRestored,
    reportNetworkFailure,
  ]);

  useEffect(() => {
    if (!isDemoMode && user && !isOnline) {
      setSyncStatus('offline');
    } else if (!isDemoMode && user && isOnline && syncStatus === 'offline') {
      setSyncStatus('synced');
    }
  }, [isOnline, isDemoMode, user, syncStatus]);

  const retrySync = useCallback(() => {
    void recheckConnectivity();
    setSyncEpoch((prev) => prev + 1);
  }, [recheckConnectivity]);

  const enterDemoMode = useCallback(() => {
    let initial = createDemoWorkspace('demo_student');
    try {
      const saved = sessionStorage.getItem(DEMO_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as StudyWorkspaceData;
        initial =
          Array.isArray(parsed.calendars) && parsed.calendars.length > 0
            ? parsed
            : { ...parsed, calendars: initial.calendars };
      }
    } catch {
      // ignore
    }
    setWorkspace(initial);
    setIsDemoMode(true);
    setSyncStatus('demo');
    setActiveNav('dashboard');
    notify('info', 'Entered local preview workspace. Sign in anytime for cross-device cloud sync.');
  }, [notify]);

  const exitDemoMode = useCallback(() => {
    setIsDemoMode(false);
    setSyncStatus('idle');
    setWorkspace(createEmptyWorkspace(''));
  }, []);

  const handleSignOut = useCallback(async () => {
    if (isDemoMode) {
      exitDemoMode();
      return;
    }
    await signOut(auth);
    setWorkspace(createEmptyWorkspace(''));
    setActiveNav('dashboard');
    setSelectedCourseId(null);
    setSelectedExamId(null);
  }, [isDemoMode, exitDemoMode]);

  const ownerId = isDemoMode ? 'demo_student' : user?.uid || '';

  const runMutation = useCallback(
    async (actionName: string, fn: () => Promise<void>) => {
      try {
        if (!isDemoMode && user) setSyncStatus('syncing');
        await fn();
        if (!isDemoMode && user) {
          setSyncStatus(isOnline ? 'synced' : 'offline');
          setSyncError(null);
          setSyncDiagnostic(null);
          reportConnectivityRestored();
        }
      } catch (error) {
        const diagnostic = classifyFirebaseError(error, {
          hostname: typeof window !== 'undefined' ? window.location.hostname : '',
          actionName,
        });
        logFirebaseDiagnostic(`Mutation (${actionName})`, diagnostic);

        if (!isDemoMode && user) {
          if (diagnostic.category === 'network') {
            reportNetworkFailure(diagnostic);
            setSyncStatus('offline');
          } else {
            setSyncStatus('error');
          }
        }

        notify('error', diagnostic.userMessage);
        setSyncDiagnostic(diagnostic);
        setSyncError(diagnostic.userMessage);
        throw error;
      }
    },
    [isDemoMode, user, isOnline, notify, reportConnectivityRestored, reportNetworkFailure]
  );

  const updatePreferences = useCallback(
    async (
      patch: Partial<Omit<UserPreferences, 'ownerId' | 'createdAt' | 'updatedAt'>>
    ) => {
      const nextPrefs: UserPreferences = {
        ...workspace.preferences,
        ...patch,
        ownerId,
      };
      setWorkspace((prev) => ({ ...prev, preferences: nextPrefs }));
      if (!isDemoMode && user) {
        await runMutation('save preferences', () => saveUserPreferences(user.uid, nextPrefs));
      }
    },
    [workspace.preferences, ownerId, isDemoMode, user, runMutation]
  );

  const setLanguage = useCallback(
    async (nextLang: AppLanguage) => {
      const clean = sanitizeLanguage(nextLang, 'en');
      setLanguageState(clean);
      try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, clean);
      } catch {
        // ignore
      }
      if (isDemoMode || (user && user.emailVerified)) {
        await updatePreferences({ language: clean });
      }
    },
    [isDemoMode, user, updatePreferences]
  );

  const toggleDarkLight = useCallback(() => {
    const nextMode: ThemeMode = resolvedTheme === 'dark' ? 'light' : 'dark';
    void updatePreferences({ themeMode: nextMode });
  }, [resolvedTheme, updatePreferences]);

  // ---------------------------------------------------------------------------
  // Multi-Calendar Management
  // ---------------------------------------------------------------------------
  const saveCalendar = useCallback(
    async (calendar: UserCalendar, isNew = false) => {
      const record = { ...calendar, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          calendars: isNew
            ? [...prev.calendars, record]
            : prev.calendars.map((c) => (c.id === record.id ? record : c)),
        }));
      } else if (user) {
        await runMutation('save calendar', () =>
          firestoreRepo.saveCalendar(user.uid, record, isNew)
        );
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteCalendar = useCallback(
    async (id: string) => {
      if (workspace.calendars.length <= 1) {
        notify('info', 'At least one calendar is required.');
        return;
      }
      if (isDemoMode) {
        setWorkspace((prev) => {
          const remaining = prev.calendars.filter((c) => c.id !== id);
          if (remaining.length > 0 && !remaining.some((c) => c.isDefault)) {
            remaining[0] = { ...remaining[0], isDefault: true };
          }
          const fallbackCalId = remaining.find((c) => c.isDefault)?.id || remaining[0]?.id || '';
          return {
            ...prev,
            calendars: remaining,
            events: prev.events.map((ev) =>
              ev.calendarId === id ? { ...ev, calendarId: fallbackCalId } : ev
            ),
          };
        });
      } else if (user) {
        const remaining = workspace.calendars.filter((c) => c.id !== id);
        await runMutation('delete calendar', async () => {
          await firestoreRepo.deleteCalendar(id);
          if (remaining.length > 0 && !remaining.some((c) => c.isDefault)) {
            await firestoreRepo.setDefaultCalendar(user.uid, remaining[0].id, remaining);
          }
        });
      }
    },
    [workspace.calendars, isDemoMode, user, runMutation, notify]
  );

  const toggleCalendarVisibility = useCallback(
    async (id: string) => {
      const target = workspace.calendars.find((c) => c.id === id);
      if (!target) return;
      await saveCalendar({ ...target, visible: !target.visible }, false);
    },
    [workspace.calendars, saveCalendar]
  );

  const restoreAllCalendarsVisibility = useCallback(async () => {
    if (isDemoMode) {
      setWorkspace((prev) => ({
        ...prev,
        calendars: prev.calendars.map((c) => ({ ...c, visible: true })),
      }));
    } else if (user) {
      await runMutation('restore calendar visibility', () =>
        firestoreRepo.restoreAllCalendarsVisibility(user.uid, workspace.calendars)
      );
    }
  }, [isDemoMode, user, workspace.calendars, runMutation]);

  const setDefaultCalendar = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          calendars: prev.calendars.map((c) => ({ ...c, isDefault: c.id === id })),
        }));
      } else if (user) {
        await runMutation('set default calendar', () =>
          firestoreRepo.setDefaultCalendar(user.uid, id, workspace.calendars)
        );
      }
    },
    [isDemoMode, user, workspace.calendars, runMutation]
  );

  // ---------------------------------------------------------------------------
  // Reminders & Optional Browser Notifications
  // ---------------------------------------------------------------------------
  const [reminderNowMs, setReminderNowMs] = useState(() => Date.now());
  const [dismissedReminderKeys, setDismissedReminderKeys] = useState<string[]>([]);
  const browserNotifiedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const id = window.setInterval(() => setReminderNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const dueReminders = useMemo(() => {
    const allDue = findDueEventReminders(
      workspace.events,
      workspace.calendars,
      reminderNowMs,
      workspace.preferences.defaultReminderMinutes ?? 15
    );
    const dismissed = new Set(dismissedReminderKeys);
    return allDue.filter((r) => !dismissed.has(r.alertKey));
  }, [
    workspace.events,
    workspace.calendars,
    reminderNowMs,
    workspace.preferences.defaultReminderMinutes,
    dismissedReminderKeys,
  ]);

  useEffect(() => {
    if (!workspace.preferences.browserNotificationsEnabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    for (const alert of dueReminders) {
      if (browserNotifiedKeysRef.current.has(alert.alertKey)) continue;
      browserNotifiedKeysRef.current.add(alert.alertKey);
      try {
        const body =
          alert.minutesUntilStart === 0
            ? `Starting now (${alert.event.startTime})`
            : `Starts in ${alert.minutesUntilStart}m (${alert.event.startTime})`;
        new Notification(alert.event.title, { body });
      } catch {
        // Ignore platform notification constraints
      }
    }
  }, [dueReminders, workspace.preferences.browserNotificationsEnabled]);

  const dismissReminderAlert = useCallback((alertKey: string) => {
    setDismissedReminderKeys((prev) => (prev.includes(alertKey) ? prev : [...prev, alertKey]));
  }, []);

  const requestBrowserNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      notify('info', 'Browser notifications are not supported in this browser; in-app alerts remain active.');
      return false;
    }
    if (Notification.permission === 'granted') {
      await updatePreferences({ browserNotificationsEnabled: true });
      notify('success', 'Browser notifications enabled.');
      return true;
    }
    if (Notification.permission === 'denied') {
      await updatePreferences({ browserNotificationsEnabled: false });
      notify('info', 'Browser notifications are blocked in browser settings. In-app reminders are still active.');
      return false;
    }
    const perm = await Notification.requestPermission();
    const granted = perm === 'granted';
    await updatePreferences({ browserNotificationsEnabled: granted });
    notify(
      granted ? 'success' : 'info',
      granted
        ? 'Browser notifications enabled for upcoming events and timers.'
        : 'Browser notifications declined. In-app reminders remain active.'
    );
    return granted;
  }, [notify, updatePreferences]);

  // ---------------------------------------------------------------------------
  // Core Academic CRUD
  // ---------------------------------------------------------------------------
  const saveSemester = useCallback(
    async (semester: Semester, isNew = false) => {
      const record = { ...semester, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          semesters: isNew
            ? [...prev.semesters, record]
            : prev.semesters.map((s) => (s.id === record.id ? record : s)),
        }));
      } else if (user) {
        await runMutation('save semester', () => firestoreRepo.saveSemester(user.uid, record, isNew));
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteSemester = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          semesters: prev.semesters.filter((s) => s.id !== id),
        }));
      } else if (user) {
        await runMutation('delete semester', () => firestoreRepo.deleteSemester(id));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const saveCourse = useCallback(
    async (course: Course, isNew = false) => {
      const record = { ...course, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          courses: isNew
            ? [...prev.courses, record]
            : prev.courses.map((c) => (c.id === record.id ? record : c)),
        }));
      } else if (user) {
        await runMutation('save course', () => firestoreRepo.saveCourse(user.uid, record, isNew));
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteCourse = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          courses: prev.courses.filter((c) => c.id !== id),
        }));
      } else if (user) {
        await runMutation('delete course', () => firestoreRepo.deleteCourse(id));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const saveTask = useCallback(
    async (task: Task, isNew = false) => {
      const record = { ...task, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          tasks: isNew
            ? [record, ...prev.tasks]
            : prev.tasks.map((t) => (t.id === record.id ? record : t)),
        }));
      } else if (user) {
        await runMutation('save task', () => firestoreRepo.saveTask(user.uid, record, isNew));
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteTask = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          tasks: prev.tasks.filter((t) => t.id !== id),
        }));
      } else if (user) {
        await runMutation('delete task', () => firestoreRepo.deleteTask(id));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const bulkCompleteTasks = useCallback(
    async (taskIds: string[]) => {
      const idSet = new Set(taskIds);
      const nowIso = new Date().toISOString();
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) =>
            idSet.has(t.id) ? { ...t, status: 'completed', completedAt: nowIso } : t
          ),
        }));
      } else if (user) {
        const targets = workspace.tasks.filter((t) => idSet.has(t.id));
        await runMutation('complete selected tasks', () =>
          firestoreRepo.bulkCompleteTasks(targets, user.uid)
        );
      }
    },
    [isDemoMode, user, workspace.tasks, runMutation]
  );

  const bulkDeleteTasks = useCallback(
    async (taskIds: string[]) => {
      const idSet = new Set(taskIds);
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          tasks: prev.tasks.filter((t) => !idSet.has(t.id)),
        }));
      } else if (user) {
        await runMutation('delete selected tasks', () => firestoreRepo.bulkDeleteTasks(taskIds));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const saveEvent = useCallback(
    async (event: CalendarEvent, isNew = false) => {
      const record = { ...event, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          events: isNew
            ? [...prev.events, record]
            : prev.events.map((e) => (e.id === record.id ? record : e)),
        }));
      } else if (user) {
        await runMutation('save calendar event', () =>
          firestoreRepo.saveEvent(user.uid, record, isNew)
        );
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteEvent = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          events: prev.events.filter((e) => e.id !== id),
        }));
      } else if (user) {
        await runMutation('delete event', () => firestoreRepo.deleteEvent(id));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const excludeEventOccurrence = useCallback(
    async (event: CalendarEvent, dateToExclude: string) => {
      const existingExcluded = event.excludedDates || [];
      const nextExcluded = existingExcluded.includes(dateToExclude)
        ? existingExcluded
        : [...existingExcluded, dateToExclude];
      await saveEvent({ ...event, excludedDates: nextExcluded }, false);
    },
    [saveEvent]
  );

  const detachEventOccurrence = useCallback(
    async (
      originalEvent: CalendarEvent,
      occurrenceDate: string,
      updatedEvent: CalendarEvent
    ) => {
      await excludeEventOccurrence(originalEvent, occurrenceDate);
      const detached: CalendarEvent = {
        ...updatedEvent,
        id: generateRecordId('evt'),
        recurrence: 'none',
        recurrenceUntil: '',
        recurrenceWeekdays: [],
        excludedDates: [],
      };
      await saveEvent(detached, true);
    },
    [excludeEventOccurrence, saveEvent]
  );

  const saveExam = useCallback(
    async (exam: Exam, isNew = false) => {
      const record = { ...exam, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          exams: isNew
            ? [...prev.exams, record]
            : prev.exams.map((ex) => (ex.id === record.id ? record : ex)),
        }));
      } else if (user) {
        await runMutation('save exam', () => firestoreRepo.saveExam(user.uid, record, isNew));
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteExam = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          exams: prev.exams.filter((ex) => ex.id !== id),
          examTopics: prev.examTopics.filter((tp) => tp.examId !== id),
        }));
      } else if (user) {
        await runMutation('delete exam', () => firestoreRepo.deleteExam(id));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const saveExamTopic = useCallback(
    async (topic: ExamTopic, isNew = false) => {
      const record = { ...topic, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          examTopics: isNew
            ? [...prev.examTopics, record]
            : prev.examTopics.map((tp) => (tp.id === record.id ? record : tp)),
        }));
      } else if (user) {
        await runMutation('save exam topic', () =>
          firestoreRepo.saveExamTopic(user.uid, record, isNew)
        );
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteExamTopic = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          examTopics: prev.examTopics.filter((tp) => tp.id !== id),
        }));
      } else if (user) {
        await runMutation('delete exam topic', () => firestoreRepo.deleteExamTopic(id));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const saveRevisionItem = useCallback(
    async (item: RevisionItem, isNew = false) => {
      const record = { ...item, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          revisionItems: isNew
            ? [...prev.revisionItems, record]
            : prev.revisionItems.map((r) => (r.id === record.id ? record : r)),
        }));
      } else if (user) {
        await runMutation('save revision item', () =>
          firestoreRepo.saveRevisionItem(user.uid, record, isNew)
        );
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteRevisionItem = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          revisionItems: prev.revisionItems.filter((r) => r.id !== id),
        }));
      } else if (user) {
        await runMutation('delete revision item', () => firestoreRepo.deleteRevisionItem(id));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const saveFocusSession = useCallback(
    async (session: FocusSession, isNew = false) => {
      const record = { ...session, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          focusSessions: isNew
            ? [record, ...prev.focusSessions]
            : prev.focusSessions.map((s) => (s.id === record.id ? record : s)),
        }));
      } else if (user) {
        await runMutation('save focus session', () =>
          firestoreRepo.saveFocusSession(user.uid, record, isNew)
        );
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteFocusSession = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          focusSessions: prev.focusSessions.filter((s) => s.id !== id),
        }));
      } else if (user) {
        await runMutation('delete focus session', () => firestoreRepo.deleteFocusSession(id));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const saveNote = useCallback(
    async (note: Note, isNew = false) => {
      const nowIso = new Date().toISOString();
      const record: Note = {
        ...note,
        ownerId,
        createdAt: note.createdAt || nowIso,
        updatedAt: nowIso,
      };
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          notes: isNew
            ? [record, ...prev.notes]
            : prev.notes.map((n) => (n.id === record.id ? record : n)),
        }));
      } else if (user) {
        await runMutation('save note', () => firestoreRepo.saveNote(user.uid, record, isNew));
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const deleteNote = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setWorkspace((prev) => ({
          ...prev,
          notes: prev.notes.filter((n) => n.id !== id),
        }));
      } else if (user) {
        await runMutation('delete note', () => firestoreRepo.deleteNote(id));
      }
    },
    [isDemoMode, user, runMutation]
  );

  const saveWeeklyReflection = useCallback(
    async (reflection: WeeklyReflection, isNew = false) => {
      const record = { ...reflection, ownerId };
      if (isDemoMode) {
        setWorkspace((prev) => {
          const exists = prev.weeklyReflections.some((w) => w.id === record.id);
          return {
            ...prev,
            weeklyReflections: exists
              ? prev.weeklyReflections.map((w) => (w.id === record.id ? record : w))
              : [...prev.weeklyReflections, record],
          };
        });
      } else if (user) {
        await runMutation('save weekly reflection', () =>
          firestoreRepo.saveWeeklyReflection(user.uid, record, isNew)
        );
      }
    },
    [ownerId, isDemoMode, user, runMutation]
  );

  const restoreBackupData = useCallback(
    async (incoming: StudyHQBackup['data'], mode: 'replace' | 'merge') => {
      const merged = mergeWorkspaceData(workspace, incoming, mode, ownerId);
      if (isDemoMode) {
        setWorkspace(merged);
      } else if (user) {
        await runMutation('restore backup', () =>
          firestoreRepo.syncWorkspaceSnapshot(user.uid, merged, workspace, mode)
        );
      }
      notify('success', `Backup restored (${mode} mode).`);
    },
    [workspace, ownerId, isDemoMode, user, runMutation, notify]
  );

  const loadSampleDataIntoWorkspace = useCallback(async () => {
    const sample = createDemoWorkspace(ownerId);
    const { ownerId: _o, createdAt: _c, updatedAt: _u, ...prefs } = sample.preferences;
    await restoreBackupData({ ...sample, preferences: prefs }, 'merge');
  }, [ownerId, restoreBackupData]);

  // ---------------------------------------------------------------------------
  // Persistent Timestamp-Driven Focus Timer (Pomodoro + Countdown + Stopwatch)
  // ---------------------------------------------------------------------------
  const [timerState, setTimerState] = useState<PersistentTimerState>(loadInitialTimerState);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const completingTimerRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timerState));
    } catch {
      // ignore
    }
  }, [timerState]);

  // Sync cycles/autoTransition defaults from workspace preferences when idle
  useEffect(() => {
    setTimerState((prev) => {
      if (prev.status !== 'idle') return prev;
      const cycles = workspace.preferences.pomodoroCyclesBeforeLongBreak ?? prev.cyclesBeforeLongBreak;
      const auto = workspace.preferences.pomodoroAutoTransition ?? prev.autoTransition;
      if (
        prev.cyclesBeforeLongBreak === cycles &&
        prev.autoTransition === auto
      ) {
        return prev;
      }
      return {
        ...prev,
        cyclesBeforeLongBreak: cycles,
        autoTransition: auto,
      };
    });
  }, [
    workspace.preferences.pomodoroCyclesBeforeLongBreak,
    workspace.preferences.pomodoroAutoTransition,
  ]);

  useEffect(() => {
    if (timerState.status !== 'running') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [timerState.status]);

  const timerMetrics = useMemo(
    () => computeTimerDisplay(timerState, nowMs),
    [timerState, nowMs]
  );

  const timerElapsedSeconds = timerMetrics.elapsedSeconds;
  const timerRemainingSeconds = timerMetrics.remainingSeconds;

  const setTimerConfig = useCallback(
    (
      patch: Partial<
        Pick<
          PersistentTimerState,
          | 'mode'
          | 'targetMinutes'
          | 'targetSeconds'
          | 'courseId'
          | 'taskId'
          | 'examTopicId'
          | 'notes'
          | 'cyclesBeforeLongBreak'
          | 'autoTransition'
        >
      >
    ) => {
      setTimerState((prev) => {
        const nextMinutes = patch.targetMinutes ?? prev.targetMinutes;
        const nextSeconds =
          patch.targetSeconds ??
          (patch.targetMinutes !== undefined ? patch.targetMinutes * 60 : prev.targetSeconds);
        return {
          ...prev,
          ...patch,
          targetMinutes: nextMinutes,
          targetSeconds: nextSeconds,
        };
      });
    },
    []
  );

  const setTimerKind = useCallback(
    (kind: FocusTimerKind) => {
      if (timerState.status !== 'idle') {
        notify('info', 'Reset or complete the active timer before changing mode.');
        return;
      }
      setTimerState((prev) => {
        if (kind === 'pomodoro') {
          const mins = workspace.preferences.focusMinutes || 25;
          return {
            ...prev,
            timerKind: 'pomodoro',
            mode: 'focus',
            targetMinutes: mins,
            targetSeconds: mins * 60,
            pomodoroCycle: 1,
            startedAtMs: null,
            segmentStartMs: null,
            accumulatedActiveMs: 0,
          };
        }
        if (kind === 'countdown') {
          const mins = prev.timerKind === 'countdown' ? prev.targetMinutes : 25;
          return {
            ...prev,
            timerKind: 'countdown',
            mode: 'custom',
            targetMinutes: mins,
            targetSeconds: mins * 60,
            startedAtMs: null,
            segmentStartMs: null,
            accumulatedActiveMs: 0,
          };
        }
        return {
          ...prev,
          timerKind: 'stopwatch',
          mode: 'focus',
          targetMinutes: 60,
          targetSeconds: 3600,
          startedAtMs: null,
          segmentStartMs: null,
          accumulatedActiveMs: 0,
        };
      });
    },
    [timerState.status, workspace.preferences.focusMinutes, notify]
  );

  const setCountdownDuration = useCallback(
    (totalSeconds: number) => {
      const clampedSecs = Math.max(10, Math.min(24 * 3600, Math.round(totalSeconds)));
      const mins = Math.max(1, Math.round(clampedSecs / 60));
      setTimerState((prev) => ({
        ...prev,
        timerKind: 'countdown',
        mode: 'custom',
        targetMinutes: mins,
        targetSeconds: clampedSecs,
      }));
    },
    []
  );

  const skipPomodoroPhase = useCallback(() => {
    setTimerState((prev) => {
      const next = getNextPomodoroPhase(
        prev.mode,
        prev.pomodoroCycle,
        prev.cyclesBeforeLongBreak,
        workspace.preferences
      );
      return {
        ...prev,
        timerKind: 'pomodoro',
        status: 'idle',
        mode: next.nextMode,
        pomodoroCycle: next.nextCycle,
        targetMinutes: next.nextMinutes,
        targetSeconds: next.nextMinutes * 60,
        startedAtMs: null,
        segmentStartMs: null,
        accumulatedActiveMs: 0,
      };
    });
  }, [workspace.preferences]);

  const startTimer = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setTimerState((prev) => ({
      ...prev,
      status: 'running',
      startedAtMs: prev.startedAtMs ?? now,
      segmentStartMs: now,
    }));
  }, []);

  const pauseTimer = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setTimerState((prev) => {
      if (prev.status !== 'running' || prev.segmentStartMs === null) return prev;
      return {
        ...prev,
        status: 'paused',
        accumulatedActiveMs: prev.accumulatedActiveMs + Math.max(0, now - prev.segmentStartMs),
        segmentStartMs: null,
      };
    });
  }, []);

  const resumeTimer = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setTimerState((prev) => {
      if (prev.status !== 'paused') return prev;
      return {
        ...prev,
        status: 'running',
        segmentStartMs: now,
      };
    });
  }, []);

  const resetTimer = useCallback(() => {
    setTimerState((prev) => ({
      ...prev,
      status: 'idle',
      startedAtMs: null,
      segmentStartMs: null,
      accumulatedActiveMs: 0,
    }));
  }, []);

  const completeTimerSession = useCallback(
    async (options?: { fromAutoComplete?: boolean }) => {
      if (completingTimerRef.current) return false;
      const now = Date.now();
      const activeMs = computeActiveElapsedMs(timerState, now);

      // Avoid logging empty 0-second accidental clicks; require >=10s unless auto-completed
      if (activeMs < 10_000 && !options?.fromAutoComplete) {
        if (timerState.status !== 'idle') {
          notify('info', 'Run the timer for at least 10 seconds before logging a session.');
        }
        return false;
      }

      const runId = `${timerState.startedAtMs ?? now}_${timerState.mode}_${timerState.timerKind}`;
      if (timerState.lastLoggedRunId === runId) {
        return false;
      }

      completingTimerRef.current = true;
      try {
        const durationMinutes = resolveSessionDurationMinutes(timerState, activeMs);
        const startIso = new Date(timerState.startedAtMs || now - activeMs).toISOString();
        const endIso = new Date(now).toISOString();
        const sessionType: FocusSessionType =
          timerState.timerKind === 'stopwatch' ? 'focus' : timerState.mode;

        const session: FocusSession = {
          id: generateRecordId('fs'),
          ownerId,
          startTime: startIso,
          endTime: endIso,
          localDate: toLocalDateStr(new Date(now)),
          durationMinutes,
          courseId: timerState.courseId,
          taskId: timerState.taskId,
          examTopicId: timerState.examTopicId,
          sessionType,
          timerMode: timerState.timerKind,
          notes: timerState.notes,
        };
        await saveFocusSession(session, true);

        // Update linked task actualMinutes when studying in focus/custom mode
        if (
          timerState.taskId &&
          (sessionType === 'focus' || sessionType === 'custom')
        ) {
          const linkedTask = workspace.tasks.find((t) => t.id === timerState.taskId);
          if (linkedTask) {
            await saveTask(
              {
                ...linkedTask,
                actualMinutes: Math.min(10000, (linkedTask.actualMinutes || 0) + durationMinutes),
              },
              false
            );
          }
        }

        if (options?.fromAutoComplete) {
          playGentleChime();
          if (
            workspace.preferences.browserNotificationsEnabled &&
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification('Study HQ Timer Complete', {
                body: `Logged ${durationMinutes}m ${sessionType.replace('_', ' ')} session.`,
              });
            } catch {
              // ignore
            }
          }
        }

        setTimerState((prev) => {
          if (prev.timerKind === 'pomodoro') {
            const nextPhase = getNextPomodoroPhase(
              prev.mode,
              prev.pomodoroCycle,
              prev.cyclesBeforeLongBreak,
              workspace.preferences
            );
            const autoStart = Boolean(options?.fromAutoComplete && prev.autoTransition);
            const ts = Date.now();
            return {
              ...prev,
              status: autoStart ? 'running' : 'idle',
              mode: nextPhase.nextMode,
              pomodoroCycle: nextPhase.nextCycle,
              targetMinutes: nextPhase.nextMinutes,
              targetSeconds: nextPhase.nextMinutes * 60,
              startedAtMs: autoStart ? ts : null,
              segmentStartMs: autoStart ? ts : null,
              accumulatedActiveMs: 0,
              lastLoggedRunId: runId,
              notes: '',
            };
          }

          return {
            ...prev,
            status: 'idle',
            startedAtMs: null,
            segmentStartMs: null,
            accumulatedActiveMs: 0,
            lastLoggedRunId: runId,
            notes: '',
          };
        });

        notify(
          'success',
          `Logged ${durationMinutes}m ${sessionType.replace('_', ' ')} session.`
        );
        return true;
      } finally {
        completingTimerRef.current = false;
      }
    },
    [
      timerState,
      ownerId,
      saveFocusSession,
      workspace.tasks,
      workspace.preferences,
      saveTask,
      notify,
    ]
  );

  // Auto-complete Pomodoro / Countdown when reaching 00:00
  useEffect(() => {
    if (timerMetrics.isCompletedCountdown) {
      void completeTimerSession({ fromAutoComplete: true });
    }
  }, [timerMetrics.isCompletedCountdown, completeTimerSession]);

  const activeDiagnostic = syncDiagnostic ?? connectionDiagnostic;

  const value: WorkspaceContextValue = {
    authReady,
    user,
    isDemoMode,
    isLoadingData,
    syncStatus,
    syncError: syncError ?? connectionDiagnostic?.userMessage ?? null,
    syncDiagnostic: activeDiagnostic,
    isOnline,
    isCheckingConnection,
    resolvedTheme,
    activeNav,
    setActiveNav,
    selectedCourseId,
    setSelectedCourseId,
    selectedExamId,
    setSelectedExamId,
    calendarJumpRequest,
    navigateToCalendarDate,
    clearCalendarJumpRequest,
    workspace,
    toasts,
    dismissToast,
    notify,
    enterDemoMode,
    exitDemoMode,
    handleSignOut,
    retrySync,
    recheckConnectivity,
    language,
    dir,
    setLanguage,
    assistantName,
    updatePreferences,
    toggleDarkLight,
    saveCalendar,
    deleteCalendar,
    toggleCalendarVisibility,
    restoreAllCalendarsVisibility,
    setDefaultCalendar,
    dueReminders,
    dismissReminderAlert,
    requestBrowserNotifications,
    saveSemester,
    deleteSemester,
    saveCourse,
    deleteCourse,
    saveTask,
    deleteTask,
    bulkCompleteTasks,
    bulkDeleteTasks,
    saveEvent,
    deleteEvent,
    excludeEventOccurrence,
    detachEventOccurrence,
    saveExam,
    deleteExam,
    saveExamTopic,
    deleteExamTopic,
    saveRevisionItem,
    deleteRevisionItem,
    saveFocusSession,
    deleteFocusSession,
    saveNote,
    deleteNote,
    saveWeeklyReflection,
    restoreBackupData,
    loadSampleDataIntoWorkspace,
    timerState,
    timerMetrics,
    timerRemainingSeconds,
    timerElapsedSeconds,
    setTimerConfig,
    setTimerKind,
    setCountdownDuration,
    skipPomodoroPhase,
    startTimer,
    pauseTimer,
    resumeTimer,
    resetTimer,
    completeTimerSession,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}

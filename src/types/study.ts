export type ThemeMode = 'dark' | 'light' | 'system';
export type AccentColor = 'amber' | 'violet' | 'teal' | 'sage';
export type TimeFormat = '12h' | '24h';
export type FirstDayOfWeek = 'sunday' | 'monday';
export type CalendarViewMode = 'day' | 'week' | 'month' | 'year' | 'agenda';
export type AppLanguage = 'en' | 'ar' | 'ckb';

export const DEFAULT_ASSISTANT_NAME = 'Zade';

export type NavSection =
  | 'dashboard'
  | 'assistant'
  | 'tasks'
  | 'calendar'
  | 'courses'
  | 'exams'
  | 'revision'
  | 'focus'
  | 'notes'
  | 'analytics'
  | 'weekly-reset'
  | 'settings';

export type CourseColor = 'amber' | 'violet' | 'teal' | 'sage' | 'blue' | 'rose';
export type CalendarColor =
  | 'amber'
  | 'violet'
  | 'teal'
  | 'sage'
  | 'blue'
  | 'rose'
  | 'orange'
  | 'slate';
export type CalendarColorStyle = 'tinted' | 'bold';

export type CourseStatus = 'active' | 'completed' | 'dropped';
export type SemesterStatus = 'active' | 'archived';

export type TaskCategory =
  | 'assignment'
  | 'reading'
  | 'lab'
  | 'project'
  | 'revision'
  | 'exam_prep'
  | 'admin';

export type PriorityLevel = 'low' | 'medium' | 'high';
export type TaskStatus = 'not_started' | 'in_progress' | 'completed';
export type EnergyLevel = 'low' | 'medium' | 'high';
export type RecurrencePattern = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'custom';

export type CalendarEventType =
  | 'class'
  | 'exam'
  | 'deadline'
  | 'study_session'
  | 'personal'
  | 'other';

export type ExamType = 'midterm' | 'final' | 'quiz' | 'practical' | 'oral' | 'other';
export type ExamStatus = 'upcoming' | 'completed' | 'missed';

export type ExamTopicStatus = 'not_started' | 'learning' | 'needs_review' | 'confident';
export type TopicDifficulty = 'easy' | 'medium' | 'hard';

export type RecallRating = 'again' | 'difficult' | 'good' | 'easy';
export type RevisionConfidence = 'learning' | 'familiar' | 'confident';

export type FocusSessionType = 'focus' | 'short_break' | 'long_break' | 'custom';
export type FocusTimerKind = 'pomodoro' | 'countdown' | 'stopwatch';

export interface UserPreferences {
  ownerId: string;
  themeMode: ThemeMode;
  accentColor: AccentColor;
  timeFormat: TimeFormat;
  firstDayOfWeek: FirstDayOfWeek;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  weeklyStudyTargetMinutes: number;
  activeSemesterId: string;
  compactDensity: boolean;
  defaultCalendarView?: CalendarViewMode;
  calendarStartHour?: number;
  calendarEndHour?: number;
  pomodoroCyclesBeforeLongBreak?: number;
  pomodoroAutoTransition?: boolean;
  defaultReminderMinutes?: number;
  browserNotificationsEnabled?: boolean;
  assistantName?: string;
  language?: AppLanguage;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserCalendar {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  color: CalendarColor;
  customColor?: string; // Optional #RRGGBB hex color or ''
  colorStyle?: CalendarColorStyle; // 'tinted' (default) or 'bold'
  visible: boolean;
  isDefault: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Semester {
  id: string;
  ownerId: string;
  name: string;
  academicYear: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: SemesterStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface CourseAssessment {
  id: string;
  name: string;
  earnedMarks: number | null;
  maxMarks: number;
  weightPercent: number;
}

export interface CourseMaterial {
  id: string;
  title: string;
  kind: 'lecture' | 'reading' | 'slides' | 'repo' | 'other';
  url: string;
  completed: boolean;
}

export interface Course {
  id: string;
  ownerId: string;
  semesterId: string;
  name: string;
  code: string;
  instructor: string;
  credits: number;
  description: string;
  color: CourseColor;
  status: CourseStatus;
  targetGrade: string;
  manualProgressOverride: number;
  useManualProgress: boolean;
  assessments: CourseAssessment[];
  materials: CourseMaterial[];
  createdAt?: string;
  updatedAt?: string;
}

export interface SubtaskItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface Task {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  courseId: string;
  examId: string;
  examTopicId: string;
  category: TaskCategory;
  dueDate: string; // YYYY-MM-DD or ''
  dueTime: string; // HH:MM or ''
  priority: PriorityLevel;
  status: TaskStatus;
  estimatedMinutes: number;
  actualMinutes: number;
  energyRequired: EnergyLevel;
  subtasks: SubtaskItem[];
  tags: string[];
  recurrence: 'none' | 'daily' | 'weekly' | 'biweekly';
  referenceLink: string;
  notes: string;
  completedAt: string;
  sourcePlanKey: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CalendarEvent {
  id: string;
  ownerId: string;
  title: string;
  date: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD or '' (supports multi-day & midnight-crossing)
  startTime: string; // HH:MM or ''
  endTime: string; // HH:MM or ''
  allDay?: boolean;
  eventType: CalendarEventType;
  calendarId?: string;
  color?: CalendarColor | '';
  courseId: string;
  linkedTaskId?: string;
  location: string;
  notes: string;
  reminderMinutes?: number; // -1 for none, 0..1440 for mins before
  recurrence: RecurrencePattern;
  recurrenceUntil: string; // YYYY-MM-DD or ''
  recurrenceInterval?: number; // e.g. 1..52
  recurrenceWeekdays?: number[]; // 0..6 (Sun..Sat) for custom weekly repeats
  excludedDates?: string[]; // YYYY-MM-DD dates excluded from recurrence series
  createdAt?: string;
  updatedAt?: string;
}

export interface Exam {
  id: string;
  ownerId: string;
  name: string;
  courseId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM or ''
  examType: ExamType;
  totalMarks: number;
  targetMarks: number;
  notes: string;
  status: ExamStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExamTopic {
  id: string;
  ownerId: string;
  examId: string;
  courseId: string;
  name: string;
  description: string;
  status: ExamTopicStatus;
  difficulty: TopicDifficulty;
  estimatedMinutes: number;
  actualMinutes: number;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RevisionHistoryEntry {
  date: string; // YYYY-MM-DD
  rating: RecallRating;
  intervalDays: number;
  easeFactor: number;
}

export interface RevisionItem {
  id: string;
  ownerId: string;
  title: string;
  prompt: string;
  answerNotes: string;
  courseId: string;
  examId: string;
  examTopicId: string;
  lastReviewedDate: string; // YYYY-MM-DD or ''
  nextReviewDate: string; // YYYY-MM-DD
  reviewCount: number;
  intervalDays: number;
  easeFactor: number;
  difficultCount: number;
  confidenceRating: RevisionConfidence;
  history: RevisionHistoryEntry[];
  createdAt?: string;
  updatedAt?: string;
}

export interface FocusSession {
  id: string;
  ownerId: string;
  startTime: string; // ISO string
  endTime: string; // ISO string
  localDate: string; // YYYY-MM-DD
  durationMinutes: number;
  courseId: string;
  taskId: string;
  examTopicId: string;
  sessionType: FocusSessionType;
  timerMode?: FocusTimerKind;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Note {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  courseId: string;
  examTopicId: string;
  linkedTaskIds: string[];
  linkedRevisionIds: string[];
  tags: string[];
  referenceUrls: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface WeeklyReflection {
  id: string;
  ownerId: string;
  weekStart: string; // YYYY-MM-DD
  wentWell: string;
  wasDifficult: string;
  changeNextWeek: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface StudyWorkspaceData {
  preferences: UserPreferences;
  calendars: UserCalendar[];
  semesters: Semester[];
  courses: Course[];
  tasks: Task[];
  events: CalendarEvent[];
  exams: Exam[];
  examTopics: ExamTopic[];
  revisionItems: RevisionItem[];
  focusSessions: FocusSession[];
  notes: Note[];
  weeklyReflections: WeeklyReflection[];
}

export interface StudyHQBackup {
  app: 'Study HQ';
  version: '1.0.0' | '1.1.0';
  exportedAt: string;
  data: Omit<StudyWorkspaceData, 'preferences' | 'calendars'> & {
    preferences: Omit<UserPreferences, 'ownerId' | 'createdAt' | 'updatedAt'>;
    calendars?: UserCalendar[];
  };
}

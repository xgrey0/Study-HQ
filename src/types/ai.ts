import type {
  CalendarColor,
  CalendarEventType,
  CalendarViewMode,
  EnergyLevel,
  PriorityLevel,
  TaskCategory,
  TaskStatus,
} from './study';

export type ProposedActionKind =
  | 'create_task'
  | 'update_task'
  | 'mark_task_completed'
  | 'create_calendar_event'
  | 'update_calendar_event'
  | 'reschedule_calendar_event'
  | 'create_study_plan'
  | 'create_multiple_study_sessions'
  | 'update_study_preferences';

export interface ProposedSessionDraft {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  courseId?: string;
  calendarId?: string;
  eventType?: CalendarEventType;
  location?: string;
  notes?: string;
  linkedTaskId?: string;
  warnings?: string[];
  included?: boolean;
}

export interface CreateTaskPayload {
  title: string;
  description?: string;
  courseId?: string;
  examId?: string;
  category?: TaskCategory;
  dueDate?: string;
  dueTime?: string;
  priority?: PriorityLevel;
  status?: TaskStatus;
  estimatedMinutes?: number;
  energyRequired?: EnergyLevel;
  notes?: string;
}

export interface UpdateTaskPayload {
  taskId: string;
  currentTitle?: string;
  title?: string;
  description?: string;
  courseId?: string;
  dueDate?: string;
  dueTime?: string;
  priority?: PriorityLevel;
  status?: TaskStatus;
  estimatedMinutes?: number;
  energyRequired?: EnergyLevel;
  notes?: string;
}

export interface MarkTaskCompletedPayload {
  taskId: string;
  title: string;
  completed?: boolean;
}

export interface CreateCalendarEventPayload {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  allDay?: boolean;
  eventType: CalendarEventType;
  calendarId?: string;
  color?: CalendarColor | '';
  courseId?: string;
  linkedTaskId?: string;
  location?: string;
  notes?: string;
}

export interface UpdateCalendarEventPayload {
  eventId: string;
  currentTitle?: string;
  currentEventType?: CalendarEventType;
  allowModifyProtectedEvent?: boolean;
  title?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  eventType?: CalendarEventType;
  calendarId?: string;
  courseId?: string;
  location?: string;
  notes?: string;
}

export interface RescheduleCalendarEventPayload {
  eventId: string;
  currentTitle?: string;
  currentEventType?: CalendarEventType;
  fromDate?: string;
  fromStartTime?: string;
  fromEndTime?: string;
  date: string;
  startTime: string;
  endTime: string;
  allowModifyProtectedEvent?: boolean;
  reason?: string;
}

export interface CreateStudyPlanPayload {
  goalSummary: string;
  sessions: ProposedSessionDraft[];
  tasks?: CreateTaskPayload[];
}

export interface CreateMultipleStudySessionsPayload {
  sessions: ProposedSessionDraft[];
}

export interface UpdateStudyPreferencesPayload {
  focusMinutes?: number;
  shortBreakMinutes?: number;
  longBreakMinutes?: number;
  weeklyStudyTargetMinutes?: number;
  calendarStartHour?: number;
  calendarEndHour?: number;
  defaultCalendarView?: CalendarViewMode;
  defaultReminderMinutes?: number;
}

export interface ProposedActionItem {
  id: string;
  kind: ProposedActionKind;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  warnings?: string[];
  blockedReason?: string;
  status: 'pending' | 'applied' | 'failed' | 'cancelled';
  resultMessage?: string;
}

export interface ToolTraceItem {
  name: string;
  summary: string;
  readOnly: boolean;
}

export interface ActionExecutionResult {
  proposalId: string;
  kind: ProposedActionKind;
  title: string;
  ok: boolean;
  message: string;
  createdIds?: string[];
  updatedIds?: string[];
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  toolTraces?: ToolTraceItem[];
  proposals?: ProposedActionItem[];
  executionResults?: ActionExecutionResult[];
}

export interface AiConversation {
  id: string;
  ownerId: string;
  title: string;
  messages: AiChatMessage[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AiHealthResponse {
  configured: boolean;
  provider: 'gemini' | 'openai';
  model: string;
  liveModel?: string;
  message?: string;
}

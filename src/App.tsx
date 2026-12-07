/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SkeletonBlock } from './components/UIPrimitives';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { AnalyticsPage } from './features/analytics/AnalyticsPage';
import { AiAssistantPage } from './features/assistant/AiAssistantPage';
import { CalendarPage } from './features/calendar/CalendarPage';
import { EventFormModal } from './features/calendar/EventFormModal';
import { CourseFormModal } from './features/courses/CourseFormModal';
import { CoursesPage } from './features/courses/CoursesPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { ExamCenterPage } from './features/exams/ExamCenterPage';
import { ExamFormModal } from './features/exams/ExamFormModal';
import { FocusRoomPage } from './features/focus/FocusRoomPage';
import { KnowledgeVaultPage } from './features/notes/KnowledgeVaultPage';
import { RevisionEnginePage } from './features/revision/RevisionEnginePage';
import { SettingsPage } from './features/settings/SettingsPage';
import { TaskFormModal } from './features/tasks/TaskFormModal';
import { TaskNavigatorPage } from './features/tasks/TaskNavigatorPage';
import { WeeklyResetPage } from './features/weekly/WeeklyResetPage';

const StudyHQShellRouter: React.FC = () => {
  const {
    authReady,
    user,
    isDemoMode,
    isLoadingData,
    activeNav,
    setActiveNav,
    workspace,
  } = useWorkspace();

  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [quickExamOpen, setQuickExamOpen] = useState(false);
  const [quickEventOpen, setQuickEventOpen] = useState(false);
  const [quickCourseOpen, setQuickCourseOpen] = useState(false);

  if (!authReady) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: 'var(--bg-main)', color: 'var(--text-primary)' }}
      >
        <div className="w-full max-w-md space-y-4">
          <div className="font-editorial text-2xl font-semibold">Study HQ</div>
          <SkeletonBlock className="h-32 w-full" />
          <SkeletonBlock className="h-20 w-full" />
        </div>
      </div>
    );
  }

  if (!isDemoMode && (!user || !user.emailVerified)) {
    return <AuthScreen />;
  }

  const handleQuickAdd = (kind: 'task' | 'exam' | 'event' | 'course' | 'note' | 'focus') => {
    if (kind === 'task') setQuickTaskOpen(true);
    else if (kind === 'exam') setQuickExamOpen(true);
    else if (kind === 'event') setQuickEventOpen(true);
    else if (kind === 'course') setQuickCourseOpen(true);
    else if (kind === 'note') setActiveNav('notes');
    else if (kind === 'focus') setActiveNav('focus');
  };

  const activeSemesterId =
    workspace.preferences.activeSemesterId ||
    workspace.semesters.find((s) => s.status === 'active')?.id ||
    workspace.semesters[0]?.id ||
    '';

  const renderPage = () => {
    if (isLoadingData && !isDemoMode && workspace.courses.length === 0 && workspace.tasks.length === 0) {
      return (
        <div className="space-y-4">
          <SkeletonBlock className="h-44 w-full" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
          </div>
          <SkeletonBlock className="h-64 w-full" />
        </div>
      );
    }

    switch (activeNav) {
      case 'dashboard':
        return <DashboardPage onQuickAdd={handleQuickAdd} />;
      case 'assistant':
        return <AiAssistantPage />;
      case 'tasks':
        return <TaskNavigatorPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'courses':
        return <CoursesPage />;
      case 'exams':
        return <ExamCenterPage />;
      case 'revision':
        return <RevisionEnginePage />;
      case 'focus':
        return <FocusRoomPage />;
      case 'notes':
        return <KnowledgeVaultPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'weekly-reset':
        return <WeeklyResetPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage onQuickAdd={handleQuickAdd} />;
    }
  };

  return (
    <AppShell onQuickAdd={handleQuickAdd}>
      {renderPage()}

      <TaskFormModal
        open={quickTaskOpen}
        initialTask={null}
        onClose={() => setQuickTaskOpen(false)}
      />
      <ExamFormModal
        open={quickExamOpen}
        initialExam={null}
        onClose={() => setQuickExamOpen(false)}
      />
      <EventFormModal
        open={quickEventOpen}
        initialEvent={null}
        onClose={() => setQuickEventOpen(false)}
      />
      <CourseFormModal
        open={quickCourseOpen}
        initialCourse={null}
        defaultSemesterId={activeSemesterId}
        onClose={() => setQuickCourseOpen(false)}
      />
    </AppShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <StudyHQShellRouter />
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}

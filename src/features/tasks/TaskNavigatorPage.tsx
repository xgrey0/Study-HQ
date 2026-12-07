import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  ExternalLink,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  ConfirmDialog,
  CourseLabel,
  EmptyState,
} from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import { isTaskOverdue, recommendTasks } from '../../lib/academics';
import {
  addDays,
  formatShortDate,
  formatTimeDisplay,
  toLocalDateStr,
} from '../../lib/dateUtils';
import type { EnergyLevel, Task, TaskCategory, TaskStatus } from '../../types/study';
import { TaskFormModal } from './TaskFormModal';

export const TaskNavigatorPage: React.FC = () => {
  const {
    workspace,
    saveTask,
    deleteTask,
    bulkCompleteTasks,
    bulkDeleteTasks,
    notify,
  } = useWorkspace();

  const todayStr = toLocalDateStr(new Date());
  const courseMap = useMemo(
    () => new Map(workspace.courses.map((c) => [c.id, c])),
    [workspace.courses]
  );

  // Search, Filters, Sort, Group
  const [search, setSearch] = useState('');
  const [filterCourse, setFilterCourse] = useState('all');
  const [filterCategory, setFilterCategory] = useState<'all' | TaskCategory>('all');
  const [filterPriority, setFilterPriority] = useState<'all' | 'low' | 'medium' | 'high'>('all');
  const [filterStatus, setFilterStatus] = useState<'open' | 'all' | 'completed' | 'overdue'>('open');
  const [filterDateRange, setFilterDateRange] = useState<'all' | 'today' | 'week' | 'overdue'>('all');
  const [sortBy, setSortBy] = useState<'deadline' | 'priority' | 'created' | 'title'>('deadline');
  const [groupBy, setGroupBy] = useState<'none' | 'status' | 'course' | 'deadline'>('status');

  // Smart Task Selection panel
  const [showSmartPicker, setShowSmartPicker] = useState(false);
  const [availMinutes, setAvailMinutes] = useState(30);
  const [energyLevel, setEnergyLevel] = useState<EnergyLevel>('medium');
  const [preferredCourseId, setPreferredCourseId] = useState('');

  // Bulk selection & modals
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  const smartRecommendations = useMemo(
    () =>
      showSmartPicker
        ? recommendTasks(workspace.tasks, {
            availableMinutes: availMinutes,
            energyLevel,
            preferredCourseId: preferredCourseId || undefined,
            todayStr,
          })
        : [],
    [showSmartPicker, workspace.tasks, availMinutes, energyLevel, preferredCourseId, todayStr]
  );

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const weekEnd = addDays(todayStr, 7);

    const list = workspace.tasks.filter((task) => {
      if (q) {
        const hay = `${task.title} ${task.description} ${task.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filterCourse !== 'all' && task.courseId !== filterCourse) return false;
      if (filterCategory !== 'all' && task.category !== filterCategory) return false;
      if (filterPriority !== 'all' && task.priority !== filterPriority) return false;

      if (filterStatus === 'open' && task.status === 'completed') return false;
      if (filterStatus === 'completed' && task.status !== 'completed') return false;
      if (filterStatus === 'overdue' && !isTaskOverdue(task, todayStr)) return false;

      if (filterDateRange === 'today' && task.dueDate !== todayStr) return false;
      if (
        filterDateRange === 'week' &&
        (!task.dueDate || task.dueDate < todayStr || task.dueDate > weekEnd)
      ) {
        return false;
      }
      if (filterDateRange === 'overdue' && !isTaskOverdue(task, todayStr)) return false;

      return true;
    });

    const priorityRank = { high: 0, medium: 1, low: 2 };
    return list.sort((a, b) => {
      if (sortBy === 'deadline') {
        const da = a.dueDate || '9999-99-99';
        const db = b.dueDate || '9999-99-99';
        if (da !== db) return da.localeCompare(db);
        return priorityRank[a.priority] - priorityRank[b.priority];
      }
      if (sortBy === 'priority') {
        return priorityRank[a.priority] - priorityRank[b.priority];
      }
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [
    workspace.tasks,
    search,
    filterCourse,
    filterCategory,
    filterPriority,
    filterStatus,
    filterDateRange,
    sortBy,
    todayStr,
  ]);

  const groupedTasks = useMemo(() => {
    if (groupBy === 'none') {
      return [{ key: 'all', label: `Tasks (${filteredTasks.length})`, items: filteredTasks }];
    }

    const groups = new Map<string, { label: string; items: Task[] }>();
    for (const task of filteredTasks) {
      let key = 'other';
      let label = 'Other';
      if (groupBy === 'status') {
        key = task.status;
        label =
          task.status === 'in_progress'
            ? 'In Progress'
            : task.status === 'not_started'
              ? 'Not Started'
              : 'Completed';
      } else if (groupBy === 'course') {
        const c = courseMap.get(task.courseId);
        key = c ? c.id : 'unassigned';
        label = c ? `${c.code} — ${c.name}` : 'General / Unassigned';
      } else if (groupBy === 'deadline') {
        if (task.status === 'completed') {
          key = 'completed';
          label = 'Completed';
        } else if (isTaskOverdue(task, todayStr)) {
          key = '0_overdue';
          label = 'Overdue';
        } else if (task.dueDate === todayStr) {
          key = '1_today';
          label = 'Due Today';
        } else if (task.dueDate && task.dueDate <= addDays(todayStr, 7)) {
          key = '2_week';
          label = 'Next 7 Days';
        } else {
          key = '3_later';
          label = 'Later / Unscheduled';
        }
      }
      if (!groups.has(key)) groups.set(key, { label, items: [] });
      groups.get(key)!.items.push(task);
    }

    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, val]) => ({ key, ...val }));
  }, [filteredTasks, groupBy, courseMap, todayStr]);

  const handleToggleComplete = async (task: Task) => {
    const nextStatus: TaskStatus = task.status === 'completed' ? 'not_started' : 'completed';
    await saveTask(
      {
        ...task,
        status: nextStatus,
        completedAt: nextStatus === 'completed' ? new Date().toISOString() : '',
      },
      false
    );
    notify(
      'success',
      nextStatus === 'completed' ? `Completed "${task.title}".` : `Reopened "${task.title}".`
    );
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openTasksCount = workspace.tasks.filter((t) => t.status !== 'completed').length;
  const overdueCount = workspace.tasks.filter((t) => isTaskOverdue(t, todayStr)).length;
  const completedCount = workspace.tasks.filter((t) => t.status === 'completed').length;

  return (
    <div className="space-y-6">
      {/* Header Summary & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          <span>{openTasksCount} open</span>
          <span aria-hidden="true">·</span>
          <span style={{ color: overdueCount > 0 ? 'var(--status-danger)' : 'var(--text-secondary)' }}>
            {overdueCount} overdue
          </span>
          <span aria-hidden="true">·</span>
          <span>{completedCount} completed</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowSmartPicker((v) => !v)}
            className="min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: showSmartPicker ? 'var(--accent-soft)' : 'var(--bg-card)',
              borderColor: showSmartPicker ? 'var(--accent-primary)' : 'var(--border-subtle)',
              color: showSmartPicker ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
          >
            <Sparkles className="w-4 h-4" />
            <span>Smart Task Selector</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
            className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Optional Rule-Based Smart Task Recommendation Panel */}
      {showSmartPicker ? (
        <section
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-lg font-semibold">What fits right now?</h2>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Matches your available time, current energy, preferred course, and urgent deadlines using deterministic scoring.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="smart-mins" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Available Time
              </label>
              <select
                id="smart-mins"
                value={availMinutes}
                onChange={(e) => setAvailMinutes(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>1 hour</option>
                <option value={90}>90 minutes</option>
                <option value={120}>2 hours+</option>
              </select>
            </div>

            <div>
              <label htmlFor="smart-energy" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Current Energy
              </label>
              <select
                id="smart-energy"
                value={energyLevel}
                onChange={(e) => setEnergyLevel(e.target.value as EnergyLevel)}
                className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="low">Low energy (light review / admin)</option>
                <option value="medium">Medium energy</option>
                <option value="high">High energy (deep coding / proofs)</option>
              </select>
            </div>

            <div>
              <label htmlFor="smart-course" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Preferred Course
              </label>
              <select
                id="smart-course"
                value={preferredCourseId}
                onChange={(e) => setPreferredCourseId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">Any course</option>
                {workspace.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {smartRecommendations.length === 0 ? (
            <p className="text-xs py-2" style={{ color: 'var(--text-secondary)' }}>
              No open tasks fit within {availMinutes} minutes at {energyLevel} energy. Try increasing your time window or adjusting energy.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {smartRecommendations.map(({ task, reasons }) => {
                const course = courseMap.get(task.courseId);
                return (
                  <div
                    key={task.id}
                    className="rounded-xl border p-3.5 flex items-start justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{task.title}</div>
                      <div className="text-xs mt-1 flex flex-wrap items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                        {course ? <CourseLabel code={course.code} color={course.color} /> : null}
                        {course ? <span aria-hidden="true">·</span> : null}
                        <span className="font-mono tabular-nums">{task.estimatedMinutes}m</span>
                        <span aria-hidden="true">·</span>
                        <span>{reasons.join(' · ')}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleComplete(task)}
                      className="min-h-[38px] px-3 rounded-lg border text-xs font-medium shrink-0 cursor-pointer"
                      style={{
                        borderColor: 'var(--border-strong)',
                        backgroundColor: 'var(--bg-card)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      Done
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* Search & Filter Toolbar */}
      <section
        className="rounded-2xl border p-4 space-y-3"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="search"
              aria-label="Search tasks"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks by title, description, or tag..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl border overflow-x-auto" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            {(
              [
                { id: 'open', label: 'Open' },
                { id: 'overdue', label: 'Overdue' },
                { id: 'completed', label: 'Completed' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className="px-3 py-1.5 min-h-[40px] rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                style={{
                  backgroundColor: filterStatus === tab.id ? 'var(--bg-card)' : 'transparent',
                  color: filterStatus === tab.id ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <select
            aria-label="Filter by course"
            value={filterCourse}
            onChange={(e) => setFilterCourse(e.target.value)}
            className="min-h-[44px] px-2.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">All Courses</option>
            {workspace.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value as 'all' | TaskCategory)}
            className="min-h-[44px] px-2.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">All Categories</option>
            <option value="assignment">Assignment</option>
            <option value="lab">Lab</option>
            <option value="reading">Reading</option>
            <option value="project">Project</option>
            <option value="revision">Revision</option>
            <option value="exam_prep">Exam Prep</option>
            <option value="admin">Admin</option>
          </select>

          <select
            aria-label="Filter by priority"
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value as typeof filterPriority)}
            className="min-h-[44px] px-2.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">All Priorities</option>
            <option value="high">High Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="low">Low Priority</option>
          </select>

          <select
            aria-label="Filter by date range"
            value={filterDateRange}
            onChange={(e) => setFilterDateRange(e.target.value as typeof filterDateRange)}
            className="min-h-[44px] px-2.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">Any Date</option>
            <option value="today">Due Today</option>
            <option value="week">Next 7 Days</option>
            <option value="overdue">Overdue Only</option>
          </select>

          <select
            aria-label="Sort tasks by"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="min-h-[44px] px-2.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="deadline">Sort: Deadline</option>
            <option value="priority">Sort: Priority</option>
            <option value="created">Sort: Created</option>
            <option value="title">Sort: Title</option>
          </select>

          <select
            aria-label="Group tasks by"
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as typeof groupBy)}
            className="min-h-[44px] px-2.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="status">Group: Status</option>
            <option value="deadline">Group: Deadline</option>
            <option value="course">Group: Course</option>
            <option value="none">No Grouping</option>
          </select>
        </div>
      </section>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 ? (
        <div
          className="rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-primary)',
          }}
        >
          <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            {selectedIds.size} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await bulkCompleteTasks(Array.from(selectedIds));
                setSelectedIds(new Set());
                notify('success', 'Selected tasks marked completed.');
              }}
              className="min-h-[38px] px-3 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-foreground)',
              }}
            >
              Complete Selected
            </button>
            <button
              type="button"
              onClick={() => setBulkDeleteConfirm(true)}
              className="min-h-[38px] px-3 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--status-danger)' }}
            >
              Delete Selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="min-h-[38px] px-3 rounded-xl text-xs font-medium border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}

      {/* Task Groups */}
      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={<SlidersHorizontal className="w-5 h-5" />}
          title="No matching tasks"
          description={
            workspace.tasks.length === 0
              ? 'Add your first assignment, lab, or study task to start organizing your semester.'
              : 'No tasks match your active search or filter settings.'
          }
          actionLabel="Create Task"
          onAction={() => {
            setEditingTask(null);
            setModalOpen(true);
          }}
        />
      ) : (
        <div className="space-y-6">
          {groupedTasks.map((group) => (
            <section key={group.key} className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold tracking-wide" style={{ color: 'var(--text-secondary)' }}>
                  {group.label} · {group.items.length}
                </h2>
              </div>

              <div
                className="rounded-2xl border divide-y overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {group.items.map((task) => {
                  const overdue = isTaskOverdue(task, todayStr);
                  const course = courseMap.get(task.courseId);
                  const isExpanded = expandedTaskId === task.id;
                  const completedSubs = task.subtasks.filter((s) => s.completed).length;

                  return (
                    <div
                      key={task.id}
                      className="p-4 transition-colors"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(task.id)}
                          onChange={() => toggleSelectId(task.id)}
                          aria-label={`Select "${task.title}" for bulk action`}
                          className="mt-1.5 w-4 h-4 shrink-0 cursor-pointer"
                        />

                        <button
                          type="button"
                          onClick={() => void handleToggleComplete(task)}
                          aria-label={
                            task.status === 'completed'
                              ? `Reopen "${task.title}"`
                              : `Mark "${task.title}" completed`
                          }
                          className="mt-0.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg cursor-pointer shrink-0"
                          style={{
                            color:
                              task.status === 'completed'
                                ? 'var(--status-success)'
                                : overdue
                                  ? 'var(--status-danger)'
                                  : 'var(--text-muted)',
                          }}
                        >
                          {task.status === 'completed' ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Circle className="w-5 h-5" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                              className={`text-left text-sm sm:text-base font-medium cursor-pointer ${
                                task.status === 'completed' ? 'line-through opacity-60' : ''
                              }`}
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {task.title}
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTask(task);
                                  setModalOpen(true);
                                }}
                                aria-label={`Edit "${task.title}"`}
                                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center cursor-pointer"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(task)}
                                aria-label={`Delete "${task.title}"`}
                                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center cursor-pointer"
                                style={{ color: 'var(--status-danger)' }}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Zero-Pill Clean Unboxed Metadata Row */}
                          <div
                            className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {course ? <CourseLabel code={course.code} color={course.color} /> : null}
                            {course ? <span aria-hidden="true">·</span> : null}
                            <span className="capitalize">{task.category.replace('_', ' ')}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              style={{
                                color:
                                  task.priority === 'high'
                                    ? 'var(--status-warning)'
                                    : 'var(--text-secondary)',
                              }}
                            >
                              {task.priority} priority
                            </span>
                            {task.dueDate ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className="font-mono tabular-nums font-medium"
                                  style={{
                                    color: overdue ? 'var(--status-danger)' : 'var(--text-primary)',
                                  }}
                                >
                                  {overdue ? 'Overdue · ' : ''}
                                  {formatShortDate(task.dueDate)}
                                  {task.dueTime
                                    ? ` ${formatTimeDisplay(task.dueTime, workspace.preferences.timeFormat)}`
                                    : ''}
                                </span>
                              </>
                            ) : null}
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Clock className="w-3 h-3" />
                              {task.estimatedMinutes}m est
                            </span>
                            {task.subtasks.length > 0 ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {completedSubs}/{task.subtasks.length} steps
                                </span>
                              </>
                            ) : null}
                            {task.tags.length > 0 ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{task.tags.map((tg) => `#${tg}`).join(' ')}</span>
                              </>
                            ) : null}
                          </div>

                          {/* Expanded Task Details */}
                          {isExpanded ? (
                            <div
                              className="mt-3 pt-3 border-t space-y-2.5 text-xs"
                              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                            >
                              {task.description ? <p className="leading-relaxed">{task.description}</p> : null}
                              {task.notes ? (
                                <p>
                                  <strong style={{ color: 'var(--text-primary)' }}>Notes:</strong> {task.notes}
                                </p>
                              ) : null}
                              {task.referenceLink ? (
                                <a
                                  href={task.referenceLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 underline"
                                  style={{ color: 'var(--accent-primary)' }}
                                >
                                  <span>Open reference link</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : null}
                              {task.subtasks.length > 0 ? (
                                <div className="space-y-1.5 pt-1">
                                  {task.subtasks.map((st) => (
                                    <label key={st.id} className="flex items-center gap-2 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={st.completed}
                                        onChange={() => {
                                          const updatedSubtasks = task.subtasks.map((item) =>
                                            item.id === st.id
                                              ? { ...item, completed: !item.completed }
                                              : item
                                          );
                                          void saveTask({ ...task, subtasks: updatedSubtasks }, false);
                                        }}
                                      />
                                      <span className={st.completed ? 'line-through opacity-60' : ''}>
                                        {st.title}
                                      </span>
                                    </label>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <TaskFormModal
        open={modalOpen}
        initialTask={editingTask}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Task"
        message={`Are you sure you want to delete "${deleteTarget?.title || ''}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await deleteTask(target.id);
          notify('success', 'Task deleted.');
        }}
      />

      <ConfirmDialog
        open={bulkDeleteConfirm}
        title="Delete Selected Tasks"
        message={`Delete ${selectedIds.size} selected tasks permanently?`}
        onCancel={() => setBulkDeleteConfirm(false)}
        onConfirm={async () => {
          const ids = Array.from(selectedIds);
          setBulkDeleteConfirm(false);
          setSelectedIds(new Set());
          await bulkDeleteTasks(ids);
          notify('success', `${ids.length} tasks deleted.`);
        }}
      />
    </div>
  );
};

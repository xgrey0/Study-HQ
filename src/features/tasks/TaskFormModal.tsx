import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ModalDialog } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  FIELD_LIMITS,
  generateRecordId,
  isValidDateInput,
  isValidSafeUrl,
  isValidTimeInput,
  sanitizeStringList,
} from '../../lib/validation';
import type {
  EnergyLevel,
  PriorityLevel,
  SubtaskItem,
  Task,
  TaskCategory,
  TaskStatus,
} from '../../types/study';

interface TaskFormModalProps {
  open: boolean;
  initialTask: Task | null;
  defaultCourseId?: string;
  defaultDueDate?: string;
  onClose: () => void;
}

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  open,
  initialTask,
  defaultCourseId = '',
  defaultDueDate = '',
  onClose,
}) => {
  const { workspace, saveTask, notify } = useWorkspace();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [courseId, setCourseId] = useState('');
  const [examId, setExamId] = useState('');
  const [category, setCategory] = useState<TaskCategory>('assignment');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [status, setStatus] = useState<TaskStatus>('not_started');
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [actualMinutes, setActualMinutes] = useState(0);
  const [energyRequired, setEnergyRequired] = useState<EnergyLevel>('medium');
  const [recurrence, setRecurrence] = useState<Task['recurrence']>('none');
  const [tagsText, setTagsText] = useState('');
  const [referenceLink, setReferenceLink] = useState('');
  const [notes, setNotes] = useState('');
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialTask) {
      setTitle(initialTask.title);
      setDescription(initialTask.description);
      setCourseId(initialTask.courseId);
      setExamId(initialTask.examId);
      setCategory(initialTask.category);
      setDueDate(initialTask.dueDate);
      setDueTime(initialTask.dueTime);
      setPriority(initialTask.priority);
      setStatus(initialTask.status);
      setEstimatedMinutes(initialTask.estimatedMinutes);
      setActualMinutes(initialTask.actualMinutes);
      setEnergyRequired(initialTask.energyRequired);
      setRecurrence(initialTask.recurrence);
      setTagsText(initialTask.tags.join(', '));
      setReferenceLink(initialTask.referenceLink);
      setNotes(initialTask.notes);
      setSubtasks(initialTask.subtasks);
    } else {
      setTitle('');
      setDescription('');
      setCourseId(defaultCourseId);
      setExamId('');
      setCategory('assignment');
      setDueDate(defaultDueDate);
      setDueTime('');
      setPriority('medium');
      setStatus('not_started');
      setEstimatedMinutes(45);
      setActualMinutes(0);
      setEnergyRequired('medium');
      setRecurrence('none');
      setTagsText('');
      setReferenceLink('');
      setNotes('');
      setSubtasks([]);
    }
    setNewSubtaskTitle('');
  }, [open, initialTask, defaultCourseId, defaultDueDate]);

  const handleAddSubtask = () => {
    const clean = newSubtaskTitle.trim();
    if (!clean || subtasks.length >= FIELD_LIMITS.maxSubtasks) return;
    setSubtasks((prev) => [...prev, { id: generateRecordId('sub'), title: clean, completed: false }]);
    setNewSubtaskTitle('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Task title is required.');
      return;
    }
    if (cleanTitle.length > FIELD_LIMITS.taskTitle) {
      setError(`Task title must be ${FIELD_LIMITS.taskTitle} characters or less.`);
      return;
    }
    if (!isValidDateInput(dueDate)) {
      setError('Due date must be a valid YYYY-MM-DD date.');
      return;
    }
    if (!isValidTimeInput(dueTime)) {
      setError('Due time must be HH:MM.');
      return;
    }
    if (!isValidSafeUrl(referenceLink)) {
      setError('Reference link must begin with http:// or https://.');
      return;
    }

    const tags = sanitizeStringList(
      tagsText.split(',').map((s) => s.trim()),
      FIELD_LIMITS.maxTags,
      40
    );

    const nowIso = new Date().toISOString();
    const record: Task = {
      id: initialTask ? initialTask.id : generateRecordId('task'),
      ownerId: initialTask?.ownerId || '',
      title: cleanTitle,
      description: description.trim().slice(0, FIELD_LIMITS.taskDescription),
      courseId,
      examId,
      examTopicId: initialTask?.examTopicId || '',
      category,
      dueDate,
      dueTime,
      priority,
      status,
      estimatedMinutes: Math.max(0, Math.min(1440, Number(estimatedMinutes) || 0)),
      actualMinutes: Math.max(0, Math.min(10000, Number(actualMinutes) || 0)),
      energyRequired,
      subtasks,
      tags,
      recurrence,
      referenceLink: referenceLink.trim().slice(0, FIELD_LIMITS.referenceLink),
      notes: notes.trim().slice(0, FIELD_LIMITS.taskNotes),
      completedAt:
        status === 'completed'
          ? initialTask?.completedAt || nowIso
          : '',
      sourcePlanKey: initialTask?.sourcePlanKey || '',
    };

    setSaving(true);
    try {
      await saveTask(record, !initialTask);
      notify('success', initialTask ? 'Task updated.' : 'Task created.');
      onClose();
    } catch {
      // handled in context
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={initialTask ? 'Edit Task' : 'New Task'}
      subtitle="Assignments, readings, labs, or revision items"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="task-title" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Title *
          </label>
          <input
            id="task-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Implement Dijkstra shortest-path lab"
            className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="task-course" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Course
            </label>
            <select
              id="task-course"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">General / Unassigned</option>
              {workspace.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="task-category" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Category
            </label>
            <select
              id="task-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskCategory)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="assignment">Assignment</option>
              <option value="lab">Lab</option>
              <option value="reading">Reading</option>
              <option value="project">Project</option>
              <option value="revision">Revision</option>
              <option value="exam_prep">Exam Prep</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="col-span-2 sm:col-span-2">
            <label htmlFor="task-due-date" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Due Date
            </label>
            <input
              id="task-due-date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div className="col-span-2 sm:col-span-2">
            <label htmlFor="task-due-time" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Due Time (Optional)
            </label>
            <input
              id="task-due-time"
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label htmlFor="task-priority" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Priority
            </label>
            <select
              id="task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as PriorityLevel)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>

          <div>
            <label htmlFor="task-status" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Status
            </label>
            <select
              id="task-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="not_started">Not Started</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div>
            <label htmlFor="task-energy" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Energy
            </label>
            <select
              id="task-energy"
              value={energyRequired}
              onChange={(e) => setEnergyRequired(e.target.value as EnergyLevel)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>

          <div>
            <label htmlFor="task-est" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Est. Mins
            </label>
            <input
              id="task-est"
              type="number"
              min={0}
              max={1440}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="task-exam" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Linked Exam (Optional)
            </label>
            <select
              id="task-exam"
              value={examId}
              onChange={(e) => setExamId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">None</option>
              {workspace.exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="task-actual" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Actual Mins Spent
            </label>
            <input
              id="task-actual"
              type="number"
              min={0}
              max={10000}
              value={actualMinutes}
              onChange={(e) => setActualMinutes(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="task-recurrence" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Recurrence
            </label>
            <select
              id="task-recurrence"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as Task['recurrence'])}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="none">One-time</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Biweekly</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="task-desc" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Description
          </label>
          <textarea
            id="task-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Scope, acceptance criteria, or deliverables..."
            className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        {/* Subtasks */}
        <div>
          <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Subtasks ({subtasks.length})
          </label>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={newSubtaskTitle}
              onChange={(e) => setNewSubtaskTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSubtask();
                }
              }}
              placeholder="Add a subtask step..."
              className="flex-1 min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={handleAddSubtask}
              className="min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
          {subtasks.length > 0 ? (
            <ul className="space-y-1.5">
              {subtasks.map((st) => (
                <li
                  key={st.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <label className="flex items-center gap-2 cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      checked={st.completed}
                      onChange={() =>
                        setSubtasks((prev) =>
                          prev.map((item) =>
                            item.id === st.id ? { ...item, completed: !item.completed } : item
                          )
                        )
                      }
                    />
                    <span className={st.completed ? 'line-through opacity-60 truncate' : 'truncate'}>
                      {st.title}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setSubtasks((prev) => prev.filter((item) => item.id !== st.id))}
                    aria-label={`Remove subtask ${st.title}`}
                    className="p-1 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="task-tags" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Tags (comma separated)
            </label>
            <input
              id="task-tags"
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="graphs, midterm, lab"
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="task-link" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Reference Link
            </label>
            <input
              id="task-link"
              type="url"
              value={referenceLink}
              onChange={(e) => setReferenceLink(e.target.value)}
              placeholder="https://..."
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <div>
          <label htmlFor="task-notes" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Notes
          </label>
          <textarea
            id="task-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Quick reminders or hints..."
            className="w-full px-3.5 py-2 rounded-xl border text-sm"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        {error ? (
          <div
            role="alert"
            className="text-xs rounded-xl p-3 border"
            style={{
              backgroundColor: 'var(--status-danger-soft)',
              borderColor: 'var(--status-danger)',
              color: 'var(--status-danger)',
            }}
          >
            {error}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-xl text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            {saving ? 'Saving...' : initialTask ? 'Save Changes' : 'Create Task'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};

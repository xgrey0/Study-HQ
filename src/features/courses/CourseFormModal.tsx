import React, { useEffect, useState } from 'react';
import { ModalDialog } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import { FIELD_LIMITS, generateRecordId } from '../../lib/validation';
import type { Course, CourseColor, CourseStatus } from '../../types/study';

interface CourseFormModalProps {
  open: boolean;
  initialCourse: Course | null;
  defaultSemesterId: string;
  onClose: () => void;
}

export const CourseFormModal: React.FC<CourseFormModalProps> = ({
  open,
  initialCourse,
  defaultSemesterId,
  onClose,
}) => {
  const { workspace, saveCourse, notify } = useWorkspace();

  const [semesterId, setSemesterId] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [instructor, setInstructor] = useState('');
  const [credits, setCredits] = useState(4);
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<CourseColor>('amber');
  const [status, setStatus] = useState<CourseStatus>('active');
  const [targetGrade, setTargetGrade] = useState('A');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialCourse) {
      setSemesterId(initialCourse.semesterId);
      setName(initialCourse.name);
      setCode(initialCourse.code);
      setInstructor(initialCourse.instructor);
      setCredits(initialCourse.credits);
      setDescription(initialCourse.description);
      setColor(initialCourse.color);
      setStatus(initialCourse.status);
      setTargetGrade(initialCourse.targetGrade);
    } else {
      setSemesterId(defaultSemesterId || workspace.semesters[0]?.id || '');
      setName('');
      setCode('');
      setInstructor('');
      setCredits(4);
      setDescription('');
      setColor('amber');
      setStatus('active');
      setTargetGrade('A');
    }
  }, [open, initialCourse, defaultSemesterId, workspace.semesters]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!semesterId) {
      setError('Create or select a semester first.');
      return;
    }
    if (!name.trim()) {
      setError('Course name is required.');
      return;
    }
    if (!code.trim()) {
      setError('Course code is required (e.g., CS 301).');
      return;
    }

    const record: Course = {
      id: initialCourse ? initialCourse.id : generateRecordId('course'),
      ownerId: initialCourse?.ownerId || '',
      semesterId,
      name: name.trim().slice(0, FIELD_LIMITS.courseName),
      code: code.trim().slice(0, FIELD_LIMITS.courseCode),
      instructor: instructor.trim().slice(0, FIELD_LIMITS.instructor),
      credits: Math.max(0, Math.min(30, Number(credits) || 0)),
      description: description.trim().slice(0, FIELD_LIMITS.courseDescription),
      color,
      status,
      targetGrade: targetGrade.trim().slice(0, FIELD_LIMITS.targetGrade),
      manualProgressOverride: initialCourse?.manualProgressOverride ?? 0,
      useManualProgress: initialCourse?.useManualProgress ?? false,
      assessments: initialCourse?.assessments ?? [],
      materials: initialCourse?.materials ?? [],
    };

    setSaving(true);
    try {
      await saveCourse(record, !initialCourse);
      notify('success', initialCourse ? 'Course updated.' : 'Course added.');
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
      title={initialCourse ? 'Edit Course' : 'New Course'}
      subtitle="Associate with a semester and track grades, exams, and tasks"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="course-code" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Course Code *
            </label>
            <input
              id="course-code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="CS 301"
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="course-name" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Course Name *
            </label>
            <input
              id="course-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Data Structures & Algorithms"
              className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="course-semester" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Semester *
            </label>
            <select
              id="course-semester"
              value={semesterId}
              onChange={(e) => setSemesterId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {workspace.semesters.length === 0 ? (
                <option value="">No semesters created</option>
              ) : null}
              {workspace.semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.academicYear})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="course-instructor" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Instructor (Optional)
            </label>
            <input
              id="course-instructor"
              type="text"
              value={instructor}
              onChange={(e) => setInstructor(e.target.value)}
              placeholder="Dr. Elena Rostova"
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
            <label htmlFor="course-credits" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Credits
            </label>
            <input
              id="course-credits"
              type="number"
              min={0}
              max={30}
              step="0.5"
              value={credits}
              onChange={(e) => setCredits(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="course-color" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Color
            </label>
            <select
              id="course-color"
              value={color}
              onChange={(e) => setColor(e.target.value as CourseColor)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="amber">Amber</option>
              <option value="violet">Violet</option>
              <option value="teal">Teal</option>
              <option value="sage">Sage</option>
              <option value="blue">Blue</option>
              <option value="rose">Rose</option>
            </select>
          </div>

          <div>
            <label htmlFor="course-target" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Target Grade
            </label>
            <input
              id="course-target"
              type="text"
              value={targetGrade}
              onChange={(e) => setTargetGrade(e.target.value)}
              placeholder="A / 90%"
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="course-status" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Status
            </label>
            <select
              id="course-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as CourseStatus)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="dropped">Dropped</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="course-desc" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Description
          </label>
          <textarea
            id="course-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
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
            {saving ? 'Saving...' : initialCourse ? 'Save Changes' : 'Add Course'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};

import React, { useEffect, useState } from 'react';
import { ModalDialog } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import { addDays, toLocalDateStr } from '../../lib/dateUtils';
import {
  FIELD_LIMITS,
  generateRecordId,
  isValidDateInput,
  isValidTimeInput,
} from '../../lib/validation';
import type { Exam, ExamStatus, ExamType } from '../../types/study';

interface ExamFormModalProps {
  open: boolean;
  initialExam: Exam | null;
  onClose: () => void;
}

export const ExamFormModal: React.FC<ExamFormModalProps> = ({
  open,
  initialExam,
  onClose,
}) => {
  const { workspace, saveExam, notify } = useWorkspace();

  const [name, setName] = useState('');
  const [courseId, setCourseId] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const [examType, setExamType] = useState<ExamType>('midterm');
  const [totalMarks, setTotalMarks] = useState(100);
  const [targetMarks, setTargetMarks] = useState(85);
  const [status, setStatus] = useState<ExamStatus>('upcoming');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialExam) {
      setName(initialExam.name);
      setCourseId(initialExam.courseId);
      setDate(initialExam.date);
      setTime(initialExam.time);
      setExamType(initialExam.examType);
      setTotalMarks(initialExam.totalMarks);
      setTargetMarks(initialExam.targetMarks);
      setStatus(initialExam.status);
      setNotes(initialExam.notes);
    } else {
      setName('');
      setCourseId(workspace.courses[0]?.id || '');
      setDate(addDays(toLocalDateStr(new Date()), 14));
      setTime('09:00');
      setExamType('midterm');
      setTotalMarks(100);
      setTargetMarks(85);
      setStatus('upcoming');
      setNotes('');
    }
  }, [open, initialExam, workspace.courses]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Exam name is required.');
      return;
    }
    if (!courseId) {
      setError('Select a course first (create one under Courses if none exist).');
      return;
    }
    if (!date || !isValidDateInput(date)) {
      setError('A valid exam date (YYYY-MM-DD) is required.');
      return;
    }
    if (!isValidTimeInput(time)) {
      setError('Exam time must be HH:MM.');
      return;
    }

    const record: Exam = {
      id: initialExam ? initialExam.id : generateRecordId('exam'),
      ownerId: initialExam?.ownerId || '',
      name: name.trim().slice(0, FIELD_LIMITS.examName),
      courseId,
      date,
      time,
      examType,
      totalMarks: Math.max(0, Math.min(1000, Number(totalMarks) || 0)),
      targetMarks: Math.max(0, Math.min(1000, Number(targetMarks) || 0)),
      notes: notes.trim().slice(0, FIELD_LIMITS.examNotes),
      status,
    };

    setSaving(true);
    try {
      await saveExam(record, !initialExam);
      notify('success', initialExam ? 'Exam updated.' : 'Exam created.');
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
      title={initialExam ? 'Edit Exam' : 'New Exam'}
      subtitle="Set exam date, target score, and open its syllabus workspace"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="exam-name" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Exam Name *
            </label>
            <input
              id="exam-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., CS 301 Final Exam"
              className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>

          <div>
            <label htmlFor="exam-course" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Course *
            </label>
            <select
              id="exam-course"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              {workspace.courses.length === 0 ? <option value="">No courses available</option> : null}
              {workspace.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="col-span-2 sm:col-span-2">
            <label htmlFor="exam-date" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Exam Date *
            </label>
            <input
              id="exam-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>
          <div>
            <label htmlFor="exam-time" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Time
            </label>
            <input
              id="exam-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>
          <div>
            <label htmlFor="exam-type" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Type
            </label>
            <select
              id="exam-type"
              value={examType}
              onChange={(e) => setExamType(e.target.value as ExamType)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              <option value="midterm">Midterm</option>
              <option value="final">Final</option>
              <option value="quiz">Quiz</option>
              <option value="practical">Practical</option>
              <option value="oral">Oral</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="exam-total" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Total Marks
            </label>
            <input
              id="exam-total"
              type="number"
              min={0}
              max={1000}
              value={totalMarks}
              onChange={(e) => setTotalMarks(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>
          <div>
            <label htmlFor="exam-target" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Target Marks
            </label>
            <input
              id="exam-target"
              type="number"
              min={0}
              max={1000}
              value={targetMarks}
              onChange={(e) => setTargetMarks(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>
          <div>
            <label htmlFor="exam-status" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Status
            </label>
            <select
              id="exam-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ExamStatus)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              <option value="upcoming">Upcoming</option>
              <option value="completed">Completed</option>
              <option value="missed">Missed</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="exam-notes" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Notes &amp; Format
          </label>
          <textarea
            id="exam-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Closed book, 2 cheat sheets allowed, rooms, etc."
            className="w-full px-3.5 py-2 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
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
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-xl text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
          >
            {saving ? 'Saving...' : initialExam ? 'Save Exam' : 'Create Exam'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};

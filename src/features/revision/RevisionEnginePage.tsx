import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  ConfirmDialog,
  CourseLabel,
  EmptyState,
  ModalDialog,
} from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import { formatShortDate, getWeekRange, toLocalDateStr } from '../../lib/dateUtils';
import {
  calculateNextRevisionSchedule,
  classifyRevisionDue,
} from '../../lib/spacedRepetition';
import { FIELD_LIMITS, generateRecordId } from '../../lib/validation';
import type { RecallRating, RevisionItem } from '../../types/study';

export const RevisionEnginePage: React.FC = () => {
  const { workspace, saveRevisionItem, deleteRevisionItem, setActiveNav, notify } = useWorkspace();
  const todayStr = toLocalDateStr(new Date());
  const courseMap = useMemo(
    () => new Map(workspace.courses.map((c) => [c.id, c])),
    [workspace.courses]
  );

  // Add/Edit card modal
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [answerNotes, setAnswerNotes] = useState('');
  const [courseId, setCourseId] = useState('');
  const [examId, setExamId] = useState('');
  const [formError, setFormError] = useState('');

  // Focused review session state
  const [activeQueue, setActiveQueue] = useState<RevisionItem[] | null>(null);
  const [queueIndex, setQueueIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<RevisionItem | null>(null);

  const buckets = useMemo(() => {
    const overdue: RevisionItem[] = [];
    const dueToday: RevisionItem[] = [];
    const upcoming: RevisionItem[] = [];
    for (const item of workspace.revisionItems) {
      const bucket = classifyRevisionDue(item.nextReviewDate, todayStr);
      if (bucket === 'overdue') overdue.push(item);
      else if (bucket === 'due_today') dueToday.push(item);
      else upcoming.push(item);
    }
    return { overdue, dueToday, upcoming };
  }, [workspace.revisionItems, todayStr]);

  const weekRange = getWeekRange(todayStr, workspace.preferences.firstDayOfWeek);
  const reviewsCompletedThisWeek = useMemo(
    () =>
      workspace.revisionItems.reduce(
        (sum, r) =>
          sum +
          r.history.filter((h) => h.date >= weekRange.start && h.date <= weekRange.end).length,
        0
      ),
    [workspace.revisionItems, weekRange]
  );

  const repeatedlyDifficult = useMemo(
    () =>
      workspace.revisionItems
        .filter((r) => r.difficultCount >= 2)
        .sort((a, b) => b.difficultCount - a.difficultCount),
    [workspace.revisionItems]
  );

  const dueQueue = [...buckets.overdue, ...buckets.dueToday];

  const handleStartReview = (items: RevisionItem[]) => {
    if (items.length === 0) return;
    setActiveQueue(items);
    setQueueIndex(0);
    setRevealed(false);
  };

  const handleRateCurrent = async (rating: RecallRating) => {
    if (!activeQueue) return;
    const current = activeQueue[queueIndex];
    if (!current) return;

    const updatedFields = calculateNextRevisionSchedule(current, rating, todayStr);
    await saveRevisionItem({ ...current, ...updatedFields }, false);
    notify(
      'success',
      `Scheduled "${current.title}" for ${formatShortDate(updatedFields.nextReviewDate)} (${updatedFields.intervalDays}d).`
    );

    if (queueIndex + 1 < activeQueue.length) {
      setQueueIndex((i) => i + 1);
      setRevealed(false);
    } else {
      setActiveQueue(null);
      setRevealed(false);
    }
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!title.trim()) {
      setFormError('Topic title is required.');
      return;
    }
    if (!courseId) {
      setFormError('Select a course.');
      return;
    }

    const item: RevisionItem = {
      id: generateRecordId('rev'),
      ownerId: '',
      title: title.trim().slice(0, FIELD_LIMITS.revisionTitle),
      prompt: prompt.trim().slice(0, FIELD_LIMITS.revisionPrompt),
      answerNotes: answerNotes.trim().slice(0, FIELD_LIMITS.revisionNotes),
      courseId,
      examId,
      examTopicId: '',
      lastReviewedDate: '',
      nextReviewDate: todayStr,
      reviewCount: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      difficultCount: 0,
      confidenceRating: 'learning',
      history: [],
    };
    await saveRevisionItem(item, true);
    setModalOpen(false);
    setTitle('');
    setPrompt('');
    setAnswerNotes('');
    notify('success', 'Revision topic added.');
  };

  // Focused Review Session View
  if (activeQueue && activeQueue[queueIndex]) {
    const card = activeQueue[queueIndex];
    const course = courseMap.get(card.courseId);

    return (
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            Card {queueIndex + 1} of {activeQueue.length}
          </span>
          <button
            type="button"
            onClick={() => setActiveQueue(null)}
            className="min-h-[40px] px-3.5 rounded-xl border text-xs font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            End Session
          </button>
        </div>

        <div
          className="rounded-2xl border p-6 sm:p-8 space-y-6"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="space-y-2">
            {course ? <CourseLabel code={course.code} name={course.name} color={course.color} /> : null}
            <h2 className="font-editorial text-2xl font-semibold">{card.title}</h2>
            <p className="text-sm leading-relaxed pt-2" style={{ color: 'var(--text-secondary)' }}>
              {card.prompt || 'Recall the core concepts, formulas, and edge cases for this topic.'}
            </p>
          </div>

          {!revealed ? (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="w-full min-h-[48px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
            >
              <Eye className="w-4 h-4" />
              <span>Reveal Recall Notes</span>
            </button>
          ) : (
            <div className="space-y-5 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <div
                className="rounded-xl border p-4 text-sm whitespace-pre-wrap leading-relaxed"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
              >
                {card.answerNotes || 'No answer notes saved yet.'}
              </div>

              <div>
                <p className="text-xs mb-2.5" style={{ color: 'var(--text-secondary)' }}>
                  Assess your recall (SM-2 deterministic scheduler):
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(
                    [
                      { id: 'again', label: 'Again', sub: '1 day', color: 'var(--status-danger)' },
                      { id: 'difficult', label: 'Difficult', sub: 'Shorten', color: 'var(--status-warning)' },
                      { id: 'good', label: 'Good', sub: 'Standard', color: 'var(--status-info)' },
                      { id: 'easy', label: 'Easy', sub: 'Boost', color: 'var(--status-success)' },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => void handleRateCurrent(btn.id)}
                      className="min-h-[52px] px-3 py-2 rounded-xl border text-center cursor-pointer transition-colors"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: btn.color,
                      }}
                    >
                      <div className="text-sm font-semibold" style={{ color: btn.color }}>
                        {btn.label}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {btn.sub}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Due Today', value: buckets.dueToday.length, color: 'var(--accent-primary)' },
          { label: 'Overdue Reviews', value: buckets.overdue.length, color: buckets.overdue.length > 0 ? 'var(--status-danger)' : 'var(--text-primary)' },
          { label: 'Completed This Week', value: reviewsCompletedThisWeek, color: 'var(--status-success)' },
          { label: 'Repeatedly Difficult', value: repeatedlyDifficult.length, color: 'var(--status-warning)' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border p-4"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="text-2xl font-mono font-semibold tabular-nums" style={{ color: stat.color }}>
              {stat.value}
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              {stat.label}
            </div>
          </div>
        ))}
      </section>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={dueQueue.length === 0}
          onClick={() => handleStartReview(dueQueue)}
          className="min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
          style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
        >
          <RotateCcw className="w-4 h-4" />
          <span>Start Due Review ({dueQueue.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (workspace.courses.length === 0) {
              notify('info', 'Add a course first before creating revision items.');
              setActiveNav('courses');
              return;
            }
            setCourseId(workspace.courses[0].id);
            setModalOpen(true);
          }}
          className="min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <Plus className="w-4 h-4" />
          <span>Add Revision Topic</span>
        </button>
      </div>

      {/* Topic List */}
      {workspace.revisionItems.length === 0 ? (
        <EmptyState
          icon={<RotateCcw className="w-5 h-5" />}
          title="No spaced repetition cards yet"
          description="Create revision cards for key theorems, algorithms, and definitions—or send topics directly from Exam Center."
          actionLabel="Add Revision Topic"
          onAction={() => {
            if (workspace.courses.length === 0) {
              setActiveNav('courses');
              return;
            }
            setCourseId(workspace.courses[0].id);
            setModalOpen(true);
          }}
        />
      ) : (
        <div
          className="rounded-2xl border divide-y overflow-hidden"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          {workspace.revisionItems
            .slice()
            .sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate))
            .map((item) => {
              const course = courseMap.get(item.courseId);
              const bucket = classifyRevisionDue(item.nextReviewDate, todayStr);
              return (
                <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{item.title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {course ? <CourseLabel code={course.code} color={course.color} /> : null}
                      {course ? <span aria-hidden="true">·</span> : null}
                      <span
                        className="font-mono tabular-nums font-medium"
                        style={{
                          color:
                            bucket === 'overdue'
                              ? 'var(--status-danger)'
                              : bucket === 'due_today'
                                ? 'var(--accent-primary)'
                                : 'var(--text-secondary)',
                        }}
                      >
                        {bucket === 'overdue'
                          ? `Overdue (${formatShortDate(item.nextReviewDate)})`
                          : bucket === 'due_today'
                            ? 'Due Today'
                            : `Next: ${formatShortDate(item.nextReviewDate)}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {item.reviewCount} reviews · ease {item.easeFactor.toFixed(2)} · {item.confidenceRating}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartReview([item])}
                      className="min-h-[38px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Review</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Delete ${item.title}`}
                      className="min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--status-danger)' }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Spaced Repetition Topic"
        subtitle="Uses deterministic SM-2 intervals without auto-marking confidence"
      >
        <form onSubmit={handleCreateCard} className="space-y-4">
          <div>
            <label htmlFor="rev-title" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Topic Title *
            </label>
            <input
              id="rev-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Master Theorem Cases"
              className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rev-course" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Course *
              </label>
              <select
                id="rev-course"
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                {workspace.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rev-exam" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Exam (Optional)
              </label>
              <select
                id="rev-exam"
                value={examId}
                onChange={(e) => setExamId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                <option value="">None</option>
                {workspace.exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="rev-prompt" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Recall Prompt / Question
            </label>
            <textarea
              id="rev-prompt"
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="What question should you answer before revealing your notes?"
              className="w-full px-3.5 py-2 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>

          <div>
            <label htmlFor="rev-ans" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Answer / Study Notes
            </label>
            <textarea
              id="rev-ans"
              rows={3}
              value={answerNotes}
              onChange={(e) => setAnswerNotes(e.target.value)}
              placeholder="Key solution, formula, or explanation..."
              className="w-full px-3.5 py-2 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>

          {formError ? (
            <p className="text-xs" style={{ color: 'var(--status-danger)' }}>
              {formError}
            </p>
          ) : null}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl text-sm font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
            >
              Save Card
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Revision Card"
        message={`Delete "${deleteTarget?.title || ''}" and its review history?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await deleteRevisionItem(id);
          notify('success', 'Revision card deleted.');
        }}
      />
    </div>
  );
};

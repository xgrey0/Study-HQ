import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  Compass,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  ConfirmDialog,
  CourseLabel,
  EmptyState,
  ModalDialog,
  ProgressRing,
} from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  calculateExamMetrics,
  generateExamPrepPlan,
  type DraftPrepPlanItem,
} from '../../lib/academics';
import {
  formatLongDate,
  formatMinutesCompact,
  formatShortDate,
  formatTimeDisplay,
  toLocalDateStr,
} from '../../lib/dateUtils';
import { FIELD_LIMITS, generateRecordId } from '../../lib/validation';
import type {
  Exam,
  ExamTopic,
  ExamTopicStatus,
  Task,
  TopicDifficulty,
} from '../../types/study';
import { ExamFormModal } from './ExamFormModal';

const TOPIC_STATUS_LABELS: Record<ExamTopicStatus, string> = {
  not_started: 'Not Started',
  learning: 'Learning',
  needs_review: 'Needs Review',
  confident: 'Confident',
};

export const ExamCenterPage: React.FC = () => {
  const {
    workspace,
    selectedExamId,
    setSelectedExamId,
    saveExamTopic,
    deleteExamTopic,
    deleteExam,
    saveTask,
    saveRevisionItem,
    setActiveNav,
    notify,
  } = useWorkspace();

  const todayStr = toLocalDateStr(new Date());
  const courseMap = useMemo(
    () => new Map(workspace.courses.map((c) => [c.id, c])),
    [workspace.courses]
  );

  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [deleteExamTarget, setDeleteExamTarget] = useState<Exam | null>(null);

  // Add syllabus topic controls
  const [topicName, setTopicName] = useState('');
  const [topicDifficulty, setTopicDifficulty] = useState<TopicDifficulty>('medium');
  const [topicEstMins, setTopicEstMins] = useState(45);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  // Draft prep plan controls
  const [dailyCapMins, setDailyCapMins] = useState(120);
  const [draftPlan, setDraftPlan] = useState<DraftPrepPlanItem[] | null>(null);
  const [unscheduledNotice, setUnscheduledNotice] = useState(0);

  const selectedExam = useMemo(
    () => workspace.exams.find((e) => e.id === selectedExamId) || null,
    [workspace.exams, selectedExamId]
  );

  const sortedExams = useMemo(
    () => [...workspace.exams].sort((a, b) => a.date.localeCompare(b.date)),
    [workspace.exams]
  );

  if (selectedExam) {
    const course = courseMap.get(selectedExam.courseId);
    const topics = workspace.examTopics.filter((tp) => tp.examId === selectedExam.id);
    const metrics = calculateExamMetrics(selectedExam, topics, todayStr);

    const handleAddSingleTopic = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!topicName.trim()) return;
      const newTopic: ExamTopic = {
        id: generateRecordId('topic'),
        ownerId: '',
        examId: selectedExam.id,
        courseId: selectedExam.courseId,
        name: topicName.trim().slice(0, FIELD_LIMITS.topicName),
        description: '',
        status: 'not_started',
        difficulty: topicDifficulty,
        estimatedMinutes: Math.max(5, Math.min(1440, Number(topicEstMins) || 45)),
        actualMinutes: 0,
        notes: '',
      };
      await saveExamTopic(newTopic, true);
      setTopicName('');
      notify('success', 'Syllabus topic added.');
    };

    const handlePasteTopics = async () => {
      const lines = pasteText
        .split('\n')
        .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
        .filter(Boolean)
        .slice(0, 40);
      if (lines.length === 0) return;

      for (const line of lines) {
        const tp: ExamTopic = {
          id: generateRecordId('topic'),
          ownerId: '',
          examId: selectedExam.id,
          courseId: selectedExam.courseId,
          name: line.slice(0, FIELD_LIMITS.topicName),
          description: '',
          status: 'not_started',
          difficulty: 'medium',
          estimatedMinutes: 45,
          actualMinutes: 0,
          notes: '',
        };
        await saveExamTopic(tp, true);
      }
      setPasteText('');
      setPasteModalOpen(false);
      notify('success', `Imported ${lines.length} syllabus topics.`);
    };

    const handleGeneratePlan = () => {
      const result = generateExamPrepPlan({
        exam: selectedExam,
        topics,
        existingTasks: workspace.tasks,
        todayStr,
        dailyCapacityMinutes: dailyCapMins,
      });
      setDraftPlan(result.items);
      setUnscheduledNotice(result.unscheduledCount);
    };

    const handleConfirmPlan = async () => {
      if (!draftPlan) return;
      let createdCount = 0;
      let updatedCount = 0;

      for (const item of draftPlan) {
        const existing = workspace.tasks.find(
          (t) => t.sourcePlanKey && t.sourcePlanKey === item.sourcePlanKey
        );
        if (existing) {
          await saveTask(
            {
              ...existing,
              title: item.title,
              dueDate: item.dueDate,
              estimatedMinutes: item.estimatedMinutes,
            },
            false
          );
          updatedCount += 1;
        } else {
          const newTask: Task = {
            id: generateRecordId('task'),
            ownerId: '',
            title: item.title,
            description: `Exam preparation for ${selectedExam.name}`,
            courseId: selectedExam.courseId,
            examId: selectedExam.id,
            examTopicId: item.topicId,
            category: 'exam_prep',
            dueDate: item.dueDate,
            dueTime: '',
            priority: item.priority,
            status: 'not_started',
            estimatedMinutes: item.estimatedMinutes,
            actualMinutes: 0,
            energyRequired: item.energyRequired,
            subtasks: [],
            tags: ['exam-prep'],
            recurrence: 'none',
            referenceLink: '',
            notes: '',
            completedAt: '',
            sourcePlanKey: item.sourcePlanKey,
          };
          await saveTask(newTask, true);
          createdCount += 1;
        }
      }

      setDraftPlan(null);
      notify(
        'success',
        `Preparation plan confirmed: ${createdCount} tasks created, ${updatedCount} updated.`
      );
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedExamId(null);
              setDraftPlan(null);
            }}
            className="min-h-[44px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Exams</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingExam(selectedExam);
                setExamModalOpen(true);
              }}
              className="min-h-[44px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit Exam</span>
            </button>
            <button
              type="button"
              onClick={() => setDeleteExamTarget(selectedExam)}
              className="min-h-[44px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--status-danger)',
              }}
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        {/* Exam Overview Banner */}
        <section
          className="rounded-2xl border p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="lg:col-span-7 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {course ? <CourseLabel code={course.code} name={course.name} color={course.color} /> : null}
              <span style={{ color: 'var(--text-muted)' }}>·</span>
              <span className="capitalize" style={{ color: 'var(--text-secondary)' }}>
                {selectedExam.examType}
              </span>
            </div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">
              {selectedExam.name}
            </h2>
            <p className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {formatLongDate(selectedExam.date)}
              {selectedExam.time
                ? ` · ${formatTimeDisplay(selectedExam.time, workspace.preferences.timeFormat)}`
                : ''}
              {' · '}Target {selectedExam.targetMarks}/{selectedExam.totalMarks} marks
            </p>
            {selectedExam.notes ? (
              <p className="text-sm pt-1" style={{ color: 'var(--text-secondary)' }}>
                {selectedExam.notes}
              </p>
            ) : null}
          </div>

          <div className="lg:col-span-5 grid grid-cols-3 gap-3 items-center">
            <div className="p-3.5 rounded-xl border text-center" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <div
                className="text-2xl font-mono font-semibold tabular-nums"
                style={{ color: metrics.isPast ? 'var(--text-muted)' : 'var(--accent-primary)' }}
              >
                {metrics.isPast ? 'Past' : `${metrics.daysRemaining}d`}
              </div>
              <div className="text-[11px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                {metrics.isPast ? 'Exam date passed' : 'Remaining'}
              </div>
            </div>

            <div className="p-3 rounded-xl border flex flex-col items-center" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <ProgressRing percent={metrics.coveredPercent} size={50} strokeWidth={5} />
              <div className="text-[11px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                Covered
              </div>
            </div>

            <div className="p-3 rounded-xl border flex flex-col items-center" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <ProgressRing percent={metrics.confidentPercent} size={50} strokeWidth={5} />
              <div className="text-[11px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                Confident
              </div>
            </div>
          </div>
        </section>

        {/* Detailed Topic Breakdown Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Not Started', value: metrics.notStartedCount, color: 'var(--text-secondary)' },
            { label: 'Learning', value: metrics.learningCount, color: 'var(--status-info)' },
            { label: 'Needs Review', value: metrics.needsReviewCount, color: 'var(--status-warning)' },
            { label: 'Confident Mastery', value: metrics.confidentCount, color: 'var(--status-success)' },
            {
              label: 'Est. Prep Left',
              value: formatMinutesCompact(metrics.estimatedRemainingMinutes),
              color: 'var(--accent-primary)',
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="text-xl font-mono font-semibold tabular-nums" style={{ color: stat.color }}>
                {stat.value}
              </div>
              <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                {stat.label}
              </div>
            </div>
          ))}
        </section>

        {/* Syllabus Checklist */}
        <section
          className="rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-editorial text-xl font-semibold">
                Syllabus Checklist ({topics.length})
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Reading a topic once marks it Learning; mark Confident only when you can solve problems unaided.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPasteModalOpen(true)}
              className="min-h-[40px] px-3.5 rounded-xl border text-xs font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
            >
              Paste Topic List
            </button>
          </div>

          <form onSubmit={handleAddSingleTopic} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={topicName}
              onChange={(e) => setTopicName(e.target.value)}
              placeholder="Add syllabus topic (e.g., Dijkstra & Bellman-Ford proofs)"
              className="sm:col-span-6 min-h-[44px] px-3.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
            <select
              aria-label="Topic difficulty"
              value={topicDifficulty}
              onChange={(e) => setTopicDifficulty(e.target.value as TopicDifficulty)}
              className="sm:col-span-2 min-h-[44px] px-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
            <input
              type="number"
              min={5}
              max={600}
              aria-label="Estimated study minutes"
              value={topicEstMins}
              onChange={(e) => setTopicEstMins(Number(e.target.value))}
              className="sm:col-span-2 min-h-[44px] px-3 rounded-xl border text-sm font-mono tabular-nums"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
            <button
              type="submit"
              className="sm:col-span-2 min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
            >
              Add Topic
            </button>
          </form>

          {topics.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
              No syllabus topics added yet. Add individual topics above or paste your syllabus outline.
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {topics.map((topic) => (
                <div
                  key={topic.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{topic.name}</div>
                    <div className="text-xs mt-0.5 flex flex-wrap items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                      <span className="capitalize">{topic.difficulty} difficulty</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{topic.estimatedMinutes}m est</span>
                      {topic.notes ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-xs">{topic.notes}</span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`Status for ${topic.name}`}
                      value={topic.status}
                      onChange={(e) =>
                        void saveExamTopic(
                          { ...topic, status: e.target.value as ExamTopicStatus },
                          false
                        )
                      }
                      className="min-h-[40px] px-3 rounded-xl border text-xs font-medium"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor:
                          topic.status === 'confident'
                            ? 'var(--status-success)'
                            : topic.status === 'needs_review'
                              ? 'var(--status-warning)'
                              : 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {(Object.keys(TOPIC_STATUS_LABELS) as ExamTopicStatus[]).map((st) => (
                        <option key={st} value={st}>
                          {TOPIC_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      title="Create spaced repetition card from topic"
                      aria-label={`Add ${topic.name} to Revision Engine`}
                      onClick={async () => {
                        await saveRevisionItem(
                          {
                            id: generateRecordId('rev'),
                            ownerId: '',
                            title: topic.name,
                            prompt: `Recall key definitions, proofs, and edge cases for: ${topic.name}`,
                            answerNotes: topic.notes || topic.description || 'Add your recall notes here.',
                            courseId: selectedExam.courseId,
                            examId: selectedExam.id,
                            examTopicId: topic.id,
                            lastReviewedDate: '',
                            nextReviewDate: todayStr,
                            reviewCount: 0,
                            intervalDays: 0,
                            easeFactor: 2.5,
                            difficultCount: 0,
                            confidenceRating: 'learning',
                            history: [],
                          },
                          true
                        );
                        notify('success', `Added "${topic.name}" to Revision Engine.`);
                      }}
                      className="min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void deleteExamTopic(topic.id)}
                      aria-label={`Delete topic ${topic.name}`}
                      className="min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--status-danger)' }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Editable Exam Preparation Plan Generator */}
        <section
          className="rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-editorial text-xl font-semibold">Exam Preparation Plan</h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Distributes remaining non-confident topics across days before the exam without exceeding your daily study budget.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="prep-cap" className="text-xs whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                Daily budget (min):
              </label>
              <input
                id="prep-cap"
                type="number"
                min={30}
                max={480}
                step={15}
                value={dailyCapMins}
                onChange={(e) => setDailyCapMins(Number(e.target.value))}
                className="w-20 min-h-[40px] px-2.5 rounded-xl border text-xs font-mono tabular-nums"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
              <button
                type="button"
                onClick={handleGeneratePlan}
                className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
              >
                <CalendarPlus className="w-4 h-4" />
                <span>Generate Draft Plan</span>
              </button>
            </div>
          </div>

          {draftPlan ? (
            <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              {unscheduledNotice > 0 ? (
                <p className="text-xs" style={{ color: 'var(--status-warning)' }}>
                  {unscheduledNotice} topic(s) could not fit within {dailyCapMins}m/day before the exam date. Adjust daily budget or review dates manually.
                </p>
              ) : null}

              {draftPlan.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--status-success)' }}>
                  All topics are either confident or no remaining slots were available.
                </p>
              ) : (
                <>
                  <div className="space-y-2">
                    {draftPlan.map((item) => (
                      <div
                        key={item.id}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-3 rounded-xl border"
                        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                      >
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setDraftPlan((prev) =>
                              prev
                                ? prev.map((x) => (x.id === item.id ? { ...x, title: e.target.value } : x))
                                : null
                            )
                          }
                          className="sm:col-span-5 min-h-[38px] px-2.5 rounded-lg border text-xs"
                          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                        />
                        <input
                          type="date"
                          value={item.dueDate}
                          onChange={(e) =>
                            setDraftPlan((prev) =>
                              prev
                                ? prev.map((x) => (x.id === item.id ? { ...x, dueDate: e.target.value } : x))
                                : null
                            )
                          }
                          className="sm:col-span-3 min-h-[38px] px-2.5 rounded-lg border text-xs font-mono"
                          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                        />
                        <input
                          type="number"
                          min={10}
                          max={240}
                          value={item.estimatedMinutes}
                          onChange={(e) =>
                            setDraftPlan((prev) =>
                              prev
                                ? prev.map((x) =>
                                    x.id === item.id
                                      ? { ...x, estimatedMinutes: Number(e.target.value) }
                                      : x
                                  )
                                : null
                            )
                          }
                          className="sm:col-span-2 min-h-[38px] px-2.5 rounded-lg border text-xs font-mono"
                          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                        />
                        <div className="sm:col-span-2 flex items-center justify-between gap-2 text-[11px]">
                          <span style={{ color: item.alreadyExists ? 'var(--status-info)' : 'var(--text-muted)' }}>
                            {item.alreadyExists ? 'Will update' : 'New task'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftPlan((prev) =>
                                prev ? prev.filter((x) => x.id !== item.id) : null
                              )
                            }
                            aria-label={`Remove ${item.title} from draft`}
                            className="p-1 cursor-pointer"
                            style={{ color: 'var(--status-danger)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setDraftPlan(null)}
                      className="min-h-[42px] px-4 rounded-xl border text-xs font-medium cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
                    >
                      Discard Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmPlan()}
                      className="min-h-[42px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
                    >
                      Confirm &amp; Save Tasks
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}
        </section>

        <ModalDialog
          open={pasteModalOpen}
          onClose={() => setPasteModalOpen(false)}
          title="Paste Syllabus Topic List"
          subtitle="Enter one topic per line"
        >
          <div className="space-y-4">
            <textarea
              rows={8}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'1. Asymptotic Notation & Master Theorem\n2. Divide and Conquer\n3. Graph Traversals & Topological Sort\n4. Dynamic Programming'}
              className="w-full p-3.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPasteModalOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handlePasteTopics()}
                className="min-h-[44px] px-5 rounded-xl text-sm font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
              >
                Import Topics
              </button>
            </div>
          </div>
        </ModalDialog>

        <ExamFormModal
          open={examModalOpen}
          initialExam={editingExam}
          onClose={() => {
            setExamModalOpen(false);
            setEditingExam(null);
          }}
        />
        <ConfirmDialog
          open={Boolean(deleteExamTarget)}
          title="Delete Exam"
          message={`Delete "${deleteExamTarget?.name || ''}"?`}
          onCancel={() => setDeleteExamTarget(null)}
          onConfirm={async () => {
            if (!deleteExamTarget) return;
            const id = deleteExamTarget.id;
            setDeleteExamTarget(null);
            setSelectedExamId(null);
            await deleteExam(id);
            notify('success', 'Exam deleted.');
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          {sortedExams.length} exam{sortedExams.length === 1 ? '' : 's'} tracked
        </p>
        <button
          type="button"
          onClick={() => {
            if (workspace.courses.length === 0) {
              notify('info', 'Add a course first before creating an exam.');
              setActiveNav('courses');
              return;
            }
            setEditingExam(null);
            setExamModalOpen(true);
          }}
          className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
        >
          <Plus className="w-4 h-4" />
          <span>Add Exam</span>
        </button>
      </div>

      {sortedExams.length === 0 ? (
        <EmptyState
          icon={<Compass className="w-5 h-5" />}
          title="No exams scheduled"
          description="Add your midterms, finals, or practicals to track countdowns, syllabus mastery checklists, and realistic preparation plans."
          actionLabel="Add First Exam"
          onAction={() => {
            if (workspace.courses.length === 0) {
              notify('info', 'Add a course first before creating an exam.');
              setActiveNav('courses');
              return;
            }
            setEditingExam(null);
            setExamModalOpen(true);
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedExams.map((exam) => {
            const course = courseMap.get(exam.courseId);
            const topics = workspace.examTopics.filter((t) => t.examId === exam.id);
            const metrics = calculateExamMetrics(exam, topics, todayStr);

            return (
              <div
                key={exam.id}
                className="rounded-2xl border p-5 flex flex-col justify-between gap-4"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    {course ? <CourseLabel code={course.code} color={course.color} /> : null}
                    <h3 className="font-editorial text-xl font-semibold mt-1">{exam.name}</h3>
                    <p className="text-xs mt-1 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {formatShortDate(exam.date)} ·{' '}
                      {metrics.isPast ? 'Past exam' : `${metrics.daysRemaining} days left`}
                    </p>
                  </div>
                  <ProgressRing percent={metrics.confidentPercent} size={54} strokeWidth={5} />
                </div>

                <div className="flex items-center justify-between pt-3 border-t text-xs" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                  <span className="font-mono tabular-nums">
                    {metrics.confidentCount}/{metrics.totalTopics} confident ·{' '}
                    {metrics.coveredPercent}% covered
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedExamId(exam.id)}
                    className="font-semibold cursor-pointer"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    Open Workspace →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ExamFormModal
        open={examModalOpen}
        initialExam={editingExam}
        onClose={() => {
          setExamModalOpen(false);
          setEditingExam(null);
        }}
      />
    </div>
  );
};

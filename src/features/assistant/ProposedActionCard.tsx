import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  ListChecks,
  Sliders,
  X,
  XCircle,
} from 'lucide-react';
import type { ProposedActionItem, ProposedSessionDraft } from '../../types/ai';
import type { Course, PriorityLevel } from '../../types/study';

interface ProposedActionCardProps {
  proposal: ProposedActionItem;
  courses: Course[];
  busy?: boolean;
  onConfirm: (editedProposal: ProposedActionItem) => Promise<void>;
  onDismiss: (proposalId: string) => void;
}

export const ProposedActionCard: React.FC<ProposedActionCardProps> = ({
  proposal,
  courses,
  busy = false,
  onConfirm,
  onDismiss,
}) => {
  const [editing, setEditing] = useState(false);
  const [draftPayload, setDraftPayload] = useState<Record<string, unknown>>(() => ({
    ...proposal.payload,
  }));

  const isResolved = proposal.status !== 'pending';

  const updateField = (key: string, value: unknown) => {
    setDraftPayload((prev) => ({ ...prev, [key]: value }));
  };

  const updateSessionItem = (
    index: number,
    patch: Partial<ProposedSessionDraft>
  ) => {
    const current = Array.isArray(draftPayload.sessions)
      ? ([...(draftPayload.sessions as ProposedSessionDraft[])])
      : [];
    if (!current[index]) return;
    current[index] = { ...current[index], ...patch };
    setDraftPayload((prev) => ({ ...prev, sessions: current }));
  };

  const renderIcon = () => {
    switch (proposal.kind) {
      case 'create_task':
      case 'update_task':
      case 'mark_task_completed':
        return <ListChecks className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />;
      case 'update_study_preferences':
        return <Sliders className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />;
      default:
        return <Calendar className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />;
    }
  };

  const renderEditableBody = () => {
    if (
      proposal.kind === 'create_task' ||
      proposal.kind === 'update_task'
    ) {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-xs">
          <label className="sm:col-span-2 block">
            <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Task Title
            </span>
            <input
              type="text"
              value={String(draftPayload.title || '')}
              onChange={(e) => updateField('title', e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
          <label className="block">
            <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Due Date
            </span>
            <input
              type="date"
              value={String(draftPayload.dueDate || '')}
              onChange={(e) => updateField('dueDate', e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
          <label className="block">
            <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Due Time
            </span>
            <input
              type="time"
              value={String(draftPayload.dueTime || '')}
              onChange={(e) => updateField('dueTime', e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
          <label className="block">
            <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Priority
            </span>
            <select
              value={String(draftPayload.priority || 'medium') as PriorityLevel}
              onChange={(e) => updateField('priority', e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label className="block">
            <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Estimated Minutes
            </span>
            <input
              type="number"
              min={5}
              max={1440}
              value={Number(draftPayload.estimatedMinutes ?? 45)}
              onChange={(e) => updateField('estimatedMinutes', Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
          {courses.length > 0 && proposal.kind === 'create_task' ? (
            <label className="sm:col-span-2 block">
              <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
                Course
              </span>
              <select
                value={String(draftPayload.courseId || '')}
                onChange={(e) => updateField('courseId', e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border text-xs"
                style={{
                  backgroundColor: 'var(--bg-main)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">General / Unassigned</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      );
    }

    if (
      proposal.kind === 'create_calendar_event' ||
      proposal.kind === 'update_calendar_event' ||
      proposal.kind === 'reschedule_calendar_event'
    ) {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 text-xs">
          {proposal.kind !== 'reschedule_calendar_event' ? (
            <label className="sm:col-span-3 block">
              <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
                Event Title
              </span>
              <input
                type="text"
                value={String(draftPayload.title || '')}
                onChange={(e) => updateField('title', e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border text-xs"
                style={{
                  backgroundColor: 'var(--bg-main)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
          ) : null}
          <label className="block">
            <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Date
            </span>
            <input
              type="date"
              value={String(draftPayload.date || '')}
              onChange={(e) => updateField('date', e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
          <label className="block">
            <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Start Time
            </span>
            <input
              type="time"
              value={String(draftPayload.startTime || '')}
              onChange={(e) => updateField('startTime', e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
          <label className="block">
            <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
              End Time
            </span>
            <input
              type="time"
              value={String(draftPayload.endTime || '')}
              onChange={(e) => updateField('endTime', e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
        </div>
      );
    }

    if (
      proposal.kind === 'create_study_plan' ||
      proposal.kind === 'create_multiple_study_sessions'
    ) {
      const sessions = Array.isArray(draftPayload.sessions)
        ? (draftPayload.sessions as ProposedSessionDraft[])
        : [];
      return (
        <div className="space-y-2 pt-2">
          {sessions.map((sess, idx) => (
            <div
              key={sess.id || idx}
              className="rounded-xl border p-2.5 space-y-2 text-xs"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                opacity: sess.included === false ? 0.55 : 1,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-medium min-w-0 flex-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sess.included !== false}
                    disabled={isResolved}
                    onChange={(e) => updateSessionItem(idx, { included: e.target.checked })}
                  />
                  {editing && !isResolved ? (
                    <input
                      type="text"
                      value={sess.title}
                      onChange={(e) => updateSessionItem(idx, { title: e.target.value })}
                      className="flex-1 min-w-0 px-2 py-1 rounded border text-xs"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  ) : (
                    <span className="truncate">{sess.title}</span>
                  )}
                </label>
                <span className="font-mono text-[11px] shrink-0" style={{ color: 'var(--text-secondary)' }}>
                  {sess.date} · {sess.startTime}–{sess.endTime}
                </span>
              </div>

              {editing && !isResolved ? (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="date"
                    aria-label={`Session ${idx + 1} date`}
                    value={sess.date}
                    onChange={(e) => updateSessionItem(idx, { date: e.target.value })}
                    className="px-2 py-1 rounded border text-xs"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <input
                    type="time"
                    aria-label={`Session ${idx + 1} start time`}
                    value={sess.startTime}
                    onChange={(e) => updateSessionItem(idx, { startTime: e.target.value })}
                    className="px-2 py-1 rounded border text-xs"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <input
                    type="time"
                    aria-label={`Session ${idx + 1} end time`}
                    value={sess.endTime}
                    onChange={(e) => updateSessionItem(idx, { endTime: e.target.value })}
                    className="px-2 py-1 rounded border text-xs"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              ) : null}

              {sess.warnings && sess.warnings.length > 0 ? (
                <p className="text-[11px]" style={{ color: 'var(--status-warning)' }}>
                  {sess.warnings[0]}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      );
    }

    if (proposal.kind === 'update_study_preferences') {
      return (
        <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
          {Object.entries(draftPayload).map(([k, v]) => (
            <label key={k} className="block">
              <span className="block mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
                {k}
              </span>
              <input
                type={typeof v === 'number' ? 'number' : 'text'}
                value={String(v)}
                onChange={(e) =>
                  updateField(k, typeof v === 'number' ? Number(e.target.value) : e.target.value)
                }
                className="w-full px-2 py-1.5 rounded-lg border text-xs"
                style={{
                  backgroundColor: 'var(--bg-main)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
          ))}
        </div>
      );
    }

    return null;
  };

  const showSessionPreviewAlways =
    proposal.kind === 'create_study_plan' ||
    proposal.kind === 'create_multiple_study_sessions';

  return (
    <div
      className="rounded-xl border p-3.5 space-y-2.5"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor:
          proposal.status === 'applied'
            ? 'var(--status-success)'
            : proposal.status === 'failed'
              ? 'var(--status-danger)'
              : 'var(--border-strong)',
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5">{renderIcon()}</div>
          <div className="min-w-0">
            <div className="text-sm font-semibold leading-snug">{proposal.title}</div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {proposal.summary}
            </p>
          </div>
        </div>

        {proposal.status === 'applied' ? (
          <span
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold shrink-0"
            style={{
              backgroundColor: 'var(--status-success-soft)',
              color: 'var(--status-success)',
            }}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Applied
          </span>
        ) : proposal.status === 'failed' ? (
          <span
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold shrink-0"
            style={{
              backgroundColor: 'var(--status-danger-soft)',
              color: 'var(--status-danger)',
            }}
          >
            <XCircle className="w-3.5 h-3.5" />
            Failed
          </span>
        ) : proposal.status === 'cancelled' ? (
          <span
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium shrink-0"
            style={{
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-muted)',
            }}
          >
            Dismissed
          </span>
        ) : (
          <span
            className="inline-flex items-center px-2 py-1 rounded-lg text-[11px] font-semibold shrink-0"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-primary)',
            }}
          >
            Needs Approval
          </span>
        )}
      </div>

      {proposal.warnings && proposal.warnings.length > 0 ? (
        <div
          className="rounded-lg border px-2.5 py-2 text-xs flex items-start gap-2"
          style={{
            backgroundColor: 'var(--status-warning-soft)',
            borderColor: 'var(--status-warning)',
            color: 'var(--status-warning)',
          }}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {proposal.warnings.map((w, idx) => (
              <div key={idx}>{w}</div>
            ))}
          </div>
        </div>
      ) : null}

      {(editing || showSessionPreviewAlways) ? renderEditableBody() : null}

      {proposal.resultMessage ? (
        <p
          className="text-xs font-medium"
          style={{
            color:
              proposal.status === 'failed' ? 'var(--status-danger)' : 'var(--status-success)',
          }}
        >
          {proposal.resultMessage}
        </p>
      ) : null}

      {!isResolved ? (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {proposal.kind !== 'mark_task_completed' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditing((v) => !v)}
              className="min-h-[36px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{editing ? 'Done Editing' : 'Edit'}</span>
            </button>
          ) : null}

          <button
            type="button"
            disabled={busy}
            onClick={() => onDismiss(proposal.id)}
            className="min-h-[36px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X className="w-3.5 h-3.5" />
            <span>Dismiss</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void onConfirm({
                ...proposal,
                payload: draftPayload,
              })
            }
            className="min-h-[36px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            <Check className="w-3.5 h-3.5" />
            <span>{busy ? 'Applying...' : 'Confirm & Apply'}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
};

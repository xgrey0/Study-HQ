import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  ExternalLink,
  FileText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  ConfirmDialog,
  CourseLabel,
  EmptyState,
} from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import { formatShortDate } from '../../lib/dateUtils';
import {
  FIELD_LIMITS,
  generateRecordId,
  isValidSafeUrl,
  sanitizeStringList,
} from '../../lib/validation';
import type { Note } from '../../types/study';

export const KnowledgeVaultPage: React.FC = () => {
  const { workspace, saveNote, deleteNote, notify } = useWorkspace();
  const courseMap = useMemo(
    () => new Map(workspace.courses.map((c) => [c.id, c])),
    [workspace.courses]
  );

  const [search, setSearch] = useState('');
  const [filterCourse, setFilterCourse] = useState('all');
  const [filterTag, setFilterTag] = useState('all');

  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [courseId, setCourseId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [urlsText, setUrlsText] = useState('');
  const [linkedTaskIds, setLinkedTaskIds] = useState<string[]>([]);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);

  const dirtyRef = useRef(false);
  const activeNote = useMemo(
    () => workspace.notes.find((n) => n.id === activeNoteId) || null,
    [workspace.notes, activeNoteId]
  );

  // Sync editor fields when switching notes — never overwrite dirty edits silently
  useEffect(() => {
    if (!activeNote) return;
    if (dirtyRef.current) return;
    setTitle(activeNote.title);
    setContent(activeNote.content);
    setCourseId(activeNote.courseId);
    setTagsText(activeNote.tags.join(', '));
    setUrlsText(activeNote.referenceUrls.join('\n'));
    setLinkedTaskIds(activeNote.linkedTaskIds);
    setSaveState('saved');
  }, [activeNote]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of workspace.notes) {
      for (const tg of n.tags) set.add(tg);
    }
    return Array.from(set).sort();
  }, [workspace.notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.notes
      .filter((n) => {
        if (filterCourse !== 'all' && n.courseId !== filterCourse) return false;
        if (filterTag !== 'all' && !n.tags.includes(filterTag)) return false;
        if (q) {
          const hay = `${n.title} ${n.content} ${n.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }, [workspace.notes, search, filterCourse, filterTag]);

  const persistCurrentNote = async (explicitNew = false) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const urls = sanitizeStringList(
      urlsText
        .split('\n')
        .map((u) => u.trim())
        .filter((u) => u && isValidSafeUrl(u)),
      FIELD_LIMITS.maxTags,
      300
    );
    const tags = sanitizeStringList(
      tagsText.split(',').map((t) => t.trim()),
      FIELD_LIMITS.maxTags,
      40
    );

    const record: Note = {
      id: activeNote && !explicitNew ? activeNote.id : generateRecordId('note'),
      ownerId: activeNote?.ownerId || '',
      title: cleanTitle.slice(0, FIELD_LIMITS.noteTitle),
      content: content.slice(0, FIELD_LIMITS.noteContent),
      courseId,
      examTopicId: activeNote?.examTopicId || '',
      linkedTaskIds,
      linkedRevisionIds: activeNote?.linkedRevisionIds || [],
      tags,
      referenceUrls: urls,
      createdAt: activeNote?.createdAt,
    };

    setSaveState('saving');
    try {
      await saveNote(record, !activeNote || explicitNew);
      dirtyRef.current = false;
      setSaveState('saved');
      setActiveNoteId(record.id);
    } catch {
      setSaveState('error');
    }
  };

  // Debounced autosave (1200ms) with explicit dirty guard
  useEffect(() => {
    if (!activeNoteId || !dirtyRef.current) return;
    const handle = window.setTimeout(() => {
      void persistCurrentNote(false);
    }, 1200);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, content, courseId, tagsText, urlsText, linkedTaskIds, activeNoteId]);

  const handleNewNote = async () => {
    dirtyRef.current = false;
    const id = generateRecordId('note');
    const newNote: Note = {
      id,
      ownerId: '',
      title: 'Untitled Study Note',
      content: '',
      courseId: filterCourse !== 'all' ? filterCourse : '',
      examTopicId: '',
      linkedTaskIds: [],
      linkedRevisionIds: [],
      tags: [],
      referenceUrls: [],
    };
    await saveNote(newNote, true);
    setActiveNoteId(id);
    setTitle(newNote.title);
    setContent('');
    setCourseId(newNote.courseId);
    setTagsText('');
    setUrlsText('');
    setLinkedTaskIds([]);
    setSaveState('saved');
  };

  const handleSelectNote = (n: Note) => {
    dirtyRef.current = false;
    setActiveNoteId(n.id);
    setTitle(n.title);
    setContent(n.content);
    setCourseId(n.courseId);
    setTagsText(n.tags.join(', '));
    setUrlsText(n.referenceUrls.join('\n'));
    setLinkedTaskIds(n.linkedTaskIds);
    setSaveState('saved');
  };

  const handleCopyContent = async () => {
    try {
      await navigator.clipboard.writeText(`${title}\n\n${content}`);
      notify('success', 'Note copied to clipboard.');
    } catch {
      notify('error', 'Clipboard copy was blocked by browser permissions.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Column: Search & Note List */}
      <aside
        className="lg:col-span-4 rounded-2xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-editorial text-lg font-semibold">Notes ({filteredNotes.length})</h2>
          <button
            type="button"
            onClick={() => void handleNewNote()}
            className="min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
          >
            <Plus className="w-4 h-4" />
            <span>New Note</span>
          </button>
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="search"
            aria-label="Search notes"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search titles & content..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Filter notes by course"
            value={filterCourse}
            onChange={(e) => setFilterCourse(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-xl border text-xs"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <option value="all">All Courses</option>
            {workspace.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter notes by tag"
            value={filterTag}
            onChange={(e) => setFilterTag(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-xl border text-xs"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <option value="all">All Tags</option>
            {allTags.map((tg) => (
              <option key={tg} value={tg}>
                #{tg}
              </option>
            ))}
          </select>
        </div>

        <div className="divide-y max-h-[460px] overflow-y-auto" style={{ borderColor: 'var(--border-subtle)' }}>
          {filteredNotes.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
              No matching notes.
            </p>
          ) : (
            filteredNotes.map((n) => {
              const course = courseMap.get(n.courseId);
              const isSelected = n.id === activeNoteId;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleSelectNote(n)}
                  className="w-full text-left p-3 transition-colors cursor-pointer rounded-xl my-0.5"
                  style={{
                    backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <div className="text-sm font-semibold truncate">{n.title}</div>
                  <div className="text-xs mt-1 flex flex-wrap items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                    {course ? <CourseLabel code={course.code} color={course.color} /> : null}
                    {n.updatedAt ? <span>· {formatShortDate(n.updatedAt.slice(0, 10))}</span> : null}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Column: Note Editor */}
      <section className="lg:col-span-8">
        {!activeNote ? (
          <EmptyState
            icon={<FileText className="w-5 h-5" />}
            title="Select or create a study note"
            description="Keep structured lecture summaries, proof sketches, reference links, and course cheatsheets synced across devices."
            actionLabel="Create First Note"
            onAction={() => void handleNewNote()}
          />
        ) : (
          <div
            className="rounded-2xl border p-5 sm:p-6 space-y-4"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-xs font-mono" style={{ color: saveState === 'error' ? 'var(--status-danger)' : 'var(--text-secondary)' }}>
                {saveState === 'saving'
                  ? 'Saving changes...'
                  : saveState === 'dirty'
                    ? 'Unsaved edits (autosave pending)'
                    : saveState === 'error'
                      ? 'Save failed — click Save Note to retry'
                      : 'All changes saved'}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void persistCurrentNote(false)}
                  className="min-h-[38px] px-3 rounded-xl border text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                >
                  Save Note
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyContent()}
                  aria-label="Copy note content"
                  className="min-h-[38px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(activeNote)}
                  aria-label="Delete note"
                  className="min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--status-danger)' }}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="note-title" className="sr-only">
                Note title
              </label>
              <input
                id="note-title"
                type="text"
                value={title}
                onChange={(e) => {
                  dirtyRef.current = true;
                  setSaveState('dirty');
                  setTitle(e.target.value);
                }}
                className="w-full font-editorial text-2xl font-semibold bg-transparent border-b pb-2 focus:outline-none"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="note-course" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Course
                </label>
                <select
                  id="note-course"
                  value={courseId}
                  onChange={(e) => {
                    dirtyRef.current = true;
                    setSaveState('dirty');
                    setCourseId(e.target.value);
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                >
                  <option value="">General Note</option>
                  {workspace.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="note-tags" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Tags (comma separated)
                </label>
                <input
                  id="note-tags"
                  type="text"
                  value={tagsText}
                  onChange={(e) => {
                    dirtyRef.current = true;
                    setSaveState('dirty');
                    setTagsText(e.target.value);
                  }}
                  placeholder="graphs, exam-prep"
                  className="w-full min-h-[40px] px-3 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />
              </div>
            </div>

            <div>
              <label htmlFor="note-content" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Content
              </label>
              <textarea
                id="note-content"
                rows={12}
                value={content}
                onChange={(e) => {
                  dirtyRef.current = true;
                  setSaveState('dirty');
                  setContent(e.target.value);
                }}
                placeholder="Write lecture notes, proofs, code snippets, or formulas..."
                className="w-full p-3.5 rounded-xl border text-sm leading-relaxed font-sans"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div>
              <label htmlFor="note-urls" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Reference URLs (one https:// link per line)
              </label>
              <textarea
                id="note-urls"
                rows={2}
                value={urlsText}
                onChange={(e) => {
                  dirtyRef.current = true;
                  setSaveState('dirty');
                  setUrlsText(e.target.value);
                }}
                placeholder="https://cp-algorithms.com/..."
                className="w-full p-3 rounded-xl border text-xs font-mono"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
              {activeNote.referenceUrls.length > 0 ? (
                <div className="flex flex-wrap gap-3 mt-2">
                  {activeNote.referenceUrls.map((url) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs underline"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span className="truncate max-w-xs">{url}</span>
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Note"
        message={`Delete "${deleteTarget?.title || ''}" permanently?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          if (activeNoteId === id) {
            dirtyRef.current = false;
            setActiveNoteId(null);
          }
          await deleteNote(id);
          notify('success', 'Note deleted.');
        }}
      />
    </div>
  );
};

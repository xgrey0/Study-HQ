import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  History,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { generateRecordId } from '../../lib/validation';
import {
  AiClientError,
  deleteAiConversation,
  executeConfirmedAiActions,
  fetchAiHealth,
  saveAiConversation,
  sendAiChatMessage,
  subscribeToAiConversations,
} from '../../services/aiAssistantService';
import type {
  AiChatMessage,
  AiConversation,
  AiHealthResponse,
  ProposedActionItem,
} from '../../types/ai';
import { ProposedActionCard } from './ProposedActionCard';
import { VoiceAssistantPanel } from './VoiceAssistantPanel';

const DEMO_CONVERSATIONS_KEY = 'studyhq-ai-demo-conversations-v1';

const SUGGESTED_PROMPTS = [
  'What do I have coming up over the next 7 days?',
  'When do I have open study time tomorrow, and what should I work on?',
  'Build a conflict-free study plan for my upcoming exams.',
  'How many hours have I studied this week compared to my goal?',
];

function createEmptyConversation(ownerId: string): AiConversation {
  const nowIso = new Date().toISOString();
  return {
    id: generateRecordId('aiconv'),
    ownerId,
    title: 'New Conversation',
    messages: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded font-mono text-[12px]"
          style={{ backgroundColor: 'var(--bg-elevated)' }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const FormattedMessageBody: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed break-words">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ') || /^\d+\.\s/.test(trimmed)) {
          return (
            <div key={i} className="pl-3 flex items-start gap-2">
              <span style={{ color: 'var(--accent-primary)' }}>•</span>
              <span className="flex-1">
                {renderInlineFormatting(trimmed.replace(/^([-•]|\d+\.)\s+/, ''))}
              </span>
            </div>
          );
        }
        return <p key={i}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
};

export interface AiAssistantPageProps {
  /** Optional extension hook for future voice transcription integration */
  onVoiceTranscriptReady?: (transcript: string) => void;
}

export const AiAssistantPage: React.FC<AiAssistantPageProps> = () => {
  const { user, isDemoMode, workspace, notify, exitDemoMode } = useWorkspace();

  const [health, setHealth] = useState<AiHealthResponse | null>(null);
  const [conversations, setConversations] = useState<AiConversation[]>(() => {
    if (!isDemoMode) return [];
    try {
      const raw = sessionStorage.getItem(DEMO_CONVERSATIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AiConversation[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [createEmptyConversation('demo_student')];
  });
  const [activeConvId, setActiveConvId] = useState<string>(() => conversations[0]?.id || '');
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [applyingProposalId, setApplyingProposalId] = useState<string | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ message: string; setupHint?: string } | null>(null);
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchAiHealth()
      .then((res) => {
        if (active) setHealth(res);
      })
      .catch(() => {
        // Ignore offline/unreachable server check until user interacts
      });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to persistent conversations for signed-in verified users
  useEffect(() => {
    if (isDemoMode || !user || !user.emailVerified) return;
    const unsub = subscribeToAiConversations(
      user.uid,
      (list) => {
        setConversations(list);
        setActiveConvId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id || '';
        });
      },
      (err) => {
        notify('error', err.message);
      }
    );
    return unsub;
  }, [isDemoMode, user, notify]);

  // Persist conversations in sessionStorage during Demo Preview mode
  useEffect(() => {
    if (!isDemoMode) return;
    try {
      sessionStorage.setItem(DEMO_CONVERSATIONS_KEY, JSON.stringify(conversations));
    } catch {
      // ignore
    }
  }, [isDemoMode, conversations]);

  const activeConversation = useMemo(() => {
    return conversations.find((c) => c.id === activeConvId) || conversations[0] || null;
  }, [conversations, activeConvId]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConversation?.messages.length, isSending]);

  const persistConversation = useCallback(
    async (conv: AiConversation) => {
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conv.id);
        const next = exists
          ? prev.map((c) => (c.id === conv.id ? conv : c))
          : [conv, ...prev];
        return next;
      });
      if (!isDemoMode && user && user.emailVerified) {
        await saveAiConversation(user.uid, conv);
      }
    },
    [isDemoMode, user]
  );

  const handleNewConversation = () => {
    const owner = isDemoMode ? 'demo_student' : user?.uid || 'student';
    const fresh = createEmptyConversation(owner);
    setConversations((prev) => [fresh, ...prev]);
    setActiveConvId(fresh.id);
    setErrorInfo(null);
    setShowHistoryMobile(false);
  };

  const handleDeleteConversation = async (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConvId === id) {
      const remaining = conversations.filter((c) => c.id !== id);
      setActiveConvId(remaining[0]?.id || '');
    }
    if (!isDemoMode && user && user.emailVerified) {
      await deleteAiConversation(id);
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? inputText).trim();
    if (!text || isSending) return;

    if (isDemoMode || !user || !user.emailVerified) {
      setErrorInfo({
        message: 'Sign in with your verified Study HQ account to send requests to the AI Assistant.',
        setupHint:
          'Cloud Firestore authentication is required so your private academic records are accessed securely on the server.',
      });
      return;
    }

    setErrorInfo(null);
    if (!promptOverride) setInputText('');

    const owner = user.uid;
    const baseConv = activeConversation || createEmptyConversation(owner);
    const userMsg: AiChatMessage = {
      id: generateRecordId('msg'),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...baseConv.messages, userMsg];
    const nextTitle =
      baseConv.messages.length === 0 ? text.slice(0, 64) : baseConv.title;
    const updatedUserConv: AiConversation = {
      ...baseConv,
      title: nextTitle,
      messages: nextMessages,
      updatedAt: new Date().toISOString(),
    };

    setActiveConvId(updatedUserConv.id);
    await persistConversation(updatedUserConv);

    setIsSending(true);
    try {
      const response = await sendAiChatMessage({
        user,
        messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
      });

      const assistantMsg: AiChatMessage = {
        id: generateRecordId('msg'),
        role: 'assistant',
        content: response.reply,
        createdAt: new Date().toISOString(),
        toolTraces: response.toolTraces,
        proposals: response.proposals,
      };

      const finalConv: AiConversation = {
        ...updatedUserConv,
        messages: [...nextMessages, assistantMsg],
        updatedAt: new Date().toISOString(),
      };
      await persistConversation(finalConv);
    } catch (err) {
      if (err instanceof AiClientError) {
        setErrorInfo({ message: err.message, setupHint: err.setupHint });
      } else {
        setErrorInfo({
          message: err instanceof Error ? err.message : 'Unable to reach AI Assistant.',
        });
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmProposal = async (
    messageId: string,
    editedProposal: ProposedActionItem
  ) => {
    if (!user || !activeConversation) return;
    setApplyingProposalId(editedProposal.id);
    setErrorInfo(null);

    try {
      const results = await executeConfirmedAiActions({
        user,
        actions: [editedProposal],
      });
      const res = results[0];

      const updatedMessages = activeConversation.messages.map((m) => {
        if (m.id !== messageId || !m.proposals) return m;
        return {
          ...m,
          proposals: m.proposals.map((p) => {
            if (p.id !== editedProposal.id) return p;
            return {
              ...editedProposal,
              status: res?.ok ? ('applied' as const) : ('failed' as const),
              resultMessage: res?.message || 'Execution finished.',
            };
          }),
        };
      });

      await persistConversation({
        ...activeConversation,
        messages: updatedMessages,
        updatedAt: new Date().toISOString(),
      });

      if (res?.ok) {
        notify('success', res.message);
      } else {
        notify('error', res?.message || 'Action failed to apply.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to apply action.';
      setErrorInfo({ message: msg });
      notify('error', msg);
    } finally {
      setApplyingProposalId(null);
    }
  };

  const handleDismissProposal = async (messageId: string, proposalId: string) => {
    if (!activeConversation) return;
    const updatedMessages = activeConversation.messages.map((m) => {
      if (m.id !== messageId || !m.proposals) return m;
      return {
        ...m,
        proposals: m.proposals.map((p) =>
          p.id === proposalId ? { ...p, status: 'cancelled' as const } : p
        ),
      };
    });
    await persistConversation({
      ...activeConversation,
      messages: updatedMessages,
      updatedAt: new Date().toISOString(),
    });
  };

  const [activeTab, setActiveTab] = useState<'text' | 'voice'>('text');

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            Personal Academic Agent
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight">
            {workspace.preferences.assistantName || 'Zade'} · AI Assistant
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-xl border p-1"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('text')}
              className="min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
              style={{
                backgroundColor: activeTab === 'text' ? 'var(--accent-primary)' : 'transparent',
                color: activeTab === 'text' ? 'var(--accent-foreground)' : 'var(--text-secondary)',
              }}
            >
              Text Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('voice')}
              className="min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5"
              style={{
                backgroundColor: activeTab === 'voice' ? 'var(--accent-primary)' : 'transparent',
                color: activeTab === 'voice' ? 'var(--accent-foreground)' : 'var(--text-secondary)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Live Voice</span>
            </button>
          </div>

          {activeTab === 'text' ? (
            <>
              <button
                type="button"
                onClick={() => setShowHistoryMobile((v) => !v)}
                className="lg:hidden min-h-[42px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <History className="w-4 h-4" />
                <span>Chats ({conversations.length})</span>
              </button>

              <button
                type="button"
                onClick={handleNewConversation}
                className="min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <MessageSquarePlus className="w-4 h-4" />
                <span>New Chat</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {activeTab === 'voice' ? (
        <VoiceAssistantPanel />
      ) : (
        <>
          {/* Server Credentials / Demo Notice */}
      {health && !health.configured ? (
        <div
          role="status"
          className="rounded-2xl border p-4 flex items-start gap-3 text-xs"
          style={{
            backgroundColor: 'var(--status-warning-soft)',
            borderColor: 'var(--status-warning)',
            color: 'var(--text-primary)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--status-warning)' }} />
          <div className="space-y-1">
            <div className="font-semibold">Gemini API key not configured on the server</div>
            <p style={{ color: 'var(--text-secondary)' }}>
              {health.message ||
                'Add GEMINI_API_KEY in AI Studio Secrets (or your server environment variables) and restart the server to enable live AI responses.'}
            </p>
          </div>
        </div>
      ) : null}

      {isDemoMode ? (
        <div
          className="rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent-primary)' }} />
            <div>
              <span className="font-semibold">Demo preview mode active.</span>{' '}
              <span style={{ color: 'var(--text-secondary)' }}>
                The AI Assistant requires a verified Study HQ sign-in so your private courses, calendar, and tasks are authorized server-side.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={exitDemoMode}
            className="min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            Sign In
          </button>
        </div>
      ) : null}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Conversation History Sidebar */}
        <aside
          className={`${showHistoryMobile ? 'block' : 'hidden'} lg:block lg:col-span-3 rounded-2xl border p-3.5 space-y-2`}
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between px-1 pb-1">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Conversations
            </span>
            <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
              {conversations.length}
            </span>
          </div>

          {conversations.length === 0 ? (
            <p className="text-xs px-1 py-4 text-center" style={{ color: 'var(--text-muted)' }}>
              Start a conversation to ask about your schedule, exams, or study plan.
            </p>
          ) : (
            <div className="space-y-1 max-h-[460px] overflow-y-auto">
              {conversations.map((conv) => {
                const isActive = activeConversation?.id === conv.id;
                return (
                  <div
                    key={conv.id}
                    className="flex items-center gap-1 rounded-xl border px-2.5 py-2"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: isActive ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveConvId(conv.id);
                        setShowHistoryMobile(false);
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div
                        className="text-xs font-medium truncate"
                        style={{
                          color: isActive ? 'var(--accent-primary)' : 'var(--text-primary)',
                        }}
                      >
                        {conv.title}
                      </div>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {conv.messages.length} message{conv.messages.length === 1 ? '' : 's'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteConversation(conv.id)}
                      aria-label={`Delete conversation ${conv.title}`}
                      className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Active Chat Thread */}
        <section
          className="lg:col-span-9 rounded-2xl border flex flex-col min-h-[460px] sm:min-h-[540px] max-h-[72dvh] sm:max-h-[75vh]"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          {/* Thread Header */}
          <div
            className="px-4 sm:px-5 py-3 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
              <span className="text-sm font-semibold truncate">
                {activeConversation?.title || 'Study HQ Assistant'}
              </span>
            </div>
            <div
              className="text-[11px] font-mono truncate sm:shrink-0 pl-6 sm:pl-0"
              style={{ color: 'var(--text-muted)' }}
            >
              {health ? `${health.model}` : 'Study Agent'} · Approval required for edits
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
            {!activeConversation || activeConversation.messages.length === 0 ? (
              <div className="py-6 space-y-5">
                <div className="max-w-lg space-y-2">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                    <h3 className="font-editorial text-lg font-semibold">
                      Ask about your courses, schedule, exams, or study plan
                    </h3>
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    I inspect your real Study HQ tasks, calendar events, classes, exams, and focus logs, and propose editable changes for your approval before modifying anything.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleSend(prompt)}
                      className="text-left rounded-xl border p-3 text-xs leading-snug transition-colors cursor-pointer hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeConversation.messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-2`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 border ${
                        isUser ? '' : 'w-full sm:w-auto'
                      }`}
                      style={{
                        backgroundColor: isUser ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                        borderColor: isUser ? 'var(--accent-primary)' : 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <FormattedMessageBody content={msg.content} />
                      <div
                        className="text-[10px] mt-1.5 font-mono"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {msg.toolTraces && msg.toolTraces.length > 0
                          ? ` · Checked ${msg.toolTraces.length} record ${msg.toolTraces.length === 1 ? 'query' : 'queries'}`
                          : ''}
                      </div>
                    </div>

                    {msg.proposals && msg.proposals.length > 0 ? (
                      <div className="w-full max-w-[96%] sm:max-w-[85%] space-y-2.5">
                        {msg.proposals.map((prop) => (
                          <ProposedActionCard
                            key={prop.id}
                            proposal={prop}
                            courses={workspace.courses}
                            busy={applyingProposalId === prop.id}
                            onConfirm={(edited) => handleConfirmProposal(msg.id, edited)}
                            onDismiss={(pid) => void handleDismissProposal(msg.id, pid)}
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}

            {isSending ? (
              <div
                className="inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--accent-primary)' }} />
                <span>Checking your Study HQ records...</span>
              </div>
            ) : null}

            <div ref={threadEndRef} />
          </div>

          {/* Inline Error Banner */}
          {errorInfo ? (
            <div
              role="alert"
              className="mx-4 mb-2 rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2"
              style={{
                backgroundColor: 'var(--status-danger-soft)',
                borderColor: 'var(--status-danger)',
                color: 'var(--status-danger)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold">{errorInfo.message}</div>
                {errorInfo.setupHint ? (
                  <div style={{ color: 'var(--text-secondary)' }}>{errorInfo.setupHint}</div>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Message Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="p-3 sm:p-4 border-t flex items-end gap-2.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <label htmlFor="ai-assistant-input" className="sr-only">
              Ask Study HQ Assistant
            </label>
            <textarea
              id="ai-assistant-input"
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Ask about deadlines, open calendar slots, exam prep, or ask me to plan study sessions..."
              className="flex-1 resize-none rounded-xl border px-3.5 py-2.5 text-sm min-h-[44px]"
              style={{
                backgroundColor: 'var(--bg-main)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="submit"
              disabled={!inputText.trim() || isSending}
              aria-label="Send message to AI Assistant"
              className="min-h-[44px] px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-foreground)',
              }}
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>
      </div>
        </>
      )}
    </div>
  );
};

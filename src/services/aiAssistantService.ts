import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { clampString, sanitizeId } from '../lib/validation';
import type {
  ActionExecutionResult,
  AiChatMessage,
  AiConversation,
  AiHealthResponse,
  ProposedActionItem,
  ToolTraceItem,
} from '../types/ai';
import { OperationType, db, handleFirestoreError } from './firebase';

export interface AiChatResponse {
  reply: string;
  model: string;
  provider: 'gemini' | 'openai';
  toolTraces: ToolTraceItem[];
  proposals: ProposedActionItem[];
}

export class AiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly setupHint?: string;

  constructor(status: number, code: string, message: string, setupHint?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.setupHint = setupHint;
  }
}

function getClientTimeContext() {
  const now = new Date();
  const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const localTime = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  let timeZone = 'Local';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  } catch {
    // ignore
  }
  return { localDate, localTime, timeZone };
}

export async function fetchAiHealth(): Promise<AiHealthResponse> {
  const res = await fetch('/api/ai/health');
  if (!res.ok) {
    throw new AiClientError(res.status, 'HEALTH_CHECK_FAILED', 'Unable to check AI server status.');
  }
  return (await res.json()) as AiHealthResponse;
}

export async function sendAiChatMessage(params: {
  user: User;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  assistantName?: string;
  language?: 'en' | 'ar' | 'ckb';
}): Promise<AiChatResponse> {
  const token = await params.user.getIdToken();
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      messages: params.messages,
      assistantName: params.assistantName,
      language: params.language,
      clientTime: getClientTimeContext(),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new AiClientError(
      res.status,
      typeof data.code === 'string' ? data.code : 'AI_REQUEST_FAILED',
      typeof data.error === 'string' ? data.error : `AI request failed (${res.status}).`,
      typeof data.setupHint === 'string' ? data.setupHint : undefined
    );
  }

  return {
    reply: typeof data.reply === 'string' ? data.reply : '',
    model: typeof data.model === 'string' ? data.model : 'gemini',
    provider: data.provider === 'openai' ? 'openai' : 'gemini',
    toolTraces: Array.isArray(data.toolTraces) ? (data.toolTraces as ToolTraceItem[]) : [],
    proposals: Array.isArray(data.proposals) ? (data.proposals as ProposedActionItem[]) : [],
  };
}

export function getLiveVoiceWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/ai/live`;
}

export { getClientTimeContext };

export async function executeConfirmedAiActions(params: {
  user: User;
  actions: ProposedActionItem[];
}): Promise<ActionExecutionResult[]> {
  const token = await params.user.getIdToken();
  const res = await fetch('/api/ai/execute', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      actions: params.actions,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new AiClientError(
      res.status,
      typeof data.code === 'string' ? data.code : 'AI_EXECUTE_FAILED',
      typeof data.error === 'string' ? data.error : `Failed to apply action (${res.status}).`
    );
  }

  return Array.isArray(data.results) ? (data.results as ActionExecutionResult[]) : [];
}

function timestampToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return undefined;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function serializeMessagesForFirestore(messages: AiChatMessage[]): Array<Record<string, unknown>> {
  return messages.slice(-80).map((m) =>
    stripUndefinedDeep({
      id: m.id,
      role: m.role,
      content: clampString(m.content, 6000) || ' ',
      createdAt: m.createdAt,
      ...(m.toolTraces && m.toolTraces.length > 0 ? { toolTraces: m.toolTraces.slice(0, 20) } : {}),
      ...(m.proposals && m.proposals.length > 0 ? { proposals: m.proposals.slice(0, 12) } : {}),
      ...(m.executionResults && m.executionResults.length > 0
        ? { executionResults: m.executionResults.slice(0, 12) }
        : {}),
    })
  );
}

export function subscribeToAiConversations(
  uid: string,
  onUpdate: (conversations: AiConversation[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanUid = sanitizeId(uid);
  const q = query(
    collection(db, 'aiConversations'),
    where('ownerId', '==', cleanUid),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: AiConversation[] = snap.docs
        .map((d) => {
          const raw = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            ownerId: String(raw.ownerId || cleanUid),
            title: String(raw.title || 'New Conversation'),
            messages: Array.isArray(raw.messages) ? (raw.messages as AiChatMessage[]) : [],
            createdAt: timestampToIso(raw.createdAt),
            updatedAt: timestampToIso(raw.updatedAt),
          };
        })
        .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'aiConversations');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function saveAiConversation(
  uid: string,
  conversation: AiConversation
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const cleanId = sanitizeId(conversation.id);
  const ref = doc(db, 'aiConversations', cleanId);
  const payload = {
    ownerId: cleanUid,
    title: clampString(conversation.title, 160) || 'Study HQ Conversation',
    messages: serializeMessagesForFirestore(conversation.messages),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: payload.title,
        messages: payload.messages,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `aiConversations/${cleanId}`);
  }
}

export async function deleteAiConversation(id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'aiConversations', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `aiConversations/${cleanId}`);
  }
}

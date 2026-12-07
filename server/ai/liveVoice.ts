import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import type { WebSocket } from 'ws';
import type { AppLanguage } from '../../src/types/study.ts';
import {
  AuthError,
  SlidingWindowRateLimiter,
  authenticateIdToken,
  type TokenVerifier,
  type VerifiedUserContext,
} from '../auth.ts';
import { getServerAiConfig, isAiProviderConfigured } from '../config.ts';
import { createFirestoreUserStore, type WorkspaceStore } from '../firestoreUserClient.ts';
import {
  LIVE_STUDY_HQ_TOOL_DECLARATIONS,
  buildAcademicAgentSystemInstruction,
  createStudyToolExecutor,
  sanitizeAssistantPersonaName,
  type AgentClientTimeContext,
  type AgentSessionAccumulator,
} from './tools.ts';

export interface LiveVoiceDeps {
  tokenVerifier?: TokenVerifier;
  createStore?: (user: { uid: string; email: string; idToken: string }) => WorkspaceStore;
  rateLimiter?: SlidingWindowRateLimiter;
}

interface LiveClientAuthMsg {
  type: 'auth';
  token?: string;
  assistantName?: string;
  language?: string;
  clientTime?: AgentClientTimeContext;
}

type LiveSessionHandle = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;

const liveClientCache = new Map<string, GoogleGenAI>();

function getLiveGeminiClient(apiKey: string): GoogleGenAI {
  let client = liveClientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    liveClientCache.set(apiKey, client);
  }
  return client;
}

function sendWsJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function handleLiveVoiceSocket(ws: WebSocket, deps: LiveVoiceDeps = {}) {
  let closed = false;
  let authenticatedUser: VerifiedUserContext | null = null;
  let liveSession: LiveSessionHandle | null = null;

  const authTimeout = setTimeout(() => {
    if (!authenticatedUser && !closed) {
      sendWsJson(ws, {
        type: 'error',
        code: 'AUTH_TIMEOUT',
        message: 'Authentication timed out before the voice session started.',
      });
      ws.close(4001, 'Auth timeout');
    }
  }, 10_000);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearTimeout(authTimeout);
    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    }
  };

  ws.on('close', cleanup);
  ws.on('error', cleanup);

  ws.on('message', async (rawData) => {
    if (closed) return;

    let msg: Record<string, unknown>;
    try {
      const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
      msg = JSON.parse(text) as Record<string, unknown>;
    } catch {
      sendWsJson(ws, { type: 'error', code: 'INVALID_JSON', message: 'Malformed WebSocket message.' });
      return;
    }

    if (!authenticatedUser) {
      if (msg.type !== 'auth') {
        sendWsJson(ws, {
          type: 'error',
          code: 'UNAUTHORIZED',
          message: 'Sign in with a verified Study HQ account before starting voice conversation.',
        });
        ws.close(4001, 'Unauthorized');
        return;
      }

      clearTimeout(authTimeout);
      const authMsg = msg as unknown as LiveClientAuthMsg;

      try {
        const user = await authenticateIdToken(String(authMsg.token || ''), deps.tokenVerifier);
        const limiter = deps.rateLimiter;
        if (limiter) {
          const check = limiter.check(user.uid);
          if (!check.allowed) {
            sendWsJson(ws, {
              type: 'error',
              code: 'RATE_LIMITED',
              message: `Too many requests. Wait ${check.retryAfterSeconds}s before starting voice mode.`,
            });
            ws.close(4029, 'Rate limited');
            return;
          }
        }

        const cfg = getServerAiConfig();
        if (!isAiProviderConfigured(cfg)) {
          sendWsJson(ws, {
            type: 'error',
            code: 'AI_NOT_CONFIGURED',
            message: 'Gemini API key is not configured on the server.',
            setupHint: 'Add GEMINI_API_KEY in AI Studio Secrets (or environment variables) and restart the server.',
          });
          ws.close(4503, 'AI not configured');
          return;
        }

        authenticatedUser = user;
        const store = deps.createStore
          ? deps.createStore(user)
          : createFirestoreUserStore(user);

        let prefsLanguage: AppLanguage = 'en';
        let prefsAssistantName = 'Zade';
        try {
          const prefs = await store.getPreferences();
          if (prefs?.language === 'ar' || prefs?.language === 'ckb') {
            prefsLanguage = prefs.language;
          }
          if (prefs?.assistantName) {
            prefsAssistantName = sanitizeAssistantPersonaName(prefs.assistantName);
          }
        } catch {
          // non-fatal preference fallback
        }

        const assistantName = sanitizeAssistantPersonaName(
          authMsg.assistantName || prefsAssistantName
        );
        const language: AppLanguage =
          authMsg.language === 'ar' || authMsg.language === 'ckb'
            ? authMsg.language
            : authMsg.language === 'en'
              ? 'en'
              : prefsLanguage;

        const rawTime =
          authMsg.clientTime && typeof authMsg.clientTime === 'object'
            ? authMsg.clientTime
            : {};
        const clientTime: AgentClientTimeContext = {
          localDate: typeof rawTime.localDate === 'string' ? rawTime.localDate : undefined,
          localTime: typeof rawTime.localTime === 'string' ? rawTime.localTime : undefined,
          timeZone: typeof rawTime.timeZone === 'string' ? rawTime.timeZone : undefined,
        };

        const accumulator: AgentSessionAccumulator = {
          toolTraces: [],
          proposals: [],
        };
        const toolExecutor = createStudyToolExecutor({
          store,
          clientTime,
          accumulator,
        });

        const liveAi = getLiveGeminiClient(cfg.geminiApiKey);
        const session = await liveAi.live.connect({
          model: cfg.geminiLiveModel,
          config: {
            responseModalities: [Modality.AUDIO],
            systemInstruction: buildAcademicAgentSystemInstruction(clientTime, {
              assistantName,
              language,
              voiceMode: true,
            }),
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Kore',
                },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: LIVE_STUDY_HQ_TOOL_DECLARATIONS }],
          },
          callbacks: {
            onopen: () => {
              sendWsJson(ws, {
                type: 'ready',
                model: cfg.geminiLiveModel,
                assistantName,
                language,
              });
            },
            onmessage: (serverMsg: LiveServerMessage) => {
              if (closed) return;

              const content = serverMsg.serverContent;
              if (content) {
                if (content.interrupted) {
                  sendWsJson(ws, { type: 'interrupted' });
                }

                if (content.inputTranscription?.text) {
                  sendWsJson(ws, {
                    type: 'input_transcription',
                    text: content.inputTranscription.text,
                    finished: Boolean(content.inputTranscription.finished),
                  });
                }

                if (content.outputTranscription?.text) {
                  sendWsJson(ws, {
                    type: 'output_transcription',
                    text: content.outputTranscription.text,
                    finished: Boolean(content.outputTranscription.finished),
                  });
                }

                const parts = content.modelTurn?.parts || [];
                for (const part of parts) {
                  if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/')) {
                    sendWsJson(ws, {
                      type: 'audio',
                      data: part.inlineData.data,
                      mimeType: part.inlineData.mimeType,
                    });
                  }
                }

                if (content.turnComplete) {
                  sendWsJson(ws, { type: 'turn_complete' });
                }
              }

              if (serverMsg.toolCall?.functionCalls && serverMsg.toolCall.functionCalls.length > 0) {
                void (async () => {
                  const functionResponses: Array<{
                    id: string;
                    name: string;
                    response: Record<string, unknown>;
                  }> = [];

                  for (const fc of serverMsg.toolCall?.functionCalls || []) {
                    const prevTraceCount = accumulator.toolTraces.length;
                    const prevProposalCount = accumulator.proposals.length;
                    let result: Record<string, unknown>;
                    try {
                      result = await toolExecutor({
                        name: fc.name || '',
                        args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<
                          string,
                          unknown
                        >,
                      });
                    } catch (toolErr) {
                      result = {
                        error:
                          toolErr instanceof Error ? toolErr.message : 'Tool execution error.',
                      };
                    }

                    const newTraces = accumulator.toolTraces.slice(prevTraceCount);
                    if (newTraces.length > 0) {
                      sendWsJson(ws, { type: 'tool_traces', traces: newTraces });
                    }
                    const newProposals = accumulator.proposals.slice(prevProposalCount);
                    if (newProposals.length > 0) {
                      sendWsJson(ws, { type: 'proposals', proposals: newProposals });
                    }

                    functionResponses.push({
                      id: fc.id || `${fc.name || 'tool'}_${Date.now()}`,
                      name: fc.name || '',
                      response: result,
                    });
                  }

                  if (!closed && liveSession && functionResponses.length > 0) {
                    liveSession.sendToolResponse({ functionResponses });
                  }
                })();
              }
            },
            onerror: (err: unknown) => {
              const message = err instanceof Error ? err.message : 'Gemini Live connection error.';
              sendWsJson(ws, {
                type: 'error',
                code: 'LIVE_SESSION_ERROR',
                message,
              });
            },
            onclose: () => {
              if (!closed) {
                sendWsJson(ws, { type: 'session_closed' });
                ws.close(1000, 'Live session closed');
              }
            },
          },
        });

        liveSession = session;
      } catch (err) {
        if (err instanceof AuthError) {
          sendWsJson(ws, { type: 'error', code: err.code, message: err.message });
          ws.close(err.status === 403 ? 4003 : 4001, err.code);
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Unable to start Gemini Live voice session.';
        sendWsJson(ws, { type: 'error', code: 'LIVE_CONNECT_FAILED', message });
        ws.close(1011, 'Live connect failed');
      }
      return;
    }

    if (!liveSession) return;

    if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
      try {
        liveSession.sendRealtimeInput({
          audio: {
            data: msg.data,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      } catch {
        // ignore transient frame drops when closing
      }
    } else if (msg.type === 'audio_end') {
      try {
        liveSession.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        // ignore
      }
    } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
      try {
        liveSession.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: msg.text.trim().slice(0, 2000) }] }],
          turnComplete: true,
        });
      } catch {
        // ignore
      }
    } else if (msg.type === 'stop') {
      cleanup();
      ws.close(1000, 'Stopped by client');
    }
  });
}

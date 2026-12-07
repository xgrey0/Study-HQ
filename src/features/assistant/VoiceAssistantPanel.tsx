import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
   Mic,
  MicOff,
  PhoneOff,
  Radio,
  Send,
  Volume2,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useI18n } from '../../i18n';
import { getLiveVoiceWebSocketUrl } from '../../services/aiAssistantService';
import type { ProposedActionItem, ToolTraceItem } from '../../types/ai';
import { ProposedActionCard } from './ProposedActionCard';

interface VoiceTranscriptItem {
  id: string;
  speaker: 'user' | 'assistant';
  text: string;
  finished: boolean;
}

export const VoiceAssistantPanel: React.FC = () => {
  const { user, isDemoMode, workspace, notify } = useWorkspace();
  const { assistantName, language, t } = useI18n();

  const [connectionState, setConnectionState] = useState<
    'idle' | 'connecting' | 'listening' | 'speaking' | 'interrupted' | 'error' | 'closed'
  >('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [transcripts, setTranscripts] = useState<VoiceTranscriptItem[]>([]);
  const [proposals, setProposals] = useState<ProposedActionItem[]>([]);
  const [toolTraces, setToolTraces] = useState<ToolTraceItem[]>([]);
  const [textInput, setTextInput] = useState('');
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const scheduledAudioNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextAudioTimeRef = useRef(0);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcripts.length]);

  const stopAudioCapture = () => {
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  };

  const stopAudioPlayback = () => {
    for (const node of scheduledAudioNodesRef.current) {
      try {
        node.stop();
      } catch {
        // ignore
      }
    }
    scheduledAudioNodesRef.current = [];
    nextAudioTimeRef.current = 0;
  };

  const cleanupSession = () => {
    stopAudioCapture();
    stopAudioPlayback();
    if (audioContextRef.current) {
      try {
        void audioContextRef.current.close();
      } catch {
        // ignore
      }
      audioContextRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupSession();
    };
  }, []);

  const handleStartVoice = async () => {
    if (isDemoMode || !user || !user.emailVerified) {
      setErrorMessage(t('voice.demoVoiceLocked'));
      return;
    }

    setErrorMessage(null);
    setConnectionState('connecting');
    setTranscripts([]);
    setProposals([]);
    setToolTraces([]);

    let token = '';
    try {
      token = await user.getIdToken();
    } catch {
      setErrorMessage('Unable to obtain authentication token.');
      setConnectionState('error');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      mediaStreamRef.current = stream;
    } catch {
      setErrorMessage(t('voice.micDenied'));
      setConnectionState('error');
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx({ sampleRate: 24000 });
      audioContextRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const wsUrl = getLiveVoiceWebSocketUrl();
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const now = new Date();
      const clientTime = {
        localDate: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
          now.getDate()
        ).padStart(2, '0')}`,
        localTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local',
      };

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'auth',
            token,
            assistantName,
            language,
            clientTime,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(typeof event.data === 'string' ? event.data : '') as Record<
            string,
            unknown
          >;
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          setConnectionState('listening');
          startMicStreaming(stream, ws);
        } else if (msg.type === 'input_transcription') {
          const text = String(msg.text || '');
          const finished = Boolean(msg.finished);
          setTranscripts((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.speaker === 'user' && !last.finished) {
              return [
                ...prev.slice(0, -1),
                { ...last, text: last.text + text, finished },
              ];
            }
            return [
              ...prev,
              { id: `usr_${Date.now()}`, speaker: 'user', text, finished },
            ];
          });
        } else if (msg.type === 'output_transcription') {
          const text = String(msg.text || '');
          const finished = Boolean(msg.finished);
          setConnectionState('speaking');
          setTranscripts((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.speaker === 'assistant' && !last.finished) {
              return [
                ...prev.slice(0, -1),
                { ...last, text: last.text + text, finished },
              ];
            }
            return [
              ...prev,
              { id: `ast_${Date.now()}`, speaker: 'assistant', text, finished },
            ];
          });
        } else if (msg.type === 'audio') {
          const base64Audio = String(msg.data || '');
          if (base64Audio) {
            playAudioChunk(base64Audio, audioCtx);
          }
        } else if (msg.type === 'interrupted') {
          setConnectionState('interrupted');
          stopAudioPlayback();
        } else if (msg.type === 'turn_complete') {
          setConnectionState('listening');
        } else if (msg.type === 'tool_traces') {
          const newTraces = Array.isArray(msg.traces) ? (msg.traces as ToolTraceItem[]) : [];
          setToolTraces((prev) => [...prev, ...newTraces]);
        } else if (msg.type === 'proposals') {
          const newProps = Array.isArray(msg.proposals)
            ? (msg.proposals as ProposedActionItem[])
            : [];
          setProposals((prev) => [...prev, ...newProps]);
        } else if (msg.type === 'error') {
          setErrorMessage(String(msg.message || 'Voice session error.'));
          setConnectionState('error');
        } else if (msg.type === 'session_closed') {
          setConnectionState('closed');
          cleanupSession();
        }
      };

      ws.onerror = () => {
        setErrorMessage('WebSocket connection error.');
        setConnectionState('error');
      };

      ws.onclose = () => {
        setConnectionState('closed');
        cleanupSession();
      };
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to start voice session.');
      setConnectionState('error');
      cleanupSession();
    }
  };

  const startMicStreaming = (stream: MediaStream, ws: WebSocket) => {
    const audioCtx = audioContextRef.current;
    if (!audioCtx) return;

    try {
      const source = audioCtx.createMediaStreamSource(stream);
      sourceRef.current = source;
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (isMuted || ws.readyState !== ws.OPEN) return;
        const inputData = e.inputBuffer.getChannelData(0);
        // Downsample or convert Float32 [-1, 1] to Int16 PCM at 16kHz
        const targetSampleRate = 16000;
        const ratio = audioCtx.sampleRate / targetSampleRate;
        const newLength = Math.round(inputData.length / ratio);
        const pcm16 = new Int16Array(newLength);
        for (let i = 0; i < newLength; i++) {
          const index = Math.floor(i * ratio);
          const sample = Math.max(-1, Math.min(1, inputData[index]));
          pcm16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        }

        const uint8 = new Uint8Array(pcm16.buffer);
        let binary = '';
        const len = uint8.byteLength;
        for (let i = 0; i < len; i++) {
          binary += String.fromCharCode(uint8[i]);
        }
        const base64 = btoa(binary);

        ws.send(JSON.stringify({ type: 'audio', data: base64 }));
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);
    } catch {
      // ignore mic stream setup errors
    }
  };

  const playAudioChunk = (base64Data: string, audioCtx: AudioContext) => {
    try {
      const binaryString = atob(base64Data);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      const pcm16 = new Int16Array(bytes.buffer);
      const float32 = new Float32Array(pcm16.length);
      for (let i = 0; i < pcm16.length; i++) {
        float32[i] = pcm16[i] / 32768.0;
      }

      const buffer = audioCtx.createBuffer(1, float32.length, 24000);
      buffer.copyToChannel(float32, 0);

      const sourceNode = audioCtx.createBufferSource();
      sourceNode.buffer = buffer;
      sourceNode.connect(audioCtx.destination);

      const currentTime = audioCtx.currentTime;
      const startTime = Math.max(currentTime, nextAudioTimeRef.current);
      sourceNode.start(startTime);
      nextAudioTimeRef.current = startTime + buffer.duration;

      scheduledAudioNodesRef.current.push(sourceNode);
      sourceNode.onended = () => {
        scheduledAudioNodesRef.current = scheduledAudioNodesRef.current.filter((n) => n !== sourceNode);
      };
    } catch {
      // ignore audio decode errors
    }
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const text = textInput.trim();
    if (!text || !wsRef.current || wsRef.current.readyState !== wsRef.current.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'text', text }));
    setTextInput('');
    setTranscripts((prev) => [
      ...prev,
      { id: `usr_${Date.now()}`, speaker: 'user', text, finished: true },
    ]);
  };

  const handleStopVoice = () => {
    if (wsRef.current && wsRef.current.readyState === wsRef.current.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'stop' }));
    }
    cleanupSession();
    setConnectionState('closed');
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Voice Room Header */}
      <div
        className="rounded-2xl border p-6 flex flex-col sm:flex-row items-center justify-between gap-5"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex items-center gap-4">
          <div
            className="w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: connectionState === 'listening' || connectionState === 'speaking' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
              borderColor: connectionState === 'listening' || connectionState === 'speaking' ? 'var(--accent-primary)' : 'var(--border-subtle)',
              color: 'var(--accent-primary)',
            }}
          >
            <Radio className={`w-7 h-7 ${connectionState === 'listening' || connectionState === 'speaking' ? 'animate-pulse' : ''}`} />
          </div>
          <div>
            <h3 className="font-editorial text-xl font-semibold">
              {t('voice.title')}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {t('voice.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {connectionState === 'idle' || connectionState === 'closed' || connectionState === 'error' ? (
            <button
              type="button"
              onClick={() => void handleStartVoice()}
              className="min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-foreground)',
              }}
            >
              <Mic className="w-4 h-4" />
              <span>{t('voice.startVoice')}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setIsMuted((v) => !v)}
                aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                className="min-h-[44px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                style={{
                  backgroundColor: isMuted ? 'var(--status-danger-soft)' : 'var(--bg-elevated)',
                  borderColor: isMuted ? 'var(--status-danger)' : 'var(--border-subtle)',
                  color: isMuted ? 'var(--status-danger)' : 'var(--text-primary)',
                }}
              >
                {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{isMuted ? t('voice.unmuteMic') : t('voice.muteMic')}</span>
              </button>

              <button
                type="button"
                onClick={handleStopVoice}
                aria-label="End voice session"
                className="min-h-[44px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                style={{
                  backgroundColor: 'var(--status-danger-soft)',
                  borderColor: 'var(--status-danger)',
                  color: 'var(--status-danger)',
                }}
              >
                <PhoneOff className="w-4 h-4" />
                <span>{t('voice.endVoice')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Connection State Banner */}
      {connectionState !== 'idle' && connectionState !== 'closed' ? (
        <div
          className="rounded-xl border px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: connectionState === 'error' ? 'var(--status-danger)' : 'var(--accent-primary)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex items-center gap-2.5">
            {connectionState === 'connecting' ? (
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping" />
            ) : connectionState === 'listening' ? (
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            ) : connectionState === 'speaking' ? (
              <Volume2 className="w-4 h-4 animate-bounce" style={{ color: 'var(--accent-primary)' }} />
            ) : (
              <AlertCircle className="w-4 h-4" style={{ color: 'var(--status-danger)' }} />
            )}
            <span>
              {connectionState === 'connecting'
                ? t('voice.statusConnecting')
                : connectionState === 'listening'
                  ? isMuted
                    ? t('voice.statusMuted')
                    : t('voice.statusListening')
                  : connectionState === 'speaking'
                    ? t('voice.statusSpeaking')
                    : connectionState === 'interrupted'
                      ? t('voice.statusInterrupted')
                      : connectionState === 'error'
                        ? errorMessage || t('voice.statusError')
                        : t('voice.statusIdle')}
            </span>
          </div>

          <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Gemini Live API
          </span>
        </div>
      ) : null}

      {errorMessage && connectionState === 'idle' ? (
        <div
          role="alert"
          className="rounded-xl border p-4 text-xs flex items-center gap-2.5"
          style={{
            backgroundColor: 'var(--status-danger-soft)',
            borderColor: 'var(--status-danger)',
            color: 'var(--status-danger)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {/* Live Transcript Thread */}
      <div
        className="rounded-2xl border p-5 min-h-[320px] max-h-[480px] overflow-y-auto space-y-4"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <h4 className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--text-muted)' }}>
          {t('voice.liveTranscript')}
        </h4>

        {transcripts.length === 0 ? (
          <p className="text-xs py-12 text-center" style={{ color: 'var(--text-secondary)' }}>
            {t('voice.transcriptEmpty')}
          </p>
        ) : (
          <div className="space-y-3">
            {transcripts.map((item) => {
              const isUser = item.speaker === 'user';
              return (
                <div
                  key={item.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className="max-w-[85%] rounded-2xl px-4 py-3 border text-sm leading-relaxed"
                    style={{
                      backgroundColor: isUser ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: isUser ? 'var(--accent-primary)' : 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div className="text-[10px] font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                      {isUser ? t('voice.youLabel') : assistantName}
                    </div>
                    <p>{item.text}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div ref={transcriptEndRef} />
      </div>

      {/* Quick Text Fallback Input during Voice Session */}
      {connectionState !== 'idle' && connectionState !== 'closed' ? (
        <form onSubmit={handleSendText} className="flex items-center gap-2">
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={t('voice.sendNotePlaceholder')}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border text-sm"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="submit"
            disabled={!textInput.trim()}
            aria-label="Send typed follow-up during voice"
            className="min-h-[44px] px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      ) : null}

      {/* Proposed Action Cards Generated during Voice Session */}
      {proposals.length > 0 ? (
        <div className="space-y-3 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <h4 className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--text-muted)' }}>
            {t('voice.voiceProposalsTitle')}
          </h4>
          <div className="space-y-3">
            {proposals.map((prop) => (
              <ProposedActionCard
                key={prop.id}
                proposal={prop}
                courses={workspace.courses}
                busy={applyingId === prop.id}
                onConfirm={async (edited) => {
                  setApplyingId(edited.id);
                  try {
                    const { executeConfirmedAiActions } = await import('../../services/aiAssistantService');
                    const results = await executeConfirmedAiActions({ user: user!, actions: [edited] });
                    const res = results[0];
                    setProposals((prev) =>
                      prev.map((p) =>
                        p.id === edited.id
                          ? {
                              ...edited,
                              status: res?.ok ? 'applied' : 'failed',
                              resultMessage: res?.message || 'Execution finished.',
                            }
                          : p
                      )
                    );
                    if (res?.ok) {
                      notify('success', res.message);
                    } else {
                      notify('error', res?.message || 'Action failed.');
                    }
                  } catch (err) {
                    notify('error', err instanceof Error ? err.message : 'Failed to apply action.');
                  } finally {
                    setApplyingId(null);
                  }
                }}
                onDismiss={(id) => {
                  setProposals((prev) =>
                    prev.map((p) => (p.id === id ? { ...p, status: 'cancelled' } : p))
                  );
                }}
              />
            ))}
          </div>
        </div>
      ) : null}

      {/* Tool Traces Feed */}
      {toolTraces.length > 0 ? (
        <div className="rounded-xl border p-4 space-y-1.5 font-mono text-[11px]" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
          <div className="font-semibold text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
            Live Assistant Record Lookups ({toolTraces.length})
          </div>
          {toolTraces.map((tr, idx) => (
            <div key={idx} className="truncate">
              · <strong style={{ color: 'var(--text-primary)' }}>{tr.name}</strong>: {tr.summary}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};

import type { FunctionDeclaration } from '@google/genai';

export interface AiToolCall {
  name: string;
  args: Record<string, unknown>;
}

export interface AiTurnInput {
  systemInstruction: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  tools: FunctionDeclaration[];
  toolExecutor: (call: AiToolCall) => Promise<Record<string, unknown>>;
}

export interface AiTurnOutput {
  text: string;
  model: string;
  provider: 'gemini' | 'openai';
}

export class AiProviderError extends Error {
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

export interface AIProvider {
  readonly id: 'gemini' | 'openai';
  readonly model: string;
  runConversationTurn(input: AiTurnInput): Promise<AiTurnOutput>;
}

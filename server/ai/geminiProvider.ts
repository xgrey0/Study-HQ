import {
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
  type Part,
} from '@google/genai';
import { AiProviderError, type AIProvider, type AiTurnInput, type AiTurnOutput } from './provider.ts';

export class GeminiProvider implements AIProvider {
  readonly id = 'gemini' as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly maxToolRounds: number;

  constructor(options: { apiKey: string; model: string; maxToolRounds?: number }) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.maxToolRounds = options.maxToolRounds ?? 8;
  }

  async runConversationTurn(input: AiTurnInput): Promise<AiTurnOutput> {
    if (!this.apiKey) {
      throw new AiProviderError(
        503,
        'AI_NOT_CONFIGURED',
        'Gemini API key is not configured on the server.',
        'Add GEMINI_API_KEY in AI Studio Secrets (or your deployment environment variables) and restart the server.'
      );
    }

    const ai = new GoogleGenAI({
      apiKey: this.apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const contents: Content[] = input.messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const tools: Array<{ functionDeclarations: FunctionDeclaration[] }> =
      input.tools.length > 0 ? [{ functionDeclarations: input.tools }] : [];

    for (let round = 0; round < this.maxToolRounds; round++) {
      let response;
      try {
        response = await ai.models.generateContent({
          model: this.model,
          contents,
          config: {
            systemInstruction: input.systemInstruction,
            ...(tools.length > 0 ? { tools } : {}),
          },
        });
      } catch (err) {
        throw normalizeGeminiSdkError(err, this.model);
      }

      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        return {
          text: (response.text || '').trim() || 'I checked your workspace, let me know how you would like to proceed.',
          model: this.model,
          provider: 'gemini',
        };
      }

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      } else {
        contents.push({
          role: 'model',
          parts: functionCalls.map((fc) => ({
            functionCall: {
              id: fc.id,
              name: fc.name,
              args: fc.args,
            },
          })),
        });
      }

      const responseParts: Part[] = [];
      for (const call of functionCalls) {
        const callName = call.name || 'unknown_tool';
        const args = (call.args && typeof call.args === 'object' ? call.args : {}) as Record<string, unknown>;
        const toolResult = await input.toolExecutor({ name: callName, args });
        responseParts.push({
          functionResponse: {
            ...(call.id ? { id: call.id } : {}),
            name: callName,
            response: toolResult,
          },
        });
      }

      contents.push({
        role: 'user',
        parts: responseParts,
      });
    }

    return {
      text: 'I gathered your records and prepared the proposed steps below. Please review and confirm what you want applied.',
      model: this.model,
      provider: 'gemini',
    };
  }
}

export function normalizeGeminiSdkError(err: unknown, model: string): AiProviderError {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('401') || lower.includes('403')) {
    return new AiProviderError(
      502,
      'AI_CREDENTIALS_INVALID',
      'The server Gemini API credentials were rejected by Google AI.',
      'Verify that GEMINI_API_KEY in AI Studio Secrets or server environment variables is valid and has Gemini API access.'
    );
  }
  if (lower.includes('quota') || lower.includes('429') || lower.includes('resource_exhausted')) {
    return new AiProviderError(
      429,
      'AI_RATE_OR_QUOTA_LIMIT',
      'Gemini API rate limit or quota has been reached.',
      'Wait a moment and retry, or check billing/quota limits on the Google Cloud / AI Studio project.'
    );
  }
  if (lower.includes('not found') || lower.includes('404')) {
    return new AiProviderError(
      502,
      'AI_MODEL_UNAVAILABLE',
      `Configured Gemini model "${model}" was unavailable.`,
      'Check GEMINI_MODEL in server environment configuration (default: gemini-4-hydrogen).'
    );
  }

  return new AiProviderError(
    502,
    'AI_PROVIDER_ERROR',
    `AI provider request failed: ${rawMessage.slice(0, 260)}`
  );
}

import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import type { ProposedActionItem } from './src/types/ai.ts';
import type { AppLanguage } from './src/types/study.ts';
import {
  AuthError,
  SlidingWindowRateLimiter,
  authenticateRequest,
  type TokenVerifier,
} from './server/auth.ts';
import { getServerAiConfig, isAiProviderConfigured } from './server/config.ts';
import {
  FirestoreAccessError,
  createFirestoreUserStore,
  type WorkspaceStore,
} from './server/firestoreUserClient.ts';
import { AiProviderError, type AIProvider } from './server/ai/provider.ts';
import { GeminiProvider } from './server/ai/geminiProvider.ts';
import {
  STUDY_HQ_TOOL_DECLARATIONS,
  buildAcademicAgentSystemInstruction,
  createStudyToolExecutor,
  sanitizeAssistantPersonaName,
  type AgentClientTimeContext,
  type AgentSessionAccumulator,
} from './server/ai/tools.ts';
import { handleLiveVoiceSocket } from './server/ai/liveVoice.ts';
import { executeConfirmedProposals } from './server/ai/executor.ts';

export interface ServerAppDeps {
  tokenVerifier?: TokenVerifier;
  createStore?: (user: { uid: string; email: string; idToken: string }) => WorkspaceStore;
  provider?: AIProvider;
  rateLimiter?: SlidingWindowRateLimiter;
  httpServer?: http.Server;
}

export function createAiRouter(deps: ServerAppDeps = {}) {
  const router = express.Router();
  const rateLimiter = deps.rateLimiter || new SlidingWindowRateLimiter(24, 60_000);

  router.get('/health', (_req: Request, res: Response) => {
    const cfg = getServerAiConfig();
    const configured = deps.provider ? true : isAiProviderConfigured(cfg);
    res.json({
      configured,
      provider: deps.provider ? deps.provider.id : cfg.provider,
      model: deps.provider ? deps.provider.model : cfg.geminiModel,
      liveModel: cfg.geminiLiveModel,
      ...(configured
        ? {}
        : {
            message:
              'Server GEMINI_API_KEY is not set. Add GEMINI_API_KEY in AI Studio Secrets or environment variables to enable the AI Assistant.',
          }),
    });
  });

  router.post('/chat', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await authenticateRequest(req, deps.tokenVerifier);
      const limitResult = rateLimiter.check(user.uid);
      if (!limitResult.allowed) {
        res.setHeader('Retry-After', String(limitResult.retryAfterSeconds));
        res.status(429).json({
          code: 'RATE_LIMITED',
          error: `Too many AI requests. Please wait ${limitResult.retryAfterSeconds}s before trying again.`,
        });
        return;
      }

      const cfg = getServerAiConfig();
      const provider: AIProvider =
        deps.provider ||
        new GeminiProvider({
          apiKey: cfg.geminiApiKey,
          model: cfg.geminiModel,
        });

      if (!deps.provider && !isAiProviderConfigured(cfg)) {
        res.status(503).json({
          code: 'AI_NOT_CONFIGURED',
          error: 'Gemini API key is not configured on the server.',
          setupHint:
            'Add GEMINI_API_KEY in AI Studio Secrets (or your server environment) and restart the server.',
        });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const rawMessages = Array.isArray(body.messages) ? body.messages : [];
      if (rawMessages.length === 0 || rawMessages.length > 30) {
        res.status(400).json({
          code: 'INVALID_REQUEST',
          error: 'Provide between 1 and 30 conversation messages.',
        });
        return;
      }

      const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
      for (const item of rawMessages) {
        if (!item || typeof item !== 'object') continue;
        const msg = item as Record<string, unknown>;
        const role = msg.role === 'assistant' ? 'assistant' : msg.role === 'user' ? 'user' : null;
        const content = typeof msg.content === 'string' ? msg.content.trim().slice(0, 4000) : '';
        if (role && content) {
          messages.push({ role, content });
        }
      }

      if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
        res.status(400).json({
          code: 'INVALID_REQUEST',
          error: 'The latest message must be a non-empty user message.',
        });
        return;
      }

      const rawTime =
        body.clientTime && typeof body.clientTime === 'object'
          ? (body.clientTime as Record<string, unknown>)
          : {};
      const clientTime: AgentClientTimeContext = {
        localDate: typeof rawTime.localDate === 'string' ? rawTime.localDate : undefined,
        localTime: typeof rawTime.localTime === 'string' ? rawTime.localTime : undefined,
        timeZone: typeof rawTime.timeZone === 'string' ? rawTime.timeZone : undefined,
      };

      const assistantName =
        typeof body.assistantName === 'string'
          ? sanitizeAssistantPersonaName(body.assistantName)
          : undefined;
      const language: AppLanguage | undefined =
        body.language === 'ar' || body.language === 'ckb' || body.language === 'en'
          ? body.language
          : undefined;

      const store = deps.createStore
        ? deps.createStore(user)
        : createFirestoreUserStore(user);
      const accumulator: AgentSessionAccumulator = {
        toolTraces: [],
        proposals: [],
      };
      const toolExecutor = createStudyToolExecutor({
        store,
        clientTime,
        accumulator,
      });

      const output = await provider.runConversationTurn({
        systemInstruction: buildAcademicAgentSystemInstruction(clientTime, {
          assistantName,
          language,
        }),
        messages: messages.slice(-20),
        tools: STUDY_HQ_TOOL_DECLARATIONS,
        toolExecutor,
      });

      res.json({
        reply: output.text,
        model: output.model,
        provider: output.provider,
        toolTraces: accumulator.toolTraces,
        proposals: accumulator.proposals,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/execute', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await authenticateRequest(req, deps.tokenVerifier);
      const limitResult = rateLimiter.check(user.uid);
      if (!limitResult.allowed) {
        res.setHeader('Retry-After', String(limitResult.retryAfterSeconds));
        res.status(429).json({
          code: 'RATE_LIMITED',
          error: `Too many requests. Please wait ${limitResult.retryAfterSeconds}s.`,
        });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const rawActions = Array.isArray(body.actions) ? body.actions : [];
      if (rawActions.length === 0 || rawActions.length > 12) {
        res.status(400).json({
          code: 'INVALID_REQUEST',
          error: 'Provide between 1 and 12 confirmed actions to apply.',
        });
        return;
      }

      const proposals: ProposedActionItem[] = rawActions
        .filter((a): a is ProposedActionItem => Boolean(a && typeof a === 'object'))
        .map((a) => ({
          id: typeof a.id === 'string' ? a.id.slice(0, 128) : `act_${Date.now()}`,
          kind: a.kind,
          title: typeof a.title === 'string' ? a.title.slice(0, 200) : 'Action',
          summary: typeof a.summary === 'string' ? a.summary.slice(0, 400) : '',
          payload: a.payload && typeof a.payload === 'object' ? a.payload : {},
          status: 'pending',
        }));

      const store = deps.createStore
        ? deps.createStore(user)
        : createFirestoreUserStore(user);

      const results = await executeConfirmedProposals({
        user,
        store,
        proposals,
      });

      res.json({ results });
    } catch (err) {
      next(err);
    }
  });

  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AuthError) {
      res.status(err.status).json({ code: err.code, error: err.message });
      return;
    }
    if (err instanceof AiProviderError) {
      res.status(err.status).json({
        code: err.code,
        error: err.message,
        ...(err.setupHint ? { setupHint: err.setupHint } : {}),
      });
      return;
    }
    if (err instanceof FirestoreAccessError) {
      res.status(err.status === 403 ? 403 : 502).json({
        code: err.code,
        error: err.message,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Unexpected server error';
    console.error('[StudyHQ AI Server Error]', msg);
    res.status(500).json({
      code: 'INTERNAL_ERROR',
      error: 'An unexpected error occurred while processing your AI Assistant request.',
    });
  });

  return router;
}

export async function createStudyHqServerApp(deps: ServerAppDeps = {}) {
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use('/api/ai', createAiRouter(deps));

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req: Request, res: Response, next: NextFunction) => {
        if (req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else if (process.env.STUDY_HQ_SKIP_VITE !== '1') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: deps.httpServer ? { server: deps.httpServer } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  if (deps.httpServer) {
    attachLiveVoiceWebSocketServer(deps.httpServer, deps);
  }

  return app;
}

export function attachLiveVoiceWebSocketServer(
  httpServer: http.Server,
  deps: ServerAppDeps = {}
) {
  const rateLimiter = deps.rateLimiter || new SlidingWindowRateLimiter(24, 60_000);
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws) => {
    handleLiveVoiceSocket(ws, {
      tokenVerifier: deps.tokenVerifier,
      createStore: deps.createStore,
      rateLimiter,
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname !== '/api/ai/live') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  return wss;
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint && process.env.STUDY_HQ_NO_LISTEN !== '1') {
  const { port } = getServerAiConfig();
  const httpServer = http.createServer();
  createStudyHqServerApp({ httpServer })
    .then((app) => {
      httpServer.on('request', app);
      httpServer.listen(port, '0.0.0.0', () => {
        console.log(`Study HQ server listening on http://0.0.0.0:${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start Study HQ server:', err);
      process.exit(1);
    });
}

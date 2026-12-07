import fs from 'node:fs';
import { URL } from 'node:url';

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null = null;

export function getFirebaseAppletConfig(): FirebaseAppletConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const configUrl = new URL('../firebase-applet-config.json', import.meta.url);
  const raw = fs.readFileSync(configUrl, 'utf8');
  cachedFirebaseConfig = JSON.parse(raw) as FirebaseAppletConfig;
  return cachedFirebaseConfig;
}

export interface ServerAiConfig {
  provider: 'gemini' | 'openai';
  geminiApiKey: string;
  geminiModel: string;
  geminiLiveModel: string;
  port: number;
}

export function getServerAiConfig(): ServerAiConfig {
  const rawProvider = (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  const provider: 'gemini' | 'openai' = rawProvider === 'openai' ? 'openai' : 'gemini';
  const rawKey = (process.env.GEMINI_API_KEY || '').trim();
  const geminiApiKey = rawKey && rawKey !== 'MY_GEMINI_API_KEY' ? rawKey : '';
  const geminiModel = (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim() || 'gemini-4-hydrogen';
  const geminiLiveModel = (process.env.GEMINI_LIVE_MODEL || 'gemini-4-live').trim() || 'gemini-4-live';
  const parsedPort = Number(process.env.PORT || 3000);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;

  return {
    provider,
    geminiApiKey,
    geminiModel,
    geminiLiveModel,
    port,
  };
}

export function isAiProviderConfigured(cfg: ServerAiConfig = getServerAiConfig()): boolean {
  if (cfg.provider === 'gemini') {
    return cfg.geminiApiKey.length > 0;
  }
  return false;
}

// Shared helpers: paths, small utilities, 9Router detection, model grouping,
// and builders for the two Antigravity integration shapes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';

export const HOME = os.homedir();
export const ANTIGRAVITY_DIR = path.join(HOME, '.gemini', 'antigravity');
export const CUSTOM_MODELS = path.join(ANTIGRAVITY_DIR, 'custom_models.json');
export const APP_STORAGE = path.join(HOME, '.config', 'Antigravity', 'app_storage.json');
export const ADMIN_SETTINGS = '/etc/antigravity/admin_settings.json';
export const USER_CONFIG_DIR = path.join(HOME, '.config', 'antigravity-9router');
export const USER_ADMIN_SETTINGS = path.join(USER_CONFIG_DIR, 'admin_settings.json');
/** Managed custom-model names start with this prefix (addon mode). */
export const MANAGED_PREFIX = 'models/nr9-';
/** Antigravity caps custom gateway models at 32 placeholders. */
export const GATEWAY_MODEL_LIMIT = 32;
export const DEFAULT_9ROUTER = 'http://127.0.0.1:20128';

export function sha1(value) {
  return crypto.createHash('sha1').update(value).digest('hex');
}

export function slug(value, max = 40) {
  const cleaned = String(value)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (cleaned.length <= max) return cleaned;
  return cleaned.slice(0, max).replace(/-+$/g, '');
}

export function readJson(file, fallback = undefined) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export function writeJsonAtomic(file, value, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode });
    fs.renameSync(tmp, file);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

export function backup(file) {
  if (!fs.existsSync(file)) return undefined;
  const dest = `${file}.bak.${Date.now()}`;
  fs.copyFileSync(file, dest);
  return dest;
}

export function httpJson(url, { headers = {}, timeout = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(error);
      return;
    }
    const lib = parsed.protocol === 'https:' ? https : http;
    const request = lib.request(
      url,
      { method: 'GET', headers, timeout },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if (response.statusCode < 200 || response.statusCode >= 300) {
            reject(new Error(`HTTP ${response.statusCode} from ${url}`));
            return;
          }
          try {
            resolve(JSON.parse(text));
          } catch (error) {
            reject(new Error(`Invalid JSON from ${url}: ${error.message}`));
          }
        });
      },
    );
    request.on('timeout', () => request.destroy(new Error(`Timeout from ${url}`)));
    request.on('error', reject);
    request.end();
  });
}

export function normalizeBase(url) {
  const trimmed = String(url).trim().replace(/\/+$/, '');
  return trimmed.endsWith('/v1') ? trimmed : `${trimmed}/v1`;
}

export function baseOrigin(url) {
  return new URL(normalizeBase(url)).origin;
}

/** Candidate 9Router base URLs, in priority order. */
export function candidateUrls(explicit) {
  const list = [];
  const push = (value) => {
    if (value && !list.includes(value)) list.push(value);
  };
  push(explicit);
  push(process.env.NINE_ROUTER_URL);
  push(process.env.AGY_9ROUTER_URL);
  push(process.env.AGY_LLM_GATEWAY_URL);
  try {
    const cfg = readJson(path.join(HOME, '.config', 'opencode', 'opencode.json'));
    push(cfg?.provider?.['9router']?.options?.baseURL);
    push(cfg?.provider?.['9-router']?.options?.baseURL);
  } catch {
    /* ignore */
  }
  push(DEFAULT_9ROUTER);
  for (let port = 20128; port <= 20140; port += 1) push(`http://127.0.0.1:${port}`);
  return list;
}

/** Candidate API keys, in priority order. */
export function candidateKeys(explicit) {
  const list = [];
  const push = (value) => {
    if (value && value !== 'none' && !list.includes(value)) list.push(value);
  };
  push(explicit);
  push(process.env.NINE_ROUTER_API_KEY);
  push(process.env.AGY_LLM_GATEWAY_API_KEY);
  try {
    const cfg = readJson(path.join(HOME, '.config', 'opencode', 'opencode.json'));
    push(cfg?.provider?.['9router']?.options?.apiKey);
    push(cfg?.provider?.['9-router']?.options?.apiKey);
  } catch {
    /* ignore */
  }
  return list;
}

/**
 * Find a reachable 9Router and a key that can list its models.
 * Returns { origin, baseUrl, apiKey, keySource, models }.
 */
export async function detect9router({ url, key } = {}) {
  const urls = candidateUrls(url);
  const keys = candidateKeys(key);
  const attempts = [];
  for (const candidate of urls) {
    let baseUrl;
    try {
      baseUrl = normalizeBase(candidate);
    } catch {
      continue;
    }
    const tryKeys = keys.length ? keys : [undefined];
    for (const candidateKey of tryKeys) {
      const headers = candidateKey ? { Authorization: `Bearer ${candidateKey}` } : {};
      try {
        const payload = await httpJson(`${baseUrl}/models`, { headers });
        const models = Array.isArray(payload?.data) ? payload.data : [];
        if (models.length) {
          return {
            origin: new URL(baseUrl).origin,
            baseUrl,
            apiKey: candidateKey || 'none',
            keySource: candidateKey
              ? candidateKey === key
                ? 'argument'
                : 'config/env'
              : 'none',
            models,
          };
        }
      } catch (error) {
        attempts.push(`${baseUrl} -> ${error.message}`);
      }
    }
  }
  throw new Error(`Could not detect a reachable 9Router with models.\n${attempts.slice(0, 8).join('\n')}`);
}

// owner (9Router provider) -> Antigravity addon provider preset id (validated by the addon).
const OWNER_PROVIDER = {
  deepseekV4flash: 'deepseek',
  deepseekV41flash: 'deepseek',
  'deepseekV4.1flash': 'deepseek',
  deepseekV4: 'deepseek',
  oc: 'opencode',
  ocz: 'opencode-go',
  nvidia: 'nvidia',
  gemini: 'google',
  combo: 'custom',
  openrouter: 'openrouter',
  mmf: 'openai',
};
const KNOWN_PROVIDERS = new Set([
  'openai', 'anthropic', 'google', 'openrouter', 'together', 'huggingface', 'sambanova',
  'siliconflow', 'novita', 'dashscope', 'deepseek', 'kimi', 'fireworks', 'groq', 'mistral',
  'codestral', 'cerebras', 'nvidia', 'minimax', 'opencode', 'zen', 'opencode-go', 'xai',
  'ollama', 'lmstudio', 'llamacpp', 'vllm', 'localai', 'custom',
]);

/** Map a 9Router owner (or the id prefix) to an Antigravity provider group. */
export function providerFor(owner, id = '') {
  const direct = OWNER_PROVIDER[owner];
  if (direct) return direct;
  if (owner && KNOWN_PROVIDERS.has(String(owner).toLowerCase())) return String(owner).toLowerCase();
  const prefix = String(id).split('/')[0];
  if (OWNER_PROVIDER[prefix]) return OWNER_PROVIDER[prefix];
  if (KNOWN_PROVIDERS.has(prefix.toLowerCase())) return prefix.toLowerCase();
  return 'custom';
}

export function entryLimits(model) {
  const caps = model.capabilities || {};
  let context = caps.contextWindow || model.context_length || 128000;
  let output = caps.maxOutput || model.max_completion_tokens || 8192;
  if (!Number.isInteger(context) || context < 1024) context = 128000;
  if (!Number.isInteger(output) || output < 256) output = 8192;
  if (output >= context) output = Math.max(256, context - 1);
  return { context, output };
}

/** Stable, collision-resistant addon entry name for a 9Router model id. */
export function entryName(id) {
  return `${MANAGED_PREFIX}${slug(id)}-${sha1(id).slice(0, 6)}`;
}

/** Build grouped custom-model entries for the antigravity-add-model addon. */
export function buildAddonEntries(models, { origin, apiKey, baseUrl }) {
  return models.map((model) => {
    const id = String(model.id);
    const owner = String(model.owned_by || '');
    const { context, output } = entryLimits(model);
    const caps = model.capabilities || {};
    return {
      name: entryName(id),
      displayName: id,
      description: `9router / ${providerFor(owner, id)}`,
      provider: providerFor(owner, id),
      apiUrl: baseUrl,
      apiFormat: 'openai',
      apiKey,
      externalModelName: id,
      contextWindow: context,
      maxOutputTokens: output,
      supportsVision: Boolean(caps.vision || caps.pdf),
      supportsThinking: Boolean(caps.reasoning || caps.thinkingFormat),
      enabled: true,
    };
  });
}

/**
 * Build an Antigravity enterprise-gateway admin_settings.json payload.
 * Antigravity caps custom gateway models to `limit` (default 32).
 */
export function buildGatewayConfig(models, { origin, apiKey, limit = GATEWAY_MODEL_LIMIT, defaultModelId, preferredIds = [] } = {}) {
  const byId = new Map(models.map((model) => [String(model.id), model]));
  const ordered = [];
  const seen = new Set();
  for (const id of preferredIds) {
    if (byId.has(id) && !seen.has(id)) {
      ordered.push(byId.get(id));
      seen.add(id);
    }
  }
  for (const model of models) {
    const id = String(model.id);
    if (!seen.has(id)) {
      ordered.push(model);
      seen.add(id);
    }
  }
  const list = [];
  for (const model of ordered) {
    if (list.length >= limit) break;
    const id = String(model.id);
    const { context, output } = entryLimits(model);
    const caps = model.capabilities || {};
    list.push({
      modelId: id,
      displayName: id,
      maxTokens: context,
      maxOutputTokens: output,
      ...(caps.reasoning || caps.thinkingFormat ? { supportsThinking: true } : {}),
    });
  }
  return {
    gateway: { enabled: true, url: origin, apiKey, wireProtocol: 'openai' },
    models: {
      defaultModelId: defaultModelId || list[0]?.modelId || '',
      list,
    },
  };
}

/** Read whether Antigravity is signed into a Cloud Code (consumer) account. */
export function accountStrategy() {
  const storage = readJson(APP_STORAGE, {});
  const strategy = storage['agy.onboarding.lastLoginStrategy'] || 'unknown';
  const username = storage['agy.onboarding.lastLoginUsername'] || '';
  const isGcp = storage['agy.onboarding.lastLoginIsGcpTos'] === 'true' || strategy === 'gcp';
  return { strategy, username, isGcp };
}

/** Locate the Antigravity desktop app binary. */
export function detectAntigravityApp(explicit) {
  const candidates = [
    explicit,
    process.env.ANTIGRAVITY_APP,
    path.join(HOME, '.local', 'opt', 'Antigravity-x64', 'antigravity'),
    '/opt/Antigravity/antigravity',
    '/usr/bin/antigravity',
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* ignore */
    }
  }
  return undefined;
}

export function groupByProvider(models) {
  const groups = new Map();
  for (const model of models) {
    const provider = providerFor(String(model.owned_by || ''), String(model.id));
    if (!groups.has(provider)) groups.set(provider, []);
    groups.get(provider).push(model);
  }
  return groups;
}

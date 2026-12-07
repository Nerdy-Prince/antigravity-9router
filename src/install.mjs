// Applying the two Antigravity integration shapes.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  ADMIN_SETTINGS,
  CUSTOM_MODELS,
  GATEWAY_MODEL_LIMIT,
  MANAGED_PREFIX,
  USER_ADMIN_SETTINGS,
  backup,
  baseOrigin,
  buildAddonEntries,
  buildGatewayConfig,
  readJson,
  writeJsonAtomic,
} from './core.mjs';

function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options }).toString('utf8');
}

function tryRun(cmd, args, options = {}) {
  try {
    return run(cmd, args, options);
  } catch {
    return undefined;
  }
}

export function isAntigravityRunning() {
  const out = tryRun('pgrep', ['-x', 'antigravity']);
  return Boolean(out && out.trim());
}

// ─── Addon mode (native Google models are preserved) ───────────────────────

/** Remove our previously-managed entries plus any entry pointing at this 9Router. */
function stripManaged(models, origin) {
  const kept = [];
  const removed = [];
  for (const model of models) {
    const byName = typeof model.name === 'string' && model.name.startsWith(MANAGED_PREFIX);
    let byOrigin = false;
    try {
      byOrigin = Boolean(model.apiUrl) && baseOrigin(model.apiUrl) === origin;
    } catch {
      byOrigin = false;
    }
    if (byName || byOrigin) removed.push(model);
    else kept.push(model);
  }
  return { kept, removed };
}

export function applyAddon({ models, origin, baseUrl, apiKey, dryRun = false }) {
  const existing = readJson(CUSTOM_MODELS, { models: [] });
  const list = Array.isArray(existing.models) ? existing.models : [];
  const { kept, removed } = stripManaged(list, origin);
  const added = buildAddonEntries(models, { origin, baseUrl, apiKey });
  const merged = [...kept, ...added];
  if (!dryRun) {
    backup(CUSTOM_MODELS);
    writeJsonAtomic(CUSTOM_MODELS, { models: merged }, 0o600);
  }
  return {
    mode: 'addon',
    file: CUSTOM_MODELS,
    nativePreserved: kept.length,
    replaced: removed.length,
    added: added.length,
    total: merged.length,
    dryRun,
  };
}

export function restoreAddon({ origin, dryRun = false } = {}) {
  const existing = readJson(CUSTOM_MODELS, { models: [] });
  const list = Array.isArray(existing.models) ? existing.models : [];
  const { kept, removed } = stripManaged(list, origin || 'http://127.0.0.1:20128');
  if (!dryRun) {
    backup(CUSTOM_MODELS);
    writeJsonAtomic(CUSTOM_MODELS, { models: kept }, 0o600);
  }
  return { mode: 'addon', file: CUSTOM_MODELS, removed: removed.length, remaining: kept.length, dryRun };
}

// ─── Gateway mode (single gateway source; for accounts without Cloud Code) ──

function installAdminSettings(sourceFile) {
  // 1) passwordless sudo
  if (tryRun('sudo', ['-n', 'true']) !== undefined) {
    tryRun('sudo', ['-n', 'mkdir', '-p', path.dirname(ADMIN_SETTINGS)]);
    tryRun('sudo', ['-n', 'install', '-m', '644', sourceFile, ADMIN_SETTINGS]);
    if (fs.existsSync(ADMIN_SETTINGS)) return 'sudo';
  }
  // 2) docker group (objectively root-owned directory)
  const dockerOk = tryRun('docker', ['version', '--format', '{{.Server.Version}}']);
  if (dockerOk !== undefined) {
    const dir = path.dirname(ADMIN_SETTINGS);
    const script = `cp /src/admin_settings.json /target/admin_settings.json && chmod 644 /target/admin_settings.json`;
    const result = tryRun('docker', [
      'run', '--rm',
      '-v', `${dir}:/target`,
      '-v', `${sourceFile}:/src/admin_settings.json:ro`,
      'debian:bookworm-slim', 'sh', '-c', script,
    ]);
    if (result !== undefined && fs.existsSync(ADMIN_SETTINGS)) return 'docker';
  }
  return 'manual';
}

export function applyGateway({ models, origin, apiKey, limit = GATEWAY_MODEL_LIMIT, dryRun = false, install = true, preferredIds = [] }) {
  // Preserve the previously selected order/curation across re-runs.
  const existing = readJson(USER_ADMIN_SETTINGS, undefined) || readJson(ADMIN_SETTINGS, undefined);
  const savedIds = Array.isArray(existing?.models?.list)
    ? existing.models.list.map((entry) => entry.modelId).filter(Boolean)
    : [];
  const order = preferredIds.length ? preferredIds : savedIds;
  const config = buildGatewayConfig(models, { origin, apiKey, limit, preferredIds: order });
  if (!dryRun) writeJsonAtomic(USER_ADMIN_SETTINGS, config, 0o600);
  let method = dryRun ? 'dry-run' : 'skipped';
  if (!dryRun && install) method = installAdminSettings(USER_ADMIN_SETTINGS);
  return {
    mode: 'gateway',
    file: USER_ADMIN_SETTINGS,
    systemFile: ADMIN_SETTINGS,
    installedVia: method,
    models: config.models.list.length,
    limit,
    dryRun,
  };
}

export function restoreGateway({ dryRun = false } = {}) {
  let removedSystem = false;
  if (!dryRun) {
    if (tryRun('sudo', ['-n', 'true']) !== undefined) {
      tryRun('sudo', ['-n', 'rm', '-f', ADMIN_SETTINGS]);
      removedSystem = !fs.existsSync(ADMIN_SETTINGS);
    } else if (tryRun('docker', ['version']) !== undefined) {
      const dir = path.dirname(ADMIN_SETTINGS);
      tryRun('docker', ['run', '--rm', '-v', `${dir}:/target`, 'debian:bookworm-slim', 'sh', '-c', `rm -f /target/admin_settings.json`]);
      removedSystem = !fs.existsSync(ADMIN_SETTINGS);
    }
    if (fs.existsSync(USER_ADMIN_SETTINGS)) fs.unlinkSync(USER_ADMIN_SETTINGS);
  }
  return { mode: 'gateway', systemFile: ADMIN_SETTINGS, removedSystem, dryRun };
}

// ─── Status ────────────────────────────────────────────────────────────────

export function gatewayStatus() {
  const installed = fs.existsSync(ADMIN_SETTINGS);
  const user = readJson(USER_ADMIN_SETTINGS, undefined);
  return {
    systemFile: ADMIN_SETTINGS,
    installed,
    userFile: USER_ADMIN_SETTINGS,
    userConfigured: Boolean(user?.gateway?.enabled),
    models: user?.models?.list?.length ?? 0,
  };
}

export function addonStatus(origin) {
  const existing = readJson(CUSTOM_MODELS, { models: [] });
  const list = Array.isArray(existing.models) ? existing.models : [];
  let managed = 0;
  for (const model of list) {
    const byName = typeof model.name === 'string' && model.name.startsWith(MANAGED_PREFIX);
    let byOrigin = false;
    try {
      byOrigin = Boolean(model.apiUrl) && baseOrigin(model.apiUrl) === origin;
    } catch {
      byOrigin = false;
    }
    if (byName || byOrigin) managed += 1;
  }
  return { file: CUSTOM_MODELS, total: list.length, managed, others: list.length - managed };
}

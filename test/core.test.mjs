import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  baseOrigin,
  buildAddonEntries,
  buildGatewayConfig,
  entryLimits,
  entryName,
  normalizeBase,
  providerFor,
} from '../src/core.mjs';

test('normalizeBase adds /v1 once', () => {
  assert.equal(normalizeBase('http://127.0.0.1:20128'), 'http://127.0.0.1:20128/v1');
  assert.equal(normalizeBase('http://127.0.0.1:20128/v1/'), 'http://127.0.0.1:20128/v1');
  assert.equal(baseOrigin('http://127.0.0.1:20128/v1'), 'http://127.0.0.1:20128');
});

test('providerFor maps 9Router owners to addon provider presets', () => {
  assert.equal(providerFor('deepseekV4.1flash', 'deepseekV4.1flash/x'), 'deepseek');
  assert.equal(providerFor('oc', 'oc/x'), 'opencode');
  assert.equal(providerFor('ocz', 'ocz/x'), 'opencode-go');
  assert.equal(providerFor('nvidia', 'nvidia/x'), 'nvidia');
  assert.equal(providerFor('gemini', 'gemini/x'), 'google');
  assert.equal(providerFor('combo', 'Claude'), 'custom');
  assert.equal(providerFor('openrouter', 'openrouter/x'), 'openrouter');
  assert.equal(providerFor('mmf', 'mmf/x'), 'openai');
  assert.equal(providerFor('mystery', 'mystery/x'), 'custom');
});

test('entryLimits clamps and keeps output below context', () => {
  const { context, output } = entryLimits({ capabilities: { contextWindow: 1000, maxOutput: 5000 } });
  assert.ok(context >= 1024);
  assert.ok(output < context);
  const fallback = entryLimits({});
  assert.equal(fallback.context, 128000);
  assert.equal(fallback.output, 8192);
});

test('entryName is stable, prefixed and unique', () => {
  const a = entryName('deepseekV4.1flash/claude-opus-5.5');
  const b = entryName('deepseekV4.1flash/claude-opus-5.5');
  const c = entryName('deepseekV4.1flash/claude-opus-5');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^models\/nr9-/);
});

test('buildAddonEntries produces valid grouped entries', () => {
  const models = [
    { id: 'oc/deepseek-v4.1-flash-free', owned_by: 'oc', capabilities: { contextWindow: 200000, maxOutput: 32000, reasoning: true, vision: false } },
    { id: 'Deepseek', owned_by: 'combo', capabilities: { contextWindow: 1000000, maxOutput: 128000, vision: true } },
  ];
  const entries = buildAddonEntries(models, { origin: 'http://127.0.0.1:20128', baseUrl: 'http://127.0.0.1:20128/v1', apiKey: 'sk-test' });
  assert.equal(entries.length, 2);
  assert.equal(entries[0].provider, 'opencode');
  assert.equal(entries[0].externalModelName, 'oc/deepseek-v4.1-flash-free');
  assert.equal(entries[0].apiFormat, 'openai');
  assert.equal(entries[0].apiUrl, 'http://127.0.0.1:20128/v1');
  assert.equal(entries[0].supportsThinking, true);
  assert.equal(entries[1].provider, 'custom');
  assert.equal(entries[1].supportsVision, true);
  assert.ok(entries[0].maxOutputTokens < entries[0].contextWindow);
});

test('buildGatewayConfig respects the placeholder limit', () => {
  const models = Array.from({ length: 40 }, (_, i) => ({ id: `m/${i}`, owned_by: 'oc' }));
  const config = buildGatewayConfig(models, { origin: 'http://127.0.0.1:20128', apiKey: 'k', limit: 32 });
  assert.equal(config.gateway.enabled, true);
  assert.equal(config.gateway.url, 'http://127.0.0.1:20128');
  assert.equal(config.gateway.wireProtocol, 'openai');
  assert.equal(config.models.list.length, 32);
  assert.equal(config.models.defaultModelId, 'm/0');
  for (const entry of config.models.list) assert.ok(entry.maxTokens > entry.maxOutputTokens);
});

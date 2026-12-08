// Command-line interface for antigravity-9router.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  GATEWAY_MODEL_LIMIT,
  accountStrategy,
  detect9router,
  detectAntigravityApp,
  groupByProvider,
} from './core.mjs';
import {
  addonStatus,
  applyAddon,
  applyGateway,
  gatewayStatus,
  isAntigravityRunning,
  restoreAddon,
  restoreGateway,
} from './install.mjs';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) args[key] = true;
      else {
        args[key] = next;
        i += 1;
      }
    } else if (token.startsWith('-') && token.length === 2) {
      args[token.slice(1)] = true;
    } else {
      args._.push(token);
    }
  }
  return args;
}

function addonDeployed() {
  const dir = path.join(os.homedir(), '.local', 'state', 'antigravity-add-model', 'deployments');
  try {
    return fs.readdirSync(dir).some((name) => fs.existsSync(path.join(dir, name, 'state.json')));
  } catch {
    return false;
  }
}

function chooseMode(flag) {
  if (flag && flag !== 'auto') return flag;
  if (gatewayStatus().installed) return 'gateway';
  return accountStrategy().isGcp ? 'gateway' : 'addon';
}

function printJson(value) {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n');
}

async function commandDetect(args) {
  const detected = await detect9router({ url: args.url, key: args.key });
  const account = accountStrategy();
  const app = detectAntigravityApp(args.app);
  const result = {
    nineRouter: {
      origin: detected.origin,
      baseUrl: detected.baseUrl,
      keyPresent: detected.apiKey !== 'none',
      keySource: detected.keySource,
      models: detected.models.length,
    },
    antigravity: {
      app: app || null,
      running: isAntigravityRunning(),
      accountStrategy: account.strategy,
      account: account.username || null,
      cloudCodeUsable: !account.isGcp,
    },
    suggestedMode: chooseMode(args.mode),
  };
  if (args.json) printJson(result);
  else {
    console.log(`9Router: ${result.nineRouter.baseUrl}  (key: ${result.nineRouter.keyPresent ? result.nineRouter.keySource : 'none'})`);
    console.log(`Models:  ${result.nineRouter.models}`);
    console.log(`App:     ${result.antigravity.app || 'not found'}  (${result.antigravity.running ? 'running' : 'stopped'})`);
    console.log(`Account: ${result.antigravity.accountStrategy}${result.antigravity.account ? ` / ${result.antigravity.account}` : ''}  -> Cloud Code usable: ${result.antigravity.cloudCodeUsable}`);
    console.log(`Mode:    ${result.suggestedMode}`);
  }
  return 0;
}

async function commandList(args) {
  const detected = await detect9router({ url: args.url, key: args.key });
  const groups = groupByProvider(detected.models);
  if (args.json) {
    printJson(Object.fromEntries([...groups].map(([k, v]) => [k, v.map((m) => m.id)])));
    return 0;
  }
  console.log(`${detected.models.length} models in ${groups.size} groups (${detected.baseUrl})`);
  for (const [provider, models] of groups) {
    console.log(`\n[${provider}] (${models.length})`);
    for (const model of models) console.log(`  - ${model.id}`);
  }
  return 0;
}

async function commandApply(args) {
  const detected = await detect9router({ url: args.url, key: args.key });
  const mode = chooseMode(args.mode);
  const limit = Number(args.limit || GATEWAY_MODEL_LIMIT);
  const dryRun = Boolean(args['dry-run']);
  const account = accountStrategy();

  if (mode === 'addon') {
    const result = applyAddon({
      models: detected.models,
      origin: detected.origin,
      baseUrl: detected.baseUrl,
      apiKey: detected.apiKey,
      dryRun,
    });
    console.log(`addon mode (native Google models preserved)`);
    console.log(`  custom_models.json: +${result.added} 9router, kept ${result.nativePreserved} other, replaced ${result.replaced}`);
    if (!addonDeployed())
      console.log(`  note: the antigravity-add-model addon is not deployed on this machine yet; deploy it so the models appear.`);
    console.log(`  restart Antigravity to load the new models.`);
    return 0;
  }

  const result = applyGateway({
    models: detected.models,
    origin: detected.origin,
    apiKey: detected.apiKey,
    limit,
    dryRun,
    install: !args['no-install'],
    preferredIds: typeof args.models === 'string' ? args.models.split(',').map((s) => s.trim()).filter(Boolean) : [],
  });
  console.log(`gateway mode (all inference -> 9Router; built-in Google models are skipped)`);
  console.log(`  config: ${result.file}`);
  console.log(`  models: ${result.models} (gateway placeholder limit ${result.limit})`);
  if (result.installedVia === 'manual')
    console.log(`  install manually: sudo mkdir -p /etc/antigravity && sudo install -m 644 "${result.file}" /etc/antigravity/admin_settings.json`);
  else console.log(`  installed to /etc/antigravity/admin_settings.json via ${result.installedVia}`);
  if (account.isGcp && !args.mode)
    console.log(`  (auto-selected gateway because the signed-in account is GCP/pay-as-you-go; use --mode addon to preserve Google models instead.)`);
  console.log(`  restart Antigravity.`);
  return 0;
}

async function commandCheck(args) {
  const detected = await detect9router({ url: args.url, key: args.key });
  const account = accountStrategy();
  const gateway = gatewayStatus();
  const addon = addonStatus(detected.origin);
  const report = {
    nineRouter: { baseUrl: detected.baseUrl, models: detected.models.length },
    antigravity: { running: isAntigravityRunning(), accountStrategy: account.strategy, cloudCodeUsable: !account.isGcp },
    addon,
    gateway,
    addonDeployed: addonDeployed(),
    mode: chooseMode(args.mode),
  };
  if (args.json) {
    printJson(report);
    return 0;
  }
  console.log(`9Router ${report.nineRouter.baseUrl} (${report.nineRouter.models} models)`);
  console.log(`Antigravity ${report.antigravity.running ? 'running' : 'stopped'} | account ${account.strategy} | Cloud Code usable ${!account.isGcp}`);
  console.log(`addon:   ${addon.managed} 9router / ${addon.total} total in custom_models.json${report.addonDeployed ? ' (addon deployed)' : ' (addon NOT deployed)'}`);
  console.log(`gateway: ${gateway.installed ? 'installed' : 'not installed'} at ${gateway.systemFile} (${gateway.models} models)`);
  console.log(`active mode: ${report.mode}`);
  return 0;
}

async function commandRestore(args) {
  const detected = await detect9router({ url: args.url, key: args.key }).catch(() => ({ origin: undefined }));
  const mode = args.mode && args.mode !== 'auto' ? args.mode : 'all';
  const dryRun = Boolean(args['dry-run']);
  const out = {};
  if (mode === 'addon' || mode === 'all') out.addon = restoreAddon({ origin: detected.origin, dryRun });
  if (mode === 'gateway' || mode === 'all') out.gateway = restoreGateway({ dryRun });
  if (args.json) printJson(out);
  else {
    if (out.addon) console.log(`addon: removed ${out.addon.removed} managed entries (${out.addon.remaining} left)`);
    if (out.gateway) console.log(`gateway: system file ${out.gateway.removedSystem ? 'removed' : 'not removed'}`);
  }
  return 0;
}

export async function main(argv) {
  const args = parseArgs(argv);
  const command = args._[0] || 'check';
  switch (command) {
    case 'detect':
      return commandDetect(args);
    case 'list':
      return commandList(args);
    case 'apply':
    case 'install':
      return commandApply(args);
    case 'check':
    case 'doctor':
      return commandCheck(args);
    case 'restore':
    case 'uninstall':
      return commandRestore(args);
    case 'help':
    case '--help':
    case '-h':
    default:
      console.log(`antigravity-9router — add a local 9Router to Google Antigravity

Usage:
  antigravity-9router detect [--url URL] [--key KEY] [--json]
  antigravity-9router list   [--url URL] [--key KEY] [--json]
  antigravity-9router apply  [--mode auto|addon|gateway] [--url URL] [--key KEY]
                             [--limit N] [--models id1,id2,...] [--dry-run] [--no-install]
  antigravity-9router check  [--json]
  antigravity-9router restore [--mode auto|addon|gateway] [--dry-run]

Modes:
  addon    merge 9Router models into custom_models.json next to the built-in
           Google models (requires the antigravity-add-model addon + Cloud Code).
  gateway  route all inference to 9Router through /etc/antigravity/admin_settings.json
           (used automatically when the signed-in account cannot use Cloud Code).
  auto     gateway if already installed or the account is GCP/pay-as-you-go, else addon.

Made by Nerdy Prince — https://github.com/Nerdy-Prince · https://x.com/Nerdy_Prince1
  more projects: https://github.com/Nerdy-Prince?tab=repositories`);
      return command === 'help' || command === '--help' || command === '-h' ? 0 : 1;
  }
}

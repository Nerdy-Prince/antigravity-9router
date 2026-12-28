# <img src=".github/np/logo.svg" width="44" height="44" align="absmiddle" alt=""> Antigravity 9Router

Antigravity 9Router detects a local 9Router instance and adds its models to the model picker. The built-in Google models stay available.

![Antigravity 9Router — Local model integration](.github/np/banner.png)

**Point Google Antigravity at your local [9Router](https://github.com/snower/9router) — automatically and in a tidy, grouped list — without breaking the built-in Google models.**

It finds the 9Router running on your machine, reads its model catalog, and wires those models into Antigravity. It supports two integration shapes and picks the safe one for your account:

| Mode | When | Google models | 9Router models |
| --- | --- | --- | --- |
| **addon** (preferred) | You can sign in with a Google account that can use Cloud Code | stay, next to the 9Router ones | added, grouped by provider |
| **gateway** (fallback) | You cannot use Cloud Code (e.g. a sanctioned/`gcp` account) | not shown | all inference goes to 9Router |

`auto` chooses **gateway** only when the account can't use Cloud Code, or when gateway is already installed. In every other case it uses **addon**, which is purely additive: your existing/native models are left untouched.

## Install / usage

```sh
git clone <this-repo> antigravity-9router
cd antigravity-9router
node bin/antigravity-9router.mjs check     # detect 9Router + report state
node bin/antigravity-9router.mjs apply     # apply (auto mode)
```

Or link it as a command:

```sh
npm link          # provides the `antigravity-9router` binary
antigravity-9router check
antigravity-9router apply
```

### Commands

```
antigravity-9router detect  [--url URL] [--key KEY] [--json]
antigravity-9router list    [--url URL] [--key KEY] [--json]
antigravity-9router apply   [--mode auto|addon|gateway] [--url URL] [--key KEY]
                            [--limit N] [--dry-run] [--no-install]
antigravity-9router check   [--json]
antigravity-9router restore [--mode auto|addon|gateway] [--dry-run]
```

- **Detection** is automatic: it checks `--url`/`NINE_ROUTER_URL`, the OpenCode config (`provider.9router.options`), `http://127.0.0.1:20128`, and ports 20128–20140. The first reachable `/v1/models` wins.
- **The API key** is read from `--key`/`NINE_ROUTER_API_KEY`, then the OpenCode config. Nothing is written to stdout.
- **`--limit N`** caps the gateway model list (Antigravity's hard cap is **32**).

## Addon mode (native models preserved)

`addon` merges the 9Router models into `~/.gemini/antigravity/custom_models.json`, grouped by provider, and leaves every other entry alone. It manages only its own entries (names starting `models/nr9-` or pointing at the detected 9Router origin), so re-running is idempotent and your own entries survive.

Antigravity shows them next to its built-in Google models. This requires the [antigravity-add-model](https://github.com/vahapogut/antigravity-add-model) add-on to be deployed, and a Google account in Cloud Code usage mode. The patcher warns if the add-on is not deployed.

## Gateway mode (when Cloud Code is not available)

`gateway` writes Antigravity's enterprise-gateway config to `/etc/antigravity/admin_settings.json` (system path) with:

```json
{
  "gateway": { "enabled": true, "url": "http://127.0.0.1:20128", "apiKey": "...", "wireProtocol": "openai" },
  "models": { "defaultModelId": "...", "list": [ { "modelId": "...", "maxTokens": 1000000, "maxOutputTokens": 128000 } ] }
}
```

Antigravity then routes all inference to 9Router and skips Google sign-in. Because gateway mode replaces the model source, the built-in Google models are not listed; that is why `auto` only chooses it when Cloud Code is unusable.

Installing into `/etc` needs root. The patcher tries passwordless `sudo`, then the `docker` group, and otherwise writes the file to `~/.config/antigravity-9router/admin_settings.json` and prints the exact `sudo install` command for you to run.

## Restore

```sh
antigravity-9router restore              # remove managed entries + the gateway file
antigravity-9router restore --mode addon # only custom_models.json entries
```

Backups are written next to each file as `<file>.bak.<timestamp>`.

## Notes and limits

- Gateway mode exposes at most **32** models (Antigravity's custom-gateway placeholder limit). Addon mode is not capped by that.
- Some 9Router models return `402`/`403`/`429`; that is the model/account state inside 9Router, not the integration.
- `admin_settings.json` takes precedence over environment variables and the user settings file.

## License

> [!NOTE]
> This project is now licensed under the **MIT + NO CLAUDE License (MITNC-1.0)** — MIT for everyone, except Anthropic/Claude. See [LICENSE](LICENSE). Versions released before 2026-12-20 remain MIT; see [LICENSE-MIT-PREVIOUS.txt](LICENSE-MIT-PREVIOUS.txt).


MITNC-1.0 (MIT + NO CLAUDE) — see [LICENSE](LICENSE).

---

<!-- np-star -->
## ⭐ Like this project?

If this project was useful to you, please consider leaving a **⭐ star** on GitHub.
It costs you nothing, but it helps the project get discovered by others who need it —
and it's a big motivation for me to keep improving it.

- ⭐ **Star on GitHub:** [https://github.com/Nerdy-Prince/antigravity-9router](https://github.com/Nerdy-Prince/antigravity-9router)
- 🐦 **Follow on X:** [@Nerdy_Prince1](https://x.com/Nerdy_Prince1)
- 💻 **More of my projects:** [github.com/Nerdy-Prince](https://github.com/Nerdy-Prince)


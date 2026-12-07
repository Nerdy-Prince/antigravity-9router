# Changelog

## 0.1.0

- Initial release.
- Auto-detect a local 9Router (URL + API key) and fetch its model catalog.
- `addon` mode: merge grouped 9Router models into `custom_models.json` without
  touching the built-in Google models or the user's own entries.
- `gateway` mode: write Antigravity's enterprise-gateway `admin_settings.json`
  (with `maxTokens`/`maxOutputTokens`) for accounts that cannot use Cloud Code.
- `auto` mode selects `gateway` only when Cloud Code is unusable.
- `check`, `restore`, `detect`, `list` commands; timestamped backups.

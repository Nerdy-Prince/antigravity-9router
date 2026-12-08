# antigravity-9router

**آنتی‌گرویتی را به ۹روترِ لوکالِ سیستمت وصل می‌کند — به‌صورت خودکار، مرتب و گروه‌بندی‌شده، بدون خراب‌کردن مدل‌های رسمی گوگل.**

اسکریپت خودش ۹روترِ در حال اجرا را پیدا می‌کند، کاتالوگ مدل‌هایش را می‌خواند و آن‌ها را داخل آنتی‌گرویتی ثبت می‌کند. دو حالت دارد و بر اساس حسابِ کاربر، حالت امن را انتخاب می‌کند:

| حالت | کِی | مدل‌های گوگل | مدل‌های ۹روتر |
| --- | --- | --- | --- |
| **addon** (پیش‌فرض) | وقتی با اکانت گوگلی که Cloud Code را پشتیبانی می‌کند وارد شده‌ای | سرجایشان می‌مانند و کنار مدل‌های ۹روتر دیده می‌شوند | اضافه می‌شوند، گروه‌بندی‌شده بر اساس پروایدر |
| **gateway** (جایگزین) | وقتی Cloud Code در دسترس نیست (مثل اکانت `gcp`/تحریم) | نمایش داده نمی‌شوند | کل ترافیک به ۹روتر می‌رود |

حالت `auto` فقط وقتی **gateway** را انتخاب می‌کند که اکانت Cloud Code نداشته باشد یا gateway از قبل نصب باشد. در بقیهٔ حالات **addon** را انتخاب می‌کند که کاملاً افزایشی است و به مدل‌های موجود/رسمی کاری ندارد.

## نصب و استفاده

```sh
git clone <this-repo> antigravity-9router
cd antigravity-9router
node bin/antigravity-9router.mjs check   # تشخیص ۹روتر + گزارش وضعیت
node bin/antigravity-9router.mjs apply   # اعمال (حالت خودکار)
```

### دستورها

```
antigravity-9router detect  [--url URL] [--key KEY] [--json]
antigravity-9router list    [--url URL] [--key KEY] [--json]
antigravity-9router apply   [--mode auto|addon|gateway] [--limit N] [--dry-run] [--no-install]
antigravity-9router check   [--json]
antigravity-9router restore [--mode auto|addon|gateway] [--dry-run]
```

- تشخیص خودکار: `--url`/`NINE_ROUTER_URL`، کانفیگ OpenCode (`provider.9router.options`)، `http://127.0.0.1:20128` و پورت‌های ۲۰۱۲۸ تا ۲۰۱۴۰.
- کلید API از `--key`/`NINE_ROUTER_API_KEY` و بعد کانفیگ OpenCode خوانده می‌شود و هیچ‌جا چاپ نمی‌شود.
- `--limit N` سقفِ لیست مدل گیتوی است (سقفِ سختِ آنتی‌گرویتی **۳۲** است).

## حالت addon (مدل‌های رسمی سالم می‌مانند)

مدل‌های ۹روتر را داخل `~/.gemini/antigravity/custom_models.json` ادغام می‌کند، به تفکیک پروایدر، و به بقیهٔ ورودی‌ها دست نمی‌زند. فقط ورودی‌های خودش را مدیریت می‌کند (نام‌های `models/nr9-` یا آدرس‌هایی که به همان ۹روتر اشاره می‌کنند)، پس اجرای دوباره بی‌خطر و idempotent است. برای نمایش، افزونهٔ [antigravity-add-model](https://github.com/vahapogut/antigravity-add-model) باید deploy شده باشد و اکانت در حالت Cloud Code باشد.

## حالت gateway (وقتی Cloud Code نیست)

`/etc/antigravity/admin_settings.json` را با تنظیمات گیتوی می‌نویسد تا آنتی‌گرویتی همه‌چیز را به ۹روتر بفرستد و ورود گوگل را رد کند. چون این حالت منبع مدل را عوض می‌کند، مدل‌های رسمی گوگل لیست نمی‌شوند؛ برای همین `auto` فقط وقتی این حالت را می‌گیرد که Cloud Code قابل استفاده نباشد.

نصب در `/etc` نیاز به root دارد؛ اسکریپت اول sudo بدون‌رمز، بعد گروه `docker` را امتحان می‌کند و در غیر این‌صورت فایل را در `~/.config/antigravity-9router/admin_settings.json` می‌نویسد و دستور `sudo install` را چاپ می‌کند.

## بازگردانی

```sh
antigravity-9router restore              # حذف ورودی‌های مدیریت‌شده + فایل گیتوی
antigravity-9router restore --mode addon # فقط ورودی‌های custom_models.json
```

از هر فایل قبل از تغییر، نسخهٔ پشتیبان `<file>.bak.<timestamp>` ساخته می‌شود.

## نکته‌ها

- در حالت gateway حداکثر **۳۲** مدل نمایش داده می‌شود (سقف placeholder آنتی‌گرویتی). حالت addon این سقف را ندارد.
- بعضی مدل‌های ۹روتر ممکن است `402/403/429` بدهند؛ این وضعیتِ خود مدل/اکانت داخل ۹روتر است، نه این اسکریپت.

## مجوز

MIT.

---

<!-- np-star -->
## ⭐ این پروژه را دوست داشتی؟

اگر این پروژه برایت مفید بود، یک **⭐ استار** روی گیت‌هاب بده — همین یک کلیک کمک می‌کند
پروژه بیشتر دیده شود و به بقیه‌ای که دنبالش هستند برسد. برایت هزینه‌ای ندارد، ولی برای من
انگیزهٔ بزرگی است.

- ⭐ **استار در گیت‌هاب:** [https://github.com/Nerdy-Prince/antigravity-9router](https://github.com/Nerdy-Prince/antigravity-9router)
- 🐦 **دنبال کردن در X:** [@Nerdy_Prince1](https://x.com/Nerdy_Prince1)
- 💻 **بقیهٔ پروژه‌های من:** [github.com/Nerdy-Prince](https://github.com/Nerdy-Prince)

> [!NOTE]
> استار زدن عمومی است، اما هیچ اطلاعات شخصی‌ای از تو نمایش نمی‌دهد؛ فقط اسم کاربری‌ات
> کنار شمارندهٔ استارها دیده می‌شود.


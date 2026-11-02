# مقاسات صور المتاجر — Marketplace Image Kit

<p align="center">
  <img src="docs/demo.gif" alt="Marketplace Image Kit Demo" width="800" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0EA5E9.svg" alt="MIT License" /></a>
  <a href="https://ahmedqa.com/marketplace-image-kit/"><img src="https://img.shields.io/badge/Live_Demo-ahmedqa.com-0EA5E9.svg" alt="Live Demo" /></a>
  <a href="https://github.com/ahmed1blog-dot/marketplace-image-kit/stargazers"><img src="https://img.shields.io/github/stars/ahmed1blog-dot/marketplace-image-kit?style=flat&color=0EA5E9" alt="GitHub Stars" /></a>
  <a href="https://github.com/ahmed1blog-dot/marketplace-image-kit/releases"><img src="https://img.shields.io/github/v/release/ahmed1blog-dot/marketplace-image-kit?color=0F172A" alt="Latest Release" /></a>
</p>

**جهّز صور منتجاتك لكل المنصات دفعة واحدة — داخل متصفحك، بدون رفع ولا اشتراك.**

<p align="center">
  <a href="https://ahmedqa.com/marketplace-image-kit/"><strong>جرّبها الآن على ahmedqa.com</strong></a> ·
  <a href="https://github.com/ahmed1blog-dot/marketplace-image-kit"><strong>أعطها نجمة على GitHub</strong></a>
</p>

---

## المشكلة التي تحلها
كل منصة تجارة إلكترونية تطلب مقاساً ونسبة وخلفية مختلفة (أمازون يشترط خلفية بيضاء نقية `#FFFFFF` وأن يملأ المنتج 85% من الإطار، ترينديول يطلب صورة طولية 1200×1800، وسلة وزد وShopify وMeta لها مقاسات مربعة أو عمودية خاصة). بدلاً من قضاء ساعات في تعديل كل صورة يدوياً، ترفع صورك مرة واحدة وتستلم ملف ZIP مرتباً بمجلد لكل منصة في ثوانٍ.

## الميزات
- **رفع متعدد سريع:** سحب وإفلات حتى 100 صورة دفعة واحدة (JPG, PNG, WebP بحد 25MB للصورة).
- **مقاسات موثّقة للمنصات:** سلة، زد، أمازون، نون، ترينديول، Shopify، وMeta (كتالوج، بوست 4:5، ستوري/ريلز 9:16).
- **ثلاثة أوضاع ملاءمة ذكية:**
  - `Smart Pad`: يكتشف حدود المنتج تلقائياً (Auto-trim) ويقربه ليملأ 85% من الإطار على خلفية بيضاء نقية.
  - `Pad`: احتواء كامل للمنتج مع تعبئة الخلفية.
  - `Cover`: ملء الإطار بالكامل مع قص متوازن من المركز.
- **احترام قيود الحجم (`max_bytes`):** خفض تدريجي ذكي للجودة (حتى 0.7) إذا تجاوزت الصورة حد المنصة، مع تنبيه واضح.
- **دعم كامل للأسماء العربية:** تحويل أسماء الملفات العربية إلى Slug نظيف خالٍ من التشكيل والرموز (`{name}-{platform}-{w}x{h}.{ext}`).
- **تصحيح اتجاه صور الجوال:** قراءة اتجاه الصورة الأصلي وحذف بيانات EXIF تلقائياً.
- **مقاسات مخصصة:** إمكانية إضافة وحفظ مقاساتك الخاصة محلياً في المتصفح.

## الاستخدام في 3 خطوات
1. **ارفع الصور:** اسحب صور منتجاتك إلى منطقة الرفع أو جرّب بالصور التجريبية.
2. **اختر المنصات:** حدد منصات البيع المطلوبة أو اضغط «المتاجر السعودية فقط».
3. **نزّل الملف:** اضغط «جهّز الصور الآن» ثم نزّل ملف `ZIP` مقسماً بمجلد مستقل لكل منصة.

## الخصوصية: كل شيء داخل متصفحك
لا تغادر صورك جهازك إطلاقاً. تتم كامل المعالجة محلياً داخل المتصفح عبر `Web Workers` و`OffscreenCanvas`، بدون أي خادم وسيط أو متتبعات خارجية، مع إزالة بيانات الموقع والكاميرا (EXIF) تلقائياً عند التصدير.

## التشغيل محلياً
```bash
npm install
npm run dev
```
ولتشغيل الاختبارات:
```bash
npm test          # اختبارات الوحدات (Vitest)
npm run test:e2e  # اختبارات النهاية إلى النهاية (Playwright)
```

## التقنيات المستخدمة
- **TypeScript + Vite** (بدون أي إطار عمل ثقيل).
- **Web Workers + OffscreenCanvas** للمعالجة المتوازية بدون تجميد الواجهة.
- **fflate** (رخصة MIT) لضغط ملفات الـ ZIP بسرعة داخل المتصفح.
- **Vitest + Playwright** لضمان جودة الحسابات والمخرجات.

## خارطة الطريق (Roadmap)
- إزالة الخلفية داخل المتصفح.
- دعم صيغة الصور `HEIC` مباشرة من أجهزة iPhone.

## المساهمة
المساهمات مرحب بها! يرجى قراءة دليل المساهمة في [CONTRIBUTING.md](CONTRIBUTING.md).

## المؤلف
صنعها **أحمد مروان** — [ahmedqa.com](https://ahmedqa.com) · [@qqad7](https://www.instagram.com/qqad7)

---

## English

**Batch-resize product photos to every marketplace spec in one click — 100% in your browser.**

### Problem Solved
Every marketplace enforces different dimensions, aspect ratios, and background rules (Amazon requires a pure `#FFFFFF` background with the product filling 85% of the frame, Trendyol mandates 1200×1800 portrait images, while Salla, Zid, Shopify, and Meta Catalog use square or vertical formats). Instead of spending hours in image editors, upload your product photos once and get an organized ZIP with a folder per platform.

### Features
- **Batch Upload:** Drag & drop up to 100 images (JPG, PNG, WebP, up to 25MB each).
- **Verified Marketplace Presets:** Salla, Zid, Amazon, Noon, Trendyol, Shopify, and Meta (Catalog, 4:5 Feed, 9:16 Story/Reels).
- **Three Fit Modes:** `Smart Pad` (auto-trims empty margins and scales product to target fill ratio), `Pad` (contain with background fill), and `Cover` (center crop).
- **Automatic File Size Compliance:** Respects platform `max_bytes` limits via binary-search quality stepping down to 0.7.
- **Arabic-Safe File Naming:** Converts Arabic filenames into clean slugs (`{name}-{platform}-{w}x{h}.{ext}`).
- **EXIF Stripping & Auto-Orientation:** Fixes mobile photo rotation and removes sensitive EXIF metadata.
- **Custom Presets:** Add and persist custom dimensions in `localStorage`.

### 3-Step Usage
1. **Upload Photos:** Drop your product photos or load sample images.
2. **Select Platforms:** Pick the target marketplaces or click "Saudi Marketplaces Only".
3. **Download:** Process and download a single organized ZIP archive.

### Privacy
100% client-side execution using `Web Workers` and `OffscreenCanvas`. Zero server uploads, zero third-party trackers.

### Local Development
```bash
npm install
npm run dev
```

### Author
Built by **Ahmed Marwan** — [ahmedqa.com](https://ahmedqa.com) · [@qqad7](https://www.instagram.com/qqad7)

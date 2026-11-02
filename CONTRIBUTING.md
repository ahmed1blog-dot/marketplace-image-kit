# المساهمة في المشروع / Contributing

شكراً لاهتمامك بالمساهمة في **مقاسات صور المتاجر (Marketplace Image Kit)**.

## قواعد المساهمة (العربية)
1. **تحديث المقاسات (`src/data/presets.json`):** لا تضف أو تعدّل أي مقاس لمنصة إلا مع إرفاق رابط رسمي من مركز مساعدة المنصة (`source_url`) وتحديث تاريخ التحقق (`verified_at`).
2. **معايير الكود:** المشروع مبني بـ TypeScript الصارم (`strict: true`) بدون أطر عمل خارجية، وكل منطق المعالجة في `src/core/` يجب أن يكون مغطى باختبارات Vitest بنسبة لا تقل عن 80%.
3. **الاعتماديات:** تُقبل فقط المكتبات الضرورية جداً بترخيص MIT أو Apache-2.0 أو BSD أو ISC.
4. **الـ Commits:** استخدم صيغة Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).

---

## Contribution Guidelines (English)
1. **Updating Presets (`src/data/presets.json`):** Every preset dimension or limit change must include an official documentation URL (`source_url`) and `verified_at` date. If no official source exists, set `"verified": false`.
2. **Code Standards:** Pure TypeScript (`strict: true`), zero framework overhead, and ≥ 80% unit test coverage on `src/core/`.
3. **Dependencies:** Only MIT / Apache-2.0 / BSD / ISC packages are permitted.
4. **Commits:** Follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).

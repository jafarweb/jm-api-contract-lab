# JM API Contract Lab

مختبر مفتوح المصدر لمراجعة توافق عقود OpenAPI قبل إصدار تحديثات واجهات API. يقارن نسختين بصيغة JSON، ويصنّف التغييرات المحتمل أن تكسر التوافق، والملاحظات التي تحتاج مراجعة، والتغييرات المعلوماتية.

[المعاينة التفاعلية العامة](https://jm-api-contract-lab.sassyjellyfish32.chatgpt.site)

```sh
node cli.mjs example-before.json example-after.json --json
node cli.mjs example-before.json example-after.json --fail-on-breaking
node --test test.mjs
```

يعمل المحرك داخل المتصفح أو عبر Node.js دون تبعيات خارجية. يدعم المراجع المحلية ولا يجري طلبات API حقيقية. واجهة عربية وإنجليزية، وتفاصيل الملاحظات التقنية بالإنجليزية. لا يثبت التوافق الكامل، ولا يدعم YAML أو التحقق الكامل من مخططات JSON Schema. التصدير قد يحتوي أسماء المسارات والمعاملات، لذلك لا تشارك نتائج خاصة.

راجع [دليل المساهمة](CONTRIBUTING.md) و[المهام المفتوحة](https://github.com/jafarweb/jm-api-contract-lab/issues).

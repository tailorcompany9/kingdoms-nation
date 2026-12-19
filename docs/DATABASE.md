# KINGDOMS — تصميم قاعدة البيانات

قاعدة واحدة: **Postgres** (Neon). كل جدول وعلاقة هنا مبني على مبادئ: السيرفر مصدر الحقيقة، لا مال ولا ملكية في المتصفح، وكل حركة حساسة داخل معاملة واحدة.

الحالة الآن: **30 جدولًا منفّذة فعليًا** عبر `db/migrations/0001_identity.sql` و`0002_core_world.sql` و`db/seed/0001_reference.sql`. الجداول التي تظهر بعلامة «مرحلة لاحقة» مصمَّمة هنا وتُنفَّذ في مرحلتها كما هو مذكور.

---

## ١. خريطة النطاقات

```mermaid
erDiagram
  users ||--|| profiles : "له ملف"
  users ||--|| citizens : "مواطن"
  users ||--o{ user_roles : "يحمل أدوارًا"
  roles ||--o{ user_roles : ""
  roles ||--o{ role_permissions : ""
  permissions ||--o{ role_permissions : ""
  users ||--o{ sessions : "جلسات"
  users ||--o{ audit_log : "أفعاله"
  users ||--|| bank_accounts : "حساب بنكي"
  cities ||--o{ profiles : "يسكن"
  cities ||--o{ districts : "أحياء"
  districts ||--o{ land_parcels : "قطع أرض"
  land_parcels ||--o{ properties : "مباني"
  properties ||--o{ property_ownership_history : "سجل ملكية"
  properties ||--o{ leases : "عقود إيجار"
  users ||--o{ companies : "يؤسس"
  companies ||--o{ company_shares : "حصص"
  companies ||--o{ job_postings : "وظائف"
  users ||--o{ employments : "يعمل"
  bank_accounts ||--o{ transactions : "مدين/دائن"
  nation_state ||--|| bank_accounts : "الخزينة"
  ministries ||--o{ laws : "تقترح"
```

---

## ٢. الهوية والحسابات — منفَّذ (`0001`)

### users
الحساب نفسه. `id uuid` مفتاح، `username` و`email` فريدان عبر فهرس على `lower()` (فريد بغض النظر عن حالة الأحرف)، `password_hash` بصيغة `scrypt$N$r$p$salt$hash`، `locale` (ar/en)، `status` (active/suspended/closed)، `failed_attempts` و`locked_until` لقفل الحساب، `last_login_at`.

### profiles
الملف العام: `display_name` (٢–٤٨ حرفًا بقيد في القاعدة)، `bio` (حتى ٢٨٠)، `city_code` → `cities`، `reputation`، `joined_at`. علاقة واحد-لواحد مع `users` بـ`ON DELETE CASCADE`.

### citizens
سجل المواطنة: `user_id`، `city_code`، `status`، `joined_at`. منفصل عن `profiles` لأن المواطنة حالة قانونية (يمكن تعليقها) لا بيانات عرض.

### roles / permissions / role_permissions / user_roles
أدوار الدولة وصلاحياتها. `roles.rank` يحدد التسلسل (الملك ١٠٠، المواطن ١٠). `user_roles` يقبل عدة أدوار للمستخدم (وزير + صاحب شركة مثلًا). الفحص في السيرفر عبر `requirePermission`.

### sessions
جلسة = صف. `token_hash` (SHA-256 للرمز، لا الرمز نفسه)، `expires_at`، `revoked_at`، `ip`، `user_agent`، `last_seen_at`. إلغاء الجلسة فوري من السيرفر، ولا يحتاج المتصفح أن يتعاون.

### login_attempts
سجل كل محاولة دخول (ناجحة أو لا) للكشف عن التخمين.

### audit_log
سجل تدقيق ملحق-فقط: `actor_user_id`، `action` (مثل `account.registered`، `auth.login`، `royal.granted`)، `entity_type`، `entity_id`، `metadata jsonb`، `ip`، `created_at`. يُكتب داخل نفس معاملة الفعل.

---

## ٣. المال — منفَّذ (`0001`)

### bank_accounts
حساب لكل كيان مالي: `owner_type` (player/company/state/bank/npc)، `owner_id`، `account_no` فريد، `currency_code` (KGD)، `balance numeric(18,2) CHECK (balance >= 0)`، `status`. فهرس فريد `(owner_type, owner_id)` يمنع حسابين لنفس المالك.

### transactions
كل حركة: `reference` فريد (منع التكرار)، `kind`، `amount > 0`، `debit_account_id`، `credit_account_id` (يجب أن يختلفا)، `status` (pending/posted/failed/reversed)، `metadata jsonb`. لا يُحدَّث صف قديم: التصحيح يكون حركة عكسية، فالسجل لا يكذب أبدًا.

**قواعد ثابتة:**
- لا رصيد سالب (قيد في القاعدة).
- كل تحويل داخل معاملة واحدة مع `SELECT … FOR UPDATE` على الحسابين.
- `reference` فريد = لا خصم مزدوج لنفس الطلب.

---

## ٤. الدولة والمدن — منفَّذ (`0001` + بذور)

### nation_state
صف واحد (`id = 1`): الاسم عربي/إنجليزي، الشعار، `founded_at`، `capital_city_code`، العملة، `monarch_user_id`، `treasury_account_id` → `bank_accounts`، ونسب الضرائب الافتراضية.

### cities
`code` مفتاح، أسماء، `kind` (capital/city/town)، `is_capital`، `population`، `area_km2`، `budget`، إحداثيات خريطة (`map_x`, `map_y`). ست مدن مبنية في البذور والعاصمة محددة.

### ministries
١٤ وزارة: `code`، أسماء، `budget`، `spent`، `minister_user_id`، `status`. الميزانية هنا هي ربط الوزارة بخزينة الدولة في المرحلة ٩.

---

## ٥. العالم والعقارات — الهيكل منفَّذ (`0002`)، السلوك في المراحل ٣ و٥

### districts
أحياء داخل المدينة: `city_code`، `code`، أسماء، `zone_kind` (سكني/تجاري/صناعي/زراعي/سياحي/ميناء/مطار/مختلط)، `area_km2`، `population`. فريد `(city_code, code)`.

### land_parcels
قطعة أرض: `code` فريد، `city_code`، `district_id`، `zone_kind`، `area_m2`، `base_price`، `status` (unowned/owned/reserved/under_construction)، `owner_user_id`، `owner_company_id`، إحداثيات.
**قيد `land_single_owner`:** لا يمكن أن يملك القطعة لاعب وشركة معًا.

### properties
مبنى على الأرض: `code` فريد، `parcel_id`، المدينة والحي، `kind` (بيت/شقة/فيلا/برج/مكتب/محل/مخزن/مصنع/مزرعة/فندق)، المساحة والغرف والطوابق، المالك (لاعب أو شركة بقيد واحد فقط)، `status`، `value`، `purchase_price`، `purchased_at`، `deleted_at` (حذف منطقي).

### property_ownership_history
سجل نقل الملكية: من مالك إلى مالك، السعر، السبب، الوقت. **لا يُحدَّث ولا يُحذف**، وهو المرجع عند أي نزاع ملكية.

### leases
عقد إيجار: العقار، المالك، المستأجر، الإيجار، التأمين، البداية والنهاية، الحالة. عقد واحد نشط لكل عقار (يُفرض في المرحلة ٥ بفهرس جزئي).

**قواعد الملكية:** لا عقار لمالكين، لا نقل ملكية بدون صف في `property_ownership_history` وحركة في `transactions` داخل نفس المعاملة.

---

## ٦. طبقة العالم ثلاثي الأبعاد — التصميم (المرحلة ٣)

العالم مش ملف خريطة في العميل: كل ما تراه العين صف في القاعدة.

**إضافات على الجداول الموجودة:**
- `districts.ring smallint` — الحلقة: ٠ مركز (القصر)، ١ أثرياء، ٢ وسط، ٣ أقل دخلًا، ٤ أطراف (مزارع وطواحين).
- `districts.layout jsonb` — معاملات توليد الحي (بذرة عشوائية، كثافة، ارتفاعات) لإعادة إنتاج نفس الشكل دائمًا.
- `land_parcels.position_x`, `position_z`, `rotation_y` — موقع القطعة في المدينة.
- `properties.position_x`, `position_z`, `rotation_y`, `footprint_w`, `footprint_d`, `model_key`, `enterable boolean` — الشكل والموقع والمدخل. المبنى هو نفس صف العقار، مافيش جدول مباني موازي.

**جداول جديدة:**
- `road_nodes(id, city_code, x, z)` — عُقد شبكة الطرق.
- `road_segments(id, city_code, from_node, to_node, kind, width)` — مقاطع الطرق (شارع رئيسي/فرعي/ممر). شبكة واحدة تستخدمها NPC واللاعب والتصادم.
- `building_entrances(id, property_id, x, z, facing)` — مدخل المبنى واتجاهه.
- `npcs(id, name_ar, name_en, home_property_id, workplace_property_id, income, age, status)` — السكان الافتراضيون.
- `npc_schedules(npc_id, day_part, activity, target_property_id)` — جدول اليوم (بيت/عمل/سوق).
- `npc_state(npc_id, x, z, node_id, activity, updated_at)` — الموقع الحالي والحدث، وهو ما يقرأه العميل.
- `world_snapshots(city_code, version, payload jsonb, created_at)` — لقطة مجمّعة للمدينة تُخزَّن مؤقتًا وتُعاد بناؤها عند أي تغيير في الأحياء أو الطرق أو المباني، بدل تجميعها من الصفر في كل طلب.

**قواعد:** موقع أي مبنى يأتي من `properties`، وملكيته من نفس الصف، ودخوله يفتح بيانات الشركة/العقار بنفس المعرّف. NPC لا يملك عقارًا ولا يحكم، وحركته لا تُخزَّن إلا كحالة أخيرة وحدث في `sim_events`، لا كسجل لكل خطوة.

## ٧. الشركات والوظائف — الهيكل منفَّذ (`0002`)، السلوك في المرحلة ٨

### companies
الاسم، `slug` فريد، القطاع، المالك، المدينة، `license_no` فريد (ترخيص)، رأس المال، عدد الأسهم وسعر السهم، `bank_account_id` (حساب الشركة)، الحالة.

### company_shares
حصص المستثمرين: الشركة + المالك + عدد الأسهم + متوسط السعر. فريد `(company_id, holder_user_id)`.

### job_postings / employments
الوظائف: صاحب العمل (شركة أو وزارة)، النوع (خاص/حكومي/عسكري/أمني)، المسمى، المدينة، الراتب، عدد المقاعد، أقل خبرة، الحالة.
التوظيف: المستخدم، الوظيفة، صاحب العمل، المسمى، الراتب، الحالة، تاريخ البداية والنهاية. وظيفة نشطة واحدة في الوقت نفسه تُفرض في المرحلة ٨.

---

## ٨. الحكومة والأخبار — الهيكل منفَّذ (`0002`)، السلوك في المراحل ٩ و١٣

### laws
قانون: `code` فريد، عنوان عربي/إنجليزي، التصنيف، النص، الحالة (draft/approved/rejected/repealed)، من اعتمده ومتى، تاريخ النفاذ. لا يصبح قانونًا نافذًا إلا باعتماد ملكي مسجَّل.

### news_articles / notifications
الصحيفة الرسمية: عنوان ونص بالعربية والإنجليزية، التصنيف، الناشر، وقت النشر.
الإشعارات: إشعار لكل مستخدم (نوع، عنوان، نص، وقت القراءة).

---

## ٩. المحاكاة — الهيكل منفَّذ (`0002`)

### sim_clock
صف واحد: `tick_seconds`، `current_day`، `last_tick_at`، `status` (idle/running/paused). منه يُحسب التعويض بعد أي انقطاع.

### sim_events
طابور أحداث: `kind`، `payload jsonb`، `scheduled_at`، `processed_at`. فهرس على `(processed_at, scheduled_at)` لسحب الأحداث الجاهزة بسرعة. كل حدث يُنفَّذ مرة واحدة ويُختم.

---

## ١٠. جداول المراحل القادمة (مصمَّمة، غير منفَّذة بعد)

| النطاق | الجداول المخططة | المرحلة |
| --- | --- | --- |
| السوق | `commodity_types`, `inventories`, `market_orders`, `market_trades`, `price_history`, `auctions`, `bids` | ٧ |
| العقود | `contracts`, `contract_parties`, `contract_events` | ٧ |
| البنوك | `loans`, `loan_installments`, `mortgages`, `statements` | ٦ |
| الحكومة | `cabinet_meetings`, `proposals`, `royal_decrees`, `budget_allocations`, `tax_rates` | ٩ |
| الجيش والشرطة | `military_units`, `ranks`, `personnel`, `equipment`, `patrols`, `cases`, `fines`, `warrants`, `prisons` | ١٠ |
| الخدمات | `hospitals`, `schools`, `utilities`, `service_quality` | ١١ |
| السكان | `npcs`, `npc_needs`, `npc_behavior_log` | ١١ |
| النقل | `vehicles`, `routes`, `ports`, `airports` | ٣ و١٧ في المواصفات |

كل جدول من هذه سيأتي مع ملف ترحيل خاص به (`0003_…`, `0004_…`) واختبارات قبل الانتقال للمرحلة التالية.

---

## ١١. قواعد عامة تُطبَّق على كل جدول جديد

1. `id uuid` افتراضي أو مفتاح نصي واضح، لا مفاتيح متسلسلة مكشوفة للخارج.
2. `created_at timestamptz NOT NULL DEFAULT now()` في كل جدول.
3. الحذف منطقي (`deleted_at`) لكل ما له قيمة تاريخية (عقارات، شركات، عقود).
4. أسماء عربية وإنجليزية في كل ما يظهر للمستخدم.
5. كل قيد مهم يُفرض في القاعدة (CHECK / UNIQUE / FK) لا في الكود فقط.
6. كل حركة مالية أو ملكية تُسجَّل في `transactions` و/أو `audit_log` داخل نفس المعاملة.

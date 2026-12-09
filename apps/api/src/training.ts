// بيئة التدريب (المرحلة ٧، القرار ٧٨، docs/plans/phase-7.md القسم د، والدليل docs/admin/training.md).
//
// نفس الخادم الحقيقي بإعداد واحد MAZOOD_ENV=training وقاعدة بيانات منفصلة. في وضع التدريب:
// - ما يطلع شي للعالم: لا رسائل نصية ولا إشعارات جوال ولا إيميل (server.ts)، ورمز الدخول ثابت (TRAINING_OTP).
// - بيانات وهمية جاهزة (seedTraining): مصانع ومزوّدين بأسماء وهمية، وطلبات في كل حالة، وتوثيق ينتظر، وبلاغ، وتذاكر،
//   وحساب لكل دور. **بدون أي هوية أو رقم حقيقي**: الجوالات من نطاق 0550000xxx، والأرقام بالشكل الصحيح بس.
// - ترجع لحالتها الأولى كل ليلة (الساعة ٣ الفجر بالرياض) أو بزر للمدير العام (resetTraining).
//
// **الحماية (assertInstance):** كل قاعدة عليها علامة (instance_info.env). خادم التدريب يرفض يشتغل على قاعدة «حقيقية»،
// والخادم الحقيقي يرفض قاعدة «تدريب». وقاعدة فيها بيانات بدون علامة (من قبل هذي المرحلة) نعتبرها حقيقية.
// والإعادة (اللي تمسح كل شي) ما تشتغل أبدًا إلا على قاعدة علامتها «تدريب».
import { requiredDocsFor } from "@mazood/shared";
import { buildApp } from "./app.ts";
import { TRAINING_OTP } from "./auth.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { migrate } from "./migrate.ts";
import type { SmsSender } from "./sms.ts";
import type { FileStorage } from "./storage.ts";

export type InstanceEnv = "live" | "training";

export async function readInstanceEnv(db: Db): Promise<InstanceEnv | null> {
  const [r] = await db.query<{ value: InstanceEnv }>("SELECT value FROM instance_info WHERE key='env'");
  return r?.value ?? null;
}

/**
 * يتأكد إن القاعدة من نفس نوع الخادم، ويكتب العلامة أول مرة. يرمي خطأ (والخادم ما يشتغل) لو ما تطابقت.
 * لازم ينادى بعد migrate.
 */
export async function assertInstance(db: Db, env: InstanceEnv): Promise<void> {
  const marked = await readInstanceEnv(db);
  if (!marked) {
    const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM users");
    // قاعدة فيها بيانات وما عليها علامة: من قبل هذي المرحلة، يعني حقيقية.
    const actual: InstanceEnv = n > 0 ? "live" : env;
    if (actual !== env) throw new Error(trainingMismatch(env, actual));
    await db.query("INSERT INTO instance_info (key, value) VALUES ('env', $1) ON CONFLICT (key) DO NOTHING", [env]);
    return;
  }
  if (marked !== env) throw new Error(trainingMismatch(env, marked));
}

function trainingMismatch(server: InstanceEnv, db: InstanceEnv) {
  return server === "training"
    ? "الخادم بوضع التدريب (MAZOOD_ENV=training) والقاعدة حقيقية. وقفنا عشان ما تنمسح البيانات الحقيقية. استخدم قاعدة تدريب منفصلة."
    : `الخادم حقيقي والقاعدة قاعدة ${db === "training" ? "تدريب" : "غير معروفة"}. وقفنا. شيّك DATABASE_URL وMAZOOD_ENV.`;
}

/** يمسح كل شي ويرجّع البيانات الوهمية. يرفض لو القاعدة مو قاعدة تدريب. */
export async function resetTraining(db: Db, storage: FileStorage, config: Config, now: Date = new Date()) {
  if (config.mazoodEnv !== "training") throw new Error("الإعادة في بيئة التدريب بس");
  const marked = await readInstanceEnv(db).catch(() => null);
  if (marked !== "training") {
    const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM users").catch(() => [{ n: 0 }]);
    if (n > 0 || marked) throw new Error("القاعدة مو قاعدة تدريب: ما مسحنا شي");
  }
  // السجل والأحداث ما تنمسح (محمية)، فنشيل المخطط كامل ونرجّعه من التحديثات.
  await db.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrate(db);
  await db.query("INSERT INTO instance_info (key, value) VALUES ('env', 'training')");
  return seedTraining(db, storage, config, now);
}

/** جوالات التدريب (وهمية). مكتوبة في docs/admin/training.md مع الرمز الثابت. */
export const TRAINING_ACCOUNTS = {
  owner: "0550000001",
  general_manager: "0550000002",
  verification: "0550000003",
  support: "0550000004",
  finance: "0550000005",
  factories: ["0550000011", "0550000012", "0550000013"],
  providers: ["0550000021", "0550000022", "0550000023"],
  pendingProviders: ["0550000031", "0550000032"],
} as const;

const PDF = Buffer.from("%PDF-1.4\n% مستند تدريب وهمي\n%%EOF");

function multipart(fields: Record<string, string>, file: Buffer) {
  const boundary = "----mazoodtraining" + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="doc.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
    file,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  );
  return { payload: Buffer.concat(parts), headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
}

/**
 * يعبّي قاعدة تدريب فاضية بالبيانات الوهمية. يمر على نفس مسارات الخادم الحقيقية (app.inject)، فالبيانات
 * سليمة بنفس قواعد المنصة. يرجّع عدد اللي انضاف.
 */
export async function seedTraining(db: Db, storage: FileStorage, config: Config, now: Date = new Date()) {
  if ((await readInstanceEnv(db)) !== "training") throw new Error("القاعدة مو قاعدة تدريب");
  const silent: SmsSender = { async send() {} };
  const app = await buildApp({ db, sms: silent, config: { ...config, mazoodEnv: "training" }, storage, now: () => now, strictRateLimits: false, ai: null });
  const call = async (method: "GET" | "POST" | "PUT", url: string, token: string | null, payload?: object, headers: Record<string, string> = {}) => {
    const r = await app.inject({
      method,
      url,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      ...(payload !== undefined ? { payload: payload as never } : {}),
    });
    if (r.statusCode >= 300) throw new Error(`تعبئة التدريب: ${method} ${url} ← ${r.statusCode} ${r.body.slice(0, 300)}`);
    return r.json();
  };
  const signIn = async (phone: string, as?: "factory" | "provider") => {
    await call("POST", "/v1/auth/otp/request", null, { phone });
    return (await call("POST", "/v1/auth/otp/verify", null, { phone, code: TRAINING_OTP, ...(as ? { as } : {}) })).token as string;
  };

  try {
    // ١. الفريق: حساب لكل دور.
    const staffNames: Record<string, string> = {
      owner: "المالك (تدريب)",
      general_manager: "مدير عام (تدريب)",
      verification: "موظف توثيق (تدريب)",
      support: "خدمة عملاء (تدريب)",
      finance: "مالية (تدريب)",
    };
    for (const role of ["owner", "general_manager", "verification", "support", "finance"] as const) {
      const phone = `+966${TRAINING_ACCOUNTS[role].slice(1)}`;
      const [u] = await db.query<{ id: string }>("INSERT INTO users (phone, role, display_name) VALUES ($1,'staff',$2) RETURNING id", [
        phone,
        staffNames[role],
      ]);
      await db.query("INSERT INTO staff (user_id, role) VALUES ($1,$2)", [u.id, role]);
    }

    // ٢. العملاء: ٣ منشآت وهمية.
    const factoryNames = ["مصنع الواحة للبلاستيك (تدريب)", "مصنع النخيل للأغذية (تدريب)", "شركة المدار للمقاولات (تدريب)"];
    const factories: string[] = [];
    for (let i = 0; i < 3; i++) {
      const token = await signIn(TRAINING_ACCOUNTS.factories[i]);
      await call("PUT", "/v1/factory", token, { name: factoryNames[i], commercialRegister: `101000000${i}`, vatNumber: `30000000000${i}${i}${i}3` });
      factories.push(token);
    }

    // ٣. مزوّدين موثّقين: نقل، ونظافة، ونقل ونظافة.
    const providerSetups = [
      { name: "مؤسسة السهم للنقل (تدريب)", categories: ["transport"] },
      { name: "مؤسسة اللمعة للنظافة (تدريب)", categories: ["cleaning"] },
      { name: "شركة الجسر للخدمات (تدريب)", categories: ["transport", "cleaning"] },
    ];
    const providers: string[] = [];
    for (let i = 0; i < providerSetups.length; i++) {
      const token = await signIn(TRAINING_ACCOUNTS.providers[i], "provider");
      const p = (
        await call("PUT", "/v1/provider/profile", token, {
          tradeName: providerSetups[i].name,
          ownerName: `صاحب حساب تدريبي ${i + 1}`,
          idType: "national_id",
          idNumber: `100000000${i + 1}`,
          commercialRegister: `101000001${i}`,
          categories: providerSetups[i].categories,
        })
      ).provider.id as string;
      for (const docType of requiredDocsFor(providerSetups[i].categories)) {
        const [d] = await db.query<{ storage_key: string }>(
          `INSERT INTO provider_documents (provider_id, doc_type, storage_key, mime_type, size_bytes, expires_on, status, reviewed_at)
           VALUES ($1,$2,gen_random_uuid()::text,'application/pdf',$3,'2030-01-01','approved',now()) RETURNING storage_key`,
          [p, docType, PDF.length],
        );
        await storage.put(d.storage_key, PDF);
      }
      await db.query("UPDATE providers SET status='verified', verified_at=now() WHERE id=$1", [p]);
      providers.push(token);
    }

    // ٤. مزوّدين ينتظرون التوثيق: رفعوا مستنداتهم من التطبيق (تمرين موظف التوثيق).
    const pendingNames = ["مؤسسة الريح للنقل (تدريب)", "ورشة الإتقان (تدريب)"];
    const pendingCats = [["transport"], ["maintenance"]];
    for (let i = 0; i < 2; i++) {
      const token = await signIn(TRAINING_ACCOUNTS.pendingProviders[i], "provider");
      await call("PUT", "/v1/provider/profile", token, {
        tradeName: pendingNames[i],
        ownerName: `مزوّد ينتظر التوثيق ${i + 1}`,
        idType: "national_id",
        idNumber: `100000002${i + 1}`,
        commercialRegister: `101000002${i}`,
        categories: pendingCats[i],
      });
      for (const docType of requiredDocsFor(pendingCats[i])) {
        const m = multipart({ docType, expiresOn: "2030-01-01" }, PDF);
        await call("POST", "/v1/provider/documents", token, m.payload as never, m.headers);
      }
      await call("POST", "/v1/provider/submit", token);
    }

    // ٥. طلبات في كل حالة.
    const req = (category: string, typeId: string, details: string) => ({
      category,
      typeId,
      details,
      area: "المرحلة الثانية",
      location: "مدينة سدير الصناعية، المرحلة الثانية (عنوان تدريب)",
      when: "tomorrow",
    });
    const newRequest = async (token: string, body: object) => (await call("POST", "/v1/requests", token, body)).request.id as string;
    const sendOffer = async (token: string, id: string, priceHalalas: number) =>
      (await call("POST", `/v1/provider/requests/${id}/offers`, token, { priceHalalas, durationHours: 24, note: "عرض تدريبي" })).offer.id as string;
    const accept = async (token: string, id: string, offerId: string) =>
      (await call("POST", `/v1/requests/${id}/offers/${offerId}/accept`, token)).order.id as string;
    const [f1, f2, f3] = factories;
    const [pTransport, pCleaning, pBoth] = providers;

    // ينتظر أول عرض (تمرين «الطلبات المتأخرة»).
    await newRequest(f1, req("transport", "heavy", "نقل مولد كهربائي ٥ طن داخل المدينة"));
    await newRequest(f2, req("cleaning", "chemicals", "منظفات صناعية لخط إنتاج"));
    // فيه عروض ينتظر قرار العميل.
    const withOffers = await newRequest(f1, req("transport", "flatbed", "نقل ماكينة تغليف للرياض"));
    await sendOffer(pTransport, withOffers, 240_000);
    await sendOffer(pBoth, withOffers, 255_000);
    // مقبول وما بدأ.
    const accepted = await newRequest(f2, req("cleaning", "tools", "تنظيف مستودع بعد التشطيب"));
    await accept(f2, accepted, await sendOffer(pCleaning, accepted, 180_000));
    // جاري التنفيذ.
    const started = await newRequest(f3, req("transport", "reefer", "نقل شحنة مبردة لجدة"));
    await call("POST", `/v1/provider/jobs/${await accept(f3, started, await sendOffer(pBoth, started, 420_000))}/start`, pBoth);
    // تم التنفيذ وينتظر تأكيد العميل.
    const delivered = await newRequest(f1, req("cleaning", "tools", "تنظيف صالة الإنتاج"));
    const deliveredOrder = await accept(f1, delivered, await sendOffer(pCleaning, delivered, 95_000));
    await call("POST", `/v1/provider/jobs/${deliveredOrder}/start`, pCleaning);
    await call("POST", `/v1/provider/jobs/${deliveredOrder}/deliver`, pCleaning);
    // مكتمل (مرتين).
    for (const [f, p, body, price] of [
      [f2, pTransport, req("transport", "flatbed", "نقل رافعة شوكية"), 150_000],
      [f3, pBoth, req("cleaning", "chemicals", "توريد منظفات شهرية"), 60_000],
    ] as const) {
      const id = await newRequest(f, body);
      const order = await accept(f, id, await sendOffer(p, id, price));
      await call("POST", `/v1/provider/jobs/${order}/start`, p);
      await call("POST", `/v1/provider/jobs/${order}/deliver`, p);
      await call("POST", `/v1/requests/${id}/confirm`, f);
    }
    // بلاغ مفتوح (تمرين خدمة العملاء).
    const disputed = await newRequest(f3, req("transport", "flatbed", "نقل قوالب حديد"));
    const disputedOrder = await accept(f3, disputed, await sendOffer(pTransport, disputed, 130_000));
    await call("POST", `/v1/provider/jobs/${disputedOrder}/start`, pTransport);
    await call("POST", `/v1/provider/jobs/${disputedOrder}/deliver`, pTransport);
    await call("POST", `/v1/requests/${disputed}/dispute`, f3, { reason: "quality", details: "وصلت القوالب متأخرة ووحدة منها مخدوشة (تدريب)" });
    // ملغي قبل القبول.
    const cancelled = await newRequest(f2, req("transport", "open", "نقل خامات بلاستيك"));
    await call("POST", `/v1/requests/${cancelled}/cancel`, f2);

    // ٦. تذاكر دعم مفتوحة.
    await call("POST", "/v1/support/tickets", f1, { topic: "account", body: "أبي أضيف موظف ثاني لحساب المصنع. كيف؟ (تدريب)" });
    await call("POST", "/v1/support/tickets", providers[0], { topic: "verification", body: "متى يتوثّق حسابي؟ رفعت كل المستندات (تدريب)" });

    const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM requests");
    return { staff: 5, factories: factories.length, providers: providers.length, pendingProviders: 2, requests: n };
  } finally {
    await app.close();
  }
}

/** الإعادة الليلية: الساعة ٣ الفجر بتوقيت الرياض، مرة وحدة باليوم (علامة instance_info). */
export async function nightlyTrainingResetDue(db: Db, storage: FileStorage, config: Config, now: Date): Promise<boolean> {
  if (config.mazoodEnv !== "training") return false;
  const local = new Date(now.getTime() + 3 * 3600_000);
  if (local.getUTCHours() !== 3) return false;
  const today = local.toISOString().slice(0, 10);
  const [r] = await db.query<{ value: string }>("SELECT value FROM instance_info WHERE key='last_reset'");
  if (r?.value === today) return false;
  await resetTraining(db, storage, config, now);
  await db.query("INSERT INTO instance_info (key, value) VALUES ('last_reset', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [today]);
  return true;
}

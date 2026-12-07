// المرحلة ٦ (القرار ٧٧): تذاكر الدعم، وشاشة الطلبات في اللوحة، والتصدير لـ Excel، وتعديل المحتوى.
import { inflateRawSync } from "node:zlib";
import { DEFAULT_FAQ, templateProblems } from "@mazood/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runScheduledJobs } from "./jobs.ts";
import { auth, createTestCtx, validRequest, type TestCtx } from "./test-helpers.ts";
import { buildXlsx, crc32 } from "./xlsx.ts";

let ctx: TestCtx;
let factory: { token: string; userId: string; factoryId: string };
let other: { token: string; userId: string };
let provider: { token: string; userId: string; providerId: string };
let support: { token: string; userId: string };
let gm: { token: string; userId: string };
let verification: { token: string; userId: string };

type Method = "GET" | "POST" | "PUT" | "DELETE";
const call = (method: Method, url: string, token: string | null, payload?: object) =>
  ctx.app.inject({ method, url, headers: token ? auth(token) : {}, ...(payload ? { payload } : {}) });
const notes = (userId: string, event: string) =>
  ctx.db.query<{ data: { title: string } }>("SELECT data FROM notifications WHERE user_id=$1 AND event=$2", [userId, event]);

/** يقرأ ملف من داخل zip (الملفات اللي يكتبها xlsx.ts: deflate بدون data descriptor). */
function unzip(buf: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const crc = buf.readUInt32LE(i + 14);
    const packed = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extra = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString("utf8");
    const start = i + 30 + nameLen + extra;
    const data = inflateRawSync(buf.subarray(start, start + packed));
    expect(crc32(data)).toBe(crc);
    out.set(name, data.toString("utf8"));
    i = start + packed;
  }
  return out;
}

beforeAll(async () => {
  ctx = await createTestCtx();
  // الأحد ١٠ الصبح بالرياض.
  ctx.clock.now = new Date("2026-12-06T07:00:00Z");
  factory = await ctx.factory("0526000001", "مصنع الدعم");
  other = await ctx.factory("0526000002", "مصنع ثاني");
  provider = await ctx.verifiedProvider("0566000001");
  support = await ctx.staff("0526000003", "support");
  gm = await ctx.staff("0526000004", "general_manager");
  verification = await ctx.staff("0526000005", "verification");
});
afterAll(async () => {
  await ctx.close();
});

describe("تذاكر الدعم", () => {
  let ticketId: string;

  it("العميل يكتب لنا، ويشوف تذكرته بس", async () => {
    const r = await call("POST", "/v1/support/tickets", factory.token, { topic: "account", body: "ما أقدر أغيّر اسم المنشأة" });
    expect(r.statusCode).toBe(201);
    ticketId = r.json().ticket.id;
    expect(r.json().ticket.status).toBe("new");
    expect((await call("GET", "/v1/support/tickets", factory.token)).json().tickets).toHaveLength(1);
    expect((await call("GET", `/v1/support/tickets/${ticketId}`, other.token)).statusCode).toBe(404);
    expect((await call("GET", "/v1/support/tickets", other.token)).json().tickets).toHaveLength(0);
    // الموظف ما يفتح تذاكر من «اكتب لنا».
    expect((await call("POST", "/v1/support/tickets", support.token, { topic: "other", body: "تجربة" })).statusCode).toBe(403);
  });

  it("طلب مو له: غير موجود", async () => {
    const reqId = (await call("POST", "/v1/requests", other.token, validRequest)).json().request.id;
    const r = await call("POST", "/v1/support/tickets", factory.token, { topic: "request", body: "عن طلب ثاني", requestId: reqId });
    expect(r.statusCode).toBe(404);
  });

  it("المزوّد يربط تذكرته بطلب أرسل عليه عرض", async () => {
    const reqId = (await call("POST", "/v1/requests", factory.token, validRequest)).json().request.id;
    expect((await call("POST", "/v1/support/tickets", provider.token, { topic: "request", body: "سؤال عن الطلب", requestId: reqId })).statusCode).toBe(404);
    await call("POST", `/v1/provider/requests/${reqId}/offers`, provider.token, { priceHalalas: 40_000, durationHours: 3 });
    expect((await call("POST", "/v1/support/tickets", provider.token, { topic: "request", body: "سؤال عن الطلب", requestId: reqId })).statusCode).toBe(201);
  });

  it("الصلاحية: خدمة العملاء تشوف القائمة، والتوثيق لا", async () => {
    expect((await call("GET", "/v1/admin/tickets", verification.token)).statusCode).toBe(403);
    const list = (await call("GET", "/v1/admin/tickets", support.token)).json().tickets;
    const t = list.find((x: { id: string }) => x.id === ticketId);
    expect(t.customerName).toBe("مصنع الدعم");
    expect(t.preview).toContain("اسم المنشأة");
    expect(t.overdue).toBe(false);
  });

  it("الملاحظة الداخلية ما توصل العميل، والرد يوصله ويثبّت مدة أول رد", async () => {
    ctx.clock.advance(30 * 60_000);
    await call("POST", `/v1/admin/tickets/${ticketId}/messages`, support.token, { body: "نتأكد من السجل أول", internal: true });
    let mine = (await call("GET", `/v1/support/tickets/${ticketId}`, factory.token)).json();
    expect(mine.messages).toHaveLength(1);
    expect(mine.ticket.status).toBe("new");
    expect(await notes(factory.userId, "ticket_reply")).toHaveLength(0);

    const r = await call("POST", `/v1/admin/tickets/${ticketId}/messages`, support.token, { body: "غيّرناه لك، جرّب الحين", internal: false });
    expect(r.statusCode).toBe(200);
    expect(r.json().ticket.firstResponseMinutes).toBe(30);
    // خدمة العملاء ما عندها صلاحية العملاء؟ الجوال يطلع لمين عنده customers.view بس.
    expect(r.json().messages.map((m: { internal: boolean }) => m.internal)).toEqual([false, true, false]);
    mine = (await call("GET", `/v1/support/tickets/${ticketId}`, factory.token)).json();
    expect(mine.messages.map((m: { by: string }) => m.by)).toEqual(["customer", "staff"]);
    expect(mine.ticket.status).toBe("in_progress");
    expect(await notes(factory.userId, "ticket_reply")).toHaveLength(1);
  });

  it("الإغلاق، ورد العميل يرجّعها تنفتح", async () => {
    expect((await call("POST", `/v1/admin/tickets/${ticketId}/close`, support.token)).json().ticket.status).toBe("closed");
    expect((await call("POST", `/v1/admin/tickets/${ticketId}/close`, support.token)).statusCode).toBe(409);
    const r = await call("POST", `/v1/support/tickets/${ticketId}/messages`, factory.token, { body: "رجعت المشكلة" });
    expect(r.json().ticket.status).toBe("in_progress");
    const [audit] = await ctx.db.query<{ n: number }>("SELECT count(*)::int AS n FROM audit_log WHERE entity_id=$1 AND action LIKE 'ticket.%'", [ticketId]);
    expect(audit.n).toBe(3);
  });

  it("٥ تذاكر باليوم بالكثير", async () => {
    const u = await ctx.factory("0526000006", "مصنع كثير الأسئلة");
    for (let i = 0; i < 5; i++) expect((await call("POST", "/v1/support/tickets", u.token, { topic: "other", body: `سؤال ${i}` })).statusCode).toBe(201);
    const r = await call("POST", "/v1/support/tickets", u.token, { topic: "other", body: "سؤال زيادة" });
    expect(r.statusCode).toBe(429);
    expect(r.json().error.code).toBe("tickets_limit");
  });

  it("التذكرة اللي عدّت ٤ ساعات دوام بدون رد: المدير العام ينبلّغ مرة وحدة", async () => {
    const t = (await call("POST", "/v1/support/tickets", other.token, { topic: "verification", body: "متى يتوثّق حسابي؟" })).json().ticket.id;
    ctx.clock.advance(239 * 60_000);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    const before = (await notes(gm.userId, "ticket_overdue")).length;
    ctx.clock.advance(2 * 60_000);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    const after = await notes(gm.userId, "ticket_overdue");
    expect(after.length).toBeGreaterThan(before);
    const forT = await ctx.db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND dedupe_key=$2", [gm.userId, `ticket_overdue:${t}`]);
    expect(forT).toHaveLength(1);
    expect(await notes(support.userId, "ticket_overdue")).toHaveLength(0);
    const list = (await call("GET", "/v1/admin/tickets", support.token)).json().tickets;
    expect(list.find((x: { id: string }) => x.id === t).overdue).toBe(true);
    const ov = (await call("GET", "/v1/admin/overview", support.token)).json();
    expect(ov.openTickets).toBeGreaterThan(0);
  });
});

describe("الطلبات في اللوحة", () => {
  let reqId: string;
  let offerId: string;

  beforeAll(async () => {
    reqId = (await call("POST", "/v1/requests", factory.token, { ...validRequest, details: "رافعة شوكية ليومين" })).json().request.id;
    offerId = (await call("POST", `/v1/provider/requests/${reqId}/offers`, provider.token, { priceHalalas: 90_000, durationHours: 8 })).json().offer.id;
  });

  it("البحث باسم العميل وبأول رقم الطلب", async () => {
    expect((await call("GET", "/v1/admin/requests", verification.token)).statusCode).toBe(403);
    const byName = (await call("GET", `/v1/admin/requests?q=${encodeURIComponent("الدعم")}`, support.token)).json().requests;
    expect(byName.some((r: { id: string }) => r.id === reqId)).toBe(true);
    expect(byName.every((r: { factoryName: string }) => r.factoryName === "مصنع الدعم")).toBe(true);
    const byId = (await call("GET", `/v1/admin/requests?q=${reqId.slice(0, 8)}`, support.token)).json().requests;
    expect(byId.map((r: { id: string }) => r.id)).toEqual([reqId]);
    const byStatus = (await call("GET", "/v1/admin/requests?status=cancelled", support.token)).json().requests;
    expect(byStatus.some((r: { id: string }) => r.id === reqId)).toBe(false);
  });

  it("الملاحظة الداخلية، وخدمة العملاء ما تلغي", async () => {
    const r = await call("POST", `/v1/admin/requests/${reqId}/notes`, support.token, { body: "اتصل العميل يسأل عن العروض" });
    expect(r.statusCode).toBe(200);
    expect(r.json().notes).toHaveLength(1);
    expect(r.json().canCancel).toBe(false);
    expect(r.json().offers).toHaveLength(1);
    expect((await call("POST", `/v1/admin/requests/${reqId}/cancel`, support.token, { reason: "طلب العميل بالجوال" })).statusCode).toBe(403);
  });

  it("المدير العام يلغي قبل البدء بسبب، والطرفين ينبلّغون", async () => {
    const d = (await call("GET", `/v1/admin/requests/${reqId}`, gm.token)).json();
    expect(d.canCancel).toBe(true);
    expect((await call("POST", `/v1/admin/requests/${reqId}/cancel`, gm.token, { reason: "قصير" })).statusCode).toBe(400);
    const r = await call("POST", `/v1/admin/requests/${reqId}/cancel`, gm.token, { reason: "العميل طلب الإلغاء بالجوال" });
    expect(r.statusCode).toBe(200);
    expect(r.json().request.status).toBe("cancelled");
    expect(r.json().canCancel).toBe(false);
    const [of] = await ctx.db.query<{ status: string }>("SELECT status FROM offers WHERE id=$1", [offerId]);
    expect(of.status).toBe("rejected");
    expect(await notes(factory.userId, "request_cancelled_by_staff")).toHaveLength(1);
    expect(await notes(provider.userId, "request_cancelled_by_staff")).toHaveLength(1);
    const [ev] = await ctx.db.query<{ details: { reason: string } }>("SELECT details FROM order_events WHERE request_id=$1 AND event='cancelled'", [reqId]);
    expect(ev.details.reason).toBe("العميل طلب الإلغاء بالجوال");
    expect((await call("POST", `/v1/admin/requests/${reqId}/cancel`, gm.token, { reason: "مرة ثانية للتجربة" })).statusCode).toBe(409);
  });
});

describe("التصدير لـ Excel", () => {
  it("ملف xlsx صحيح: zip سليم، ونص صريح بدل المعادلات", () => {
    const file = buildXlsx({
      name: "تجربة",
      columns: [{ header: "الاسم" }, { header: "رقم" }],
      rows: [
        ['=HYPERLINK("x")', 5],
        ["<b>&\u0001", null],
      ],
    });
    const files = unzip(file);
    expect([...files.keys()]).toContain("xl/worksheets/sheet1.xml");
    const sheet = files.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain('t="inlineStr"');
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain("=HYPERLINK(&quot;x&quot;)");
    expect(sheet).toContain("&lt;b&gt;&amp;");
    expect(sheet).not.toContain("\u0001");
    expect(sheet).toContain('rightToLeft="1"');
    expect(sheet).toContain("<v>5</v>");
  });

  it("كل موظف يصدّر بس اللي يشوفه، وينكتب في السجل", async () => {
    const tables = (await call("GET", "/v1/admin/export", support.token)).json().tables.map((t: { id: string }) => t.id);
    expect(tables).toContain("tickets");
    expect(tables).toContain("requests");
    expect(tables).not.toContain("audit");
    expect((await call("GET", "/v1/admin/export/audit", support.token)).statusCode).toBe(403);
    expect((await call("GET", "/v1/admin/export/nothing", support.token)).statusCode).toBe(404);

    const r = await call("GET", "/v1/admin/export/requests?status=cancelled", support.token);
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toContain("spreadsheetml");
    expect(r.headers["content-disposition"]).toMatch(/mazood-requests-\d{4}-\d{2}-\d{2}\.xlsx/);
    const sheet = unzip(r.rawPayload).get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain("رافعة شوكية ليومين");
    expect(sheet).toContain("ملغي");
    const [log] = await ctx.db.query<{ details: { rows: number } }>("SELECT details FROM audit_log WHERE action='export.downloaded' ORDER BY id DESC LIMIT 1");
    expect(log.details.rows).toBeGreaterThan(0);
  });

  it("الجوال بس لمين عنده صلاحية العملاء، ورقم الهوية ما يطلع أبدًا", async () => {
    const owner = await ctx.staff("0526000007", "owner");
    const withPhone = unzip((await call("GET", "/v1/admin/export/customers", owner.token)).rawPayload).get("xl/worksheets/sheet1.xml")!;
    expect(withPhone).toContain("0526000001");
    // المالك يشيل صلاحية العملاء عن التوثيق: يقدر يصدّر المزوّدين، بس بدون الجوال.
    const perm = await call("PUT", "/v1/admin/permissions", owner.token, { rolePermissions: { "customers.view": ["owner", "general_manager", "support"] } });
    expect(perm.statusCode).toBe(200);
    const providersBySupport = await call("GET", "/v1/admin/export/providers", verification.token);
    expect(providersBySupport.statusCode).toBe(200);
    const sheet = unzip(providersBySupport.rawPayload).get("xl/worksheets/sheet1.xml")!;
    expect(sheet).not.toContain("0566000001");
    expect(sheet).not.toContain("الجوال");
    expect(withPhone).not.toContain("هوية رقم");
    await call("PUT", "/v1/admin/permissions", owner.token, { rolePermissions: {} });
  });

  it("تصفية غلط: 400", async () => {
    expect((await call("GET", "/v1/admin/export/requests?evil=1", support.token)).statusCode).toBe(400);
  });
});

describe("تعديل المحتوى", () => {
  it("بدون تعديل: الأسئلة الافتراضية، وأول فتح يحفظها", async () => {
    const pub = (await call("GET", "/v1/faq", null)).json().faq;
    expect(pub.factory).toHaveLength(DEFAULT_FAQ.factory.length);
    expect((await call("GET", "/v1/admin/content/faq", support.token)).statusCode).toBe(403);
    const items = (await call("GET", "/v1/admin/content/faq", gm.token)).json().items;
    expect(items).toHaveLength(DEFAULT_FAQ.factory.length + DEFAULT_FAQ.provider.length);
    // فتح ثاني ما يكرر.
    expect((await call("GET", "/v1/admin/content/faq", gm.token)).json().items).toHaveLength(items.length);
  });

  it("إضافة وإخفاء وترتيب وحذف، والصفحة العامة تتبع", async () => {
    const add = await call("POST", "/v1/admin/content/faq", gm.token, {
      audience: "factory",
      questionAr: "هل فيه رسوم على العميل؟",
      answerAr: "لا، الطلب مجاني.",
      questionEn: "Any fees for customers?",
      answerEn: "No, requests are free.",
    });
    expect(add.statusCode).toBe(201);
    const id = add.json().item.id;
    let pub = (await call("GET", "/v1/faq", null)).json().faq;
    expect(pub.factory.at(-1).q.ar).toBe("هل فيه رسوم على العميل؟");

    const items = (await call("GET", "/v1/admin/content/faq", gm.token)).json().items.filter((i: { audience: string }) => i.audience === "factory");
    const ids = items.map((i: { id: string }) => i.id);
    expect((await call("PUT", "/v1/admin/content/faq/order", gm.token, { audience: "factory", ids: ids.slice(1) })).statusCode).toBe(409);
    await call("PUT", "/v1/admin/content/faq/order", gm.token, { audience: "factory", ids: [id, ...ids.filter((x: string) => x !== id)] });
    pub = (await call("GET", "/v1/faq", null)).json().faq;
    expect(pub.factory[0].q.ar).toBe("هل فيه رسوم على العميل؟");

    await call("PUT", `/v1/admin/content/faq/${id}`, gm.token, {
      audience: "factory",
      questionAr: "هل فيه رسوم على العميل؟",
      answerAr: "لا.",
      questionEn: "Fees?",
      answerEn: "No.",
      hidden: true,
    });
    pub = (await call("GET", "/v1/faq", null)).json().faq;
    expect(pub.factory.some((i: { q: { ar: string } }) => i.q.ar === "هل فيه رسوم على العميل؟")).toBe(false);

    expect((await call("DELETE", `/v1/admin/content/faq/${id}`, gm.token)).statusCode).toBe(200);
    expect((await call("DELETE", `/v1/admin/content/faq/${id}`, gm.token)).statusCode).toBe(404);
    const actions = await ctx.db.query<{ action: string }>("SELECT action FROM audit_log WHERE action LIKE 'content.faq_%' ORDER BY id");
    expect(actions.map((a) => a.action)).toEqual(["content.faq_created", "content.faq_reordered", "content.faq_updated", "content.faq_deleted"]);
  });

  it("نص التنبيه: لازم نفس المتغيرات، والبديل يطلع في التنبيهات، والرجوع للافتراضي", async () => {
    expect(templateProblems("ticket_reply", "ar", "ردينا عليك")).toEqual(["missing:title"]);
    expect(templateProblems("ticket_reply", "ar", "ردينا {title} {name}")).toEqual(["unknown:name"]);
    const bad = await call("PUT", "/v1/admin/content/templates/ticket_reply", gm.token, { ar: "ردينا عليك", en: "We replied: {title}" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toEqual({ code: "template_placeholders", problems: ["ar:missing:title"] });
    expect((await call("PUT", "/v1/admin/content/templates/no_such_event", gm.token, { ar: "نص {title}", en: "text {title}" })).statusCode).toBe(404);

    const ok = await call("PUT", "/v1/admin/content/templates/ticket_reply", gm.token, { ar: "وصلك رد على رسالتك {title}", en: "New reply on {title}" });
    expect(ok.statusCode).toBe(200);
    const row = ok.json().templates.find((t: { event: string }) => t.event === "ticket_reply");
    expect(row.override.ar).toBe("وصلك رد على رسالتك {title}");

    const list = (await call("GET", "/v1/notifications", factory.token)).json();
    const items = (list.notifications ?? list.items) as { event: string; text?: { ar: string } }[];
    const reply = items.find((n) => n.event === "ticket_reply")!;
    expect(reply.text?.ar).toMatch(/^وصلك رد على رسالتك #\d+$/);

    await call("DELETE", "/v1/admin/content/templates/ticket_reply", gm.token);
    const after = (await call("GET", "/v1/admin/content/templates", gm.token)).json().templates.find((t: { event: string }) => t.event === "ticket_reply");
    expect(after.override).toBeNull();
  });
});

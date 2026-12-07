// «اكتب لنا» والأسئلة الشائعة في النسخة التجريبية (المرحلة ٦، القرار ٧٧).
// نفس مسارات الخادم الحقيقي (apps/api/src/routes/phase6-admin.ts) وشكل ردوده، للعميل والمزوّد بس:
// اللوحة ما لها نسخة تجريبية، فالتذكرة هنا تبقى «جديدة» لين يرد الفريق (وما يرد أحد في التجربة).
import { createTicketBody, DEFAULT_FAQ, TICKETS_PER_DAY, ticketMessageBody, type TicketStatus, type TicketTopic } from "@mazood/shared";

export type DemoTicket = {
  id: string;
  number: number;
  userId: string;
  topic: TicketTopic;
  requestId: string | null;
  status: TicketStatus;
  createdAt: string;
  lastMessageAt: string;
  lastMessageBy: "customer" | "staff";
  messages: { by: "customer" | "staff"; body: string; at: string }[];
};

type DemoUser = { id: string; role: string };
type Handler = (c: { u: () => DemoUser; body: unknown; params: string[] }) => unknown;

export type SupportHost = {
  on: (method: string, pattern: string, h: Handler) => void;
  tickets: () => DemoTicket[];
  /** هل الطلب يخص المستخدم (طلبه هو، أو أرسل عليه عرض)؟ */
  ownsRequest: (user: DemoUser, requestId: string) => boolean;
  fail: (status: number, code: string) => never;
  id: (prefix: string) => string;
  now: () => number;
  iso: (ms: number) => string;
};

export function registerSupportDemo(h: SupportHost) {
  const { on, fail } = h;
  const customer = (u: () => DemoUser) => {
    const user = u();
    return user.role === "factory" || user.role === "provider" ? user : fail(403, "forbidden");
  };
  const summary = (t: DemoTicket) => ({
    id: t.id,
    number: t.number,
    topic: t.topic,
    requestId: t.requestId,
    status: t.status,
    createdAt: t.createdAt,
    lastMessageAt: t.lastMessageAt,
    lastMessageBy: t.lastMessageBy,
  });
  const own = (user: DemoUser, id: string) => h.tickets().find((t) => t.id === id && t.userId === user.id) ?? fail(404, "not_found");
  const view = (t: DemoTicket) => ({ ticket: summary(t), messages: t.messages });

  on("GET", "/v1/faq", () => ({ faq: { factory: [...DEFAULT_FAQ.factory], provider: [...DEFAULT_FAQ.provider] } }));

  on("POST", "/v1/support/tickets", ({ u, body }) => {
    const user = customer(u);
    const parsed = createTicketBody.safeParse(body);
    if (!parsed.success) return fail(400, "validation");
    const b = parsed.data;
    if (b.requestId && !h.ownsRequest(user, b.requestId)) fail(404, "not_found");
    const since = h.now() - 24 * 3600_000;
    if (h.tickets().filter((t) => t.userId === user.id && Date.parse(t.createdAt) > since).length >= TICKETS_PER_DAY) fail(429, "tickets_limit");
    const at = h.iso(h.now());
    const t: DemoTicket = {
      id: h.id("t"),
      number: h.tickets().length + 1,
      userId: user.id,
      topic: b.topic,
      requestId: b.requestId ?? null,
      status: "new",
      createdAt: at,
      lastMessageAt: at,
      lastMessageBy: "customer",
      messages: [{ by: "customer", body: b.body, at }],
    };
    h.tickets().push(t);
    return { ticket: summary(t) };
  });

  on("GET", "/v1/support/tickets", ({ u }) => {
    const user = customer(u);
    return {
      tickets: h
        .tickets()
        .filter((t) => t.userId === user.id)
        .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
        .map(summary),
    };
  });

  on("GET", "/v1/support/tickets/:id", ({ u, params }) => view(own(customer(u), params[0])));

  on("POST", "/v1/support/tickets/:id/messages", ({ u, params, body }) => {
    const t = own(customer(u), params[0]);
    const parsed = ticketMessageBody.safeParse(body);
    if (!parsed.success) return fail(400, "validation");
    const at = h.iso(h.now());
    t.messages.push({ by: "customer", body: parsed.data.body, at });
    if (t.status === "closed") t.status = t.messages.some((m) => m.by === "staff") ? "in_progress" : "new";
    t.lastMessageAt = at;
    t.lastMessageBy = "customer";
    return view(t);
  });
}

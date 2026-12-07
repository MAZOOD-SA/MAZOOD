// تسميات تذاكر الدعم (القرار ٧٧): الموضوع والحالة ولون الشارة. نفس القيم في packages/shared/src/support.ts.
import type { TicketStatus, TicketTopic } from "@mazood/shared";
import type { BadgeTone } from "@/components/ui";
import type { StringKey } from "@/i18n/strings";

export const TICKET_TOPIC_LABEL: Record<TicketTopic, StringKey> = {
  account: "topicAccount",
  verification: "topicVerification",
  request: "topicRequest",
  suggestion: "topicSuggestion",
  other: "topicOther",
};

export const TICKET_STATUS_LABEL: Record<TicketStatus, StringKey> = {
  new: "ticketStatusNew",
  in_progress: "ticketStatusInProgress",
  closed: "ticketStatusClosed",
};

export const TICKET_STATUS_TONE: Record<TicketStatus, BadgeTone> = { new: "new", in_progress: "muted", closed: "muted" };

/** تذكرة كما يرجعها الخادم للعميل أو المزوّد. */
export type OwnTicket = {
  id: string;
  number: number;
  topic: TicketTopic;
  requestId: string | null;
  status: TicketStatus;
  createdAt: string;
  lastMessageAt: string;
  lastMessageBy: "customer" | "staff";
};

/** تذكرة في قائمة اللوحة (adminTicketSummary في apps/api/src/support.ts). */
export type AdminTicket = {
  id: string;
  number: number;
  topic: TicketTopic;
  status: TicketStatus;
  requestId: string | null;
  createdAt: string;
  lastMessageAt: string;
  customerRole: "factory" | "provider";
  customerName: string | null;
  preview: string;
  firstResponseAt: string | null;
  firstResponseMinutes: number | null;
  dueAt: string | null;
  overdue: boolean;
  awaitingUs: boolean;
  closedAt: string | null;
};

import { createContext, CSSProperties, FormEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, Fragment, ReactNode, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Background, Controls, Handle, Position, ReactFlow, useEdgesState, useNodesState } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { preparePhoneAudio } from "./phone-audio";
import { incomingLead } from "./incoming-caller";
import { defaultDnd, dndActive, dndAllowsAlert, dndScheduleEnd, type DndOptions } from "./dnd";
import {
  Inbox,
  Send,
  Hourglass,
  Activity,
  BadgeCheck,
  Bell,
  BellOff,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Captions,
  CircleAlert,
  CircleCheck,
  CheckCheck,
  Delete,
  Info,
  ClipboardList,
  ExternalLink,
  FileUp,
  FileDown,
  Filter,
  LoaderCircle,
  LockKeyhole,
  KeyRound,
  Mail,
  Building2,
  ChartColumn,
  Volume2,
  LogOut,
  Phone,
  PhoneCall,
  Pencil,
  Globe,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Settings2,
  Sparkles,
  Star,
  MirrorRectangular,
  Opacity,
  UserPlus,
  Users,
  X,
  CalendarPlus,
  Grid3x3,
  Mic,
  MicOff,
  PhoneOff,
  PhoneOutgoing,
  MessageSquare,
  Clock,
  ListTodo,
  RotateCcw,
  Ban,
  UserRound,
  Tag,
  MoreHorizontal,
  ChevronDown,
  FileText,
  Trash2,
  Pause,
  Play,
  SkipForward,
  Pin,
  LayoutDashboard,
  ScrollText,
  Workflow,
  Voicemail,
  ArrowRight,
  Sun,
  Moon,
  House,
  ListChecks,
  Megaphone,
  Contact,
  Kanban,
  ChartLine,
  Headset,
  Bold,
  Italic,
  Underline,
  List as ListBullets,
  ListOrdered,
  Link as LinkIcon,
  RemoveFormatting,
  Minus,
  Undo2,
  Redo2,
  Type as TextSize,
  Baseline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  IndentDecrease,
  IndentIncrease,
  CaseSensitive,
  Maximize2,
  Minimize2,
  ArrowUpDown,
} from "lucide-react";
import { Call, Device } from "@twilio/voice-sdk";
import { hoursStatus, nowIn, parseHours } from "./hours";
import { automationTriggers, flowGraph, n8nTemplate, openDialerExport } from "./automation-export";
import type { Automation, AutomationStep, AutomationTrigger, ConditionOp, FlowEdge, FlowNode } from "./automation-export";
import { money, prices } from "./prices";
import { about } from "./about";
import { roadmap } from "./roadmap";
import { checkCondition, describeCondition, isOtherwise, parseCondition } from "./conditions";
import { ChannelIcon, messageChannel } from "./channel-icon";
import { smartFormulaValue, smartSources, smartValue, suggestedSmartVariable } from "./smart-variables";
import { evaluateFormula } from "./smart-formula";
import type { SmartSource, SmartVariable } from "./smart-variables";
import "./styles.css";
import "./design-system.css";
import "./theme-matrix.css";
import "./glass.css";
import { dashboardPeriodStart, dashboardPeriods, dashboardWonSeries, type DashboardPeriod } from "./dashboard-period";
import { Binary } from "lucide-react";
import { HackerVisitor, MatrixRain } from "./matrix-rain";

type Lead = {
  id: string;
  name: string;
  company: string;
  role: string;
  phone: string;
  timezone: string;
  status: string;
  dnc: boolean;
  note: string;
  due: string;
  extension?: string;
  details?: Record<string, string>;
  campaigns?: string[];
  value?: number;
  wonAt?: string;
  taskDone?: { at: string; due: string };
  followUpSince?: string;
  followUpReason?: string;
  assignedTo?: string;
  // AI-cleaned script values: kept while the raw value (from) is unchanged.
  spoken?: Record<string, { from: string; text: string }>;
};
type Connection = {
  accountSid: string;
  selectedNumber: string;
  selectedNumberLabel: string;
  connectedAt: string;
  bridgeNumber?: string;
};
type CallRecord = {
  id: string;
  leadId: string;
  outcome: string;
  note: string;
  at: string;
  direction?: "incoming";
  callerNumber?: string;
  userId?: string;
  scriptCampaign?: string;
  scriptId?: string;
  sourceCallId?: string;
  // Talk time of the lead's side, from Twilio; transcript lines when live transcription was on.
  seconds?: number;
  transcribing?: boolean;
  transcript?: { who: string; text: string; at: string }[];
};
type Task = { id: string; title: string; details?: string; due: string; leadId: string | null; createdAt: string; doneAt: string | null };
type TaskFields = { title: string; details: string; due: string; leadId: string | null };
type CampaignScript = { id: string; name: string; script: string };
// `script` is always the text of the script in use (picked on the Scripts page); `scripts` holds all of them.
type CampaignSettings = { script?: string; scripts?: CampaignScript[]; activeScript?: string; pdf?: { name: string; size: number; updatedAt: string }; variables?: Record<string, string>; smartVariables?: Record<string, SmartVariable>; value?: number; clean?: Record<string, CleanRule>; pinned?: string[]; transcribe?: boolean; bookingCriteria?: string[] };
// The workspace's automations, n8n style: a trigger (with the campaigns it listens to, none meaning any), then
// nodes connected into branches (see FlowNode / FlowEdge). An "If" sends the lead down Yes or No.
const flowSteps = (item: Automation) => flowGraph(item).nodes.flatMap((node) => (node.step ? [node.step] : []));
// Whether `start` already reaches `target`; a connection target -> start would then make a loop.
function flowReaches(edges: FlowEdge[], start: string, target: string) {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const edge of edges) if (edge.from === id) stack.push(edge.to);
  }
  return false;
}
// campaigns and says are labels for staying organized (which campaigns it is for, what it says); they restrict nothing.
type Recording = { id: string; name: string; size: number; seconds: number; createdAt: string; campaigns?: string[]; says?: string };
type CleanRule = { from: string; to: string; notes: string };
// A won lead is worth its own value if set, else its campaign's deal value.
function dealValue(lead: Lead, settings: Record<string, CampaignSettings>) {
  return lead.value || Math.max(0, ...(lead.campaigns || []).map((name) => settings[name]?.value || 0));
}
type State = {
  automations?: Automation[];
  tasks?: Task[];
  campaignSettings?: Record<string, CampaignSettings>;
  leads: Lead[];
  activity: { id: string; at: string; action: string; detail: string; leadId?: string }[];
  connection: Connection | null;
  calls: CallRecord[];
  messages?: { sid: string; from: string; leadId: string; body: string; at: string; mediaCount: number; recordingSid?: string; seconds?: number; direction?: "outgoing"; channel?: "email"; campaign?: string; provider?: string; threadId?: string; sender?: string; subject?: string; status?: string; statusTracking?: boolean; statusError?: string }[];
  unibox?: { read: string[]; starred: string[] };
  dncNumbers: string[];
  callbackReachable?: boolean;
  settings?: { bookingUrl?: string; fields?: string[]; features?: Partial<Features> };
  email?: { from?: string; effectiveFrom?: string; hint?: string; saved?: boolean; envFallback?: boolean };
  gmail?: { address: string; from: string; aliases: { email: string; default: boolean }[] } | null;
  gmailConfigured?: boolean;
  ai?: { provider?: string; model?: string; hint?: string; ready: boolean };
  voicemails?: Recording[];
  me: Member;
  workspace: { id: string; name: string; setupSeen?: boolean };
  team: Member[];
  emailReady?: boolean;
  // Set while a server admin works inside a company they opened from Admin settings.
  acting?: { id: string; home: string } | null;
};
// Opening a company (or going back) swaps every piece of data on screen, so start the app fresh on its dashboard.
async function switchCompany(id: string | null) {
  await api(id ? "/api/admin/open" : "/api/admin/close", { method: "POST", body: JSON.stringify(id ? { id } : {}) });
  window.location.assign("/home");
}
// role is stored as "owner" (shown as Manager) so older builds can share the data; serverRole is who runs the install.
type Member = { id: string; name: string; role: "owner" | "caller"; email?: string; pending?: boolean; serverRole?: "owner" | "sudo" | "admin"; home?: string; avatar?: string };
// A person's Notion-style face: the one they picked in Profile, else one seeded with their random account id.
const faceUrl = (person: { id: string; avatar?: string }) => `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(person.avatar || person.id)}`;
const serverRoleLabels = { owner: "Owner", sudo: "Sudo admin", admin: "Admin" } as const;
const serverRanks = { admin: 1, sudo: 2, owner: 3 } as const;
// Mirrors the server: people who run the install are only changed by a sudo admin or the Owner, and the Owner by nobody.
const canManagePerson = (me: Member, member: Member) => !member.serverRole || (member.serverRole !== "owner" && (me.serverRole ? serverRanks[me.serverRole] : 0) >= 2);
// What the server says after it makes a sign-in link: emailed, or the link to pass on yourself.
type LinkResult = { emailed?: boolean; link?: string; emailError?: string };
type NumberOption = { sid: string; number: string; label: string };
type Session = { authenticated: boolean; firstRun?: boolean };
type Screen = "home" | "queue" | "scripts" | "automations" | "voicemails" | "campaigns" | "calls" | "leads" | "followups" | "activity" | "pipeline" | "analytics" | "settings" | "unibox" | "calendar";
type Appearance = "dark" | "light" | "cubes" | "matrix" | "hacker";
// Every look, in the order the sidebar switch and Settings → Appearance show them.
const themes = [
  { value: "light", label: "Light", icon: Sun, shot: "/appearance-light.webp", note: "White and grey pages on a faint grid, a dark sidebar and an amber accent." },
  { value: "dark", label: "Dark", icon: Moon, shot: "/appearance-dark.webp", note: "Dark surfaces with a purple accent. Easy on the eyes through long calling sessions." },
  { value: "cubes", label: "Cubes", icon: Grid3x3, shot: "/appearance-cubes.webp", note: "Light pages over white cubes, blue accents and a cube-lit sidebar." },
  { value: "matrix", label: "Hacker", icon: Binary, shot: "/appearance-matrix.webp", note: "Dark and green, with 0s and 1s rising behind the app and through the logo." },
] as const;
// Easter egg: only offered in Settings → Appearance, never by the sidebar button. Hacker, plus a visitor now and then.
const settingsThemes = [...themes, { value: "hacker", label: "Hacker", icon: Binary, shot: "/appearance-matrix.webp", note: "Dark and green, with 0s and 1s rising behind the app. Keep watching." }] as const;
type CallingRegion = { campaign: string; kind: "state" | "zone"; value: string };
type SettingsArea = "general" | "account" | "admin";
// Which pages each Settings tab can show, for reading /settings/<tab>/<page> from the address.
const settingsPages: Record<SettingsArea, SettingsPage[]> = {
  general: ["setup", "roadmap", "costs", "audio", "numbers", "incoming", "transcription", "sms", "voicemail", "booking", "ai", "email", "team", "fields", "logs"],
  account: ["setup", "roadmap", "audio", "profile", "appearance", "logs", "privacy", "about"],
  admin: ["companies", "admins", "server"],
};
function settingsFromPath(me: { role: string; serverRole?: string }): { area: SettingsArea; page: SettingsPage } | null {
  const [screen, area, page] = window.location.pathname.slice(1).split("/") as [string, SettingsArea, SettingsPage];
  if (screen !== "settings" || !settingsPages[area]?.includes(page)) return null;
  if ((area === "general" && me.role !== "owner") || (area === "admin" && !me.serverRole)) return null;
  return { area, page };
}
type SettingsPage =
  | "audio"
  | "incoming"
  | "transcription"
  | "sms"
  | "voicemail"
  | "numbers"
  | "team"
  | "fields"
  | "profile"
  | "privacy"
  | "about"
  | "booking"
  | "ai"
  | "email"
  | "costs"
  | "companies"
  | "admins"
  | "server"
  | "setup"
  | "roadmap"
  | "appearance"
  | "logs";

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// The sidebar, in groups. Top: your day across everything. "campaign": the pages the campaign picker filters, with
// the picker as the group's header. Advanced: automations and voicemails, which work across campaigns. The menu scrolls on
// its own so your profile, pinned at the bottom, is never pushed off; Settings and Logs live in Settings; the theme switch sits above your profile.
const nav = [
  { id: "home", key: "home", label: "Dashboard", icon: House, group: "" },
  { id: "tasks", key: "followups", label: "Tasks", icon: ListChecks, group: "" },
  { id: "unibox", key: "unibox", label: "Unibox", icon: Inbox, group: "" },
  { id: "calendar", key: "calendar", label: "Calendar", icon: CalendarDays, group: "" },
  // Campaigns sits right above the picker: you create campaigns here, and they're what the picker lists.
  { id: "campaigns", key: "campaigns", label: "Campaigns", icon: Megaphone, group: "" },
  { id: "dashboard", key: "queue", label: "Dialer", icon: Headset, group: "campaign" },
  { id: "scripts", key: "scripts", label: "Scripts", icon: ScrollText, group: "campaign" },
  { id: "leads", key: "leads", label: "Leads", icon: Contact, group: "campaign" },
  { id: "pipeline", key: "pipeline", label: "Pipeline", icon: Kanban, group: "campaign" },
  { id: "calls", key: "calls", label: "Calls", icon: PhoneCall, group: "campaign" },
  { id: "analytics", key: "analytics", label: "Analytics", icon: ChartLine, group: "campaign" },
  { id: "automations", key: "automations", label: "Automations", icon: Workflow, group: "Advanced" },
  { id: "voicemails", key: "voicemails", label: "Voicemails", icon: Voicemail, group: "Advanced" },
] as const;

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options?.headers || {}),
    },
  });
  if (response.status !== 204 && !response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Open Dialer returned an unexpected response. Restart the app after updating and try again.");
  }
  const body = response.status === 204 ? {} : await response.json();
  if (!response.ok) {
    const message = body.error || "Something went wrong.";
    console.error(`[Open Dialer] ${options?.method || "GET"} ${path} failed (${response.status}): ${message}`);
    recentErrors.add(message);
    throw new ApiError(message, response.status);
  }
  return body;
}

let phoneDevice: Device | null = null;
let phoneTokenAt = 0;
let phoneAccount = "";
let phoneWorkspace = "";
// The in-app phone (Twilio's browser softphone). Tokens last an hour; refresh after 50 minutes.
// A token belongs to one Twilio account, so switching accounts in Settings starts a fresh phone.
async function getPhone(accountSid: string, workspace: string, forceRefresh = false) {
  if (phoneDevice && (phoneAccount !== accountSid || phoneWorkspace !== workspace)) {
    phoneDevice.destroy();
    phoneDevice = null;
  }
  if (!phoneDevice || forceRefresh || Date.now() - phoneTokenAt >= 50 * 60_000) {
    const { token } = await api<{ token: string }>("/api/twilio/token", { method: "POST" });
    if (phoneDevice) phoneDevice.updateToken(token);
    else {
      phoneDevice = new Device(token, { codecPreferences: [Call.Codec.Opus, Call.Codec.PCMU], closeProtection: "A call is in progress. Leave this page anyway?" });
      phoneDevice.on("error", (error) => console.error("[Open Dialer] phone error", error));
      let speaker: string | null = null;
      try { speaker = localStorage.getItem("open-dialer-speaker"); } catch { /* private mode */ }
      if (speaker) await phoneDevice.audio?.speakerDevices.set(speaker).catch(() => {});
    }
    phoneTokenAt = Date.now();
    phoneAccount = accountSid;
    phoneWorkspace = workspace;
  }
  return phoneDevice;
}
function savedMicrophone() {
  try { return localStorage.getItem("open-dialer-mic"); } catch { return null; }
}
function microphoneError(error: unknown) {
  if (error instanceof Error && (error.name === "NotAllowedError" || error.name === "SecurityError" || /permission|denied|notallowed|31401|31402/i.test(error.message))) return "Microphone access is blocked. Allow the microphone for this site (the icon in the address bar) and try again.";
  return error instanceof Error ? error.message : "Could not use the microphone.";
}

const callOutcomes = ["Interested", "Meeting booked", "Callback", "Maybe later", "No answer", "Busy", "Voicemail", "Not interested", "Wrong number", "Do not call"];
// A follow-up some business days out at 10:00 (two for a voicemail), as datetime-local text.
function voicemailFollowUp(days = 2) {
  const date = new Date();
  for (let added = 0; added < days; ) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() !== 0 && date.getDay() !== 6) added += 1;
  }
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T10:00`;
}

// A lead's value for a step's field: a script variable like lead_type, a lead field, or a CSV column (detail:…).
function fieldValue(field: string, lead: Lead, variables?: Record<string, string>) {
  return (field.startsWith("detail:") || variableFields.some(([key]) => key === field) ? variableValue(field, lead) : rawVariable(field, lead, variables)).trim();
}
function matches(step: Extract<AutomationStep, { type: "if" }>, lead: Lead, variables?: Record<string, string>) {
  const have = fieldValue(step.field, lead, variables).toLowerCase();
  const want = step.value.trim().toLowerCase();
  if (step.op === "is empty") return !have;
  if (step.op === "is not empty") return Boolean(have);
  if (step.op === "contains") return have.includes(want);
  return step.op === "is not" ? have !== want : have === want;
}
// Which of a lead's campaigns an automation hears it through (its script variables fill the steps), or null when
// the trigger doesn't listen to any of them. No campaigns on the trigger means any lead.
function heardThrough(item: Automation, lead: Lead, settings: Record<string, CampaignSettings>) {
  const own = lead.campaigns || [];
  if (!item.campaigns?.length) return scriptCampaignOf(lead, settings) || own[0] || "";
  return own.find((name) => item.campaigns!.includes(name)) ?? null;
}
// What a trigger does for a lead right away: the steps of each switched-on automation listening to it, following its
// connections (an If goes down Yes or No for this lead) and stopping at a Wait, as the server does.
function automationSteps(trigger: AutomationTrigger, lead: Lead, automations: Automation[] = [], settings: Record<string, CampaignSettings>, outcome = "") {
  return automations
    .filter((item) => item.on && automationTriggers(item).includes(trigger) && (trigger !== "outcome" || !item.outcomes?.length || item.outcomes.includes(outcome)))
    .flatMap((item) => {
      const campaign = heardThrough(item, lead, settings);
      if (campaign === null) return [];
      const out: { campaign: string; step: AutomationStep }[] = [];
      const { nodes, edges } = flowGraph(item);
      const after = (id: string, port: FlowEdge["port"] = "out") => edges.filter((edge) => edge.from === id && edge.port === port).map((edge) => edge.to);
      const queue = after("trigger");
      const ran = new Set<string>();
      while (queue.length) {
        const id = queue.shift()!;
        const step = nodes.find((node) => node.id === id)?.step;
        if (!step || ran.has(id)) continue;
        ran.add(id);
        if (step.type === "wait") continue;
        if (step.type === "if") { queue.push(...after(id, matches(step, lead, settings[campaign]?.variables) ? "yes" : "no")); continue; }
        out.push({ campaign, step });
        queue.push(...after(id));
      }
      return out;
    });
}
// The recording a Drop voicemail plays: the first "Play a voicemail" step that runs for this lead.
function voicemailFor(lead: Lead, automations: Automation[] | undefined, settings: Record<string, CampaignSettings>, vault: Recording[] = []) {
  for (const { campaign, step } of automationSteps("voicemail", lead, automations, settings)) {
    const recording = step.type === "play" && vault.find((item) => item.id === step.recordingId);
    if (recording) return { campaign, recordingId: recording.id, name: recording.name };
  }
  return null;
}
// What "Call outcome logged" automations do for this outcome: a stage to move to and a follow-up date.
function outcomeActions(lead: Lead, automations: Automation[] | undefined, settings: Record<string, CampaignSettings>, outcome: string) {
  let stage = "";
  let followUpAt = "";
  for (const { step } of automationSteps("outcome", lead, automations, settings, outcome)) {
    if (step.type === "stage") stage = step.stage;
    if (step.type === "followup") followUpAt = voicemailFollowUp(step.days);
  }
  return { stage, followUpAt };
}

// Browser recordings come out as WebM, which Twilio can't play: decode, trim the silence at both ends, bring the
// loudest part up to a steady level, and save as a 16 kHz mono WAV. Returns the file and its length in seconds.
async function toWav(blob: Blob) {
  const decoded = await new AudioContext().decodeAudioData(await blob.arrayBuffer());
  const rate = 16000;
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const all = (await offline.startRendering()).getChannelData(0);
  const loud = (sample: number) => Math.abs(sample) > 0.02;
  const pad = Math.round(rate * 0.25);
  const first = all.findIndex(loud);
  let last = all.length - 1;
  while (last > 0 && !loud(all[last])) last--;
  const samples = first < 0 ? all : all.slice(Math.max(0, first - pad), Math.min(all.length, last + pad));
  const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0) || 1;
  const gain = Math.min(4, 0.9 / peak);
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => [...value].forEach((char, index) => view.setUint8(at + index, char.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, Math.max(-1, Math.min(1, sample * gain)) * 0x7fff, true));
  return { blob: new Blob([view], { type: "audio/wav" }), seconds: Math.round(samples.length / rate) };
}
// The length of an uploaded MP3 or WAV, when the browser can read it.
async function audioSeconds(blob: Blob) {
  try { return Math.round((await new AudioContext().decodeAudioData(await blob.arrayBuffer())).duration); } catch { return 0; }
}
const clockOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1] || ""); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });

function usesAppPhone(connection: Connection | null | undefined) {
  return !connection?.bridgeNumber || connection.bridgeNumber === "browser";
}

type ActiveCall = { lead: Lead; call: Call | null; status: "connecting" | "ringing" | "in-call"; muted: boolean; startedAt: number | null; callId?: string };
type IncomingCall = { call: Call; from: string; answered: boolean; muted: boolean };

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing?.dataset.loaded) return resolve();
    const script = existing || document.createElement("script");
    script.addEventListener("load", () => { script.dataset.loaded = "1"; resolve(); });
    script.addEventListener("error", () => reject(new Error(`Couldn't load ${new URL(src).hostname}. Check your internet connection.`)));
    if (!existing) { script.src = src; script.async = true; document.head.appendChild(script); }
  });
}

// Opens Calendly's or Cal.com's own booking popup, using their official embed scripts and styling.
async function openBooking(url: string, name: string) {
  const host = new URL(url).hostname;
  if (/(^|\.)calendly\.com$/.test(host)) {
    if (!document.querySelector('link[href="https://assets.calendly.com/assets/external/widget.css"]')) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://assets.calendly.com/assets/external/widget.css";
      document.head.appendChild(css);
    }
    await loadScript("https://assets.calendly.com/assets/external/widget.js");
    (window as unknown as { Calendly: { initPopupWidget: (options: object) => void } }).Calendly.initPopupWidget({ url, prefill: name ? { name } : {} });
    return;
  }
  // Cal.com's official embed loader (their published snippet), then their modal.
  const w = window as unknown as { Cal?: (...args: unknown[]) => void };
  if (!w.Cal) {
    /* eslint-disable */
    (function (C: any, A: string, L: string) { const p = function (a: any, ar: any) { a.q.push(ar); }; const d = C.document; C.Cal = C.Cal || function () { const cal = C.Cal; const ar = arguments; if (!cal.loaded) { cal.ns = {}; cal.q = cal.q || []; d.head.appendChild(d.createElement("script")).src = A; cal.loaded = true; } if (ar[0] === L) { const api: any = function () { p(api, arguments); }; const namespace = ar[1]; api.q = api.q || []; if (typeof namespace === "string") { cal.ns[namespace] = cal.ns[namespace] || api; p(cal.ns[namespace], ar); p(cal, ["initNamespace", namespace]); } else p(cal, ar); return; } p(cal, ar); }; })(window, "https://app.cal.com/embed/embed.js", "init");
    /* eslint-enable */
    w.Cal!("init", { origin: "https://cal.com" });
  }
  w.Cal!("modal", { calLink: new URL(url).pathname.replace(/^\/+/, ""), config: name ? { name } : {} });
}

const keypadKeys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
// Seconds between calls: enough to glance at the next lead's fact before it rings.
const autoDialSeconds = 5;

function AutoDialBar({ next, onPause, onSkip, onCallNow, onStop }: { next: { lead: Lead; seconds: number; paused: boolean }; onPause: () => void; onSkip: () => void; onCallNow: () => void; onStop: () => void }) {
  return (
    <div className="in-call-bar auto-dial-bar" role="region" aria-label="Next call">
      <span className="in-call-bar__dot" aria-hidden="true" />
      <div>
        <b>Next: {leadLabel(next.lead)}</b>
        <small>{next.paused ? "Paused" : `Calling in ${next.seconds}`} · {formatPhone(next.lead.phone, next.lead.extension)}</small>
      </div>
      <button type="button" className="quiet-button" onClick={onPause} aria-pressed={next.paused}>
        {next.paused ? <Play size={16} /> : <Pause size={16} />} {next.paused ? "Resume" : "Pause"}
      </button>
      <button type="button" className="quiet-button" onClick={onSkip}>
        <SkipForward size={16} /> Skip
      </button>
      <button type="button" className="primary-button" onClick={onCallNow}>
        <Phone size={16} /> Call now
      </button>
      <button type="button" className="icon-button" onClick={onStop} aria-label="Stop auto-dial">
        <X size={18} />
      </button>
    </div>
  );
}

function InCallBar({ active, onMute, onHangUp, onBook, onMessage, voicemail, onDropVoicemail, scriptOpen, transcriptOpen, onToggleScript, onToggleTranscript }: { scriptOpen: boolean; transcriptOpen: boolean; onToggleScript: () => void; onToggleTranscript: () => void; active: ActiveCall; onMute: () => void; onHangUp: () => void; onBook: () => void; onMessage: (channel: "sms" | "email") => void; voicemail: string | null; onDropVoicemail: () => Promise<void> }) {
  const [dropping, setDropping] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [micError, setMicError] = useState("");
  // How loud your microphone is right now (0 to 1), and how long it has been silent, to catch a wrong or dead mic.
  const [micLevel, setMicLevel] = useState(0);
  const [silentFor, setSilentFor] = useState(0);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [micId, setMicId] = useState(() => phoneDevice?.audio?.inputDevice?.deviceId || "");
  useEffect(() => {
    const call = active.call;
    if (!call) return;
    let quietSince = Date.now();
    const onVolume = (input: number) => {
      setMicLevel(input);
      if (input > 0.02) quietSince = Date.now();
      setSilentFor(Math.floor((Date.now() - quietSince) / 1000));
    };
    call.on("volume", onVolume);
    const audio = phoneDevice?.audio;
    const list = () => { setMics([...(audio?.availableInputDevices.values() || [])].filter((device) => device.deviceId !== "communications")); setMicId(audio?.inputDevice?.deviceId || "default"); };
    list();
    audio?.on("deviceChange", list);
    return () => { call.removeListener("volume", onVolume); audio?.removeListener("deviceChange", list); };
  }, [active.call]);
  const pickMic = async (deviceId: string) => {
    setMicError("");
    try {
      if (!phoneDevice?.audio) throw new Error("Audio controls unavailable");
      await phoneDevice.audio.setInputDevice(deviceId);
      setMicId(deviceId);
      try { localStorage.setItem("open-dialer-mic", deviceId); } catch { /* private mode */ }
    } catch { setMicError("Couldn’t switch. Your previous microphone is still selected. Check the device and try again."); }
  };
  const [, setTick] = useState(0);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const live = active.status === "in-call" && Boolean(active.call);
  // Sends a phone-menu tone ("press 1 for sales") into the call.
  const press = (key: string) => {
    if (!live) return;
    active.call!.sendDigits(key);
    setTyped((current) => (current + key).slice(-24));
  };
  // While the keypad is open, the keyboard's number keys, * and # press it too.
  useEffect(() => {
    if (!keypadOpen || !live) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key === "Escape") return setKeypadOpen(false);
      if (keypadKeys.includes(event.key)) {
        event.preventDefault();
        press(event.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = active.startedAt ? Math.floor((Date.now() - active.startedAt) / 1000) : 0;
  const status = active.status === "in-call" ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : active.status === "ringing" ? "Ringing…" : "Connecting…";
  return (
    <div className="in-call-bar" role="region" aria-label="Call in progress">
      <div className="in-call-bar__who">
        {/* Your mic at a glance: the mic taskbar widget's three bars, green when it hears you, red when it hears nothing. */}
        <div className="mic-bars" data-state={active.muted ? "muted" : live && silentFor >= 5 ? "silent" : micLevel > 0.02 ? "heard" : "listening"} role="img" aria-label={active.muted ? "Muted" : live && silentFor >= 5 ? "No sound from your mic: they can't hear you" : micLevel > 0.02 ? "Your mic hears you" : "Your mic is listening"} title={active.muted ? "Muted" : live && silentFor >= 5 ? "No sound from your mic: they can't hear you. Pick another mic under the speaker button." : "Your mic"}>
          {[[8, 12], [15, 14], [10, 13]].map(([base, range], index) => <i key={index} style={{ height: base + Math.min(1, micLevel / 0.25) * range }} />)}
        </div>
        <div>
          <b title={leadLabel(active.lead)}>{leadLabel(active.lead)}</b>
          <small>{formatPhone(active.lead.phone, active.lead.extension)} · {status}</small>
        </div>
      </div>
      <div className="in-call-bar__actions">
        <button type="button" className="quiet-button" onClick={onToggleScript} aria-pressed={scriptOpen} aria-label="Script" title="Script"><ScrollText size={16} /><span className="in-call-bar__label">Script</span></button>
        <button type="button" className="quiet-button" onClick={onToggleTranscript} aria-pressed={transcriptOpen} aria-label="Transcript" title="Transcript"><Captions size={16} /><span className="in-call-bar__label">Transcript</span></button>
        <button type="button" className="quiet-button icon-button" onClick={() => onMessage("sms")} aria-label="Text" title="Text"><MessageSquare size={16} /></button>
        <button type="button" className="quiet-button icon-button" onClick={() => onMessage("email")} aria-label="Email" title="Email"><Mail size={16} /></button>
        <button type="button" className="quiet-button" onClick={onBook} aria-label="Book" title="Book"><CalendarPlus size={16} /><span className="in-call-bar__label">Book</span></button>
        <button type="button" className="quiet-button" onClick={onMute} disabled={active.status !== "in-call"} aria-pressed={active.muted} aria-label={active.muted ? "Unmute" : "Mute"} title={active.muted ? "Unmute" : "Mute"}>
          {active.muted ? <MicOff size={16} /> : <Mic size={16} />} <span className="in-call-bar__label">{active.muted ? "Unmute" : "Mute"}</span>
        </button>
        <button type="button" className="quiet-button" onClick={() => setKeypadOpen((open) => !open)} disabled={!live} aria-expanded={keypadOpen} aria-label="Keypad" title="Keypad">
          <Grid3x3 size={16} /><span className="in-call-bar__label">Keypad</span>
        </button>
        {voicemail && <button type="button" className="quiet-button" disabled={!live || dropping} aria-label={dropping ? "Dropping voicemail" : "Voicemail"} title={`At the beep: plays "${voicemail}" into their voicemail, hangs up and logs a voicemail`} onClick={() => { setDropping(true); void onDropVoicemail().finally(() => setDropping(false)); }}><Voicemail size={16} /><span className="in-call-bar__label">{dropping ? "Dropping…" : "Voicemail"}</span></button>}
        <div className="in-call-bar__audio">
          <button type="button" className="quiet-button icon-button" onClick={() => setAudioOpen((open) => !open)} aria-expanded={audioOpen} aria-label="Microphone" title="Microphone"><Volume2 size={16} /></button>
          {audioOpen && (
            <div className="in-call-bar__popover" role="dialog" aria-label="Microphone">
              <div className="in-call-bar__mic-row">
                <label className="in-call-bar__mic">Microphone
                  <select value={micId} onChange={(event) => void pickMic(event.target.value)}>
                    {mics.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label || "Microphone"}</option>)}
                  </select>
                </label>
                {micError && <span className="in-call-bar__mic-warning">
                  <button type="button" aria-label="Microphone warning" aria-describedby="mic-switch-error"><CircleAlert size={18} aria-hidden="true" /></button>
                  <span id="mic-switch-error" role="tooltip">{micError}</span>
                </span>}
              </div>
            </div>
          )}
        </div>
        <button type="button" className="hang-up-button" onClick={onHangUp} aria-label="Hang up" title="Hang up">
          <PhoneOff size={16} /><span className="in-call-bar__label">Hang up</span>
        </button>
      </div>
      {keypadOpen && live && (
        <section className="in-call-keypad" aria-label="Keypad">
          <output aria-live="polite" className={typed ? undefined : "is-empty"}>{typed || "Press a key or type numbers"}</output>
          <div role="group" aria-label="Keys">
            {keypadKeys.map((key) => (
              <button type="button" key={key} onClick={() => press(key)}>{key}</button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// Messages that came from a failed request; their toasts stay open until dismissed instead of closing on a timer.
const recentErrors = new Set<string>();
const messageSuccessNotices = new Set(["Email sent.", "Text sent.", "Text delivered."]);
function errorNotice(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  recentErrors.add(message);
  return message;
}

function Status({
  children,
  tone = "quiet",
}: {
  children: React.ReactNode;
  tone?: "quiet" | "good" | "alert";
}) {
  return <span className={`status status--${tone}`}>{children}</span>;
}

function localTime(timezone: string) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      timeZone: timezone,
    }).format(new Date());
  } catch {
    return timezone.replace("America/", "").replace("_", " ");
  }
}

// Splits "540-586-1045 ext. 10257" into a dialable +1 number and an extension; unreadable input comes back unchanged with ok=false.
function normalizePhone(raw: string) {
  const match = raw.trim().match(/^(.*?)(?:[\s,;]*(?:ext\.?|extension|x|#)\s*(\d{1,10}))?$/i);
  const main = match?.[1] || raw;
  const extension = match?.[2] || "";
  const digits = main.replace(/\D/g, "");
  if (/^\D*\+/.test(main) && digits.length >= 8 && digits.length <= 15) return { phone: `+${digits}`, extension, ok: true };
  if (digits.length === 10) return { phone: `+1${digits}`, extension, ok: true };
  if (digits.length === 11 && digits[0] === "1") return { phone: `+${digits}`, extension, ok: true };
  return { phone: raw.trim(), extension: "", ok: false };
}

function formatPhone(phone: string, extension?: string) {
  const us = phone.replace(/[^\d+]/g, "").match(/^\+?1?(\d{3})(\d{3})(\d{4})$/);
  return `${us ? `(${us[1]}) ${us[2]}-${us[3]}` : phone}${extension ? ` ext. ${extension}` : ""}`;
}

function leadLabel(lead: Lead) {
  return lead.name || (lead.company && lead.company !== "Unassigned" ? lead.company : "") || lead.phone;
}

function leadSubtitle(lead: Lead) {
  const role = lead.role && lead.role !== "Contact" ? lead.role : "";
  if (lead.name) return [role, lead.company !== "Unassigned" ? lead.company : ""].filter(Boolean).join(" · ") || "No company";
  return role || "Main line · no contact name yet";
}

// The pipeline: a lead's status is its stage. Logging a call moves it forward; the board and the stage menu override.
const leadStages = ["New", "Follow-up", "Meeting booked", "Won", "Lost"] as const;

function campaignsOf(leads: Lead[]) {
  return [...new Set(leads.flatMap((lead) => lead.campaigns || []))].sort((left, right) => left.localeCompare(right));
}

// The app-wide campaign. "All campaigns" is listed first, only where a page can show several at once, and is never the default.
const allCampaignsValue = "__all__";

function MoreRows({ remaining, onMore }: { remaining: number; onMore: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !remaining || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) onMore(); }, { rootMargin: "100px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [remaining, onMore]);
  return remaining > 0 ? <button ref={ref} type="button" className="quiet-button list-more" onClick={onMore}>Load more ({remaining.toLocaleString()} remaining)</button> : null;
}

function CompletingCheckbox({ label, onDone }: { label: string; onDone: () => void }) {
  const [checked, setChecked] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return <input type="checkbox" className="task-complete" checked={checked} disabled={checked} aria-label={label} onChange={() => {
    setChecked(true);
    timer.current = setTimeout(onDone, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 250);
  }} />;
}

function SidebarCampaignPicker({ campaigns, value, onChange }: { campaigns: string[]; value: string; onChange: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0, width: 0, maxHeight: 300 });
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const label = value === allCampaignsValue ? "All campaigns" : value;
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const availableBelow = window.innerHeight - rect.bottom - 12;
      const above = availableBelow < 180 && rect.top > availableBelow;
      const maxHeight = Math.min(400, Math.max(100, above ? rect.top - 12 : availableBelow));
      const width = Math.min(Math.max(rect.width, 280), window.innerWidth - 16);
      setPosition({ top: above ? Math.max(8, rect.top - maxHeight - 6) : rect.bottom + 6, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), width, maxHeight });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const outside = (event: PointerEvent) => { const target = event.target as Node; if (!trigger.current?.contains(target) && !menu.current?.contains(target)) setOpen(false); };
    const focusOutside = (event: FocusEvent) => { const target = event.target as Node; if (!trigger.current?.contains(target) && !menu.current?.contains(target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", focusOutside);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); document.removeEventListener("pointerdown", outside); document.removeEventListener("focusin", focusOutside); };
  }, [open]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  return <div className="sidebar-campaign">
    <button ref={trigger} type="button" className="sidebar-campaign-button" aria-label={`Campaign: ${label}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? "sidebar-campaign-menu" : undefined} title={label} onClick={() => setOpen(!open)}>
      <Megaphone size={16} aria-hidden="true" /><span>{label}</span><ChevronDown size={15} aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={menu} id="sidebar-campaign-menu" className="sidebar-campaign-menu" role="menu" aria-label="Choose campaign" style={position} onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); close(); return; }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') || []);
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }}>
      <div className="sidebar-campaign-menu__label">Campaign</div>
      {[allCampaignsValue, ...campaigns].map((name) => <button type="button" role="menuitemradio" aria-checked={name === value} key={name} title={name === allCampaignsValue ? "All campaigns" : name} onClick={() => { onChange(name); close(); }}><span>{name === allCampaignsValue ? "All campaigns" : name}</span>{name === value && <Check size={16} aria-hidden="true" />}</button>)}
    </div>, document.body)}
  </div>;
}

// The lead's own note, ignoring the placeholder older imports wrote when a row had none.
function realNote(lead: Lead) {
  return lead.note === "Imported from CSV." ? "" : lead.note;
}

function inQueue(lead: Lead) {
  return !lead.dnc && !["Meeting booked", "Won", "Lost"].includes(lead.status);
}

// Called before: a call logged in the app, or an imported call history marking it "called".
// shortcut: reads the imported "Called" column by name (the district import); a campaign setting can replace it later.
function calledBefore(lead: Lead, calledIds: Set<string>) {
  return calledIds.has(lead.id) || /^called$/i.test(lead.details?.Called?.trim() || "");
}

// A dial that reached nobody. "In progress" counts too: a call that just ended may not have Twilio's result yet.
const missedOutcomes = ["Didn't connect", "No answer", "Busy", "Voicemail", "In progress"];
const reachedOutcomes = ["Interested", "Meeting booked", "Callback", "Maybe later", "Not interested", "Wrong number", "Do not call"];
const restAfterMisses = 3;
const restDays = 14;
type CallStat = { lastAt: string; misses: number; lastMissAt: string; reached: boolean };

// Per lead: when it was last called, and how many misses in a row since anyone last picked up.
function callStats(calls: CallRecord[]) {
  const stats = new Map<string, CallStat>();
  for (const call of calls) { // newest first
    if (call.direction === "incoming") continue;
    const entry = stats.get(call.leadId) || { lastAt: call.at, misses: 0, lastMissAt: "", reached: false };
    if (!entry.reached) {
      if (reachedOutcomes.includes(call.outcome)) entry.reached = true;
      else if (missedOutcomes.includes(call.outcome)) { entry.misses += 1; entry.lastMissAt ||= call.at; }
    }
    stats.set(call.leadId, entry);
  }
  return stats;
}

// Three misses in a row: set the lead aside for two weeks so it isn't dialed every day, then it comes back.
function resting(entry: CallStat | undefined) {
  return Boolean(entry && entry.misses >= restAfterMisses && Date.now() - new Date(entry.lastMissAt).getTime() < restDays * 86_400_000);
}

// The calling order: leads never called first (in the order they were added), then retries, least recently called first.
// keepPlace: called leads stay where they are (the order they were added), for working straight down a list.
function callQueue(leads: Lead[], calls: CallRecord[], keepPlace = false) {
  const calledIds = new Set(calls.filter((call) => call.direction !== "incoming").map((call) => call.leadId));
  const stats = callStats(calls);
  const queue = leads.filter((lead) => inQueue(lead) && !resting(stats.get(lead.id)));
  if (keepPlace) return queue;
  const lastAt = (lead: Lead) => stats.get(lead.id)?.lastAt || "";
  return [...queue.filter((lead) => !calledBefore(lead, calledIds)), ...queue.filter((lead) => calledBefore(lead, calledIds)).sort((left, right) => lastAt(left).localeCompare(lastAt(right)))];
}

function exportLeads(leads: Lead[], fileName: string) {
  const detailKeys = [...new Set(leads.flatMap((lead) => Object.keys(lead.details || {})))];
  const lines = [
    ["Name", "Company", "Role", "Phone", "Time zone", "Status", "Next step", "Do not call", "Note", ...detailKeys],
    ...leads.map((lead) => [lead.name, lead.company === "Unassigned" ? "" : lead.company, lead.role === "Contact" ? "" : lead.role, formatPhone(lead.phone, lead.extension), lead.timezone === "Unknown" ? "" : lead.timezone, lead.status, lead.due, lead.dnc ? "yes" : "no", lead.note, ...detailKeys.map((key) => lead.details?.[key] || "")]),
  ];
  const csv = lines.map((row) => row.map((item) => `"${String(item ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
  const href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(href);
}

// Sign in. Accounts are invite-only; "Forgot password" emails a reset link.
// Unibox header tags: the campaign the conversation was sent from (else the lead's campaigns), then the lead's stage.
function uniboxTags(thread: { items: NonNullable<State["messages"]>; lead?: Lead | null }) {
  const sent = [...thread.items].reverse().find((message) => message.campaign)?.campaign;
  const campaigns = sent ? [sent] : thread.lead?.campaigns || [];
  return [...campaigns.map((label) => ({ label, status: false })), ...(thread.lead?.status ? [{ label: thread.lead.status, status: true }] : [])];
}

// Notion-style face for a lead, the same DiceBear "notionists" style as account avatars. Seeded with the lead's
// random id, so nothing about the lead is sent and each lead keeps the same face.
function LeadFace({ id }: { id: string }) {
  return <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(id)}`} alt="" loading="lazy" />;
}

function Login({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<"signin" | "forgot" | "setup">("signin");
  // A fresh install has no accounts: whoever installed it creates the owner account first.
  useEffect(() => { void api<Session>("/api/session").then((session) => { if (session.firstRun) setMode("setup"); }).catch(() => {}); }, []);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (mode === "setup") {
        await api("/api/setup", { method: "POST", body: JSON.stringify(fields) });
        onSignedIn();
      } else if (mode === "forgot") {
        setSent((await api<{ message: string }>("/api/password/forgot", { method: "POST", body: JSON.stringify(fields) })).message);
      } else {
        await api("/api/session", { method: "POST", body: JSON.stringify({ ...fields, remember }) });
        onSignedIn();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  };
  const forgot = mode === "forgot";
  if (mode === "setup") {
    return (
      <main className="login-page">
        <form className="login-card" onSubmit={submit}>
          <Brand />
          <h1>Welcome to Open Dialer</h1>
          <p>Create the owner account. You can invite your team afterwards in Settings, Team.</p>
          <label>Your name<input name="name" autoComplete="name" required /></label>
          <label>Company<input name="company" autoComplete="organization" placeholder="My company" /></label>
          <label>Email<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" autoComplete="new-password" minLength={10} required /><small>At least 10 characters.</small></label>
          {error && <p className="form-error">{error}</p>}
          <button className="primary-button" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <UserPlus size={17} />} Create account</button>
        </form>
      </main>
    );
  }
  return (
    <main className="login-page">
      <form className="login-card" onSubmit={submit} key={mode}>
        <Brand />
        <h1>{forgot ? "Reset your password" : "Sign in"}</h1>
        <p>{forgot ? "Enter your email and we'll send you a link to choose a new password." : "Sign in with your email and password. New here? Ask your company's manager for an invite."}</p>
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        {!forgot && (
          <>
            <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
            <label className="login-remember">
              <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              <span>Keep me signed in for 30 days</span>
            </label>
          </>
        )}
        {error && <p className="form-error">{error}</p>}
        {sent && <p className="login-sent" role="status">{sent}</p>}
        <button className="primary-button" type="submit" disabled={busy || Boolean(sent)}>
          {busy ? <LoaderCircle className="spin" size={17} /> : forgot ? <Mail size={17} /> : <LockKeyhole size={17} />} {forgot ? "Send reset link" : "Sign in"}
        </button>
        <p className="login-switch">
          <button type="button" className="text-link" onClick={() => { setMode(forgot ? "signin" : "forgot"); setError(null); setSent(null); }}>{forgot ? "Back to sign in" : "Forgot your password?"}</button>
        </p>
      </form>
    </main>
  );
}

// Opened from an invite or reset email (#welcome/<token>): set a password and you're signed in.
function Welcome({ token, onDone }: { token: string; onDone: () => void }) {
  const [info, setInfo] = useState<{ name: string; email: string; kind: "invite" | "reset"; company: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ name: string; email: string; kind: "invite" | "reset"; company: string }>(`/api/welcome?token=${encodeURIComponent(token)}`).then(setInfo, (cause) => setError(cause instanceof Error ? cause.message : "This link doesn't work."));
  }, [token]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/welcome", { method: "POST", body: JSON.stringify({ token, password: new FormData(event.currentTarget).get("password") }) });
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save your password.");
      setBusy(false);
    }
  };
  return (
    <main className="login-page">
      <form className="login-card" onSubmit={submit}>
        <Brand />
        <h1>{info?.kind === "reset" ? "Choose a new password" : info ? `Welcome, ${info.name}` : "Open Dialer"}</h1>
        {info && <p>{info.kind === "reset" ? `For ${info.email}.` : `You've been invited to ${info.company}. Set a password for ${info.email} to sign in.`}</p>}
        {!info && !error && <p><LoaderCircle className="spin" size={16} /> Checking your link…</p>}
        {info && (
          <label>
            New password
            <input name="password" type="password" autoComplete="new-password" minLength={10} required autoFocus />
            <small className="field-hint">At least 10 characters.</small>
          </label>
        )}
        {error && <p className="form-error">{error}</p>}
        {info && <button className="primary-button" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <LockKeyhole size={17} />} {info.kind === "reset" ? "Save and sign in" : "Set password and sign in"}</button>}
        {error && !info && <p className="login-switch"><a className="text-link" href="#">Go to sign in</a></p>}
      </form>
    </main>
  );
}

// The current screen (and the open lead on the dashboard) lives in the address, e.g. #dashboard/lead_123,
// so reload, back/forward and bookmarks keep it.
// #dashboard stays the Dialer so old links keep working; the Dashboard page is #home.
const screenHashes: Record<Screen, string> = { home: "home", queue: "dashboard", scripts: "scripts", automations: "automations", voicemails: "voicemails", campaigns: "campaigns", leads: "leads", calls: "calls", followups: "tasks", activity: "activity", pipeline: "pipeline", analytics: "analytics", settings: "settings", unibox: "unibox", calendar: "calendar" };
// The logo is the owner's artwork; which color version shows is set in CSS by theme.
function Brand() {
  return (
    <div className="brand">
      <span className="brand-logo" role="img" aria-label="Open Dialer" />
    </div>
  );
}

// Screens live at real paths (/leads, /dashboard/<lead>, /settings/admin/companies). Links from before used #leads;
// those still work and are rewritten once. Invite and reset links stay #welcome/<token>: what follows # never reaches
// the server or a proxy's logs.
if (window.location.hash.length > 1 && !window.location.hash.startsWith("#welcome/")) window.history.replaceState(null, "", `/${window.location.hash.slice(1)}`);
function pathParts() {
  const [page = "", lead = ""] = window.location.pathname.slice(1).split("/");
  return { page, lead: lead ? decodeURIComponent(lead) : null };
}
function welcomeFromHash() {
  return window.location.hash.startsWith("#welcome/") ? decodeURIComponent(window.location.hash.slice("#welcome/".length)) : null;
}
function screenFromPath(): Screen {
  return (Object.keys(screenHashes) as Screen[]).find((key) => screenHashes[key] === pathParts().page) || "home";
}
function playInboxSound(sound: AudioContext | null) {
  if (sound?.state !== "running") return;
  const tone = sound.createOscillator(); const volume = sound.createGain();
  tone.type = "sine"; tone.frequency.value = 660;
  volume.gain.setValueAtTime(0.0001, sound.currentTime); volume.gain.exponentialRampToValueAtTime(0.07, sound.currentTime + 0.02); volume.gain.exponentialRampToValueAtTime(0.0001, sound.currentTime + 0.28);
  tone.connect(volume); volume.connect(sound.destination); tone.start(); tone.stop(sound.currentTime + 0.3);
}

function App() {
  const [screen, setScreen] = useState<Screen>(screenFromPath);
  const [localSetup, setLocalSetup] = useState(() => { try { return localStorage.getItem("open-dialer-local-setup") === "yes"; } catch { return false; } });
  const changeLocalSetup = (local: boolean) => { setLocalSetup(local); try { localStorage.setItem("open-dialer-local-setup", local ? "yes" : "no"); } catch { /* private mode */ } };
  const [selectedId, setSelectedId] = useState<string | null>(() => pathParts().page === "dashboard" ? pathParts().lead : null);
  useEffect(() => {
    // Settings keeps its own tab and page in the path (/settings/admin/companies).
    if (screen === "settings" && pathParts().page === "settings") return;
    const path = `/${screenHashes[screen]}${screen === "queue" && selectedId ? `/${encodeURIComponent(selectedId)}` : ""}`;
    if (window.location.pathname === path) return;
    // Switching leads replaces the entry so Back goes to the previous screen, not through every lead.
    if (window.location.pathname !== "/" && pathParts().page !== screenHashes[screen]) window.history.pushState(null, "", path);
    else window.history.replaceState(null, "", path);
  }, [screen, selectedId]);
  useEffect(() => {
    const onBack = () => {
      // An invite or reset link opened in a tab that already has the app.
      if (welcomeFromHash()) return setWelcomeToken(welcomeFromHash());
      setScreen(screenFromPath());
      const lead = pathParts().lead;
      if (lead && pathParts().page === "dashboard") setSelectedId(lead);
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);
  const [state, setState] = useState<State | null>(null);
  const stateRef = useRef<State | null>(state);
  stateRef.current = state;
  const [pageActions, setPageActions] = useState<HTMLDivElement | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingTextSid, setPendingTextSid] = useState<string | null>(null);
  // A toast can carry one next step ("Start calling", "Import more leads"); it shows only with its own message.
  const [noticeAction, setNoticeAction] = useState<{ message: string; label: string; run: () => void } | null>(null);
  const notifyWith = (message: string, label: string, run: () => void) => {
    setNotice(message);
    setNoticeAction({ message, label, run });
  };
  // Which list a shortcut opens: the Leads bucket or the Calls tab. The sidebar resets both.
  const [leadsView, setLeadsView] = useState<"all" | "to-call" | "try-again" | "follow-up" | "closed">("all");
  const [callsView, setCallsView] = useState<"conversations" | "attempts" | "callbacks" | "incoming" | "missed">("conversations");
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [quickCallOpen, setQuickCallOpen] = useState(false);
  // "campaign" when opened from the Campaigns page, where the import must name a campaign.
  const [importOpen, setImportOpen] = useState<false | "leads" | "campaign">(false);
  const [dncOpen, setDncOpen] = useState(false);
  const [campaign, setCampaign] = useState(() => { try { return localStorage.getItem("open-dialer-campaign") || ""; } catch { return ""; } });
  const [callingRegion, setCallingRegion] = useState<CallingRegion | null>(null);
  useEffect(() => { try { localStorage.setItem("open-dialer-campaign", campaign); } catch { /* private mode: keep it for this visit only */ } }, [campaign]);
  const [outcomeLead, setOutcomeLead] = useState<Lead | null>(null);
  const lastStartedCall = useRef<{ leadId: string; callId: string; startedAt: number; campaign: string; oneOff?: boolean } | null>(null);
  const [editLead, setEditLead] = useState<Lead | null>(null);
  // Settings opens on this page when set (the Dashboard's Setup button opens Setup); the key remounts it there.
  const [settingsPage, setSettingsPage] = useState<{ page: SettingsPage; key: number } | null>(null);
  const openSetup = () => { setSettingsPage({ page: "setup", key: Date.now() }); setScreen("settings"); };
  // "auto": shown if this company hasn't seen the setup wizard; "open": opened again from Settings → Setup.
  const [wizard, setWizard] = useState<"auto" | "open" | "closed">("auto");
  const [tourAt, setTourAt] = useState<number | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [welcomeToken, setWelcomeToken] = useState(welcomeFromHash);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [appearance, setAppearance] = useState<Appearance>(() => { const saved = localStorage.getItem("open-dialer-theme"); return saved === "dark" || saved === "cubes" || saved === "matrix" || saved === "hacker" ? saved : "light"; });
  const [glass, setGlass] = useState(() => { try { return localStorage.getItem("open-dialer-glass") === "on"; } catch { return false; } });
  const [wallpaper, setWallpaper] = useState(() => { try { return localStorage.getItem("open-dialer-wallpaper") || ""; } catch { return ""; } });
  const [notificationPermission, setNotificationPermission] = useState(() => typeof Notification === "undefined" ? "unavailable" : Notification.permission);
  const [notificationSound, setNotificationSound] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(() => { try { return localStorage.getItem("open-dialer-inbox-sound") === "on"; } catch { return false; } });
  const [dnd, setDnd] = useState<DndOptions>(() => { try { return { ...defaultDnd, ...JSON.parse(localStorage.getItem("open-dialer-dnd") || "{}") }; } catch { return defaultDnd; } });
  const [dndClock, setDndClock] = useState(Date.now());
  const [dndSettingsOpen, setDndSettingsOpen] = useState(false);
  const doNotDisturb = dndActive(dnd, new Date(dndClock));
  const dndRef = useRef(dnd);
  dndRef.current = dnd;
  const recentDndCalls = useRef(new Map<string, number>());
  useEffect(() => { try { localStorage.setItem("open-dialer-dnd", JSON.stringify(dnd)); } catch { /* storage unavailable */ } }, [dnd]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === "open-dialer-dnd") { try { setDnd({ ...defaultDnd, ...JSON.parse(event.newValue || "{}") }); } catch { /* ignore invalid preferences */ } }
      if (event.key === "open-dialer-inbox-sound") setAlertsEnabled(event.newValue === "on");
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => { const timer = window.setInterval(() => setDndClock(Date.now()), 15000); return () => window.clearInterval(timer); }, []);
  const notificationAudio = useRef<AudioContext | null>(null);
  const knownInbox = useRef<{ workspace: string; ids: Set<string> } | null>(null);
  const enableInboxNotifications = async () => {
    try {
      const permission = typeof Notification !== "undefined" && Notification.permission === "default" ? Notification.requestPermission() : null;
      notificationAudio.current ||= new AudioContext();
      await notificationAudio.current.resume();
      setNotificationSound(notificationAudio.current.state === "running");
      setAlertsEnabled(true);
      try { localStorage.setItem("open-dialer-inbox-sound", "on"); } catch { /* storage unavailable */ }
      const result = permission ? await permission : typeof Notification !== "undefined" ? Notification.permission : "unavailable";
      setNotificationPermission(result);
      if (result === "denied") setNotice("Sound is on. Allow notifications in your browser's site settings to see alerts.");
    } catch { setNotice("Could not enable notification sound. Check your browser's sound settings."); }
  };
  const toggleInboxAlerts = () => {
    const next = !doNotDisturb;
    setDnd((old) => ({ ...old, enabled: next, until: null, snoozeUntil: next ? null : dndScheduleEnd(old) }));
    if (!next && !alertsEnabled) void enableInboxNotifications();
  };
  useEffect(() => {
    let enabled = false;
    try { enabled = localStorage.getItem("open-dialer-inbox-sound") === "on"; } catch { /* storage unavailable */ }
    if (!enabled) return;
    const unlock = () => { void enableInboxNotifications(); };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);
  useEffect(() => {
    if (!state) return;
    const messages = (state.messages || []).filter((message) => message.direction !== "outgoing");
    const ids = new Set(messages.map((message) => message.sid));
    const previous = knownInbox.current;
    knownInbox.current = { workspace: state.workspace.id, ids };
    if (!previous || previous.workspace !== state.workspace.id) return;
    const arrived = messages.filter((message) => !previous.ids.has(message.sid));
    if (!arrived.length || !alertsEnabled) return;
    const allowed = arrived.filter((item) => {
      const starKey = item.leadId ? `lead:${item.leadId}` : item.channel === "email" ? `email:${item.threadId || item.sid}` : item.from?.replace(/\D/g, "") ? `phone:${item.from.replace(/\D/g, "")}` : `unknown:${item.sid}`;
      return dndAllowsAlert(dnd, doNotDisturb, item.recordingSid ? "voicemail" : item.channel === "email" ? "email" : "sms", item.from || "", Boolean(state.unibox?.starred.includes(starKey)));
    });
    const visible = doNotDisturb && dnd.showPopups ? arrived : allowed;
    if (allowed.length) playInboxSound(notificationAudio.current);
    if (visible.length && typeof Notification !== "undefined" && Notification.permission === "granted") {
      const item = visible[0];
      const title = visible.length > 1 ? `${visible.length} new messages` : item.recordingSid ? "New voicemail" : item.channel === "email" ? "New email" : "New text";
      try {
        const notification = new Notification(title, { silent: true, body: visible.length > 1 ? "Open Unibox to see them." : state.leads.find((lead) => lead.id === item.leadId)?.name || item.from || "Open Unibox to view it." });
        notification.onclick = () => { window.focus(); setScreen("unibox"); notification.close(); };
      } catch { /* Browser does not support notifications in this context. */ }
    }
  }, [state, alertsEnabled, doNotDisturb, dnd]);
  const reminderCursor = useRef<{ workspace: string; at: number; seen: Set<string> } | null>(null);
  useEffect(() => {
    if (!state) return;
    const previous = reminderCursor.current;
    if (!previous || previous.workspace !== state.workspace.id) { reminderCursor.current = { workspace: state.workspace.id, at: dndClock, seen: new Set() }; return; }
    const due = (state.tasks || []).filter((task) => { const at = Date.parse(task.due); return !task.doneAt && Number.isFinite(at) && at > previous.at && at <= dndClock && !previous.seen.has(`${task.id}:${task.due}`); });
    previous.at = dndClock;
    for (const task of due) previous.seen.add(`${task.id}:${task.due}`);
    if (!due.length || !alertsEnabled) return;
    const audible = dndAllowsAlert(dnd, doNotDisturb, "reminders");
    if (audible) playInboxSound(notificationAudio.current);
    if ((audible || dnd.showPopups) && typeof Notification !== "undefined" && Notification.permission === "granted") {
      try { const reminder = new Notification(due.length === 1 ? "Task due" : `${due.length} tasks due`, { silent: true, body: due.length === 1 ? due[0].title : "Open Tasks to see them." }); reminder.onclick = () => { window.focus(); setScreen("followups"); reminder.close(); }; } catch { /* Browser does not support notifications in this context. */ }
    }
  }, [state, dndClock, alertsEnabled, doNotDisturb, dnd]);

  const refresh = async () => {
    try {
      const next = await api<State>("/api/state").catch((error) => {
        if (error instanceof ApiError && error.status === 401) setNeedsLogin(true);
        throw error;
      });
      if (!Array.isArray(next.leads) || !Array.isArray(next.activity)) {
        throw new Error("The Open Dialer v2 API is unavailable. Check that the service is running with node server.mjs.");
      }
      setState(next);
      setLoadError(null);
      setSelectedId((current) => current || next.leads[0]?.id || null);
      return next;
    } catch (error) {
      setNotice(errorNotice(error, "Could not load the workspace."));
      setLoadError(
        error instanceof Error
          ? error.message
          : "Could not load the workspace.",
      );
    }
  };
  useEffect(() => {
    void api<Session>("/api/session")
      .then((session) => {
        if (!session.authenticated) {
          setNeedsLogin(true);
          return;
        }
        void refresh();
      })
      .catch((error) =>
        setLoadError(
          error instanceof Error
            ? error.message
            : "Could not check the session.",
        ),
      );
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = appearance === "dark" || appearance === "matrix" || appearance === "hacker" ? "dark" : "light";
    document.documentElement.dataset.appearance = appearance === "hacker" ? "matrix" : appearance;
    localStorage.setItem("open-dialer-theme", appearance);
  }, [appearance]);
  useEffect(() => {
    document.documentElement.dataset.glass = glass ? "on" : "off";
    try { localStorage.setItem("open-dialer-glass", glass ? "on" : "off"); } catch { /* Appearance still applies for this session. */ }
  }, [glass]);
  useEffect(() => { const root = document.documentElement; root.dataset.wallpaper = wallpaper ? "custom" : "default"; if (wallpaper) root.style.setProperty("--wallpaper-image", `url("${wallpaper}")`); else root.style.removeProperty("--wallpaper-image"); }, [wallpaper]);
  // Success toasts close themselves; error toasts stay until dismissed.
  useEffect(() => {
    if (!notice || recentErrors.has(notice)) return;
    const timer = window.setTimeout(() => setNotice(null), Math.min(15_000, 5_000 + notice.length * 60));
    return () => window.clearTimeout(timer);
  }, [notice]);
  const awaitingSms = state?.messages?.some((message) => message.statusTracking && ["accepted", "scheduled", "queued", "sending", "sent"].includes(message.status || "") && Date.now() - Date.parse(message.at) < 24 * 60 * 60 * 1000);
  useEffect(() => {
    if (!pendingTextSid && !(screen === "unibox" && awaitingSms)) return;
    const timer = window.setInterval(() => { void api("/api/messages/refresh-sms-status", { method: "POST" }).catch(() => {}).then(() => refresh()); }, 5_000);
    return () => window.clearInterval(timer);
  }, [pendingTextSid, screen, awaitingSms]);
  useEffect(() => {
    if (!pendingTextSid) return;
    const message = state?.messages?.find((item) => item.sid === pendingTextSid);
    if (!message || !["sent", "delivered", "failed", "undelivered"].includes(message.status || "")) return;
    const text = message.status === "delivered" ? "Text delivered." : message.status === "sent" ? "Text sent." : errorNotice(null, "Text could not be delivered. Check the conversation in Unibox.");
    setNotice((current) => !current || current === "Text submitted to Twilio." || ((message.status === "failed" || message.status === "undelivered") && !recentErrors.has(current)) ? text : current);
    setPendingTextSid(null);
  }, [pendingTextSid, state?.messages]);
  // While a call from the last 15 minutes is still "In progress", re-check every 5s so Twilio's result shows up.
  const liveCall = state?.calls.some((call) => call.outcome === "In progress" && Date.now() - new Date(call.at).getTime() < 15 * 60_000);
  useEffect(() => {
    if (!liveCall) return;
    const timer = window.setInterval(() => void refresh(), 5_000);
    return () => window.clearInterval(timer);
  }, [liveCall]);
  const selected = useMemo(
    () =>
      state?.leads.find((lead) => lead.id === selectedId) || state?.leads[0],
    [state, selectedId],
  );
  // Tasks: every follow-up, plus meetings that have a date set, until they're checked off.
  const followUps =
    state?.leads.filter((lead) => !lead.dnc && !lead.taskDone && (lead.status === "Follow-up" || (lead.status === "Meeting booked" && /^\d{4}-\d{2}-\d{2}/.test(lead.due)))) || [];
  const todayLabel = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [widgetOrder, setWidgetOrder] = useState<string[]>([]);
  useEffect(() => { if (!activeCall) { setScriptOpen(false); setTranscriptOpen(false); setWidgetOrder([]); } }, [Boolean(activeCall)]);
  const [messageDrafts, setMessageDrafts] = useState<{ lead: Lead; channel: "sms" | "email"; campaign: string }[]>([]);
  const openLeadMessage = (lead: Lead, channel: "sms" | "email") => {
    const key = `${lead.id}:${channel}`;
    if (activeCall) setWidgetOrder((order) => order.includes(key) ? order : [...order, key]);
    setMessageDrafts((drafts) => drafts.some((draft) => draft.lead.id === lead.id && draft.channel === channel) ? drafts : [...drafts, { lead, channel, campaign: messageCampaign(lead) }]);
  };
  const [pendingCampaignScreen, setPendingCampaignScreen] = useState<"queue" | "scripts" | null>(null);
  const [incoming, setIncoming] = useState<IncomingCall | null>(null);
  const [listening, setListening] = useState<"off" | "connecting" | "ready" | "error">("off");
  const incomingRef = useRef<IncomingCall | null>(null);
  const activeCallRef = useRef<ActiveCall | null>(null);
  const callGeneration = useRef(0);
  const stopIncoming = useRef<(() => void) | null>(null);
  const incomingGeneration = useRef(0);
  const autoListenKey = useRef("");
  incomingRef.current = incoming;
  activeCallRef.current = activeCall;
  // Auto-dial: after a missed call or a saved outcome, count down and call the next lead in the queue.
  const [autoNext, setAutoNext] = useState<{ lead: Lead; seconds: number; paused: boolean; skipped: string[] } | null>(null);
  const startIncoming = async () => {
    if (!state?.connection || !featuresOf(state).incomingCalls || state.me.role !== "owner" || listening === "connecting") return;
    setListening("connecting");
    const generation = incomingGeneration.current;
    try {
      const device = await getPhone(state.connection.accountSid, state.workspace.id, true);
      if (generation !== incomingGeneration.current) return;
      const receive = (call: Call) => {
        if (activeCallRef.current || incomingRef.current) { call.reject(); return; }
        const dndState = dndRef.current;
        const from = call.parameters.From || "";
        const number = from.replace(/\D/g, "");
        const now = Date.now();
        const last = number ? recentDndCalls.current.get(number) : undefined;
        if (number) recentDndCalls.current.set(number, now);
        const matched = incomingLead(from, stateRef.current?.leads || []);
        const starred = matched && stateRef.current?.unibox?.starred.includes(`lead:${matched.id}`);
        if (!dndAllowsAlert(dndState, dndActive(dndState), "calls", from, Boolean(starred), Boolean(last && now - last <= 15 * 60_000))) { call.ignore(); void refresh(); return; }
        setAutoNext(null);
        const next = { call, from: call.parameters.From || "Unknown caller", answered: false, muted: false };
        incomingRef.current = next;
        setIncoming(next);
        const clear = () => { if (incomingRef.current?.call !== call) return; incomingRef.current = null; setIncoming(null); void refresh(); };
        call.on("accept", () => setIncoming((current) => current?.call === call ? { ...current, answered: true } : current));
        call.on("disconnect", clear);
        call.on("cancel", clear);
        call.on("reject", clear);
        call.on("error", (error) => { clear(); setNotice(errorNotice(null, `Incoming call error: ${error.message}`)); });
        void refresh();
      };
      const renew = () => { void api<{ token: string }>("/api/twilio/token", { method: "POST" }).then(({ token }) => { device.updateToken(token); phoneTokenAt = Date.now(); }).catch(() => { stopIncoming.current?.(); setListening("error"); setNotice(errorNotice(null, "Incoming calls disconnected. Start listening again.")); }); };
      const detach = () => { device.off("incoming", receive); device.off("tokenWillExpire", renew); device.off("unregistered", lost); stopIncoming.current = null; };
      const lost = () => { detach(); setListening("off"); };
      device.on("incoming", receive);
      device.on("tokenWillExpire", renew);
      device.on("unregistered", lost);
      stopIncoming.current = () => { detach(); void device.unregister(); };
      await device.register();
      if (generation !== incomingGeneration.current) { detach(); void device.unregister(); return; }
      setListening("ready");
    } catch (error) {
      stopIncoming.current?.();
      setListening("error");
      setNotice(errorNotice(error, "Could not listen for incoming calls."));
    }
  };
  useEffect(() => { setListening("off"); return () => { incomingGeneration.current += 1; stopIncoming.current?.(); }; }, [state?.workspace.id, state?.me.id]);
  useEffect(() => {
    if (state && !featuresOf(state).incomingCalls) autoListenKey.current = "";
    if (!state?.connection?.selectedNumber || !featuresOf(state).incomingCalls || state.me.role !== "owner") return;
    const key = `${state.workspace.id}:${state.me.id}:${state.connection.accountSid}`;
    if (autoListenKey.current === key) return;
    autoListenKey.current = key;
    void startIncoming();
  }, [state?.connection?.selectedNumber, state?.connection?.accountSid, state?.workspace.id, state?.me.id, state?.settings?.features?.incomingCalls]);
  useEffect(() => {
    if (state && !featuresOf(state).incomingCalls && !incoming && !activeCall && listening !== "off") {
      incomingGeneration.current += 1;
      stopIncoming.current?.();
      setListening("off");
    }
  }, [state?.settings?.features?.incomingCalls, incoming, activeCall, listening]);
  // Every 15 s where new calls and messages matter most, otherwise every minute so the Unibox badge still turns up.
  useEffect(() => {
    const busy = listening === "ready" || screen === "calls" || screen === "unibox" || notificationSound || notificationPermission === "granted";
    const timer = window.setInterval(() => { if (busy || !document.hidden) void refresh(); }, busy ? 15000 : 60000);
    return () => window.clearInterval(timer);
  }, [listening, screen, notificationSound, notificationPermission]);
  const received = (state?.messages || []).filter((message) => message.direction !== "outgoing");
  const unread = received.filter((message) => !state?.unibox?.read.includes(message.sid)).length;
  const hungUpByMe = useRef(false);
  // Set while a voicemail drop is under way, so the hang-up that follows logs it instead of asking.
  const droppedVoicemail = useRef<string | null>(null);
  const nextInQueue = (fresh: State, exclude: string[]) => {
    const inCampaign = singleCampaign ? fresh.leads.filter((lead) => lead.campaigns?.includes(singleCampaign)) : fresh.leads;
    let keepPlace = false;
    try { keepPlace = localStorage.getItem("open-dialer-queue-order") === "inplace"; } catch { /* private mode */ }
    const list = callQueue(inCampaign, fresh.calls, keepPlace).filter((lead) => !callingRegion || callingRegion.campaign !== singleCampaign || matchesCallingRegion(lead, callingRegion));
    // In place: go on down the list from the lead just called instead of jumping back to the top.
    const from = keepPlace ? list.findIndex((lead) => lead.id === exclude[exclude.length - 1]) + 1 : 0;
    return list.slice(from).find((lead) => !exclude.includes(lead.id)) || null;
  };
  // Select the next lead and, when calls go through the app, start the countdown to it.
  const advanceFrom = (fresh: State | undefined, done: Lead, message: string) => {
    const next = fresh ? nextInQueue(fresh, [done.id]) : null;
    if (!next && callingRegion?.campaign === singleCampaign) return notifyWith(`${message} No more leads in this area.`, "Show all areas", () => setCallingRegion(null));
    if (!next) return notifyWith(`${message} That was the last lead in the queue.`, "Import more leads", () => { setScreen("leads"); setImportOpen("leads"); });
    setSelectedId(next.id);
    setNotice(message);
    if (usesAppPhone(fresh?.connection)) setAutoNext({ lead: next, seconds: autoDialSeconds, paused: false, skipped: [done.id] });
  };
  const showError = (message: string) => {
    recentErrors.add(message);
    console.error(`[Open Dialer] ${message}`);
    setNotice(message);
  };
  const answerIncoming = async (call: Call) => {
    try {
      await preparePhoneAudio(() => getPhone(state?.connection?.accountSid || "", state?.workspace.id || ""), savedMicrophone());
      if (incomingRef.current?.call === call) call.accept();
    } catch (error) { showError(microphoneError(error)); }
  };
  const startAppCall = async (lead: Lead, oneOff = false) => {
    if (activeCall || incomingRef.current) return;
    const generation = ++callGeneration.current;
    lastStartedCall.current = null;
    setAutoNext(null);
    hungUpByMe.current = false;
    setActiveCall({ lead, call: null, status: "connecting", muted: false, startedAt: null });
    try {
      const phone = await preparePhoneAudio(() => getPhone(state?.connection?.accountSid || "", state?.workspace.id || ""), savedMicrophone());
      if (generation !== callGeneration.current) return;
      const start = await api<{ callId: string; leadId: string; token: string; userId: string; scriptContext: string }>("/api/calls/browser-start", { method: "POST", body: JSON.stringify({ leadId: lead.id, campaign: oneOff ? "" : singleCampaign }) });
      if (generation !== callGeneration.current) return;
      const call = await phone.connect({ params: { leadId: start.leadId, callId: start.callId, token: start.token, userId: start.userId, scriptContext: start.scriptContext || "" } });
      if (generation !== callGeneration.current) { call.disconnect(); return; }
      lastStartedCall.current = { leadId: lead.id, callId: start.callId, startedAt: Date.now(), campaign: oneOff ? "" : singleCampaign, oneOff };
      setActiveCall((current) => current && { ...current, call, callId: start.callId });
      const end = (message?: string, isError = false) => {
        setActiveCall(null);
        void refresh();
        if (message) (isError ? showError : setNotice)(message);
      };
      call.on("ringing", () => setActiveCall((current) => current && { ...current, status: "ringing" }));
      // accept fires only once the lead answers (answerOnBridge), so it marks a real conversation.
      let connected = false;
      call.on("accept", () => { connected = true; setActiveCall((current) => current && { ...current, status: "in-call", startedAt: Date.now() }); });
      call.on("disconnect", () => {
        if (droppedVoicemail.current) {
          const recording = droppedVoicemail.current;
          droppedVoicemail.current = null;
          setActiveCall(null);
          const auto = outcomeActions(lead, state?.automations, state?.campaignSettings || {}, "Voicemail");
          void api("/api/calls/record", { method: "POST", body: JSON.stringify({ leadId: lead.id, callId: start.callId, outcome: "Voicemail", note: `Voicemail dropped: ${recording}`, followUpAt: auto.followUpAt || voicemailFollowUp() }) })
            .then(() => refresh())
            .then((fresh) => { const message = `Voicemail dropped for ${leadLabel(lead)}. Follow-up set for 2 business days out.`; if (oneOff) setNotice(message); else advanceFrom(fresh, lead, message); })
            .catch((error) => showError(error instanceof Error ? error.message : "Couldn't log the voicemail."));
          return;
        }
        if (connected) {
          end();
          return setOutcomeLead(lead);
        }
        setActiveCall(null);
        // Hanging up while it rings means "stop", so the dialer waits for you instead of moving on.
        if (hungUpByMe.current) return void refresh().then(() => setNotice("Stopped. Press Call when you're ready."));
        void refresh().then((fresh) => {
          const misses = (fresh && callStats(fresh.calls).get(lead.id)?.misses) || 1;
          const message = `No answer from ${leadLabel(lead)} (${misses} ${misses === 1 ? "miss" : "misses"} in a row${misses >= restAfterMisses ? `, resting it for ${restDays} days` : ""}).`;
          if (oneOff) setNotice(message); else advanceFrom(fresh, lead, message);
        });
      });
      call.on("cancel", () => end());
      call.on("error", (error: { message?: string; code?: number }) =>
        end(error.code === 31005 ? `The call to ${leadLabel(lead)} was ended by Twilio. The reason is on the call card ("Last attempt").` : `Call failed: ${error.message || "unknown error"}${error.code ? ` (Twilio ${error.code})` : ""}`, true));
      void refresh();
    } catch (error) {
      if (generation !== callGeneration.current) return;
      setActiveCall(null);
      showError(microphoneError(error));
    }
  };
  useEffect(() => {
    if (!autoNext || autoNext.paused || activeCall || incoming) return;
    if (autoNext.seconds <= 0) {
      const lead = state?.leads.find((item) => item.id === autoNext.lead.id) || autoNext.lead;
      setAutoNext(null);
      void startAppCall(lead);
      return;
    }
    const timer = window.setTimeout(() => setAutoNext((current) => current && { ...current, seconds: current.seconds - 1 }), 1000);
    return () => window.clearTimeout(timer);
  }, [autoNext, activeCall, incoming]);
  const prepareCall = async (lead: Lead, oneOff = false) => {
    if (incomingRef.current) return showError("Finish the incoming call before starting another call.");
    if (usesAppPhone(state?.connection)) return startAppCall(lead, oneOff);
    lastStartedCall.current = null;
    try {
      const started = await api<{ callId: string }>("/api/calls/start", {
        method: "POST",
        body: JSON.stringify({ leadId: lead.id, campaign: oneOff ? "" : singleCampaign }),
      });
      lastStartedCall.current = { leadId: lead.id, callId: started.callId, startedAt: Date.now(), campaign: oneOff ? "" : singleCampaign, oneOff };
      await refresh();
      setNotice(`Ringing ${state?.connection?.bridgeNumber?.startsWith("sip:") ? "Zoiper" : "your phone"} now. Answer it to connect with ${leadLabel(lead)}.`);
    } catch (error) {
      setNotice(errorNotice(error, "Could not prepare the call."));
    }
  };
  const setDnc = async (lead: Lead, dnc: boolean) => {
    try {
      await api(`/api/leads/${lead.id}`, {
        method: "PATCH",
        body: JSON.stringify({ dnc }),
      });
      await refresh();
      setNotice(
        dnc
          ? `${leadLabel(lead)} is now suppressed from calling.`
          : `${leadLabel(lead)} is active again.`,
      );
    } catch (error) {
      setNotice(errorNotice(error, "Could not update the lead."));
    }
  };
  const setStatus = async (lead: Lead, status: string) => {
    // Move the card right away; the refresh below confirms or corrects it.
    setState((current) => current && { ...current, leads: current.leads.map((item) => (item.id === lead.id ? { ...item, status } : item)) });
    try {
      await api(`/api/leads/${lead.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      await refresh();
    } catch (error) {
      setNotice(errorNotice(error, "Could not change the status."));
    }
  };
  const setTaskDone = async (lead: Lead, done: boolean) => {
    // Move the task across right away; the refresh confirms it.
    setState((current) => current && { ...current, leads: current.leads.map((item) => (item.id === lead.id ? { ...item, due: !done ? item.taskDone?.due || item.due : item.due, taskDone: done ? { at: new Date().toISOString(), due: item.due } : undefined } : item)) });
    if (done) setNotice("Moving to Done recently…");
    try {
      await api(`/api/leads/${lead.id}/task`, { method: "POST", body: JSON.stringify({ done }) });
      await refresh();
      if (done) notifyWith("Moved to Done recently.", "Undo", () => void setTaskDone(lead, false));
    } catch (error) {
      setNotice(errorNotice(error, "Could not update the task."));
      await refresh();
    }
  };
  const [scriptFor, setScriptFor] = useState<string | null>(null);
  const [bookingCheck, setBookingCheck] = useState<{ lead: Lead; campaign: string; criteria: string[] } | null>(null);
  // Which part of the campaign Settings popup opens first (Scripts and Automations link straight to one).
  const [scriptTab, setScriptTab] = useState<CampaignTab>("script");
  // Which of the campaign's scripts the dialog edits: an id, "new" for a new one, or undefined for the one in use.
  const [scriptEditId, setScriptEditId] = useState<string | undefined>(undefined);
  const editCampaign = (name: string, tab: CampaignTab = "script", scriptId?: string) => { setScriptTab(tab); setScriptEditId(scriptId); setScriptFor(name); };
  const [pdfFor, setPdfFor] = useState<string | null>(null);
  // The task dialog: "new" to add one, or the task being viewed and edited.
  const [taskDialog, setTaskDialog] = useState<{ task?: Task; leadId?: string } | null>(null);
  const saveTask = async (fields: TaskFields, task?: Task) => {
    await api(task ? `/api/tasks/${task.id}` : "/api/tasks", { method: task ? "PATCH" : "POST", body: JSON.stringify(fields) });
    setTaskDialog(null);
    await refresh();
    setNotice(task ? "Task updated." : "Task added.");
  };
  const changeTask = async (task: Task, change: { done: boolean } | "delete") => {
    // Update the list right away; the refresh confirms it.
    setState((current) => current && { ...current, tasks: change === "delete" ? (current.tasks || []).filter((item) => item.id !== task.id) : (current.tasks || []).map((item) => (item.id === task.id ? { ...item, doneAt: change.done ? new Date().toISOString() : null } : item)) });
    if (change !== "delete" && change.done) setNotice("Moving to Done recently…");
    try {
      await api(`/api/tasks/${task.id}`, change === "delete" ? { method: "DELETE" } : { method: "PATCH", body: JSON.stringify(change) });
      await refresh();
      if (change !== "delete" && change.done) notifyWith("Moved to Done recently.", "Undo", () => void changeTask(task, { done: false }));
    } catch (error) {
      setNotice(errorNotice(error, "Could not update the task."));
      await refresh();
    }
  };
  const tagLeads = async (ids: string[], name: string) => {
    try {
      const result = await api<{ added: number; already: number }>("/api/leads/campaign", { method: "POST", body: JSON.stringify({ ids, campaign: name }) });
      await refresh();
      setNotice(`Added ${result.added} lead${result.added === 1 ? "" : "s"} to ${name.trim()}.${result.already ? ` ${result.already} ${result.already === 1 ? "was" : "were"} already in it.` : ""}`);
      return true;
    } catch (error) {
      setNotice(errorNotice(error, "Could not add those leads to the campaign."));
      return false;
    }
  };
  const assignLeads = async (ids: string[], userId: string) => {
    try {
      const result = await api<{ assigned: number }>("/api/leads/assign", { method: "POST", body: JSON.stringify({ ids, userId: userId || null }) });
      await refresh();
      const who = state?.team.find((member) => member.id === userId)?.name;
      setNotice(`${result.assigned} lead${result.assigned === 1 ? "" : "s"} ${who ? `assigned to ${who}` : "unassigned"}.`);
      return true;
    } catch (error) {
      setNotice(errorNotice(error, "Could not assign those leads."));
      return false;
    }
  };
  const signOut = async () => {
    stopIncoming.current?.();
    if (phoneDevice) { phoneDevice.destroy(); phoneDevice = null; }
    setListening("off");
    await api("/api/session", { method: "DELETE" }).catch(() => {});
    setState(null);
    setNeedsLogin(true);
  };
  const deleteLeads = async (ids: string[]) => {
    try {
      const result = await api<{ deleted: number }>("/api/leads/delete", { method: "POST", body: JSON.stringify({ ids }) });
      if (selectedId && ids.includes(selectedId)) setSelectedId(null);
      await refresh();
      setNotice(`${result.deleted} lead${result.deleted === 1 ? "" : "s"} deleted.`);
    } catch (error) {
      setNotice(errorNotice(error, "Could not delete those leads."));
    }
  };
  if (welcomeToken)
    return (
      <Welcome
        token={welcomeToken}
        onDone={() => {
          window.history.replaceState(null, "", "/home");
          setWelcomeToken(null);
          setNeedsLogin(false);
          setScreen("home");
          void refresh();
        }}
      />
    );
  if (needsLogin)
    return (
      <Login
        onSignedIn={() => {
          setNeedsLogin(false);
          void refresh();
        }}
      />
    );
  if (!state && loadError)
    return (
      <main className="loading loading--error">
        <CircleAlert size={28} />
        <span>{loadError}</span>
        <button className="primary-button" onClick={() => void refresh()}>
          Try again
        </button>
      </main>
    );
  if (!state)
    // A grey outline of the real layout, so the page fills in rather than jumping from a blank screen.
    return (
      <main className="app-shell is-loading" aria-busy="true">
      <aside className="sidebar">
          <Brand />
          <div className="skeleton-nav">{Array.from({ length: 7 }, (_, index) => <i className="skeleton" key={index} />)}</div>
        </aside>
        <section className="workbench">
          <span className="sr-only">Loading</span>
          <div className="skeleton-page" aria-hidden="true">
            <i className="skeleton skeleton--title" />
            <div className="skeleton-card skeleton-card--banner"><i className="skeleton" /><i className="skeleton" /><i className="skeleton" /></div>
            <div className="skeleton-row">{Array.from({ length: 4 }, (_, index) => <div className="skeleton-card" key={index}><i className="skeleton" /><i className="skeleton" /></div>)}</div>
            <div className="skeleton-card skeleton-card--table">{Array.from({ length: 5 }, (_, index) => <i className="skeleton" key={index} />)}</div>
          </div>
        </section>
      </main>
    );
  const campaigns = allCampaigns(state.leads, state.campaignSettings || {});
  const caller = incoming ? incomingLead(incoming.from, state.leads) : undefined;
  // One campaign for the whole app, picked anywhere. The first campaign is the default; "All campaigns" only when chosen.
  const singleCampaign = campaigns.includes(campaign) ? campaign : campaigns[0] || "";
  // A text or email is tagged with the campaign being called (the Dialer's), or the lead's only campaign.
  const messageCampaign = (lead: Lead) => (lead.campaigns || []).includes(singleCampaign) ? singleCampaign : lead.campaigns?.length === 1 ? lead.campaigns[0] : "";
  const startBooking = async (lead: Lead) => {
    try {
      const fresh = await refresh();
      if (!fresh) return showError("Couldn't load the latest campaign qualifiers. Try again.");
      const call = lastStartedCall.current;
      const selected = call?.leadId === lead.id ? call.campaign : (lead.campaigns?.includes(singleCampaign) ? singleCampaign : "");
      const criteria = selected ? fresh.campaignSettings?.[selected]?.bookingCriteria || [] : bookingCriteriaFor(lead, fresh.campaignSettings || {});
      if (criteria.length) return setBookingCheck({ lead, campaign: selected || scriptCampaignOf(lead, fresh.campaignSettings || {}) || lead.campaigns?.[0] || "", criteria });
      const url = fresh.settings?.bookingUrl;
      if (!url) return showError("Add your Calendly or Cal.com link first: Settings → General → Booking link.");
      await openBooking(url, lead.name);
    } catch (error) { showError(error instanceof Error ? error.message : "Couldn't open the booking page."); }
  };
  const activeCampaign = campaign === allCampaignsValue ? "" : singleCampaign;
  const scopeTo = (name: string) => {
    if (!name) return state;
    const leads = state.leads.filter((lead) => lead.campaigns?.includes(name));
    const ids = new Set(leads.map((lead) => lead.id));
    return { ...state, leads, calls: state.calls.filter((call) => ids.has(call.leadId)), tasks: (state.tasks || []).filter((task) => !task.leadId || ids.has(task.leadId)) };
  };
  // Pages that can show every campaign follow activeCampaign; the Dialer and Scripts always work on one.
  const scoped = scopeTo(activeCampaign);
  const scopedCallIds = new Set(scoped.calls.map((call) => call.id));
  const dialerScoped = scopeTo(singleCampaign);
  const scopedSelected = dialerScoped.leads.find((lead) => lead.id === selected?.id) || dialerScoped.leads[0];
  // Pages that work on one campaign ask for one when "All campaigns" is picked; pages that don't use a campaign say so.
  const allPicked = campaign === allCampaignsValue && campaigns.length > 0;
  const startCampaign = (name: string) => {
    setPendingCampaignScreen(null);
    setCampaign(name);
    const first = callQueue(state.leads.filter((lead) => lead.campaigns?.includes(name)), state.calls)[0];
    if (first) setSelectedId(first.id);
    setScreen("queue");
  };
  const settingsProps = {
    onTour: setTourAt,
    localSetup,
    onLocalSetup: changeLocalSetup,
    appearance,
    onTheme: setAppearance,
    glass,
    onGlass: setGlass,
    wallpaper,
    onWallpaper: setWallpaper,
    onOpenLead: (id: string) => { setSelectedId(id); setScreen("queue"); },
    onOpenVoicemails: () => setScreen("voicemails"),
    fullState: state,
    me: state.me,
    workspace: state.workspace,
    team: state.team,
    emailReady: Boolean(state.emailReady),
    onSignOut: signOut,
    connection: state.connection,
    bookingUrl: state.settings?.bookingUrl || "",
    ai: state.ai,
    campaignSettings: state.campaignSettings || {},
    leads: state.leads,
    fields: state.settings?.fields,
    onRefresh: refresh,
    onNotice: setNotice,
    incomingActive: Boolean(incoming || activeCall),
    onOpenCalls: () => { setCallsView("incoming"); setScreen("calls"); },
    onRunSetup: () => setWizard("open"),
  };
  // A new company's manager (or an admin who opened it) gets the setup wizard once.
  const showWizard = wizard === "open" || (wizard === "auto" && state.workspace.setupSeen === false && state.me.role === "owner");
  const closeWizard = () => {
    setWizard("closed");
    if (state.workspace.setupSeen === false) void api("/api/workspace", { method: "PATCH", body: JSON.stringify({ setupSeen: true }) }).then(refresh, () => undefined);
  };
  return (
    <main className="app-shell">
      {!wallpaper && (appearance === "matrix" || appearance === "hacker") && <MatrixRain />}
      {appearance === "hacker" && <HackerVisitor />}
      {showWizard && <SetupWizard state={state} local={localSetup} onLocal={changeLocalSetup} onRefresh={refresh} onClose={closeWizard} />}
      <div className="sidebar-dnd" aria-label="Do Not Disturb controls"><button type="button" className="sidebar-inbox-alerts" aria-label={`Do not disturb ${doNotDisturb ? "on" : "off"}`} aria-pressed={doNotDisturb} title={`Do not disturb ${doNotDisturb ? "on" : "off"} · Click to ${doNotDisturb ? "turn off" : "turn on"}`} onClick={toggleInboxAlerts}>{doNotDisturb ? <BellOff size={19} /> : <Bell size={19} />}</button><button type="button" className="sidebar-dnd__settings" aria-label="Do Not Disturb settings" title="Do Not Disturb settings" onClick={() => setDndSettingsOpen(true)}><SlidersHorizontal size={13} /></button></div>
      <aside className="sidebar">
        <Brand />
        <div className="workspace-label">Workspace</div>
        <nav aria-label="Workspace navigation">
          {nav.map(({ id, key, label, icon: Icon, group }, index, list) => (
            <Fragment key={id}>
              {group && group !== list[index - 1]?.group && (group !== "campaign" ? <div className="nav-group">{group}</div> : campaigns.length
                ? <SidebarCampaignPicker campaigns={campaigns} value={allPicked ? allCampaignsValue : singleCampaign} onChange={(name) => { setCampaign(name); if (name !== allCampaignsValue && pendingCampaignScreen) { if (pendingCampaignScreen === "queue") setSelectedId(callQueue(state.leads.filter((lead) => lead.campaigns?.includes(name)), state.calls)[0]?.id || null); setScreen(pendingCampaignScreen); } else if (screen === "queue" && !activeCall && name !== allCampaignsValue) setSelectedId(callQueue(state.leads.filter((lead) => lead.campaigns?.includes(name)), state.calls)[0]?.id || null); setPendingCampaignScreen(null); }} />
                : <button type="button" className="quiet-button sidebar-campaign sidebar-campaign--new" onClick={() => editCampaign("", "general")}><Plus size={16} aria-hidden="true" /> New campaign</button>)}
              <button
                data-tour={`nav-${key}`}
                className={`nav-item${screen === key ? " nav-item--active" : ""}`}
                aria-current={screen === key ? "page" : undefined}
                onClick={() => { setLeadsView("all"); setCallsView("conversations"); if ((key === "queue" || key === "scripts") && allPicked) { setPendingCampaignScreen(key); setScreen("campaigns"); } else { setPendingCampaignScreen(null); setScreen(key); } }}
              >
                <Icon size={18} />
                <span>{label}</span>
                {id === "unibox" && unread > 0 && <b aria-label={`${unread} new`}>{unread > 99 ? "99+" : unread}</b>}
                {id === "tasks" && followUps.length + (state.tasks || []).filter((task) => !task.doneAt).length > 0 && <b>{followUps.length + (state.tasks || []).filter((task) => !task.doneAt).length}</b>}
              </button>
            </Fragment>
          ))}
        </nav>
        <div className="sidebar-footer">

          {(() => {
            // One button: shows the current theme and steps to the next one.
            const at = themes.findIndex((theme) => theme.value === (appearance === "hacker" ? "matrix" : appearance));
            const { icon: Icon, label } = themes[at];
            const next = themes[(at + 1) % themes.length];
            return <div className="sidebar-appearance"><button type="button" className="sidebar-theme" title={`Theme: ${label}. Switch to ${next.label}`} aria-label={`Theme: ${label}. Switch to ${next.label}`} onClick={() => setAppearance(next.value)}><Icon size={16} aria-hidden="true" /></button><span className="sidebar-appearance__label" title={`${label} ${glass ? "Liquid Glass" : "Theme"}`}>{label} {glass ? "Liquid Glass" : "Theme"}</span><button type="button" className="sidebar-glass" aria-label="Liquid Glass" aria-pressed={glass} title={`${glass ? "Turn Liquid Glass off" : "Turn Liquid Glass on"}\nMay take up more resources`} onClick={() => setGlass(!glass)}>{glass ? <MirrorRectangular size={16} aria-hidden="true" /> : <Opacity size={16} aria-hidden="true" />}</button></div>;
          })()}
          <button className={`account-summary${screen === "settings" ? " is-active" : ""}`} type="button" title="Settings" aria-label={`${state.me.name}, ${state.workspace.name}: open Settings`} onClick={() => { setSettingsPage(null); setScreen("settings"); }}>
            {/* Notion-style face, the same DiceBear "notionists" avatar Guramo uses; seeded with the random user id, nothing personal. */}
            <span className="account-summary__avatar"><img src={faceUrl(state.me)} alt="" /></span>
            <span>
              <b>{state.me.name}</b>
              <small>{state.workspace.name}</small>
            </span>
            <ChevronRight size={15} />
          </button>
          <a className="sidebar-credit" href={about.sourceUrl} target="_blank" rel="noreferrer" aria-label={`Powered by ${about.name} · by ${about.author} (opens GitHub)`}>
            Powered by {about.name}
            <span className="sidebar-credit__tooltip" aria-hidden="true">Powered by {about.name} {__APP_VERSION__} · by {about.author}</span>
          </a>
        </div>
      </aside>
      <section className="workbench">
        {state.acting && (
          <div className="acting-line" role="status">
            <Building2 size={16} aria-hidden="true" />
            <span>You're in <b>{state.workspace.name}</b> as an admin, with its manager's access.</span>
            <button type="button" className="text-link" onClick={() => void switchCompany(null).catch((error) => setNotice(errorNotice(error, "Couldn't go back.")))}>Back to {state.acting.home}</button>
          </div>
        )}
        {screen !== "calls" && screen !== "queue" && <header className="topbar page-enter" key={`header-${screen}`}>
          <div>
            <h1>
              {({ home: "My Dashboard", followups: "My Tasks", queue: "Dialer", scripts: "Campaign Scripts", leads: "Lead List", pipeline: "Deals & Pipeline", analytics: "Campaign Analytics", campaigns: "All Campaigns", automations: "AI & Automations", voicemails: "Voicemails Vault", settings: "Settings", activity: "Logs" } as Partial<Record<Screen, string>>)[screen] || nav.find((item) => item.key === screen)?.label}
            </h1>
          </div>
          <div className="top-actions" ref={setPageActions}>
            {screen === "home" && <DashboardSearch leads={state.leads} onOpen={setEditLead} />}
            {screen === "campaigns" && <>
              {campaigns.length > 0 && <button type="button" className="quiet-button" aria-pressed={allPicked} onClick={() => setCampaign(allCampaignsValue)}>{allPicked && <Check size={15} aria-hidden="true" />} All campaigns</button>}
              <button type="button" className="quiet-button" onClick={() => setImportOpen("campaign")}><FileUp size={16} aria-hidden="true" /> Import into a campaign</button>
              <button type="button" data-tour="new-campaign" className={campaigns.length ? "quiet-button" : "primary-button"} onClick={() => editCampaign("")}><Plus size={16} aria-hidden="true" /> New campaign</button>
            </>}
            {/* The page's own main action: leads on Leads and Pipeline, tasks on Tasks, scripts on Scripts; none elsewhere. */}
            {(screen === "leads" || screen === "pipeline") && <button className="primary-button" onClick={() => setShowLeadForm(true)}><Plus size={18} /> Add lead</button>}
            {screen === "followups" && <button className="primary-button" onClick={() => setTaskDialog({})}><Plus size={18} /> Add task</button>}
            {screen === "scripts" && singleCampaign && !allPicked && <button className="primary-button" onClick={() => editCampaign(singleCampaign, "script", "new")}><Plus size={18} /> New script</button>}
          </div>
        </header>}
        {activeCall && (
          <InCallBar
            scriptOpen={scriptOpen} transcriptOpen={transcriptOpen}
            onToggleScript={() => { setWidgetOrder((order) => scriptOpen ? order.filter((item) => item !== "script") : [...order, "script"]); setScriptOpen(!scriptOpen); }} onToggleTranscript={() => { setWidgetOrder((order) => transcriptOpen ? order.filter((item) => item !== "transcript") : [...order, "transcript"]); setTranscriptOpen(!transcriptOpen); }}
            active={activeCall}
            onMessage={(channel) => openLeadMessage(activeCall.lead, channel)}
            onMute={() => {
              if (!activeCall.call) return;
              activeCall.call.mute(!activeCall.muted);
              setActiveCall({ ...activeCall, muted: !activeCall.muted });
            }}
            onHangUp={() => {
              callGeneration.current += 1;
              hungUpByMe.current = activeCall.status !== "in-call";
              if (activeCall.call) activeCall.call.disconnect();
              else setActiveCall(null);
            }}
            voicemail={voicemailFor(activeCall.lead, state.automations, state.campaignSettings || {}, state.voicemails)?.name || null}
            onDropVoicemail={async () => {
              const pick = voicemailFor(activeCall.lead, state.automations, state.campaignSettings || {}, state.voicemails);
              if (!pick || !activeCall.callId) return;
              droppedVoicemail.current = pick.name;
              try {
                await api("/api/calls/drop-voicemail", { method: "POST", body: JSON.stringify({ callId: activeCall.callId, campaign: pick.campaign, recordingId: pick.recordingId }) });
              } catch (error) {
                droppedVoicemail.current = null;
                showError(error instanceof Error ? error.message : "Couldn't drop the voicemail.");
              }
            }}
            onBook={() => {
              void startBooking(activeCall.lead);
            }}
          />
        )}
        {!activeCall && autoNext && (
          <AutoDialBar
            next={autoNext}
            onPause={() => setAutoNext({ ...autoNext, paused: !autoNext.paused })}
            onSkip={() => {
              const skipped = [...autoNext.skipped, autoNext.lead.id];
              const next = nextInQueue(state, skipped);
              if (!next) { setAutoNext(null); return callingRegion?.campaign === singleCampaign ? notifyWith("No more leads in this area.", "Show all areas", () => setCallingRegion(null)) : notifyWith("No more leads in the queue.", "Import more leads", () => { setScreen("leads"); setImportOpen("leads"); }); }
              setSelectedId(next.id);
              setAutoNext({ lead: next, seconds: autoDialSeconds, paused: autoNext.paused, skipped });
            }}
            onCallNow={() => setAutoNext({ ...autoNext, seconds: 0, paused: false })}
            onStop={() => setAutoNext(null)}
          />
        )}
        {notice && (
          <div className={`notice toast${recentErrors.has(notice) ? " is-error" : messageSuccessNotices.has(notice) ? " is-success" : ""}`} role={recentErrors.has(notice) ? "alert" : "status"} aria-live="polite" key={notice}>
            {recentErrors.has(notice) ? <CircleAlert size={18} aria-hidden="true" /> : messageSuccessNotices.has(notice) ? <CircleCheck size={18} aria-hidden="true" /> : <Info size={18} aria-hidden="true" />}
            <span>{notice}</span>
            {noticeAction?.message === notice && (
              <button type="button" className="toast-action" onClick={() => { noticeAction.run(); setNotice(null); }}>{noticeAction.label}</button>
            )}
            <button aria-label="Dismiss notice" onClick={() => setNotice(null)}>
              <X size={18} />
            </button>
          </div>
        )}
        {incoming && <div className="incoming-call" role="region" aria-label={incoming.answered ? "Incoming call in progress" : "Incoming call"} aria-live="polite">
          <span className="incoming-call__icon"><PhoneCall size={20} aria-hidden="true" /></span>
          <div><b>{caller?.name || (caller?.company !== "Unassigned" && caller?.company) || "Incoming call"}</b><span>{incoming.answered ? "Connected" : "Incoming call"} · {formatPhone(incoming.from)}{caller?.name && caller.company && caller.company !== "Unassigned" ? ` · ${caller.company}` : ""}</span>{Boolean(caller?.campaigns?.length) && <div className="incoming-call__campaigns" aria-label="Campaigns">{caller!.campaigns!.map((name) => <span className="campaign-tag" key={name}>{name}</span>)}</div>}</div>
          <div className="incoming-call__actions">{incoming.answered ? <><button type="button" className="quiet-button" aria-pressed={incoming.muted} onClick={() => { incoming.call.mute(!incoming.muted); setIncoming({ ...incoming, muted: !incoming.muted }); }}>{incoming.muted ? "Unmute" : "Mute"}</button><button type="button" className="quiet-button" onClick={() => incoming.call.disconnect()}>Hang up</button></> : <><button type="button" className="quiet-button" onClick={() => incoming.call.reject()}>Decline</button><button type="button" className="primary-button" onClick={() => void answerIncoming(incoming.call)}>Answer</button></>}</div>
        </div>}
        <div className="page-enter" key={`content-${screen}`}>
        {screen === "queue" && !activeCall && allPicked && <section className="dash-empty"><h1>Choose a campaign</h1><p>Select a campaign before starting the dialer, or call a number directly.</p><button type="button" className="primary-button" onClick={() => setQuickCallOpen(true)}><Phone size={16} /> Call a number</button> <button type="button" className="quiet-button" onClick={() => { setPendingCampaignScreen("queue"); setScreen("campaigns"); }}>View campaigns</button></section>}
        {screen === "queue" && !allPicked && scopedSelected && (
          <Queue
            state={dialerScoped}
            campaign={singleCampaign}
            region={callingRegion?.campaign === singleCampaign ? callingRegion : null}
            onRegionChange={(next) => {
              setAutoNext(null);
              setCallingRegion(next);
              if (next) {
                const first = callQueue(dialerScoped.leads, state.calls).find((lead) => matchesCallingRegion(lead, next));
                if (first) setSelectedId(first.id);
              }
            }}
            selected={scopedSelected}
            onSelect={setSelectedId}
            onPrepare={prepareCall}
            calling={Boolean(activeCall)}
            onCompose={openLeadMessage}
            onRecord={(lead) => setOutcomeLead(lead)}
            onDnc={setDnc}
            onEdit={setEditLead}
            onStatus={setStatus}
            onSettings={() => setScreen("settings")}
            onRefresh={refresh}
            onNotice={setNotice}
            onAddLead={() => setShowLeadForm(true)}
            onQuickCall={() => setQuickCallOpen(true)}
            onGuide={openSetup}
            setup={(() => { const required = setupSteps(state, localSetup).filter((step) => !step.optional); return { done: required.filter((step) => step.done).length, total: required.length }; })()}
            onAddTask={(lead) => setTaskDialog({ leadId: lead.id })}
            onOpenPdf={setPdfFor}
            onEditScript={(name) => editCampaign(name)}
            onGo={(target) => {
              if (target === "followups") return setScreen("followups");
              if (target === "to-call") { setLeadsView("to-call"); return setScreen("leads"); }
              setCallsView(target === "conversations" ? "conversations" : "attempts");
              setScreen("calls");
            }}
          />
        )}
        {screen === "queue" && !allPicked && !scopedSelected && (
          <section className="dash-empty" aria-label="No leads yet">
            <h1>No leads yet</h1>
            <p>Import a CSV of the people you want to call, or add one lead by hand. They show up here, ready to dial.</p>
            <div>
              <button type="button" className="primary-button" onClick={() => setQuickCallOpen(true)}><Phone size={16} aria-hidden="true" /> Call a number</button>
              <button type="button" className="quiet-button" onClick={() => setImportOpen("leads")}><FileUp size={16} aria-hidden="true" /> Import a CSV</button>
              <button type="button" className="quiet-button" onClick={() => setShowLeadForm(true)}><Plus size={16} aria-hidden="true" /> Add a lead</button>
            </div>
          </section>
        )}
        {screen === "calls" && (
          <CallHistory
            key={callsView}
            calls={state.calls.filter((call) => call.direction === "incoming" || scopedCallIds.has(call.id))}
            leads={state.leads}
            initialView={callsView}
            isOwner={state.me.role === "owner"}
            listening={listening}
            incomingEnabled={featuresOf(state).incomingCalls}
            onIncomingSettings={() => { setSettingsPage({ page: "incoming", key: Date.now() }); setScreen("settings"); }}
            incomingActive={Boolean(incoming || activeCall)}
            onListen={() => void startIncoming()}
            onStopListening={() => { stopIncoming.current?.(); setListening("off"); }}
            onOpenLead={(id) => { setSelectedId(id); setScreen("queue"); }}
            onStartDialing={() => setScreen("leads")}
            onOpenDialer={() => setQuickCallOpen(true)}
            onUpgrade={() => setScreen("settings")}
          />
        )}
        {screen === "leads" && (
          <LeadList
            key={leadsView}
            leads={scoped.leads}
            calls={state.calls}
            onEdit={setEditLead}
            onDelete={deleteLeads}
            onTag={tagLeads}
            team={state.me.role === "owner" ? state.team : []}
            onAssign={assignLeads}
            campaigns={campaigns}
            initialSegment={leadsView}
            onCampaign={setCampaign}
            onStatus={setStatus}
            onOpen={(id) => {
              setSelectedId(id);
              setScreen("queue");
            }}
            onImport={() => setImportOpen("leads")}
            onDncList={() => setDncOpen(true)}
          />
        )}
        {screen === "followups" && (
          <FollowUps
            leads={followUps}
            allLeads={state.leads}
            calls={state.calls}
            tasks={state.tasks || []}
            onOpenTask={(task) => setTaskDialog({ task })}
            onQuickAdd={(fields) => saveTask(fields)}
            onChangeTask={changeTask}
            done={state.leads.filter((lead) => lead.taskDone).sort((left, right) => right.taskDone!.at.localeCompare(left.taskDone!.at)).slice(0, 12)}
            onToggle={setTaskDone}
            onSelect={(id) => {
              setSelectedId(id);
              setScreen("queue");
            }}
          />
        )}
        {screen === "activity" && <ActivityLog activity={state.activity} leads={state.leads} onOpenLead={(id) => { setSelectedId(id); setScreen("queue"); }} />}
        {screen === "pipeline" && (
          <Pipeline
            leads={scoped.leads}
            calls={state.calls}
            settings={state.campaignSettings || {}}
            onMove={setStatus}
            onEdit={setEditLead}
            onAddTask={(lead) => setTaskDialog({ leadId: lead.id })}
            onCall={(id) => {
              setSelectedId(id);
              setScreen("queue");
            }}
          />
        )}
        {screen === "analytics" && <Analytics calls={scoped.calls} team={state.team} isOwner={state.me.role === "owner"} campaign={activeCampaign} onOpenCalls={() => setScreen("calls")} />}
        {screen === "unibox" && <Unibox messages={state.messages || []} markers={state.unibox || { read: [], starred: [] }} leads={state.leads} onRefresh={refresh} onCompose={openLeadMessage} onOpenLead={(id) => { setSelectedId(id); setScreen("queue"); }} onSetup={() => { setSettingsPage({ page: "incoming", key: Date.now() }); setScreen("settings"); }} />}
        {screen === "calendar" && <CalendarPage />}
        {screen === "home" && (
          <Home
            state={state}
            all={state}
            followUps={followUps}
            onOpenLead={(id) => { setSelectedId(id); setScreen("queue"); }}
            onStart={startCampaign}
            onGo={setScreen}
          />
        )}
        {screen === "scripts" && <ScriptsPage leads={state.leads} calls={state.calls} settings={state.campaignSettings || {}} campaign={allPicked ? "" : singleCampaign} onPick={setCampaign} onEdit={editCampaign} onChanged={async (message) => { await refresh(); setNotice(message); }} />}
        {screen === "automations" && <AutomationsPage actionHost={pageActions} automations={state.automations || []} leads={state.leads} settings={state.campaignSettings || {}} vault={state.voicemails || []} onRefresh={refresh} onOpenVault={() => setScreen("voicemails")} />}
        {screen === "voicemails" && <VoicemailsPage actionHost={pageActions} vault={state.voicemails || []} automations={state.automations || []} settings={state.campaignSettings || {}} campaigns={campaigns} defaultCampaign={singleCampaign} onRefresh={refresh} onNotice={setNotice} />}
        {screen === "campaigns" && (
          <Campaigns
            leads={state.leads}
            onStart={startCampaign}
            onView={(name) => { setCampaign(name); setScreen("leads"); }}
            onStage={(name) => { setCampaign(name); setScreen("pipeline"); }}
            settings={state.campaignSettings || {}}
            onScript={(name) => editCampaign(name)}
            onImport={(name) => { if (name) setCampaign(name); setImportOpen("campaign"); }}
          />
        )}
        {screen === "settings" && (
          <Settings key={settingsPage?.key} initialPage={settingsPage?.page} {...settingsProps} />
        )}
        </div>
      </section>
      {scriptFor !== null && (
        <ScriptDialog
          campaign={scriptFor}
          initialTab={scriptTab}
          scriptId={scriptEditId}
          settings={state.campaignSettings?.[scriptFor] || {}}
          columns={[...new Set([...(state.settings?.fields || []), ...state.leads.filter((lead) => !scriptFor || lead.campaigns?.includes(scriptFor)).flatMap((lead) => Object.keys(lead.details || {}))])].sort()}
          leads={state.leads.filter((lead) => lead.campaigns?.includes(scriptFor))}
          aiReady={Boolean(state.ai?.ready)}
          vault={state.voicemails || []}
          onOpenVault={() => { setScriptFor(null); setScreen("voicemails"); }}
          onImport={() => { setCampaign(scriptFor); setScriptFor(null); setImportOpen("campaign"); }}
          onViewPdf={() => setPdfFor(scriptFor)}
          onClose={() => setScriptFor(null)}
          onChanged={async (message, close, name) => {
            await refresh();
            // A new campaign's next step is its leads.
            if (!scriptFor && close) notifyWith(message, "Import leads", () => { setCampaign(name); setImportOpen("campaign"); });
            else setNotice(message);
            if (close) setScriptFor(null);
          }}
        />
      )}
      {pdfFor && <PdfViewer campaign={pdfFor} name={state.campaignSettings?.[pdfFor]?.pdf?.name || "Script"} onClose={() => setPdfFor(null)} />}
      {taskDialog && (
        <TaskDialog
          task={taskDialog.task}
          leadId={taskDialog.leadId}
          leads={state.leads}
          onSave={saveTask}
          onDelete={(task) => { setTaskDialog(null); void changeTask(task, "delete"); }}
          onOpenLead={(id) => { setTaskDialog(null); setSelectedId(id); setScreen("queue"); }}
          onClose={() => setTaskDialog(null)}
        />
      )}
      {showLeadForm && (
        <LeadForm
          campaigns={campaigns}
          fields={state.settings?.fields}
          defaultCampaign={activeCampaign}
          onClose={() => setShowLeadForm(false)}
          onImport={() => {
            setShowLeadForm(false);
            setScreen("leads");
            setImportOpen("leads");
          }}
          onSaved={async () => {
            setShowLeadForm(false);
            await refresh();
            setNotice("Lead added to the route.");
          }}
        />
      )}
      {importOpen && <ImportLeads campaigns={[...new Set([...campaigns, ...Object.keys(state.campaignSettings || {})])]} settings={state.campaignSettings || {}} fields={state.settings?.fields} defaultCampaign={importOpen === "campaign" ? singleCampaign : activeCampaign} requireCampaign={importOpen === "campaign"} onClose={() => setImportOpen(false)} onSaved={async (message, name) => { setImportOpen(false); await refresh(); notifyWith(message, "Start calling", () => { setCampaign(name); setScreen("queue"); }); }} />}
      {dncOpen && <DncList onClose={() => setDncOpen(false)} onSaved={async (message) => { setDncOpen(false); await refresh(); setNotice(message); }} />}
      {quickCallOpen && <QuickCall onClose={() => setQuickCallOpen(false)} onCall={async (number) => {
        if (activeCall || incomingRef.current) throw new Error("Finish your current call first.");
        const lead = await api<Lead>("/api/calls/quick-lead", { method: "POST", body: JSON.stringify({ phone: number }) });
        await refresh();
        setQuickCallOpen(false);
        await prepareCall(lead, true);
      }} />}
      {dndSettingsOpen && <DndSettings value={dnd} onChange={setDnd} onEnableAlerts={enableInboxNotifications} onClose={() => setDndSettingsOpen(false)} />}
      {outcomeLead && <CallOutcome lead={outcomeLead} callId={lastStartedCall.current?.leadId === outcomeLead.id && Date.now() - lastStartedCall.current.startedAt < 6 * 60 * 60 * 1000 ? lastStartedCall.current.callId : undefined} automations={state.automations} settings={state.campaignSettings || {}} bookingUrl={state.settings?.bookingUrl || ""} onBook={() => void startBooking(outcomeLead)} onClose={() => setOutcomeLead(null)} onSaved={async (outcome) => {
        const oneOff = lastStartedCall.current?.leadId === outcomeLead.id && lastStartedCall.current.oneOff;
        lastStartedCall.current = null;
        setOutcomeLead(null);
        const fresh = await refresh();
        if (oneOff) setNotice(`${outcome} saved for ${leadLabel(outcomeLead)}.`); else advanceFrom(fresh, outcomeLead, `${outcome} saved for ${leadLabel(outcomeLead)}.`);
      }} />}
      <CallWidgetDock active={Boolean(activeCall)} count={(activeCall ? Number(scriptOpen) + Number(transcriptOpen) : 0) + messageDrafts.length}>
        {activeCall && (scriptOpen || transcriptOpen) && <CallWorkspace scriptOpen={scriptOpen} transcriptOpen={transcriptOpen} widgetOrder={widgetOrder} lead={state.leads.find((lead) => lead.id === activeCall.lead.id) || activeCall.lead} callId={activeCall.callId} campaign={lastStartedCall.current?.leadId === activeCall.lead.id ? lastStartedCall.current.campaign : singleCampaign} settings={state.campaignSettings || {}} automations={state.automations || []} transcription={featuresOf(state).transcription} captions={featuresOf(state).captions} onEditScript={editCampaign} onOpenPdf={setPdfFor} />}
        {messageDrafts.map((draft) => <LeadMessageComposer key={`${draft.lead.id}:${draft.channel}`} lead={draft.lead} channel={draft.channel} campaign={draft.campaign} gmail={state.gmail} sender={state.email?.effectiveFrom || ""} inCall={Boolean(activeCall)} order={widgetOrder.indexOf(`${draft.lead.id}:${draft.channel}`)} center={screen === "unibox" && draft.channel === "email" && !activeCall} onClose={() => { setWidgetOrder((order) => order.filter((item) => item !== `${draft.lead.id}:${draft.channel}`)); setMessageDrafts((drafts) => drafts.filter((item) => item !== draft)); }} onSent={(result) => { setWidgetOrder((order) => order.filter((item) => item !== `${draft.lead.id}:${draft.channel}`)); setMessageDrafts((drafts) => drafts.filter((item) => item !== draft)); setNotice(draft.channel === "sms" ? "Text submitted to Twilio." : "Email sent."); if (draft.channel === "sms" && result.sid && result.statusTracking) setPendingTextSid(result.sid); void refresh(); }} />)}
      </CallWidgetDock>
      {bookingCheck && <BookingChecklist lead={bookingCheck.lead} campaign={bookingCheck.campaign} criteria={bookingCheck.criteria} onClose={() => setBookingCheck(null)} onBook={() => { const url = state.settings?.bookingUrl; if (!url) return showError("Add your Calendly or Cal.com link first: Settings → General → Booking link."); setBookingCheck(null); void openBooking(url, bookingCheck.lead.name).catch((error) => showError(error instanceof Error ? error.message : "Couldn't open the booking page.")); }} />}
      {editLead && <LeadForm lead={editLead} campaigns={campaigns} fields={state.settings?.fields} onClose={() => setEditLead(null)} onSaved={async () => { setEditLead(null); await refresh(); setNotice("Lead updated."); }} onDeleted={async () => { const name = leadLabel(editLead); setEditLead(null); if (selectedId === editLead.id) setSelectedId(null); await refresh(); setNotice(`${name} deleted.`); }} />}
      {tourAt !== null && <SetupTour steps={setupSteps(state, localSetup)} start={tourAt} onScreen={setScreen} onClose={() => setTourAt(null)} />}
    </main>
  );
}

// Gmail-style compose window, docked bottom-right with no backdrop so the call stays usable. Email gets Gmail's
// formatting bar (undo/redo, font, size, bold/italic/underline, colour, align, lists, indent); texts stay plain with a
// character count. Ctrl/Cmd+Enter sends. Formatting goes out as HTML, cleaned by the server.
const composerFonts = [["Sans Serif", "Arial, sans-serif"], ["Serif", "Georgia, serif"], ["Fixed width", "Courier New, monospace"]] as const;
const composerSizes = [["Small", "2"], ["Normal", "3"], ["Large", "5"], ["Huge", "7"]] as const;
const composerColors = ["#000000", "#5f6368", "#d93025", "#e37400", "#188038", "#1a73e8", "#8430ce", "#ffffff"];
const composerAligns = [["justifyLeft", "Align left", AlignLeft], ["justifyCenter", "Center", AlignCenter], ["justifyRight", "Align right", AlignRight]] as const;
const composerToggles = ["bold", "italic", "underline", "insertOrderedList", "insertUnorderedList"];
function LeadMessageComposer({ lead, channel, campaign, gmail, sender, center, inCall, order, onClose, onSent }: { lead: Lead; channel: "sms" | "email"; campaign: string; gmail?: State["gmail"]; sender: string; center?: boolean; inCall?: boolean; order: number; onClose: () => void; onSent: (result: { sid?: string; statusTracking?: boolean }) => void }) {
  const emailKey = Object.keys(lead.details || {}).find((key) => ["email", "emailaddress"].includes(key.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const [to, setTo] = useState(channel === "sms" ? lead.phone : emailKey ? lead.details?.[emailKey] || "" : "");
  const [subject, setSubject] = useState("");
  const [from, setFrom] = useState(gmail?.from || "");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [recipientsOpen, setRecipientsOpen] = useState(channel === "sms" || !to);
  const [text, setText] = useState("");
  const [active, setActive] = useState<string[]>([]);
  const [view, setView] = useState<"normal" | "min" | "max">(inCall ? "normal" : "max");
  // During a call the composer sits just above the in-call bar (whose height changes as it wraps), never over it.
  const [barSpace, setBarSpace] = useState(0);
  useEffect(() => {
    const measure = () => { const bar = document.querySelector(".in-call-bar"); setBarSpace(bar ? Math.max(0, window.innerHeight - bar.getBoundingClientRect().top) : 0); };
    measure();
    const bar = document.querySelector(".in-call-bar");
    const observer = new ResizeObserver(measure);
    if (bar) observer.observe(bar);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  const [toolbar, setToolbar] = useState(true);
  const [menu, setMenu] = useState<"font" | "size" | "color" | "align" | null>(null);
  const [moreFormatting, setMoreFormatting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editor = useRef<HTMLDivElement>(null);
  const email = channel === "email";
  // Light up the toolbar buttons for the formatting under the cursor, like Gmail.
  useEffect(() => {
    if (!email) return;
    const check = () => { if (editor.current?.contains(document.getSelection()?.anchorNode || null)) setActive(composerToggles.filter((command) => document.queryCommandState(command))); };
    document.addEventListener("selectionchange", check);
    return () => document.removeEventListener("selectionchange", check);
  }, [email]);
  const format = (command: string, value?: string) => { editor.current?.focus(); document.execCommand(command, false, value); setText(editor.current?.innerText || ""); setMenu(null); setMoreFormatting(false); };
  const addLink = () => {
    const url = window.prompt("Link address (https://...)", "https://");
    if (url && /^(https?:\/\/|mailto:)\S+$/i.test(url.trim())) format("createLink", url.trim());
  };
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    const body = (email ? editor.current?.innerText || "" : text).trim();
    if (!body) { setError("Write a message first."); return; }
    setBusy(true); setError("");
    try { const result = await api<{ sid?: string; statusTracking?: boolean }>("/api/lead-message", { method: "POST", body: JSON.stringify({ leadId: lead.id, channel, campaign, to, cc, bcc, from, subject, text: body, ...(email ? { html: editor.current?.innerHTML || "" } : {}) }) }); onSent(result); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not send the message."); setBusy(false); }
  };
  const sendKey = (event: ReactKeyboardEvent) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void submit(); } if (event.key === "Escape") { setMenu(null); setMoreFormatting(false); } };
  const keep = (event: ReactMouseEvent) => event.preventDefault(); // toolbar clicks keep the text selection
  const tool = (label: string, Icon: typeof Bold, onClick: () => void, on = false) => <button type="button" className={`composer__icon${on ? " is-on" : ""}`} aria-label={label} title={label} aria-pressed={on || undefined} onMouseDown={keep} onClick={onClick}><Icon size={17} /></button>;
  const dropdown = (name: NonNullable<typeof menu>, label: string, face: ReactNode) => <button type="button" className={`composer__drop${menu === name ? " is-on" : ""}`} aria-label={label} title={label} aria-expanded={menu === name} onMouseDown={keep} onClick={() => setMenu(menu === name ? null : name)}>{face}<ChevronDown size={13} aria-hidden="true" /></button>;
  const titleId = `composer-title-${lead.id}-${channel}`;
  return <form className={`composer composer--${view}${barSpace ? " is-above-call" : ""}${center && view === "max" && !barSpace ? " is-centered" : ""}`} style={{ "--call-bar-space": `${barSpace}px`, order } as CSSProperties} role="dialog" aria-labelledby={titleId} onSubmit={(event) => void submit(event)} onKeyDown={sendKey}>
    <header className="composer__bar" onClick={() => view === "min" && setView("normal")}>
      <b id={titleId}>{email ? "New Email" : "New Text"}</b>
      {campaign && <span className="campaign-tag" title="Unibox tags this conversation with the campaign">{campaign}</span>}
      <span className="composer__bar-actions">
        <button type="button" className="composer__icon" aria-label={view === "min" ? "Expand" : "Minimize"} title={view === "min" ? "Expand" : "Minimize"} onClick={(event) => { event.stopPropagation(); setView(view === "min" ? "normal" : "min"); }}><Minus size={16} /></button>
        <button type="button" className="composer__icon" aria-label={view === "max" ? "Exit full screen" : "Full screen"} title={view === "max" ? "Exit full screen" : "Full screen"} onClick={(event) => { event.stopPropagation(); setView(view === "max" ? "normal" : "max"); }}>{view === "max" ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
        <button type="button" className="composer__icon" aria-label="Close" title="Close" disabled={busy} onClick={(event) => { event.stopPropagation(); onClose(); }}><X size={17} /></button>
      </span>
    </header>
    <div className="composer__content" hidden={view === "min"}>
      {/* Like Gmail: one "Recipients" line until you click it, then From (aliases) and To with Cc / Bcc. */}
      {email && !recipientsOpen
        ? <button type="button" className="composer__line composer__recipients" onClick={() => setRecipientsOpen(true)}>{to ? <span className="composer__recipients-value">{[to, cc, bcc].filter(Boolean).join(", ")}</span> : <span className="composer__placeholder">Recipients</span>}</button>
        : <>
          {/* From: Gmail's send-as aliases to pick from. Without Gmail the picker stays visible but locked, with a note why. */}
          {email && (gmail
            ? <label className="composer__line composer__from"><span>From</span><select value={from} onChange={(event) => setFrom(event.target.value)}>{gmail.aliases.map((alias) => <option key={alias.email} value={alias.email}>{alias.email}</option>)}</select></label>
            : <label className="composer__line composer__from" title="Choosing a send-as address needs Gmail: connect it in Settings → Email"><span>From</span><select disabled value=""><option value="">{sender || "Set up a sender in Settings → Email"}</option></select><small className="composer__from-note">Aliases need Gmail · Settings → Email</small></label>)}
          <label className="composer__line"><span>To</span><input type={email ? "text" : "tel"} value={to} onChange={(event) => setTo(event.target.value)} required autoFocus placeholder={email ? "" : "+1 555 010 0000"} />
            {email && <span className="composer__ccbcc">{!showCc && <button type="button" onClick={() => setShowCc(true)}>Cc</button>}{!showBcc && <button type="button" onClick={() => setShowBcc(true)}>Bcc</button>}</span>}</label>
          {email && showCc && <label className="composer__line"><span>Cc</span><input value={cc} onChange={(event) => setCc(event.target.value)} autoFocus /></label>}
          {email && showBcc && <label className="composer__line"><span>Bcc</span><input value={bcc} onChange={(event) => setBcc(event.target.value)} autoFocus /></label>}
        </>}
      {email && <label className="composer__line"><span className="sr-only">Subject</span><input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={200} required placeholder="Subject" autoFocus={Boolean(to)} /></label>}
      {email
        ? <div ref={editor} className="composer__body composer__editor" contentEditable={!busy} role="textbox" aria-multiline="true" aria-label="Message" data-empty={!text.trim() || undefined} onInput={() => setText(editor.current?.innerText || "")} onFocus={() => { setMenu(null); setMoreFormatting(false); }} suppressContentEditableWarning />
        : <textarea className="composer__body" value={text} onChange={(event) => setText(event.target.value)} maxLength={1600} required aria-label="Message" placeholder="Write your text" autoFocus={Boolean(to)} />}
      {error && <p className="form-error composer__error" role="alert">{error}</p>}
      {email && toolbar && <div className="composer__format" role="toolbar" aria-label="Formatting">
        {tool("Undo (Ctrl+Z)", Undo2, () => format("undo"))}
        {tool("Redo (Ctrl+Y)", Redo2, () => format("redo"))}
        <i className="composer__sep" />
        {tool("Bold (Ctrl+B)", Bold, () => format("bold"), active.includes("bold"))}
        {tool("Italic (Ctrl+I)", Italic, () => format("italic"), active.includes("italic"))}
        {tool("Underline (Ctrl+U)", Underline, () => format("underline"), active.includes("underline"))}
        <span className="composer__menu-wrap composer__more-wrap">
          <button type="button" className={`composer__icon${moreFormatting ? " is-on" : ""}`} aria-label="More formatting options" title="More formatting options" aria-expanded={moreFormatting} onMouseDown={keep} onClick={() => { setMoreFormatting(!moreFormatting); setMenu(null); }}><MoreHorizontal size={17} /></button>
          {moreFormatting && <span className="composer__menu composer__menu--more" role="group" aria-label="More formatting options">
        <span className="composer__menu-wrap">{dropdown("font", "Font", <span className="composer__font-name">Sans Serif</span>)}
          {menu === "font" && <span className="composer__menu" role="menu">{composerFonts.map(([label, face]) => <button key={face} type="button" role="menuitem" style={{ fontFamily: face }} onMouseDown={keep} onClick={() => format("fontName", face)}>{label}</button>)}</span>}</span>
        <span className="composer__menu-wrap">{dropdown("size", "Size", <TextSize size={17} />)}
          {menu === "size" && <span className="composer__menu" role="menu">{composerSizes.map(([label, size]) => <button key={size} type="button" role="menuitem" className={`composer__size composer__size--${size}`} onMouseDown={keep} onClick={() => format("fontSize", size)}>{label}</button>)}</span>}</span>
        <span className="composer__menu-wrap">{dropdown("color", "Text colour", <Baseline size={17} />)}
          {menu === "color" && <span className="composer__menu composer__swatches" role="menu">{composerColors.map((color) => <button key={color} type="button" role="menuitem" aria-label={color} title={color} style={{ background: color }} onMouseDown={keep} onClick={() => format("foreColor", color)} />)}</span>}</span>
        <span className="composer__menu-wrap">{dropdown("align", "Align", <AlignLeft size={17} />)}
          {menu === "align" && <span className="composer__menu composer__menu--row" role="menu">{composerAligns.map(([command, label, Icon]) => <button key={command} type="button" role="menuitem" className="composer__icon" aria-label={label} title={label} onMouseDown={keep} onClick={() => format(command)}><Icon size={17} /></button>)}</span>}</span>
        {tool("Numbered list", ListOrdered, () => format("insertOrderedList"), active.includes("insertOrderedList"))}
        {tool("Bulleted list", ListBullets, () => format("insertUnorderedList"), active.includes("insertUnorderedList"))}
        {tool("Indent less", IndentDecrease, () => format("outdent"))}
        {tool("Indent more", IndentIncrease, () => format("indent"))}
        {tool("Remove formatting", RemoveFormatting, () => format("removeFormat"))}
          </span>}
        </span>
      </div>}
      <footer className="composer__tools">
        <button type="submit" className="composer__send" disabled={busy}>{busy ? "Sending..." : "Send"}</button>
        {email ? <>
          <button type="button" className={`composer__icon composer__aa${toolbar ? " is-on" : ""}`} aria-label="Formatting options" title="Formatting options" aria-pressed={toolbar} onClick={() => setToolbar(!toolbar)}><CaseSensitive size={20} /></button>
          {tool("Insert link", LinkIcon, addLink)}
        </> : <small className="composer__count">{text.length} / 1600{text.length > 160 ? ` · ${Math.ceil(text.length / 153)} texts` : ""}</small>}
        <button type="button" className="composer__icon composer__discard" aria-label="Discard draft" title="Discard draft" disabled={busy} onClick={onClose}><Trash2 size={17} /></button>
      </footer>
    </div>
  </form>;
}

type CalendarData = { connected: boolean; configured?: boolean; redirect?: string; calendars?: { id: string; name: string; writable: boolean; primary: boolean }[]; events?: { id: string; calendarId: string; calendarName: string; title: string; start: { date?: string; dateTime?: string }; end: { date?: string; dateTime?: string }; location: string; description: string; meetingLink: string }[] };
function CalendarPage() {
  const [month, setMonth] = useState(() => { const date = new Date(); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const [data, setData] = useState<CalendarData | null>(null);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState(""); const [start, setStart] = useState(""); const [end, setEnd] = useState(""); const [calendarId, setCalendarId] = useState(""); const [location, setLocation] = useState(""); const [description, setDescription] = useState("");
  const load = async () => {
    setError("");
    try {
      const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
      const result = await api<CalendarData>(`/api/calendar?${new URLSearchParams({ from: month.toISOString(), to: next.toISOString() })}`);
      setData(result); setCalendarId((old) => result.calendars?.some((calendar) => calendar.id === old && calendar.writable) ? old : result.calendars?.find((calendar) => calendar.primary && calendar.writable)?.id || result.calendars?.find((calendar) => calendar.writable)?.id || "");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load Google Calendar."); }
  };
  useEffect(() => { void load(); }, [month]);
  const connect = async () => { setBusy(true); setError(""); try { const result = await api<{ url: string }>("/api/calendar/start", { method: "POST" }); window.location.assign(result.url); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not connect Google Calendar."); setBusy(false); } };
  const create = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try { const startDate = new Date(start); const endDate = new Date(end); if (!Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime()) || endDate <= startDate) throw new Error("Choose a valid start and end time."); await api("/api/calendar/events", { method: "POST", body: JSON.stringify({ calendarId, title, start: startDate.toISOString(), end: endDate.toISOString(), location, description }) }); setCreating(false); setTitle(""); setStart(""); setEnd(""); setLocation(""); setDescription(""); const target = new Date(startDate.getFullYear(), startDate.getMonth(), 1); if (target.getTime() !== month.getTime()) setMonth(target); else await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the event."); } finally { setBusy(false); }
  };
  return <section className="calendar-page" aria-label="Google Calendar">
    {!data?.connected ? <div className="settings-panel calendar-connect"><CalendarDays size={24} /><h2>Connect Google Calendar</h2><p>See your meetings and create calendar entries here. Bookings made through your existing link can appear when they sync to Google Calendar.</p><p>Your calendar is connected to your own Open Dialer account. Events created here do not send invitations.</p><button type="button" className="primary-button" disabled={busy} onClick={() => void connect()}>{busy ? "Connecting…" : "Connect Google Calendar"}</button><details><summary>Google setup</summary><ol><li>In <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer">Google Cloud Console <ExternalLink size={13} /></a>, select the project used for your Open Dialer Google client and enable the Google Calendar API.</li><li>In the OAuth consent screen, add the Calendar events and calendar list permissions. If the app is in testing, add each person who needs to connect as a test user.</li><li>Add this authorized redirect URI to the web OAuth client:</li></ol><code>{data?.redirect || `${window.location.origin}/api/calendar/callback`}</code><p>A server admin can configure the Google client under Admin settings → Server. If this is a local temporary tunnel, the redirect URI may change when the tunnel restarts.</p></details></div> : <>
      <div className="settings-panel calendar-toolbar"><div><h2>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2><p>Your connected calendars · Times shown in your device time zone</p></div><div className="calendar-toolbar__actions"><button type="button" className="quiet-button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16} /></button><button type="button" className="quiet-button" onClick={() => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); }}>Today</button><button type="button" className="quiet-button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16} /></button><button type="button" className="primary-button" disabled={!calendarId} onClick={() => setCreating(true)}><Plus size={16} /> New event</button></div></div>
      <div className="settings-panel calendar-agenda">{data.events?.length ? data.events.map((event) => { const allDay = Boolean(event.start.date && !event.start.dateTime); const date = allDay ? new Date(`${event.start.date}T00:00:00`) : new Date(event.start.dateTime || ""); return <article className="calendar-event" key={`${event.calendarId}:${event.id}`}><div className="calendar-event__date"><b>{date.toLocaleDateString(undefined, { day: "numeric" })}</b><span>{date.toLocaleDateString(undefined, { weekday: "short" })}</span></div><div><h3>{event.title}</h3><p>{allDay ? "All day" : `${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}${event.end.dateTime ? ` – ${new Date(event.end.dateTime).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : ""}`} · {event.calendarName}{event.location ? ` · ${event.location}` : ""}</p>{event.meetingLink && <a href={event.meetingLink} target="_blank" rel="noreferrer">Join meeting <ExternalLink size={13} /></a>}</div></article>; }) : <div className="calendar-empty"><CalendarDays size={24} /><b>No events this month</b><span>Your events will appear here when they are added to your connected calendars.</span></div>}</div>
      <button type="button" className="text-link" onClick={() => { if (window.confirm("Disconnect Google Calendar from your Open Dialer account?")) void api("/api/calendar/connection", { method: "DELETE" }).then(() => { setData(null); return load(); }).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not disconnect.")); }}>Disconnect Google Calendar</button>
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {creating && <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !busy) setCreating(false); }}><form className="modal-card calendar-create" role="dialog" aria-modal="true" aria-labelledby="calendar-create-title" onSubmit={(event) => void create(event)}><button type="button" className="close-button" aria-label="Close" disabled={busy} onClick={() => setCreating(false)}><X size={18} /></button><h2 id="calendar-create-title">New calendar event</h2><p>This creates an event on your calendar without sending invitations.</p><label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} /></label><label>Calendar<select value={calendarId} onChange={(event) => setCalendarId(event.target.value)} required>{data?.calendars?.filter((calendar) => calendar.writable).map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}</select></label><div className="calendar-create__times"><label>Starts<input type="datetime-local" value={start} onChange={(event) => setStart(event.target.value)} required /></label><label>Ends<input type="datetime-local" value={end} onChange={(event) => setEnd(event.target.value)} required /></label></div><label>Location or meeting link<input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={300} /></label><label>Notes<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={3} /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Create event"}</button></form></div>}
  </section>;
}

function DndSettings({ value, onChange, onEnableAlerts, onClose }: { value: DndOptions; onChange: (value: DndOptions) => void; onEnableAlerts: () => Promise<void>; onClose: () => void }) {
  const change = (part: Partial<DndOptions>) => onChange({ ...value, ...part });
  const [customUntil, setCustomUntil] = useState("");
  return <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card dnd-settings" role="dialog" aria-modal="true" aria-labelledby="dnd-settings-title">
    <button type="button" className="close-button" aria-label="Close" onClick={onClose}><X size={18} /></button>
    <h2 id="dnd-settings-title">Do not disturb</h2><p>Choose which interruptions can reach you on this device. Calls and messages are still received.</p><p role="status"><b>{dndActive(value) ? "On" : "Off"}</b>{value.enabled && value.until && value.until > Date.now() ? ` until ${new Date(value.until).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : ""}</p>
    <div className="dnd-settings__section"><h3>Turn on</h3><div className="dnd-settings__durations"><button type="button" className="quiet-button" onClick={() => change({ enabled: true, until: Date.now() + 15 * 60_000, snoozeUntil: null })}>For 15 minutes</button><button type="button" className="quiet-button" onClick={() => change({ enabled: true, until: Date.now() + 60 * 60_000, snoozeUntil: null })}>For 1 hour</button><button type="button" className="quiet-button" onClick={() => change({ enabled: true, until: Date.now() + 2 * 60 * 60_000, snoozeUntil: null })}>For 2 hours</button><button type="button" className="quiet-button" onClick={() => change({ enabled: true, until: null, snoozeUntil: null })}>Until turned off</button><button type="button" className="quiet-button" onClick={() => change({ enabled: false, until: null, snoozeUntil: dndScheduleEnd(value) })}>Turn off</button></div><div className="dnd-settings__times"><label>Until a specific time<input type="datetime-local" value={customUntil} onChange={(event) => setCustomUntil(event.target.value)} /></label><button type="button" className="quiet-button" disabled={!customUntil || !Number.isFinite(Date.parse(customUntil)) || Date.parse(customUntil) <= Date.now()} onClick={() => change({ enabled: true, until: Date.parse(customUntil), snoozeUntil: null })}>Turn on until then</button></div></div>
    <div className="dnd-settings__section"><h3>Allow interruptions</h3><div className="dnd-settings__checks">{([ ["calls", "Incoming calls"], ["sms", "Texts"], ["email", "Email"], ["voicemail", "Voicemails"], ["reminders", "Task reminders"], ["allowStarred", "Starred leads"], ["repeatCallers", "Repeat callers within 15 minutes"], ["showPopups", "Show silent message and task notifications"] ] as const).map(([key, label]) => <label key={key}><input type="checkbox" checked={value[key]} onChange={(event) => change({ [key]: event.target.checked })} />{label}</label>)}</div><label>Allow specific numbers or email addresses<textarea value={value.allowNumbers} onChange={(event) => change({ allowNumbers: event.target.value })} placeholder="One number or email address per line" rows={2} /></label><small>Matching contacts can interrupt Do Not Disturb.</small></div>
    <div className="dnd-settings__section"><h3>Schedule</h3><label><input type="checkbox" checked={value.schedule} onChange={(event) => change({ schedule: event.target.checked })} /> Turn on automatically</label>{value.schedule && <><div className="dnd-settings__times"><label>From<input type="time" value={value.start} onChange={(event) => change({ start: event.target.value })} /></label><label>Until<input type="time" value={value.end} onChange={(event) => change({ end: event.target.value })} /></label></div><div className="dnd-settings__days" role="group" aria-label="Schedule days">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => <button type="button" key={day} className="quiet-button" aria-pressed={value.days.includes(i)} onClick={() => change({ days: value.days.includes(i) ? value.days.filter((n) => n !== i) : [...value.days, i] })}>{day}</button>)}</div></>}</div>
    <p className="dnd-settings__note">Schedules and task reminders apply while this browser is open. Incoming call exceptions work while this browser is listening for calls.</p><button type="button" className="quiet-button" onClick={() => void onEnableAlerts()}><Bell size={15} /> Enable browser alerts & sound</button>
  </section></div>;
}

function Unibox({ messages, markers, leads, onRefresh, onCompose, onOpenLead, onSetup }: { messages: NonNullable<State["messages"]>; markers: NonNullable<State["unibox"]>; leads: Lead[]; onRefresh: () => Promise<unknown>; onCompose: (lead: Lead, channel: "sms" | "email") => void; onOpenLead: (id: string) => void; onSetup: () => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState("");
  const [newText, setNewText] = useState(false);
  const [channel, setChannel] = useState<"sms" | "email">("sms");
  const [filter, setFilter] = useState<"all" | "sms" | "email">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "unread" | "read" | "starred">("all");
  const [starUpdates, setStarUpdates] = useState<Record<string, boolean>>({});
  const [starError, setStarError] = useState("");
  const [visibleThreads, setVisibleThreads] = useState(20);
  useEffect(() => { setVisibleThreads(20); }, [filter]);
  const [recipientId, setRecipientId] = useState("");
  const [recipientSearch, setRecipientSearch] = useState("");
  const messageList = useRef<HTMLDivElement>(null);
  const threads = new Map<string, typeof messages>();
  for (const message of messages) {
    const key = message.channel === "email" ? `email:${message.threadId || message.sid}` : message.from?.replace(/\D/g, "") || `unknown:${message.sid}`;
    threads.set(key, [...(threads.get(key) || []), message]);
  }
  const conversations = [...threads.entries()].map(([key, items]) => {
    const ordered = [...items].sort((a, b) => a.at.localeCompare(b.at));
    const latest = ordered[ordered.length - 1];
    const lead = leads.find((item) => ordered.some((message) => message.leadId === item.id));
    const linkedLeadId = lead?.id || ordered.find((message) => message.leadId)?.leadId;
    const starKey = linkedLeadId ? `lead:${linkedLeadId}` : latest.channel === "email" ? `email:${latest.threadId || latest.sid}` : latest.from?.replace(/\D/g, "") ? `phone:${latest.from.replace(/\D/g, "")}` : `unknown:${latest.sid}`;
    return { key, starKey, items: ordered, latest, lead, name: lead ? leadLabel(lead) : latest.from || "Unknown sender" };
  }).sort((a, b) => b.latest.at.localeCompare(a.latest.at));
  const isUnread = (thread: { items: typeof messages }) => thread.items.some((message) => message.direction !== "outgoing" && !markers.read.includes(message.sid));
  const isStarred = (key: string) => starUpdates[key] ?? markers.starred.includes(key);
  const shown = conversations.filter((thread) => (filter === "all" || (filter === "email" ? thread.latest.channel === "email" : thread.latest.channel !== "email")) && (statusFilter === "all" || (statusFilter === "starred" ? isStarred(thread.starKey) : statusFilter === "unread" ? isUnread(thread) : !isUnread(thread))));
  const active = conversations.find((thread) => thread.key === selected) || shown[0];
  const mark = async (ids: string[], marker: "read" | "starred", value: boolean) => {
    if (!ids.length) return;
    try { await api("/api/unibox/markers", { method: "PATCH", body: JSON.stringify({ ids, marker, value }) }); await onRefresh(); }
    catch (error) { setReplyError(error instanceof Error ? error.message : "Could not update the inbox."); }
  };
  const toggleStar = async (key: string) => {
    if (key in starUpdates) return;
    const next = !isStarred(key);
    setStarUpdates((current) => ({ ...current, [key]: next })); setStarError("");
    try { await api("/api/unibox/markers", { method: "PATCH", body: JSON.stringify({ ids: [key], marker: "starred", value: next }) }); await onRefresh(); }
    catch (error) { setStarError(error instanceof Error ? error.message : "Could not update the star."); }
    finally { setStarUpdates((current) => { const copy = { ...current }; delete copy[key]; return copy; }); }
  };
  useEffect(() => {
    if (active) void mark(active.items.filter((message) => message.direction !== "outgoing" && !markers.read.includes(message.sid)).map((message) => message.sid), "read", true);
  }, []);
  useEffect(() => { if (messageList.current) messageList.current.scrollTop = messageList.current.scrollHeight; }, [active?.key, active?.latest.sid]);
  const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
  const reply = async (event: FormEvent) => {
    event.preventDefault();
    if (!active || replying || !drafts[active.key]?.trim()) return;
    const key = active.key;
    setReplying(true); setReplyError("");
    try {
      await api("/api/unibox/reply", { method: "POST", body: JSON.stringify({ messageSid: active.latest.sid, text: drafts[key] }) });
      setDrafts((current) => ({ ...current, [key]: "" }));
      try { await onRefresh(); } catch { setReplyError("The message was accepted, but the inbox could not refresh. Reload to see it."); }
    } catch (cause) { setReplyError(cause instanceof Error ? cause.message : "Could not send the message."); }
    finally { setReplying(false); }
  };
  return <section className={`unibox${selected && active?.key === selected ? " unibox--reading" : ""}`} aria-label="Unibox">
    <div className="unibox__layout">
      <aside className="unibox__sidebar" aria-label="Conversations">
        <div className="unibox__sidebar-heading"><div><h2>Inbox</h2><span>{shown.length} {shown.length === 1 ? "conversation" : "conversations"}</span></div><div className="unibox__heading-actions"><button type="button" className="quiet-button" onClick={() => setNewText((open) => !open)} aria-expanded={newText}><Plus size={15} /> New message</button></div></div>
        <div className="unibox__filters"><div className="unibox__status-filters" role="group" aria-label="Filter by message status">{([ ["all", "All"], ["unread", "Unread"], ["read", "Read"], ["starred", "Starred"] ] as const).map(([value, label]) => <button key={value} type="button" className={statusFilter === value ? "is-active" : ""} aria-pressed={statusFilter === value} disabled={replying} onClick={() => { setStatusFilter(value); setSelected(null); setVisibleThreads(20); }}>{label}</button>)}</div><div className="unibox__channel-filters"><span>Channel</span><div className="segmented" role="group" aria-label="Filter by channel">{([ ["all", "All"], ["sms", "Texts"], ["email", "Email"] ] as const).map(([value, label]) => <button key={value} type="button" className={filter === value ? "is-active" : ""} aria-pressed={filter === value} disabled={replying} onClick={() => { setFilter(value); setSelected(null); setReplyError(""); }}>{label}</button>)}</div></div></div>
        {newText && <div className="unibox__new-text"><label htmlFor="unibox-channel">Message type</label><select id="unibox-channel" value={channel} onChange={(event) => { setChannel(event.target.value as "sms" | "email"); setRecipientId(""); }}><option value="sms">Text message</option><option value="email">Email</option></select><label htmlFor="unibox-recipient-search">Find a lead</label><input id="unibox-recipient-search" type="search" value={recipientSearch} onChange={(event) => { setRecipientSearch(event.target.value); setRecipientId(""); }} placeholder="Search name, company, number or email" /><label htmlFor="unibox-recipient">Choose a lead</label><select id="unibox-recipient" value={recipientId} onChange={(event) => setRecipientId(event.target.value)}><option value="">Select a lead…</option>{leads.filter((lead) => (channel === "email" || lead.phone) && `${leadLabel(lead)} ${lead.company} ${lead.phone} ${Object.values(lead.details || {}).join(" ")}`.toLowerCase().includes(recipientSearch.trim().toLowerCase())).map((lead) => <option key={lead.id} value={lead.id}>{leadLabel(lead)}{channel === "sms" && lead.phone ? ` · ${lead.phone}` : ` · ${lead.company}`}</option>)}</select><button type="button" className="quiet-button" disabled={!recipientId} onClick={() => { const lead = leads.find((item) => item.id === recipientId); if (lead) { setNewText(false); setFilter(channel); setSelected(channel === "sms" ? normalizePhone(lead.phone).phone.replace(/\D/g, "") : null); onCompose(lead, channel); } }}>Write {channel === "sms" ? "text" : "email"}</button></div>}
        {starError && <p className="form-error unibox__star-error" role="alert">{starError}</p>}
        {!shown.length ? <div className="unibox__empty-list"><b>{statusFilter === "starred" ? "No starred conversations" : statusFilter === "unread" ? "You're all caught up" : statusFilter === "read" ? "No read conversations" : filter === "all" ? "No messages yet" : filter === "sms" ? "No texts yet" : "No emails yet"}</b><p>{statusFilter === "starred" ? "Star a person in the list to find them here." : statusFilter !== "all" ? "Try another filter to see more conversations." : filter === "email" ? "Emails sent through Gmail and their replies appear here." : "Incoming texts and voicemails will appear here."}</p>{statusFilter === "all" && filter !== "email" && <button type="button" className="text-link" onClick={onSetup}>Check incoming settings</button>}</div> : <div className="unibox__threads">{shown.slice(0, visibleThreads).map((thread) => <div key={thread.key} className={`unibox__thread${active?.key === thread.key ? " is-active" : ""}`}><button type="button" className="unibox__thread-open" aria-current={active?.key === thread.key ? "true" : undefined} aria-label={`${thread.name}, ${messageChannel(thread.latest)}, ${new Date(thread.latest.at).toLocaleDateString()}`} disabled={replying} onClick={() => { setSelected(thread.key); setReplyError(""); void mark(thread.items.filter((message) => message.direction !== "outgoing" && !markers.read.includes(message.sid)).map((message) => message.sid), "read", true); }}>
          <span className={`unibox__avatar${thread.lead ? " unibox__avatar--face" : ""}`} aria-hidden="true">{thread.lead ? <LeadFace id={thread.lead.id} /> : initials(thread.name)}</span><span className="unibox__thread-content"><span className="unibox__thread-top"><span className="unibox__thread-name"><b title={thread.name}>{thread.name}</b><span className={`unibox__channel-icon unibox__channel-icon--${messageChannel(thread.latest).toLowerCase()}`}><ChannelIcon name={messageChannel(thread.latest)} /><span className="unibox__channel-tooltip" aria-hidden="true">{messageChannel(thread.latest)}</span></span></span><time dateTime={thread.latest.at}>{new Date(thread.latest.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time></span>
          <span className="unibox__preview">{isUnread(thread) && <b>Unread · </b>}{thread.latest.direction === "outgoing" ? "You: " : ""}{thread.latest.body || (thread.latest.mediaCount ? "Attachment" : "No text content")}</span></span>
        </button><button type="button" className="unibox__star" aria-label={`${isStarred(thread.starKey) ? "Remove star from" : "Star"} ${thread.name}`} aria-pressed={isStarred(thread.starKey)} title={isStarred(thread.starKey) ? "Remove star" : "Star conversation"} disabled={thread.starKey in starUpdates} onClick={() => void toggleStar(thread.starKey)}><Star size={16} fill={isStarred(thread.starKey) ? "currentColor" : "none"} /></button></div>)}<MoreRows remaining={Math.max(0, shown.length - visibleThreads)} onMore={() => setVisibleThreads((count) => count + 20)} /></div>}
      </aside>
      <div className="unibox__conversation" aria-label="Selected conversation">
        {active ? <><header className="unibox__conversation-header"><button type="button" className="text-link unibox__back" onClick={() => setSelected(null)}>← All conversations</button><span className={`unibox__avatar${active.lead ? " unibox__avatar--face" : ""}`} aria-hidden="true">{active.lead ? <LeadFace id={active.lead.id} /> : initials(active.name)}</span><div><h2>{active.name}{uniboxTags(active).map((tag) => <span key={tag.label} className={`campaign-tag${tag.status ? " campaign-tag--status" : ""}`}>{tag.label}</span>)}</h2><p>{active.latest.channel === "email" ? `Email · ${active.latest.from} · ${active.latest.subject || "No subject"}` : `Text and voicemail${active.latest.from ? ` · ${formatPhone(active.latest.from)}` : ""}`}</p></div><button type="button" className="quiet-button" onClick={() => void mark(active.items.filter((message) => message.direction !== "outgoing").map((message) => message.sid), "read", false)}>Mark unread</button>{active.lead && <button type="button" className="quiet-button" onClick={() => onOpenLead(active.lead!.id)}>View lead</button>}</header>
          <div className="unibox__messages" ref={messageList}>{active.items.map((message, index) => {
            const day = new Date(message.at).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
            const previous = index ? new Date(active.items[index - 1].at).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) : "";
            const smsStatus = message.direction === "outgoing" && message.channel !== "email" ? message.status : undefined;
            const failed = smsStatus === "failed" || smsStatus === "undelivered";
            const statusLabel = failed ? `Not delivered${message.statusError ? ` (Twilio ${message.statusError})` : ""}` : smsStatus === "delivered" ? "Delivered" : smsStatus === "sent" ? "Sent" : smsStatus ? (message.statusTracking ? "Submitted to Twilio" : "Submitted to Twilio; delivery updates unavailable") : "";
            return <Fragment key={message.sid}>{day !== previous && <div className="unibox__day"><span>{day}</span></div>}<article className={`unibox__message${message.direction === "outgoing" ? " is-outgoing" : ""}`}><div className="unibox__bubble">{message.recordingSid ? <div className="unibox__voicemail"><b>Voicemail{message.seconds ? ` · ${Math.floor(message.seconds / 60)}:${String(message.seconds % 60).padStart(2, "0")}` : ""}</b><audio controls preload="none" aria-label="Play voicemail" src={`/api/unibox/voicemail/${message.recordingSid}`} /></div> : <p>{message.body || "No text content"}</p>}{message.mediaCount > 0 && <small>{message.mediaCount} attachment{message.mediaCount === 1 ? "" : "s"} not available in Open Dialer yet.</small>}</div><div className="unibox__message-meta"><span>{message.direction === "outgoing" ? "You" : active.name}</span><time dateTime={message.at}>{new Date(message.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</time>{statusLabel && <span className={`unibox__delivery${failed ? " is-failed" : ""}`} role="img" aria-label={statusLabel} title={statusLabel}>{failed ? <CircleAlert size={14} /> : smsStatus === "delivered" ? <CheckCheck size={15} /> : smsStatus === "sent" ? <Check size={15} /> : <Clock size={14} />}</span>}</div></article></Fragment>;
          })}</div>
          <form className="unibox__reply" onSubmit={(event) => void reply(event)}><label className="sr-only" htmlFor="unibox-reply">Reply to {active.name}</label><div className="unibox__composer"><textarea id="unibox-reply" rows={2} maxLength={1600} disabled={replying} value={drafts[active.key] || ""} onChange={(event) => setDrafts((current) => ({ ...current, [active.key]: event.target.value }))} placeholder={`Message ${active.name}…`} /><div className="unibox__composer-footer"><span>{active.latest.channel === "email" ? "Email" : "SMS"} · {drafts[active.key]?.length || 0}/1600</span><button className="primary-button" type="submit" disabled={replying || !drafts[active.key]?.trim()}><Send size={15} /> {replying ? "Sending…" : active.latest.channel === "email" ? "Send email" : "Send text"}</button></div></div>{replyError && <p className="form-error" role="alert">{replyError}</p>}</form>
        </> : <div className="unibox__empty-conversation"><b>Your conversations will appear here</b><p>Select a conversation to read and reply.</p></div>}
      </div>
    </div>
  </section>;
}

function IncomingSetup({ localSetup }: { localSetup: boolean }) {
  const [setup, setSetup] = useState<{ number: string; voiceUrl: string; smsUrl: string; automatic: boolean; routingError: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api<{ number: string; voiceUrl: string; smsUrl: string; automatic: boolean; routingError: string }>("/api/twilio/incoming-setup").then(setSetup).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load the setup."));
  const connect = async () => {
    setBusy(true); setError("");
    try { await api("/api/twilio/incoming-setup", { method: "POST" }); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not connect the number."); }
    finally { setBusy(false); }
  };
  return <details className="incoming-setup" onToggle={(event) => { if (!event.currentTarget.open) return; setError(""); void load(); }}>
    <summary>Set up incoming calls and texts</summary>
    <div>
      <p>Connect your Twilio number to receive calls and texts here. Open Dialer will update its addresses automatically when your public address changes.</p>
      <p><b>Before connecting:</b> this replaces the number's existing call and message webhook routing. Check any existing Twilio Function, forwarding or other app first. A Twilio Messaging Service may use its own incoming message routing.</p>
      {setup && <><p>{setup.routingError ? setup.routingError : setup.automatic ? "Automatic routing is enabled." : "Automatic routing is not connected yet."}</p><button type="button" className="quiet-button" disabled={busy} onClick={() => void connect()}>{busy ? "Connecting…" : setup.automatic ? "Reconnect number" : "Connect calls and texts"}</button></>}
      {error ? <p className="form-error" role="alert">{error} If the app was updated while running, restart Open Dialer and refresh this page, then try again.</p> : setup ? <div className="incoming-setup__addresses"><label>Voice webhook for {setup.number}<input readOnly value={setup.voiceUrl} onFocus={(event) => event.currentTarget.select()} /></label><label>Incoming message webhook for {setup.number}<input readOnly value={setup.smsUrl} onFocus={(event) => event.currentTarget.select()} /></label></div> : <p>Loading your webhook addresses…</p>}
      <h3>Check your setup</h3>
      <ol>
        {localSetup ? <li>Keep Open Dialer and its startup window running. Start it with <b>Start Open Dialer.bat</b> so Twilio can reach it through the tunnel.</li> : <li>Keep your Open Dialer server and its public HTTPS address available so Twilio can reach it.</li>}
        <li>Choose <b>Connect calls and texts</b> above. If your number uses a Messaging Service, check its inbound routing in <a href="https://console.twilio.com/" target="_blank" rel="noreferrer">Twilio <ExternalLink size={13} aria-hidden="true" /></a> too.</li>
        <li>Return to <b>Calls</b> and check that it says <b>Listening in this browser</b>. If not, choose <b>Listen for calls</b>. Keep the browser open and call your Twilio number from another phone to test it.</li>
      </ol>
      {localSetup ? <p>After a restart, Open Dialer updates the temporary tunnel address automatically. Calls and texts cannot reach it while your computer or tunnel is offline.</p> : <p>Calls and texts cannot reach Open Dialer while the server or its public connection is offline.</p>}
    </div>
  </details>;
}

function CallHistory({
  calls,
  leads,
  onStartDialing,
  onOpenDialer,
  onUpgrade,
  initialView,
  onOpenLead,
  isOwner,
  listening,
  incomingActive,
  onListen,
  onStopListening,
  incomingEnabled,
  onIncomingSettings,
}: {
  calls: CallRecord[];
  leads: Lead[];
  onStartDialing: () => void;
  onOpenDialer: () => void;
  onUpgrade: () => void;
  initialView: "conversations" | "attempts" | "callbacks" | "incoming" | "missed";
  onOpenLead: (id: string) => void;
  isOwner: boolean;
  listening: "off" | "connecting" | "ready" | "error";
  incomingActive: boolean;
  onListen: () => void;
  onStopListening: () => void;
  incomingEnabled: boolean;
  onIncomingSettings: () => void;
}) {
  const [view, setView] = useState<"conversations" | "attempts" | "callbacks" | "incoming" | "missed">(initialView);
  const [query, setQuery] = useState("");
  const [range, setRange] = useState("Last 30 days");
  const [outcome, setOutcome] = useState("All outcomes");
  const [visibleCount, setVisibleCount] = useState(20);
  useEffect(() => setVisibleCount(20), [view, query, range, outcome, calls.length, calls[0]?.id]);
  const isCallbacks = view === "callbacks";
  const cutoff = range === "All time" ? 0 : Date.now() - ({ "Last 7 days": 7, "Last 30 days": 30, "Last 90 days": 90 }[range] || 30) * 86_400_000;
  const leadsById = new Map(leads.map((lead) => [lead.id, lead]));
  const entries = calls
    .map((call) => ({ ...call, lead: leadsById.get(call.leadId) }))
    .filter((call) => (call.lead || call.direction === "incoming") && new Date(call.at).getTime() >= cutoff)
    .filter((call) => view === "incoming" ? call.direction === "incoming" : view === "missed" ? call.direction === "incoming" && call.outcome === "Missed" : call.direction !== "incoming" && (view === "callbacks" ? call.outcome === "Callback" : view === "conversations" ? ["Interested", "Meeting booked", "Callback", "Maybe later", "Not interested"].includes(call.outcome) || Boolean(call.transcript?.length) : true))
    .filter((call) => outcome === "All outcomes" || call.outcome === outcome)
    .filter((call) => [call.lead?.name, call.lead?.company, call.lead?.phone, call.callerNumber, call.outcome, call.note].join(" ").toLowerCase().includes(query.toLowerCase()));
  const exportCalls = () => {
    const lines = [["Date", "Direction", "Lead", "Company", "Phone", "Outcome", "Note"], ...entries.map((call) => [new Date(call.at).toLocaleString(), call.direction === "incoming" ? "Incoming" : "Outgoing", call.lead ? leadLabel(call.lead) : "", call.lead?.company || "", call.callerNumber || (call.lead ? formatPhone(call.lead.phone, call.lead.extension) : ""), call.outcome, call.note])];
    const csv = lines.map((row) => row.map((item) => `"${String(item).replaceAll('"', '""')}"`).join(",")).join("\n");
    const href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = "open-dialer-calls.csv";
    anchor.click();
    URL.revokeObjectURL(href);
  };
  const count = entries.length;
  const subtitle = view === "conversations" ? `${count} recorded ${count === 1 ? "connect" : "connects"}` : view === "attempts" ? `${count} recorded call ${count === 1 ? "attempt" : "attempts"}` : view === "incoming" ? `${count} incoming ${count === 1 ? "call" : "calls"}` : view === "missed" ? `${count} missed ${count === 1 ? "call" : "calls"}` : `${count} ${count === 1 ? "callback" : "callbacks"}`;

  return (
    <section className="calls-page" aria-label="Calls">
      <header className="topbar calls-page__topbar">
        <h1>Calls</h1>
        <div className="top-actions calls-page__actions">
          <button className="quiet-button" onClick={onOpenDialer}>
            <Phone size={15} /> Call a number
          </button>
          <button className="primary-button" onClick={exportCalls} disabled={!entries.length}>
            <FileDown size={15} /> Export
          </button>
        </div>
      </header>

      {isOwner && <section className="incoming-status" aria-label="Incoming calling"><span className="incoming-status__icon" aria-hidden="true"><PhoneCall size={18} /></span><div><b>Incoming calls</b><span><i className={`incoming-status__dot${incomingEnabled && listening === "ready" ? " is-ready" : ""}`} aria-hidden="true" />{!incomingEnabled ? "Incoming calls are off" : listening === "ready" ? "Listening in this browser" : listening === "connecting" ? "Connecting…" : listening === "error" ? "Not listening — try again" : "Not listening in this browser"}</span></div>{!incomingEnabled ? <button type="button" className="quiet-button" onClick={onIncomingSettings}>Open settings</button> : listening === "ready" ? <button type="button" className="quiet-button" disabled={incomingActive} onClick={onStopListening}>Stop listening</button> : <button type="button" className="quiet-button" disabled={listening === "connecting" || incomingActive} onClick={onListen}>Listen for calls</button>}</section>}

      <section className="calls-history" aria-label="Call history">
      <header className="calls-history__heading"><div><h2>Call history</h2><p>{calls.length} {calls.length === 1 ? "call" : "calls"} recorded · {subtitle}</p></div><button type="button" className="text-link" onClick={onUpgrade}>Calling settings <ArrowRight size={14} /></button></header>
      <div className="calls-tabs" role="group" aria-label="Call history view">
        <button
          className={view === "conversations" ? "is-active" : ""}
          aria-pressed={view === "conversations"}
          onClick={() => setView("conversations")}
        >
          Connects
        </button>
        <button
          className={view === "attempts" ? "is-active" : ""}
          aria-pressed={view === "attempts"}
          onClick={() => setView("attempts")}
        >
          All attempts
        </button>
        <button
          className={view === "callbacks" ? "is-active" : ""}
          aria-pressed={view === "callbacks"}
          onClick={() => setView("callbacks")}
        >
          Callbacks
        </button>
        <button className={view === "incoming" ? "is-active" : ""} aria-pressed={view === "incoming"} onClick={() => { setView("incoming"); setOutcome("All outcomes"); }}>Incoming</button>
        <button className={view === "missed" ? "is-active" : ""} aria-pressed={view === "missed"} onClick={() => { setView("missed"); setOutcome("All outcomes"); }}>Missed</button>
      </div>

      {!isCallbacks && (
        <div className="calls-filters">
          <label className="calls-search">
            <Search size={17} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              aria-label="Search calls"
            />
          </label>
          <label className="calls-select">
            <select value={range} onChange={(event) => setRange(event.target.value)} aria-label="Date range">
              <option>Last 7 days</option>
              <option>Last 30 days</option>
              <option>Last 90 days</option>
              <option>All time</option>
            </select>
          </label>
          {view !== "incoming" && view !== "missed" && <label className="calls-select">
            <select value={outcome} onChange={(event) => setOutcome(event.target.value)} aria-label="Call outcome">
              <option>All outcomes</option>
              <option>Interested</option>
              <option>Callback</option>
              <option>No answer</option>
              <option>Do not call</option>
              <option>Didn't connect</option>
              <option>Call ended</option>
            </select>
          </label>}
        </div>
      )}

      {!entries.length ? <div className="calls-empty"><p>{view === "incoming" ? "No incoming calls in this view." : view === "missed" ? "No missed calls in this view." : !calls.length ? "Your call history starts here." : isCallbacks ? "No callbacks match this view." : "No calls match this view."}</p><span>{view === "incoming" || view === "missed" ? "Incoming calls appear after the Twilio number is configured." : !calls.length ? <>Make or log a call to see its result here. <button type="button" onClick={onStartDialing}>Open leads →</button></> : <>Try another view or date range. <button type="button" onClick={() => { setQuery(""); setOutcome("All outcomes"); setRange("All time"); setView("attempts"); }}>Show all attempts →</button></>}</span></div> : <div className="call-history-list">{entries.slice(0, visibleCount).map((call) => <article key={call.id}><div className="call-history-list__person"><span className="call-history-list__icon" aria-hidden="true"><Phone size={16} /></span><div>{call.lead ? <button type="button" className="text-link" onClick={() => onOpenLead(call.lead!.id)}><b>{leadLabel(call.lead)}</b></button> : <b>Unknown caller</b>}<small>{call.direction === "incoming" ? `Incoming · ${call.callerNumber || "Unknown number"}` : `${call.lead?.company} · ${call.lead ? formatPhone(call.lead.phone, call.lead.extension) : ""}`}</small></div></div><Status tone={call.outcome === "Missed" || call.outcome === "Do not call" || call.outcome === "Didn't connect" ? "alert" : call.outcome === "Incoming" || call.outcome === "In progress" || call.outcome === "Call ended" ? "quiet" : "good"}>{call.outcome}</Status><div className="call-history-list__details"><small>{dueLabel(call.at).text}{call.seconds ? ` · ${clockOf(call.seconds)}` : ""}</small>{call.note && <p>{call.note}</p>}{call.transcript?.length ? <details className="call-transcript"><summary>Transcript · {call.transcript.length} line{call.transcript.length === 1 ? "" : "s"}</summary>{call.transcript.map((line, index) => <p key={index} className={`is-${line.who}`}><b>{line.who === "you" ? "You" : "Them"}</b> {line.text}</p>)}</details> : null}</div></article>)}</div>}
      <MoreRows remaining={entries.length - Math.min(entries.length, visibleCount)} onMore={() => setVisibleCount((count) => count + 20)} />
      </section>
    </section>
  );
}

// Sorts imported columns into call-card sections by label and content, so any CSV gets a sensible layout.
function groupDetails(details: Lead["details"]) {
  const groups = { quick: [] as [string, string][], say: [] as [string, string][], research: [] as [string, string][], sources: [] as [string, string][] };
  for (const entry of Object.entries(details || {})) {
    const [label, value] = entry;
    // Talking points: what gets said on the call, e.g. "Current fact to use" is the opening line's hook.
    if (/opener|script|pitch|talk|question|objection|fact/i.test(label)) groups.say.push(entry);
    else if (/^https?:\/\//i.test(value) || /source|url|website|link|recorded|observed|evidence|touch|\bids?\b/i.test(label)) groups.sources.push(entry);
    else if (value.length <= 32) groups.quick.push(entry);
    else groups.research.push(entry);
  }
  return groups;
}

function DetailValue({ value }: { value: string }) {
  if (/^https?:\/\/\S+$/i.test(value)) {
    let label = value;
    try {
      const url = new URL(value);
      label = url.hostname.replace(/^www\./, "") + (url.pathname.length > 1 ? url.pathname : "");
    } catch {}
    return <a href={value} target="_blank" rel="noreferrer">{label} <ExternalLink size={12} aria-hidden="true" /></a>;
  }
  const items = value.split(/;\s*/).filter(Boolean);
  if (items.length > 3) return <details className="detail-list"><summary>{items.slice(0, 2).join("; ")} +{items.length - 2} more</summary>{items.slice(2).join("; ")}</details>;
  return <>{value}</>;
}

// One primary time zone per US state; good enough for a calling-hours check when a lead has no time zone.
const stateZones: [string, string, string][] = [
  ["AL", "Alabama", "America/Chicago"], ["AK", "Alaska", "America/Anchorage"], ["AZ", "Arizona", "America/Phoenix"], ["AR", "Arkansas", "America/Chicago"],
  ["CA", "California", "America/Los_Angeles"], ["CO", "Colorado", "America/Denver"], ["CT", "Connecticut", "America/New_York"], ["DE", "Delaware", "America/New_York"],
  ["DC", "District of Columbia", "America/New_York"], ["FL", "Florida", "America/New_York"], ["GA", "Georgia", "America/New_York"], ["HI", "Hawaii", "Pacific/Honolulu"],
  ["ID", "Idaho", "America/Boise"], ["IL", "Illinois", "America/Chicago"], ["IN", "Indiana", "America/Indiana/Indianapolis"], ["IA", "Iowa", "America/Chicago"],
  ["KS", "Kansas", "America/Chicago"], ["KY", "Kentucky", "America/New_York"], ["LA", "Louisiana", "America/Chicago"], ["ME", "Maine", "America/New_York"],
  ["MD", "Maryland", "America/New_York"], ["MA", "Massachusetts", "America/New_York"], ["MI", "Michigan", "America/Detroit"], ["MN", "Minnesota", "America/Chicago"],
  ["MS", "Mississippi", "America/Chicago"], ["MO", "Missouri", "America/Chicago"], ["MT", "Montana", "America/Denver"], ["NE", "Nebraska", "America/Chicago"],
  ["NV", "Nevada", "America/Los_Angeles"], ["NH", "New Hampshire", "America/New_York"], ["NJ", "New Jersey", "America/New_York"], ["NM", "New Mexico", "America/Denver"],
  ["NY", "New York", "America/New_York"], ["NC", "North Carolina", "America/New_York"], ["ND", "North Dakota", "America/Chicago"], ["OH", "Ohio", "America/New_York"],
  ["OK", "Oklahoma", "America/Chicago"], ["OR", "Oregon", "America/Los_Angeles"], ["PA", "Pennsylvania", "America/New_York"], ["RI", "Rhode Island", "America/New_York"],
  ["SC", "South Carolina", "America/New_York"], ["SD", "South Dakota", "America/Chicago"], ["TN", "Tennessee", "America/Chicago"], ["TX", "Texas", "America/Chicago"],
  ["UT", "Utah", "America/Denver"], ["VT", "Vermont", "America/New_York"], ["VA", "Virginia", "America/New_York"], ["WA", "Washington", "America/Los_Angeles"],
  ["WV", "West Virginia", "America/New_York"], ["WI", "Wisconsin", "America/Chicago"], ["WY", "Wyoming", "America/Denver"],
];

// A real time zone name like "America/New_York", as opposed to a state typed into the time zone field.
function isTimeZone(value: string | undefined) {
  if (!value || value === "Unknown") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// A lead's US state, as a code or a name: from its "State" detail (what the import's State / province column saves),
// or from the time zone field when a state was put there (older imports mapped the state column to Time zone).
function leadState(lead: Lead) {
  const detail = Object.entries(lead.details || {}).find(([key]) => /^(state|st|state\/province|province)$/i.test(key.trim()))?.[1];
  const find = (value: string | undefined) => {
    const text = value?.trim().toLowerCase();
    return (text && stateZones.find(([code, name]) => code.toLowerCase() === text || name.toLowerCase() === text)) || null;
  };
  return find(detail) || find(lead.timezone);
}

function leadStateCode(lead: Lead) {
  return leadState(lead)?.[0] || null;
}
function matchesCallingRegion(lead: Lead, region: CallingRegion) {
  return region.kind === "state" ? leadStateCode(lead) === region.value : leadZone(lead)?.zone === region.value;
}

// Tile grid of the US: one square per state, [code, column, row].
const stateTiles: [string, number, number][] = [
  ["AK", 0, 0], ["ME", 10, 0],
  ["WI", 5, 1], ["VT", 9, 1], ["NH", 10, 1],
  ["WA", 0, 2], ["ID", 1, 2], ["MT", 2, 2], ["ND", 3, 2], ["MN", 4, 2], ["IL", 5, 2], ["MI", 6, 2], ["NY", 8, 2], ["MA", 9, 2],
  ["OR", 0, 3], ["NV", 1, 3], ["WY", 2, 3], ["SD", 3, 3], ["IA", 4, 3], ["IN", 5, 3], ["OH", 6, 3], ["PA", 7, 3], ["NJ", 8, 3], ["CT", 9, 3], ["RI", 10, 3],
  ["CA", 0, 4], ["UT", 1, 4], ["CO", 2, 4], ["NE", 3, 4], ["MO", 4, 4], ["KY", 5, 4], ["WV", 6, 4], ["VA", 7, 4], ["MD", 8, 4], ["DE", 9, 4],
  ["AZ", 1, 5], ["NM", 2, 5], ["KS", 3, 5], ["AR", 4, 5], ["TN", 5, 5], ["NC", 6, 5], ["SC", 7, 5], ["DC", 8, 5],
  ["OK", 3, 6], ["LA", 4, 6], ["MS", 5, 6], ["AL", 6, 6], ["GA", 7, 6],
  ["HI", 0, 7], ["TX", 3, 7], ["FL", 8, 7],
];

function StateTileMap({ leads, current, zone, region, onPick, disabled, now }: { leads: Lead[]; current: string | null; zone: string | null; region: CallingRegion | null; onPick: (code: string) => void; disabled: boolean; now: Date }) {
  const counts = new Map<string, number>();
  const zonesByState = new Map<string, Set<string>>();
  for (const lead of leads) { const code = leadStateCode(lead); if (code) { counts.set(code, (counts.get(code) || 0) + 1); const area = leadZone(lead)?.zone; if (area) { if (!zonesByState.has(code)) zonesByState.set(code, new Set()); zonesByState.get(code)!.add(area); } } }
  const size = 22, gap = 3;
  return (
    <svg className="state-map" viewBox={`0 0 ${11 * (size + gap) - gap} ${8 * (size + gap) - gap}`} role="group" aria-label="Filter the calling queue by state">
      <defs><linearGradient id="state-map-glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="white" stopOpacity=".32" /><stop offset=".55" stopColor="white" stopOpacity=".04" /><stop offset="1" stopColor="white" stopOpacity=".1" /></linearGradient></defs>
      {stateTiles.map(([code, col, row]) => {
        const count = counts.get(code) || 0;
        const localZones = [...(zonesByState.get(code) || [])];
        const localTimes = localZones.map((area) => `${zoneName(area)} ${zoneClock(area, now)?.label || ""}`).join(", ");
        const description = `${stateZones.find(([c]) => c === code)?.[1] || code}: ${count} lead${count === 1 ? "" : "s"} in calling queue${localTimes ? ` · ${localTimes}` : ""}`;
        return (
          <g key={code} className={[code === current && "is-current", zone && zonesByState.get(code)?.has(zone) && "in-zone", count && "has-leads", region?.kind === "state" && region.value === code && "is-filtered"].filter(Boolean).join(" ")} {...(count && !disabled ? { role: "button", tabIndex: 0, "aria-label": description, "aria-pressed": region?.kind === "state" && region.value === code, onClick: () => onPick(code), onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onPick(code); } } } : { "aria-hidden": true })}>
            <title>{description}</title>
            <rect x={col * (size + gap)} y={row * (size + gap)} width={size} height={size} rx={4} />
            <rect className="state-map__shine" x={col * (size + gap)} y={row * (size + gap)} width={size} height={size} rx={4} />
            {count > 0 && <text x={col * (size + gap) + size / 2} y={row * (size + gap) + size / 2} textAnchor="middle" dominantBaseline="central" aria-hidden="true">{code}</text>}
          </g>
        );
      })}
    </svg>
  );
}

// 24-hour strip in the lead's time zone: the calling window (8 AM to 9 PM) shaded, a sun at their current time.
function DaylightStrip({ hour, minute }: { hour: number | null; minute: number }) {
  const at = (h: number) => `${(h / 24) * 100}%`;
  return (
    <div className="daylight" aria-hidden="true" data-tip="8 AM to 9 PM is the federal telemarketing window in the lead's local time, not when their business opens or closes.">
      <div className="daylight__bar">
        <span className="daylight__window" style={{ left: at(8), width: at(13) }} />
        {hour !== null && <span className={`daylight__sun${hour >= 8 && hour < 21 ? "" : " is-night"}`} style={{ left: at(hour + minute / 60) }} />}
      </div>
      <div className="daylight__ticks"><span>12 AM</span><span style={{ left: at(8) }}>8 AM</span><span style={{ left: at(12) }}>Noon</span><span style={{ left: at(21) }}>9 PM</span></div>
    </div>
  );
}

// The state's flag from flagcdn.com (a free flag image service), e.g. us-tx; hidden if it doesn't load.
function StateFlag({ lead }: { lead: Lead }) {
  const code = leadStateCode(lead);
  if (!code) return null;
  return <img className="state-flag" src={`https://flagcdn.com/us-${code.toLowerCase()}.svg`} alt="" width={18} height={12} loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} />;
}

// Opening hours from a CSV column like "Hours" or "Opening hours" (Google Maps exports have one), checked against
// the time where the lead is. Null when there's no such column, it can't be read, or the lead has no state.
function leadHours(lead: Lead, at = new Date()) {
  const text = Object.entries(lead.details || {}).find(([key]) => /hours|opening|open time|working time/i.test(key))?.[1];
  const zone = leadZone(lead);
  const week = text ? parseHours(text) : null;
  if (!week || !zone) return null;
  const now = nowIn(zone.zone, at);
  return hoursStatus(week, now.day, now.minute);
}

function leadZone(lead: Lead): { zone: string; place: string } | null {
  // A time zone set by hand wins; otherwise the state decides.
  if (isTimeZone(lead.timezone)) return { zone: lead.timezone, place: lead.timezone.split("/").pop()!.replace(/_/g, " ") };
  const match = leadState(lead);
  return match ? { zone: match[2], place: match[1] } : null;
}

function zoneClock(zone: string, now: Date) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    const hour = Number(parts.find((part) => part.type === "hour")?.value);
    const minute = Number(parts.find((part) => part.type === "minute")?.value);
    return { label: new Intl.DateTimeFormat(undefined, { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(now), hour, minute };
  } catch {
    return null;
  }
}

const conversationOutcomes = ["Interested", "Meeting booked", "Callback", "Maybe later", "Not interested"];

// Calling hours are 8 AM to 9 PM in the lead's own time.
function hoursNote(clock: { hour: number; minute: number }) {
  if (clock.hour >= 8 && clock.hour < 21) {
    const left = 21 * 60 - (clock.hour * 60 + clock.minute);
    return { open: true, text: left <= 90 ? `open ${left} more min` : "open until 9 PM" };
  }
  const until = ((8 * 60 - (clock.hour * 60 + clock.minute)) + 24 * 60) % (24 * 60);
  return { open: false, text: until < 60 ? `opens in ${until} min` : `opens in ${Math.round(until / 60)} h` };
}
// "America/New_York" → "Eastern"; cached because the banner re-renders every 30 seconds.
const zoneNames = new Map<string, string>();
function zoneName(zone: string) {
  if (!zoneNames.has(zone)) {
    let name = zone.split("/").pop()!.replace(/_/g, " ");
    try {
      name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longGeneric" }).formatToParts(new Date()).find((part) => part.type === "timeZoneName")?.value.replace(/( Standard)? Time$/, "") || name;
    } catch { /* unknown zone: keep the city name */ }
    zoneNames.set(zone, name);
  }
  return zoneNames.get(zone)!;
}
// One clock per time zone that has leads still to work, biggest first, plus your own time.
// A small wall clock for one time zone. The hands turn by themselves (CSS), started once from the zone's time, so the
// card doesn't re-render every second. With reduced motion the second hand is hidden.
function ClockFace({ zone }: { zone: string }) {
  const [start] = useState(() => {
    const now = new Date();
    const clock = zoneClock(zone, now);
    return clock ? (clock.hour % 12) * 3600 + clock.minute * 60 + now.getSeconds() : 0;
  });
  const turn = (seconds: number, at: number): CSSProperties => ({ animationDuration: `${seconds}s`, animationDelay: `-${at}s` });
  return (
    <svg className="clock-face" viewBox="0 0 100 100" aria-hidden="true">
      <circle className="clock-face__dial" cx="50" cy="50" r="47" />
      {Array.from({ length: 60 }, (_, tick) => tick % 5 === 0
        ? <line key={tick} className={`clock-face__hour-mark${tick % 15 === 0 ? " is-quarter" : ""}`} x1="50" y1="8" x2="50" y2={tick % 15 === 0 ? 17 : 15} transform={`rotate(${tick * 6} 50 50)`} />
        : <line key={tick} className="clock-face__minute-mark" x1="50" y1="8" x2="50" y2="11" transform={`rotate(${tick * 6} 50 50)`} />)}
      <line className="clock-face__hand clock-face__hand--hour" x1="50" y1="56" x2="50" y2="28" style={turn(43200, start)} />
      <line className="clock-face__hand clock-face__hand--minute" x1="50" y1="58" x2="50" y2="15" style={turn(3600, start % 3600)} />
      <g className="clock-face__hand clock-face__hand--second" style={turn(60, start % 60)}><line x1="50" y1="62" x2="50" y2="12" /><circle cx="50" cy="50" r="2.6" /></g>
      <circle className="clock-face__pin" cx="50" cy="50" r="1.2" />
    </svg>
  );
}
type ZoneSort = "mine" | "open" | "east" | "leads";
// Each sort with what ascending and descending mean for it.
const zoneSorts: [ZoneSort, string, string, string][] = [["mine", "My order (drag to arrange)", "as arranged", "reversed"], ["open", "Open now", "open first", "closed first"], ["east", "Time zone", "east to west", "west to east"], ["leads", "Leads", "fewest first", "most first"]];
function ZoneClocks({ leads, current, now, region, onPick, disabled }: { leads: Lead[]; current: string | null; now: Date; region: CallingRegion | null; onPick: (zone: string) => void; disabled: boolean }) {
  const zones = new Map<string, { zone: string; count: number }>();
  for (const lead of leads) {
    const found = leadZone(lead);
    if (!found) continue;
    const entry = zones.get(found.zone) || { zone: found.zone, count: 0 };
    entry.count += 1;
    zones.set(found.zone, entry);
  }
  // Order picked by dragging, kept on this device; zones never placed go after, busiest first.
  const [order, setOrder] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("open-dialer-zone-order") || "[]"); } catch { return []; } });
  const place = (key: string) => { const index = order.indexOf(key); return index < 0 ? Infinity : index; };
  const [sort, setSort] = useState<ZoneSort>(() => { const saved = localStorage.getItem("open-dialer-zone-sort"); return zoneSorts.some(([value]) => value === saved) ? saved as ZoneSort : "mine"; });
  const [descending, setDescending] = useState(() => localStorage.getItem("open-dialer-zone-sort-desc") === "1");
  // Other sorts keep your order as the tie-breaker; descending flips the whole row.
  const rank = (zone: string, count: number) => {
    const clock = zoneClock(zone, now);
    if (!clock || sort === "mine") return 0;
    if (sort === "leads") return count;
    const minutes = clock.hour * 60 + clock.minute;
    if (sort === "open") return hoursNote(clock).open ? 0 : (8 * 60 - minutes + 24 * 60) % (24 * 60); // open first, then soonest to open
    let offset = minutes - (now.getUTCHours() * 60 + now.getUTCMinutes()); // minutes ahead of UTC
    if (offset > 14 * 60) offset -= 24 * 60;
    if (offset <= -12 * 60) offset += 24 * 60;
    return -offset; // east to west
  };
  const rows = [...zones].sort((left, right) => place(left[0]) - place(right[0]) || right[1].count - left[1].count).sort((left, right) => rank(left[1].zone, left[1].count) - rank(right[1].zone, right[1].count));
  if (descending) rows.reverse();
  const pickSort = (value: ZoneSort) => { setSort(value); localStorage.setItem("open-dialer-zone-sort", value); };
  const pickDescending = (value: boolean) => { setDescending(value); localStorage.setItem("open-dialer-zone-sort-desc", value ? "1" : "0"); };
  const [dragging, setDragging] = useState<string | null>(null);
  const settle = useRef(0);
  // Moves a zone to where another one is; while dragging the row rearranges live and is only saved on drop.
  const move = (key: string, to: string, after: boolean, save = true) => {
    if (key === to) return;
    const keys = rows.map(([item]) => item).filter((item) => item !== key);
    keys.splice(keys.indexOf(to) + (after ? 1 : 0), 0, key);
    setOrder(keys);
    if (save) { localStorage.setItem("open-dialer-zone-order", JSON.stringify(keys)); pickSort("mine"); pickDescending(false); }
  };
  // Dragging always arranges your own order, starting from what's on screen; letting go outside the row undoes it.
  const undoDrag = () => {
    setDragging(null);
    try { setOrder(JSON.parse(localStorage.getItem("open-dialer-zone-order") || "[]")); } catch { setOrder([]); }
    const saved = localStorage.getItem("open-dialer-zone-sort");
    setSort(zoneSorts.some(([value]) => value === saved) ? saved as ZoneSort : "mine");
    setDescending(localStorage.getItem("open-dialer-zone-sort-desc") === "1");
  };
  // Zones switched off with the settings button, kept on this device. Stored as hidden so a new zone shows up by itself.
  const [hidden, setHidden] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("open-dialer-hidden-zones") || "[]"); } catch { return []; } });
  const toggle = (zone: string) => {
    const next = hidden.includes(zone) ? hidden.filter((item) => item !== zone) : [...hidden, zone];
    setHidden(next);
    localStorage.setItem("open-dialer-hidden-zones", JSON.stringify(next));
  };
  const labelFor = (zone: string) => {
    const name = zoneName(zone);
    return rows.filter(([, row]) => zoneName(row.zone) === name).length > 1 ? `${name} · ${zone.split("/").pop()!.replace(/_/g, " ")}` : name;
  };
  const shown = rows.filter(([key]) => !hidden.includes(key));
  // Cards slide to their new places instead of jumping (FLIP: compare each card's spot before and after a reorder).
  const cards = useRef(new Map<string, HTMLLIElement>());
  const spots = useRef(new Map<string, number>());
  const sequence = shown.map(([key]) => key).join("|");
  useLayoutEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const [key, card] of cards.current) {
      const was = spots.current.get(key);
      spots.current.set(key, card.offsetLeft);
      if (!still && was !== undefined && was !== card.offsetLeft) card.animate([{ transform: `translateX(${was - card.offsetLeft}px)` }, { transform: "none" }], { duration: 200, easing: "ease-out" });
    }
  }, [sequence]);
  return (
    <div className="zone-clocks-row">
      <ul className="zone-clocks" aria-label="Local times where your leads are" onDragOver={(event) => { if (dragging) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); localStorage.setItem("open-dialer-zone-order", JSON.stringify(rows.map(([item]) => item))); pickSort("mine"); pickDescending(false); }}>
        {shown.map(([key, { zone, count }]) => {
          const clock = zoneClock(zone, now);
          if (!clock) return null;
          const note = hoursNote(clock);
          return (
            <li key={key} ref={(card) => { if (card) cards.current.set(key, card); else cards.current.delete(key); }} className={`${note.open ? "is-open" : ""}${zone === current ? " is-current" : ""}${dragging === key ? " is-dragging" : ""}`}
              draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", key); setDragging(key); setOrder(rows.map(([item]) => item)); setSort("mine"); setDescending(false); }}
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                // Wait for the last slide to finish, or a card sliding under the pointer would swap straight back.
                if (key === dragging || performance.now() < settle.current) return;
                const keys = shown.map(([item]) => item);
                move(dragging, key, keys.indexOf(dragging) < keys.indexOf(key), false);
                settle.current = performance.now() + 220;
              }}
              onDragEnd={undoDrag}>
              <button type="button" disabled={disabled} title="Drag to move, or Alt + arrow keys"
                onKeyDown={(event) => { if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return; event.preventDefault(); const button = event.currentTarget; const index = shown.findIndex(([item]) => item === key); const next = shown[index + (event.key === "ArrowLeft" ? -1 : 1)]; if (next) { move(key, next[0], event.key === "ArrowRight"); requestAnimationFrame(() => button.focus()); } }} aria-pressed={region?.kind === "zone" && region.value === zone} aria-label={`${labelFor(zone)}, ${clock.label}, ${count} lead${count === 1 ? "" : "s"}, ${note.text}`} onClick={() => onPick(zone)}>
                <span className="zone-clocks__top" aria-hidden="true"><span className="zone-clocks__label"><span className="zone-clocks__period">{clock.hour < 12 ? "AM" : "PM"}</span><span className="zone-clocks__name">{labelFor(zone)}</span></span><span className="zone-clocks__count">{count}</span></span>
                <ClockFace zone={zone} />
                <span className="zone-clocks__meta" aria-hidden="true">{note.text}</span>
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="zone-clocks__empty">{rows.length ? "Every time zone is switched off. Pick some with the settings button." : "No leads with a state yet."}</li>}
      </ul>
      {rows.length > 0 && (
        <RowMenu label="Sort the clocks" icon={<ArrowUpDown size={18} aria-hidden="true" />}>
          {() => {
            const [, , up, down] = zoneSorts.find(([value]) => value === sort)!;
            const mark = (on: boolean) => on ? <Check size={16} aria-hidden="true" /> : <span className="zone-clocks__box" aria-hidden="true" />;
            return <>
              <span className="zone-clocks__menu-label">Sort by</span>
              {zoneSorts.map(([value, label]) => <button key={value} type="button" role="menuitemradio" aria-checked={sort === value} onClick={() => pickSort(value)}>{mark(sort === value)}{label}</button>)}
              <span className="zone-clocks__menu-label">Order</span>
              <button type="button" role="menuitemradio" aria-checked={!descending} onClick={() => pickDescending(false)}>{mark(!descending)}Ascending<small>{up}</small></button>
              <button type="button" role="menuitemradio" aria-checked={descending} onClick={() => pickDescending(true)}>{mark(descending)}Descending<small>{down}</small></button>
            </>;
          }}
        </RowMenu>
      )}
      {rows.length > 0 && (
        <RowMenu label="Choose which time zones to show" icon={<Settings2 size={18} aria-hidden="true" />}>
          {() => <>
            {rows.map(([key, { zone, count }]) => <button key={key} type="button" role="menuitemcheckbox" aria-checked={!hidden.includes(key)} onClick={() => toggle(key)}>{hidden.includes(key) ? <span className="zone-clocks__box" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}{labelFor(zone)}<small>{count}</small></button>)}
            {hidden.length > 0 && <p><button type="button" className="text-link" onClick={() => { setHidden([]); localStorage.removeItem("open-dialer-hidden-zones"); }}>Show all</button></p>}
          </>}
        </RowMenu>
      )}
    </div>
  );
}

// A dial leaves one or two records (Twilio's, plus the outcome you log); records for the same lead within
// two minutes are one call. A call counts as a conversation if any of its records is one.
function callAttempts(calls: CallRecord[]) {
  const attempts: { leadId: string; at: string; conversation: boolean; seconds?: number }[] = [];
  const last = new Map<string, { at: number; index: number }>();
  for (const call of [...calls].sort((left, right) => left.at.localeCompare(right.at))) {
    if (call.direction === "incoming") continue;
    const at = new Date(call.at).getTime();
    const previous = last.get(call.leadId);
    if (previous && at - previous.at <= 120_000) {
      if (conversationOutcomes.includes(call.outcome)) attempts[previous.index].conversation = true;
      if (typeof call.seconds === "number" && Number.isFinite(call.seconds) && call.seconds >= 0) attempts[previous.index].seconds = Math.max(attempts[previous.index].seconds ?? 0, call.seconds);
      last.set(call.leadId, { at, index: previous.index });
      continue;
    }
    attempts.push({ leadId: call.leadId, at: call.at, conversation: conversationOutcomes.includes(call.outcome), ...(typeof call.seconds === "number" && Number.isFinite(call.seconds) && call.seconds >= 0 ? { seconds: call.seconds } : {}) });
    last.set(call.leadId, { at, index: attempts.length - 1 });
  }
  return attempts;
}

// Where a lead in Follow-up stands: which follow-up is next (1 to 3) and why it's being followed up.
const followUpLimit = 3;
function followUpInfo(lead: Lead, calls: CallRecord[]) {
  if (lead.status !== "Follow-up" || lead.dnc) return null;
  const since = lead.followUpSince || "";
  const done = callAttempts(calls.filter((call) => call.leadId === lead.id && call.at > since)).length;
  return { done, step: Math.min(done + 1, followUpLimit), exhausted: done >= followUpLimit, reason: lead.followUpReason || "" };
}

// A row of dots before a short status line: filled dots carry the color, empty ones show what's left.
function Dots({ tones }: { tones: string[] }) {
  return <span className="dots" aria-hidden="true">{tones.map((tone, index) => <i key={index} className={`dot dot--${tone}`} />)}</span>;
}

function FollowUpTag({ lead, calls }: { lead: Lead; calls: CallRecord[] }) {
  const info = followUpInfo(lead, calls);
  if (!info) return null;
  const tones = info.exhausted ? ["done", "done", "done"] : [1, 2, 3].map((step) => (step <= info.step ? `fu${step}` : "empty"));
  return (
    <span className="stage-line">
      <Dots tones={tones} />
      {info.exhausted ? `${followUpLimit} follow-ups, no reply` : `Follow-up ${info.step} of ${followUpLimit}`}
      {info.reason && <em>{info.reason}</em>}
    </span>
  );
}

// A lead's stage as one small circle, after Linear's issue status: empty ring for not called yet, a ring filling a third
// per follow-up in that follow-up's color, a check for meeting booked and won, an x for lost.
function StageCircle({ lead, calls, called }: { lead: Lead; calls: CallRecord[]; called: boolean }) {
  const info = followUpInfo(lead, calls);
  const [tone, fill, mark, label] =
    lead.status === "Won" ? ["var(--dot-good)", 1, "check", "Won"]
    : lead.status === "Meeting booked" ? ["var(--fu-1)", 1, "check", "Meeting booked"]
    : lead.status === "Lost" ? ["var(--fu-done)", 1, "x", "Lost"]
    : info ? (info.exhausted ? ["var(--fu-done)", 1, "", `${followUpLimit} follow-ups, no reply`] : [`var(--fu-${info.step})`, info.step / followUpLimit, "", `Follow-up ${info.step} of ${followUpLimit}`])
    : called ? ["var(--dot-tried)", 0.25, "", "Called, no follow-up set"]
    : ["var(--color-text-faint, var(--color-text-muted))", 0, "", "Not called yet"];
  const pie = 2 * Math.PI * 2.5;
  return (
    <svg className="stage-circle" width="14" height="14" viewBox="0 0 14 14" role="img" aria-label={label}>
      <title>{label}</title>
      {mark ? <circle cx="7" cy="7" r="6.25" fill={tone} /> : <circle cx="7" cy="7" r="5.75" fill="none" stroke={tone} strokeWidth="1.5" />}
      {!mark && fill > 0 && <circle cx="7" cy="7" r="2.5" fill="none" stroke={tone} strokeWidth="5" strokeDasharray={`${pie * fill} ${pie}`} transform="rotate(-90 7 7)" />}
      {mark === "check" && <path d="M4.3 7.2 6.2 9 9.7 5.3" fill="none" stroke="var(--color-surface)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
      {mark === "x" && <path d="M5 5l4 4M9 5l-4 4" stroke="var(--color-surface)" strokeWidth="1.6" strokeLinecap="round" />}
    </svg>
  );
}

// What a pipeline card's dot line says for each stage. Follow-up uses FollowUpTag.
const lostOutcomes = ["Not interested", "Wrong number", "Do not call"];
function lostReason(lead: Lead, calls: CallRecord[]) {
  if (lead.dnc) return "Do not call";
  if (lead.followUpSince && callAttempts(calls.filter((call) => call.leadId === lead.id && call.at > lead.followUpSince!)).length >= followUpLimit) return "No reply";
  return calls.find((call) => call.leadId === lead.id && lostOutcomes.includes(call.outcome))?.outcome || "Lost";
}
function StageLine({ lead, calls, value }: { lead: Lead; calls: CallRecord[]; value: number }) {
  if (lead.status === "Follow-up") return <FollowUpTag lead={lead} calls={calls} />;
  if (lead.status === "New") {
    const tries = callAttempts(calls.filter((call) => call.leadId === lead.id)).length;
    if (resting(callStats(calls).get(lead.id))) return <span className="stage-line"><Dots tones={["tried", "tried", "tried"]} />Resting after {restAfterMisses} misses</span>;
    return <span className="stage-line"><Dots tones={[1, 2, 3].map((n) => (n <= tries ? "tried" : "empty"))} />{tries ? `${tries} ${tries === 1 ? "try" : "tries"}, no answer` : "Not called yet"}</span>;
  }
  if (lead.status === "Meeting booked") {
    if (!/^\d{4}-\d{2}-\d{2}/.test(lead.due)) return <span className="stage-line"><Dots tones={["empty"]} />No meeting time</span>;
    const at = new Date(lead.due);
    const today = new Date().toDateString() === at.toDateString();
    const past = at.getTime() < Date.now() && !today;
    return <span className="stage-line"><Dots tones={[past ? "bad" : today ? "warn" : "good"]} />{past ? `Was ${dueLabel(lead.due).text}, no result` : dueLabel(lead.due).text}</span>;
  }
  if (lead.status === "Won") return <span className="stage-line"><Dots tones={[value ? "good" : "empty"]} />{value ? `$${value.toLocaleString()}` : "No deal value yet"}</span>;
  const reason = lostReason(lead, calls);
  return <span className="stage-line"><Dots tones={[reason === "Do not call" ? "bad" : reason === "No reply" ? "done" : "tried"]} />{reason}</span>;
}

const campaignStageTone: Record<string, string> = { New: "tried", "Follow-up": "fu1", "Meeting booked": "fu2", Won: "good", Lost: "bad" };

// One legend per column, in the same dot style as the cards.
const stageLegends: Record<string, [string, string][]> = {
  New: [["empty", "Not called"], ["tried", "Each try"]],
  "Follow-up": [["fu1", "1st"], ["fu2", "2nd"], ["fu3", "3rd"], ["done", "No reply"]],
  "Meeting booked": [["good", "Upcoming"], ["warn", "Today"], ["bad", "Past, no result"]],
  Won: [["good", "Deal value"], ["empty", "No value yet"]],
  Lost: [["tried", "Said no"], ["done", "No reply"], ["bad", "Do not call"]],
};

// Analytics: calls per day, how calls ended, and (for owners) who made them, over 7, 14 or 30 days.
const outcomeOrder = ["Meeting booked", "Interested", "Callback", "Maybe later", "Not interested", "Voicemail", "No answer", "Busy", "Wrong number", "Do not call", "Didn't connect", "Call ended"];
function Analytics({ calls, team, isOwner, campaign, onOpenCalls }: { calls: CallRecord[]; team: Member[]; isOwner: boolean; campaign: string; onOpenCalls: () => void }) {
  const [range, setRange] = useState(() => { try { return Number(localStorage.getItem("open-dialer-analytics-range")) || 14; } catch { return 14; } });
  const [charges, setCharges] = useState<{ totals: Record<string, number>; checked: number; missing: number; remaining: number; withoutIds: number } | null>(null);
  const [chargeError, setChargeError] = useState("");
  const [chargeBusy, setChargeBusy] = useState(false);
  const chargeRequest = useRef<AbortController | null>(null);
  useEffect(() => { try { localStorage.setItem("open-dialer-analytics-range", String(range)); } catch { /* private mode */ } }, [range]);
  useEffect(() => { chargeRequest.current?.abort(); setCharges(null); setChargeError(""); setChargeBusy(false); return () => chargeRequest.current?.abort(); }, [range, campaign]);
  const today = new Date();
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (range - 1)).toISOString();
  const inRange = calls.filter((call) => call.direction !== "incoming" && call.at >= since);
  const attempts = callAttempts(inRange);
  const conversations = attempts.filter((attempt) => attempt.conversation).length;
  const timed = attempts.filter((attempt) => attempt.seconds !== undefined);
  const timedConversations = timed.filter((attempt) => attempt.conversation);
  const talkSeconds = timed.reduce((sum, attempt) => sum + (attempt.seconds || 0), 0);
  const averageSeconds = timedConversations.length ? Math.round(timedConversations.reduce((sum, attempt) => sum + (attempt.seconds || 0), 0) / timedConversations.length) : null;
  const loadCharges = async () => {
    const controller = new AbortController();
    chargeRequest.current = controller;
    setChargeBusy(true); setChargeError("");
    try { const result = await api<NonNullable<typeof charges>>(`/api/analytics/call-cost?${new URLSearchParams({ since, campaign })}`, { signal: controller.signal }); if (!controller.signal.aborted) setCharges(result); }
    catch (error) { if (!controller.signal.aborted) setChargeError(error instanceof Error ? error.message : "Couldn't load Twilio charges."); }
    finally { if (!controller.signal.aborted) setChargeBusy(false); }
  };
  // How each call ended: the outcome you logged, else what Twilio reported.
  const outcomes = new Map<string, number>();
  for (const call of inRange) if (call.outcome !== "In progress") outcomes.set(call.outcome, (outcomes.get(call.outcome) || 0) + 1);
  const rank = (outcome: string) => (outcomeOrder.includes(outcome) ? outcomeOrder.indexOf(outcome) : 99);
  const outcomeRows = [...outcomes].sort((left, right) => rank(left[0]) - rank(right[0]) || right[1] - left[1]);
  const outcomePeak = Math.max(1, ...outcomeRows.map(([, count]) => count));
  // Per person, counted as calls (a dial plus its logged result is one call), like the chart.
  const callerRows = [...new Set(inRange.map((call) => call.userId || ""))].map((id) => {
    const mine = callAttempts(inRange.filter((call) => (call.userId || "") === id));
    return { id, name: team.find((member) => member.id === id)?.name || (id ? "Removed teammate" : "Not recorded"), calls: mine.length, conversations: mine.filter((attempt) => attempt.conversation).length };
  }).sort((left, right) => right.calls - left.calls);
  return (
    <section className="analytics-page">
      <div className="analytics-head">
        <dl className="analytics-totals">
          <div><dt>Calls</dt><dd>{attempts.length}</dd></div>
          <div><dt>Connects</dt><dd>{conversations}</dd></div>
          <div><dt>Connect rate</dt><dd>{attempts.length ? `${Math.round((conversations / attempts.length) * 100)}%` : "–"}</dd></div>
        </dl>
        <div className="segmented" role="group" aria-label="Date range">
          {[7, 14, 30].map((days) => <button key={days} type="button" className={range === days ? "is-active" : ""} aria-pressed={range === days} onClick={() => setRange(days)}>{days} days</button>)}
        </div>
      </div>
      <CallsChart key={range} calls={calls} range={range} onOpenCalls={onOpenCalls} />
      <div className="analytics-grid">
        <section className="analytics-card">
          <h2>How calls ended</h2>
          {outcomeRows.length ? (
            <ul className="analytics-bars">
              {outcomeRows.map(([outcome, count]) => (
                <li key={outcome}><span>{outcome}</span><i aria-hidden="true"><b style={{ width: `${(count / outcomePeak) * 100}%` }} /></i><em>{count}</em></li>
              ))}
            </ul>
          ) : <p className="analytics-empty">No call results in the last {range} days.</p>}
        </section>
        <section className="analytics-card analytics-duration"><h2>Call time</h2><dl><div><dt>Talk time</dt><dd>{timed.length ? `${Math.floor(talkSeconds / 60).toLocaleString()} min ${String(talkSeconds % 60).padStart(2, "0")} sec` : "Not available"}</dd></div><div><dt>Average per connected call</dt><dd>{averageSeconds !== null ? `${Math.floor(averageSeconds / 60)} min ${String(averageSeconds % 60).padStart(2, "0")} sec` : "Not available"}</dd></div>{averageSeconds !== null && <div><dt>Estimated for 1,000 connects</dt><dd>{Math.round(averageSeconds * 1000 / 60).toLocaleString()} min</dd></div>}</dl><p>Duration recorded for {timed.length.toLocaleString()} of {attempts.length.toLocaleString()} calls{averageSeconds !== null ? "; estimate uses recorded connected calls" : ""}.</p></section>
        {isOwner && <section className="analytics-card analytics-charges"><h2>Twilio call charges</h2><p>See the connectivity charges Twilio has reported for these calls.</p>{charges && <><strong>{Object.entries(charges.totals).length ? Object.entries(charges.totals).map(([currency, amount]) => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount)).join(" · ") : "No charges available yet"}</strong><small>{charges.checked} call leg{charges.checked === 1 ? "" : "s"} checked{charges.missing ? ` · ${charges.missing} unavailable` : ""}{charges.remaining ? ` · ${charges.remaining} not checked` : ""}{charges.withoutIds ? ` · ${charges.withoutIds} records without a Twilio ID` : ""}. Excludes other Twilio services.</small></>}{chargeError && <p className="form-error" role="alert">{chargeError}</p>}<button type="button" className="quiet-button" disabled={chargeBusy} onClick={() => void loadCharges()}>{chargeBusy ? "Checking Twilio…" : charges ? "Refresh charges" : "Check Twilio charges"}</button></section>}
        {isOwner && (
          <section className="analytics-card">
            <h2>Calls by person</h2>
            {callerRows.length ? (
              <table className="analytics-table">
                <thead><tr><th scope="col">Person</th><th scope="col">Calls</th><th scope="col">Connects</th></tr></thead>
                <tbody>{callerRows.map((row) => <tr key={row.id}><td>{row.name}</td><td>{row.calls}</td><td>{row.conversations}</td></tr>)}</tbody>
              </table>
            ) : <p className="analytics-empty">No calls in the last {range} days.</p>}
            {callerRows.some((row) => !row.id) && <p className="field-hint">"Not recorded" is calls from before accounts, which don't say who made them.</p>}
          </section>
        )}
      </div>
    </section>
  );
}

// Calls and conversations for each of the last `count` days, oldest first.
function dailyCalls(calls: CallRecord[], count: number) {
  const today = new Date();
  const days = Array.from({ length: count }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (count - 1 - index));
    return { date, key: date.toDateString(), calls: 0, conversations: 0 };
  });
  const byKey = new Map(days.map((day) => [day.key, day]));
  for (const attempt of callAttempts(calls)) {
    const day = byKey.get(new Date(attempt.at).toDateString());
    if (!day) continue;
    day.calls += 1;
    if (attempt.conversation) day.conversations += 1;
  }
  return days;
}

// Calls per day, with the conversations in each day.
function CallsChart({ calls, range: chartDays = 14, onOpenCalls }: { calls: CallRecord[]; range?: number; onOpenCalls: () => void }) {
  const [hover, setHover] = useState<number | null>(null);
  // Drawn at the box's real width, so labels keep their shape instead of stretching.
  const plot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    if (plot.current) observer.observe(plot.current);
    return () => observer.disconnect();
  }, []);
  const days = dailyCalls(calls, chartDays);
  const total = days.reduce((sum, day) => sum + day.calls, 0);
  const todayCount = days[chartDays - 1].calls;
  const yesterday = days[chartDays - 2].calls;
  const average = Math.round(days.slice(0, -1).reduce((sum, day) => sum + day.calls, 0) / (chartDays - 1));
  // Scale to a round top so the gridlines land on whole numbers.
  const peak = Math.max(4, ...days.map((day) => day.calls));
  const top = peak <= 10 ? Math.ceil(peak / 2) * 2 : Math.ceil(peak / 10) * 10;
  const height = 160;
  const tickEvery = chartDays <= 14 ? 2 : 5;
  const slot = width / chartDays;
  const bar = Math.min(28, slot - 8);
  const y = (value: number) => height - (value / top) * height;
  const label = (date: Date) => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
  // A rounded top on the highest segment, square at the baseline.
  const roundTop = (x: number, y0: number, y1: number) => {
    const r = Math.min(4, (y1 - y0) / 2, bar / 2);
    return `M${x},${y1}V${y0 + r}Q${x},${y0} ${x + r},${y0}H${x + bar - r}Q${x + bar},${y0} ${x + bar},${y0 + r}V${y1}Z`;
  };
  return (
    <section className="calls-chart" aria-label={`Calls per day, last ${chartDays} days`}>
      <header>
        <div>
          <h2>Calls per day</h2>
          <p><b>{todayCount}</b> today · <b>{yesterday}</b> yesterday · <b>{average}</b> a day on average over the last {chartDays - 1} days</p>
        </div>
        <ul className="calls-chart__legend" aria-label="Legend">
          <li><i className="is-conversation" aria-hidden="true" /> Connects</li>
          <li><i className="is-other" aria-hidden="true" /> Other calls</li>
        </ul>
        <button type="button" className="quiet-button" onClick={onOpenCalls}>See calls</button>
      </header>
      <div className={`calls-chart__plot${total ? "" : " is-empty"}`} ref={plot}>
        {!total && <p className="calls-chart__empty">No calls logged in the last {chartDays} days. Your calling trend will appear here.</p>}
        {Boolean(total) && <svg viewBox={`0 -14 ${width} ${height + 34}`} role="img" aria-hidden="true">
          <defs><linearGradient id="calls-glass-highlight" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="white" stopOpacity=".35" /><stop offset=".5" stopColor="white" stopOpacity=".04" /><stop offset="1" stopColor="white" stopOpacity=".12" /></linearGradient></defs>
          {[0.5, 1].map((share) => (
            <g key={share} className="calls-chart__grid">
              <line x1="0" x2={width} y1={y(top * share)} y2={y(top * share)} />
              <text x="0" y={y(top * share) - 4}>{top * share}</text>
            </g>
          ))}
          <line className="calls-chart__base" x1="0" x2={width} y1={height} y2={height} />
          {days.map((day, index) => {
            const x = index * slot + (slot - bar) / 2;
            const isToday = index === chartDays - 1;
            const conversationTop = y(day.conversations);
            const totalTop = y(day.calls);
            const other = day.calls - day.conversations;
            return (
              <g key={day.key} className={`calls-chart__day${isToday ? " is-today" : ""}${hover === index ? " is-hover" : ""}`} style={{ "--level": `${Math.round(30 + (day.calls / peak) * 70)}%` } as CSSProperties}>
                {day.conversations > 0 && <path className="is-conversation" d={other > 0 ? `M${x},${height}V${conversationTop}H${x + bar}V${height}Z` : roundTop(x, conversationTop, height)} />}
                {other > 0 && <path className="is-other" d={roundTop(x, totalTop, conversationTop - (day.conversations > 0 ? 2 : 0))} />}
                {day.calls > 0 && <path className="calls-chart__glass-highlight" d={roundTop(x, totalTop, height)} />}
                {(isToday || hover === index) && day.calls > 0 && <text className="calls-chart__value" x={x + bar / 2} y={totalTop - 6}>{day.calls}</text>}
                {(chartDays - 1 - index) % tickEvery === 0 && <text className="calls-chart__tick" x={x + bar / 2} y={height + 18}>{isToday ? "Today" : label(day.date)}</text>}
                {/* Hit target: the whole column, taller and wider than the bar. */}
                <rect className="calls-chart__hit" x={index * slot} y={-14} width={slot} height={height + 34} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} />
              </g>
            );
          })}
        </svg>}
        {hover !== null && (
          <div className="calls-chart__tip" style={{ left: `${((hover + 0.5) / chartDays) * 100}%` }}>
            <b>{hover === chartDays - 1 ? "Today" : new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(days[hover].date)}</b>
            <span>{days[hover].calls} call{days[hover].calls === 1 ? "" : "s"}</span>
            <span>{days[hover].conversations} connect{days[hover].conversations === 1 ? "" : "s"}</span>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Calls per day</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">Calls</th><th scope="col">Connects</th></tr></thead>
        <tbody>{days.map((day) => <tr key={day.key}><td>{label(day.date)}</td><td>{day.calls}</td><td>{day.conversations}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

// The last 14 days as a slim bar row above the day's numbers, busier days in a deeper theme accent; today is outlined. Hover a bar for its count.
function CallStrip({ calls, onOpen }: { calls: CallRecord[]; onOpen: () => void }) {
  const days = dailyCalls(calls, 14);
  const peak = Math.max(1, ...days.map((day) => day.calls));
  const average = Math.round(days.slice(0, -1).reduce((sum, day) => sum + day.calls, 0) / 13);
  const label = (date: Date) => new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(date);
  return (
    <div className="call-strip">
      <p><span>Calls, last 14 days</span><span>{average} a day on average · <button type="button" className="text-link" onClick={onOpen}>See calls</button></span></p>
      <div className="call-strip__bars" role="img" aria-label={`Calls per day over the last 14 days: ${days.map((day) => day.calls).join(", ")}`}>
        {days.map((day, index) => (
          <i key={day.key} className={index === days.length - 1 ? "is-today" : ""} title={`${index === days.length - 1 ? "Today" : label(day.date)}: ${day.calls} call${day.calls === 1 ? "" : "s"}`}>
            <b style={{ height: `${day.calls ? 15 + (day.calls / peak) * 85 : 0}%`, "--level": `${Math.round(30 + (day.calls / peak) * 70)}%` } as CSSProperties} />
          </i>
        ))}
      </div>
    </div>
  );
}

type StatTarget = "calls-today" | "conversations" | "followups" | "to-call";

// setup is counted on the whole workspace (not the picked campaign), so it doesn't come and go with the campaign.
function DashboardBanner({ state, selected, setup, onStart, onAddLead, onQuickCall, onGuide, onGo, campaign, region, onRegionChange, calling }: { state: State; selected: Lead; setup: { done: number; total: number }; onStart: () => void; onAddLead: () => void; onQuickCall: () => void; onGuide: () => void; onGo: (target: StatTarget) => void; campaign: string; region: CallingRegion | null; onRegionChange: (region: CallingRegion | null) => void; calling: boolean }) {
  const setupDone = setup.done;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfDay = startOfDay + 86_400_000;
  const callsToday = state.calls.filter((call) => call.direction !== "incoming" && new Date(call.at).getTime() >= startOfDay);
  const attemptsToday = callAttempts(callsToday);
  const followUpsDue = state.leads.filter((lead) => lead.status === "Follow-up" && !lead.dnc && (!/^\d{4}-\d{2}-\d{2}/.test(lead.due) || new Date(lead.due).getTime() < endOfDay)).length;
  const toCall = state.leads.filter(inQueue).length;
  // Today's progress: distinct leads called today out of everything that was in today's queue.
  const calledLeads = new Set(callsToday.map((call) => call.leadId));
  const progressTotal = new Set([...state.leads.filter(inQueue).map((lead) => lead.id), ...calledLeads]).size;
  const zone = leadZone(selected);
  const clock = zone && zoneClock(zone.zone, now);
  const inHours = clock ? clock.hour >= 8 && clock.hour < 21 : null;
  const available = callQueue(state.leads, state.calls);
  const pick = (kind: CallingRegion["kind"], value: string) => onRegionChange(region?.kind === kind && region.value === value ? null : { campaign, kind, value });
  const options = new Map<string, number>();
  for (const lead of available) { const area = leadZone(lead)?.zone; if (area) options.set(area, (options.get(area) || 0) + 1); }
  const remaining = clock ? 21 * 60 - (clock.hour * 60 + clock.minute) : null;
  const suggestion = clock && (!inHours || (remaining !== null && remaining <= 90)) ? [...options].filter(([area]) => area !== zone?.zone).map(([area, count]) => ({ area, count, clock: zoneClock(area, now) })).filter((item) => item.clock && hoursNote(item.clock).open && 21 * 60 - (item.clock.hour * 60 + item.clock.minute) > 90).sort((left, right) => right.count - left.count)[0] : null;
  return (
    <section className="dash-banner" aria-label="Today">
      <div className="dash-banner__head">
        <div className="dash-banner__title"><h1>Dialer</h1><h2 className="dash-date">{new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(now)}<span> · {new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(now)} your time</span></h2><div className="dash-caller">{state.connection?.selectedNumber ? <>Calling from <b>{formatPhone(state.connection.selectedNumber)}</b></> : "No calling number selected"}</div></div>
        <div className="dash-banner__actions">
          {setupDone < setup.total && <button className="quiet-button" onClick={onGuide}><BadgeCheck size={16} /> Setup {setupDone}/{setup.total}</button>}
          <button className="quiet-button" onClick={onAddLead}><Plus size={16} /> Add lead</button>
          <button className="primary-button" onClick={onQuickCall}><Phone size={16} /> Call a number</button>
          <button className="primary-button" data-tour="start-calling" onClick={onStart} disabled={region ? !available.some((lead) => matchesCallingRegion(lead, region)) : !toCall}>Start calling <ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="dash-banner__body">
        <div className="dash-banner__main">
        <ZoneClocks leads={available} current={zone ? zone.zone : null} now={now} region={region} onPick={(area) => pick("zone", area)} disabled={calling} />
        {region && <div className="region-picker__active"><span>Showing {region.kind === "state" ? stateZones.find(([code]) => code === region.value)?.[1] || region.value : zoneName(region.value)} · {available.filter((lead) => matchesCallingRegion(lead, region)).length} in queue</span><button type="button" className="text-link" disabled={calling} onClick={() => onRegionChange(null)}>Show all areas</button></div>}
        {suggestion && !calling && <div className="region-picker__suggestion"><span>More time to call: <b>{zoneName(suggestion.area)}</b> · {suggestion.count} in queue · {suggestion.clock?.label}</span><button type="button" className="text-link" onClick={() => pick("zone", suggestion.area)}>View leads</button></div>}
        {calling && <p className="region-picker__hint">Finish the current call to change areas.</p>}
        <CallStrip calls={state.calls} onOpen={() => onGo("calls-today")} />
        <dl className="dash-stats">
          {/* Each number opens the list behind it; the label is a button stretched over the whole tile. */}
          <div><dt><button type="button" className="stretch-link" onClick={() => onGo("calls-today")}>Calls today</button></dt><dd>{attemptsToday.length}</dd></div>
          <div><dt><button type="button" className="stretch-link" onClick={() => onGo("conversations")}>Connects</button></dt><dd>{attemptsToday.filter((attempt) => attempt.conversation).length}</dd></div>
          <div><dt><button type="button" className="stretch-link" onClick={() => onGo("followups")}>Follow-ups due</button></dt><dd>{followUpsDue}</dd></div>
          <div><dt><button type="button" className="stretch-link" onClick={() => onGo("to-call")}>Left to call</button></dt><dd>{toCall}</dd></div>
        </dl>
        <div className="dash-progress">
          <span><i style={{ width: `${progressTotal ? Math.round((calledLeads.size / progressTotal) * 100) : 0}%` }} /></span>
          <em>{calledLeads.size} of {progressTotal} leads called today</em>
        </div>
        </div>
        <figure className="dash-where">
          <StateTileMap leads={available} current={leadStateCode(selected)} zone={zone ? zone.zone : null} region={region} onPick={(code) => pick("state", code)} disabled={calling} now={now} />
          <DaylightStrip hour={clock ? clock.hour : null} minute={clock ? clock.minute : 0} />
          <figcaption>
            <span>Choose a highlighted state on the map</span><b>{leadLabel(selected)}</b>
            {clock && zone ? <span className={inHours ? "is-open" : ""}>{zone.place} · {clock.label}, {hoursNote(clock).text}</span> : <span>No state yet. Add one with Edit to check calling hours.</span>}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

function Queue({
  state,
  campaign,
  region,
  onRegionChange,
  selected,
  onSelect,
  onPrepare,
  onCompose,
  onRecord,
  onDnc,
  onEdit,
  onStatus,
  onSettings,
  onAddLead,
  onQuickCall,
  onGuide,
  setup,
  onAddTask,
  onGo,
  onOpenPdf,
  onEditScript,
  calling,
  onRefresh,
  onNotice,
}: {
  onRefresh: () => Promise<unknown>;
  onNotice: (message: string) => void;
  onOpenPdf: (campaign: string) => void;
  onEditScript: (campaign: string) => void;
  calling: boolean;
  onAddLead: () => void;
  onQuickCall: () => void;
  onGuide: () => void;
  setup: { done: number; total: number };
  onAddTask: (lead: Lead) => void;
  onGo: (target: StatTarget) => void;
  state: State;
  campaign: string;
  region: CallingRegion | null;
  onRegionChange: (region: CallingRegion | null) => void;
  selected: Lead;
  onSelect: (id: string) => void;
  onPrepare: (lead: Lead) => void;
  onCompose: (lead: Lead, channel: "sms" | "email") => void;
  onRecord: (lead: Lead) => void;
  onDnc: (lead: Lead, value: boolean) => void;
  onEdit: (lead: Lead) => void;
  onStatus: (lead: Lead, status: string) => void;
  onSettings: () => void;
}) {
  // What the list shows: everything in calling order, only new leads, or callbacks (follow-ups and set call-back times).
  const [view, setView] = useState<"all" | "new" | "callbacks">(() => { try { return (localStorage.getItem("open-dialer-queue-view") as "all" | "new" | "callbacks") || "all"; } catch { return "all"; } });
  const [order, setOrder] = useState<"queue" | "inplace" | "newest" | "location">(() => { try { const saved = localStorage.getItem("open-dialer-queue-order"); return saved === "newest" || saved === "location" || saved === "inplace" ? saved : "queue"; } catch { return "queue"; } });
  const [visibleQueue, setVisibleQueue] = useState(20);
  useEffect(() => { setVisibleQueue(20); }, [view, order, campaign, region?.kind, region?.value]);
  const upcoming = callQueue(state.leads, state.calls, order === "inplace").filter((lead) => !region || matchesCallingRegion(lead, region));
  const calledIds = new Set(state.calls.filter((call) => call.direction !== "incoming").map((call) => call.leadId));
  // The lead auto-dial goes to after this one (same rule as nextInQueue).
  const nextId = order === "inplace" ? upcoming[upcoming.findIndex((lead) => lead.id === selected.id) + 1]?.id : upcoming.find((lead) => lead.id !== selected.id)?.id;
  // Keep the lead being called in view as the list scrolls on its own.
  // Scrolls only the lead list (scrollIntoView would scroll the whole page too and push the banner away).
  useEffect(() => {
    const item = document.querySelector<HTMLElement>(".call-list-item.is-selected");
    const list = item?.closest<HTMLElement>(".call-list");
    if (!item || !list) return;
    const top = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
    const filters = list.querySelector<HTMLElement>(".call-list__filters")?.offsetHeight || 0;
    if (top < filters || top + item.offsetHeight > list.clientHeight) list.scrollTop += top - filters - (list.clientHeight - filters) / 3;
  }, [selected.id]);
  const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };
  const isCallback = (lead: Lead) => lead.status === "Follow-up" || /^\d{4}-\d{2}-\d{2}/.test(lead.due);
  const addedAt = (lead: Lead) => Number(lead.id.split("_")[1]) || 0;
  const filtered = upcoming.filter((lead) => view === "all" || (view === "new" ? lead.status === "New" && !isCallback(lead) : isCallback(lead)));
  // Location: by state name, then city (from a "City" column), leads with no state last; calling order breaks ties.
  const place = (lead: Lead) => [leadState(lead)?.[1] || "\uffff", Object.entries(lead.details || {}).find(([key]) => /^(city|town)$/i.test(key.trim()))?.[1]?.trim() || "\uffff"].join("|").toLowerCase();
  const shown = order === "newest" ? [...filtered].sort((left, right) => addedAt(right) - addedAt(left)) : order === "location" ? [...filtered].sort((left, right) => place(left).localeCompare(place(right))) : view === "callbacks" ? [...filtered].sort((left, right) => (left.due || "").localeCompare(right.due || "")) : filtered;
  const queueRows = shown.slice(0, visibleQueue);
  const selectedRow = shown.find((lead) => lead.id === selected.id);
  if (selectedRow && !queueRows.some((lead) => lead.id === selected.id)) queueRows.unshift(selectedRow);
  const counts = { all: upcoming.length, new: upcoming.filter((lead) => lead.status === "New" && !isCallback(lead)).length, callbacks: upcoming.filter(isCallback).length };
  const scriptCampaign = selected.campaigns?.includes(campaign) && (state.campaignSettings?.[campaign]?.script || state.campaignSettings?.[campaign]?.pdf) ? campaign : undefined;
  const script = scriptCampaign ? state.campaignSettings![scriptCampaign] : undefined;
  // Pinned details (picked per campaign by the owner) sit at the top; the rest are grouped as before.
  const pinCampaign = scriptCampaign || selected.campaigns?.[0];
  const pinned = (pinCampaign && state.campaignSettings?.[pinCampaign]?.pinned) || [];
  const pinnedEntries = pinned.map((label) => [label, selected.details?.[label] || ""] as [string, string]).filter(([, value]) => value);
  const groups = groupDetails(Object.fromEntries(Object.entries(selected.details || {}).filter(([label]) => !pinned.includes(label))));
  const togglePin = async (label: string) => {
    const next = pinned.includes(label) ? pinned.filter((item) => item !== label) : [...pinned, label];
    try {
      await api("/api/campaigns/script", { method: "PUT", body: JSON.stringify({ campaign: pinCampaign, pinned: next }) });
      await onRefresh();
    } catch (error) {
      onNotice(errorNotice(error, "Couldn't pin that."));
    }
  };
  const pin = (label: string, name = label) => (pinCampaign && state.me.role === "owner"
    ? <button type="button" className={`pin-button${pinned.includes(label) ? " is-pinned" : ""}`} aria-pressed={pinned.includes(label)} aria-label={`${pinned.includes(label) ? "Unpin" : "Pin"} ${name}`} title={pinned.includes(label) ? `Unpin for ${pinCampaign}` : `Pin to the top for every lead in ${pinCampaign}`} onClick={(event) => { event.preventDefault(); event.stopPropagation(); void togglePin(label); }}><Pin size={13} aria-hidden="true" /></button>
    : null);
  // Whole sections can be pinned too ("@research", "@sources"): they move up under the pinned cards and stay open.
  const section = (key: "@research" | "@sources", title: string, items: [string, string][]) => items.length > 0 && (
    <details className={`call-more${pinned.includes(key) ? " is-pinned-section" : ""}`} open={pinned.includes(key) || undefined}>
      <summary><ChevronRight size={16} aria-hidden="true" /> {title} <small>{items.length}</small>{pin(key, title)}</summary>
      <dl>{items.map(([label, value]) => <div key={label}><dt>{label}{pin(label)}</dt><dd><DetailValue value={value} /></dd></div>)}</dl>
    </details>
  );
  const researchSection = section("@research", "Research", groups.research);
  const sourcesSection = section("@sources", "Sources & history", groups.sources);
  // While calling, clean the script values of this lead and the next 4 in the background (5 at a time, saved once).
  const nextFive = [selected, ...upcoming.filter((lead) => lead.id !== selected.id).slice(0, 4)];
  const pending = state.ai?.ready ? cleanupItems(nextFive, state.campaignSettings || {}, false, campaign) : [];
  const pendingKey = pending.map((item) => `${item.leadId}:${item.variable}:${item.text}`).join("|");
  const asked = useRef(new Set<string>());
  const [cleaning, setCleaning] = useState(false);
  const clean = async (items: typeof pending, force: boolean) => {
    setCleaning(true);
    try {
      await api("/api/ai/clean", { method: "POST", body: JSON.stringify({ items, force }) });
      await onRefresh();
    } catch (error) {
      if (force) onNotice(errorNotice(error, "Couldn't clean the script values."));
    } finally {
      setCleaning(false);
    }
  };
  useEffect(() => {
    // Each value is asked for once per visit; a failure doesn't retry in a loop.
    const fresh = pending.filter((item) => !asked.current.has(`${item.leadId}:${item.variable}:${item.text}`));
    if (!fresh.length) return;
    fresh.forEach((item) => asked.current.add(`${item.leadId}:${item.variable}:${item.text}`));
    void clean(fresh, false);
  }, [pendingKey]);
  const cleanable = Boolean(state.ai?.ready && script?.clean && Object.keys(script.clean).length);
  return (
    <div className="queue-page">
      <DashboardBanner
        setup={setup}
        state={state}
        selected={selected}
        campaign={campaign}
        region={region}
        onRegionChange={(next) => { if (next) setView("all"); onRegionChange(next); }}
        calling={calling}
        onAddLead={onAddLead}
        onQuickCall={onQuickCall}
        onGuide={onGuide}
        onGo={onGo}
        onStart={() => {
          const next = shown[0] || upcoming[0];
          if (next) onSelect(next.id);
          document.querySelector(".call-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      />
      <section className="queue-layout">
        <aside className="call-list" aria-label="Calling queue">
          <div className="call-list__filters">
            <div className="call-list__views" role="group" aria-label="Show">
              {([["all", "All"], ["new", "New"], ["callbacks", "Callbacks"]] as const).map(([key, label]) => (
                <button key={key} type="button" className={view === key ? "is-active" : ""} aria-pressed={view === key} onClick={() => { setView(key); remember("open-dialer-queue-view", key); }}>{label} <small>{counts[key]}</small></button>
              ))}
            </div>
            <select value={order} aria-label="Order" onChange={(event) => { const next = event.target.value as "queue" | "inplace" | "newest" | "location"; setOrder(next); remember("open-dialer-queue-order", next); }}>
              <option value="queue">{view === "callbacks" ? "Soonest first" : "Calling order (called go last)"}</option>
              <option value="inplace">List order (called stay in place)</option>
              <option value="newest">Newest added</option>
              <option value="location">Location (state, then city)</option>
            </select>
          </div>
          {!shown.length && <p className="call-list__empty">{region ? "No leads match this area and view. Try another view or show all areas." : view === "callbacks" ? "No callbacks waiting." : view === "new" ? "No new leads left to call." : "Nothing left to call."}</p>}
          {queueRows.map((lead) => {
            const label = leadLabel(lead);
            const subtitle = leadSubtitle(lead);
            const called = calledBefore(lead, calledIds);
            const due = lead.due && lead.due !== "Unscheduled" ? dueLabel(lead.due) : null;
            const zone = leadZone(lead);
            const isNext = lead.id === nextId && selected.id !== lead.id;
            // Linear-style row: called leads dim with a small check, the next lead gets a dot, local time on the right.
            return (
              <button
                key={lead.id}
                className={`call-list-item${selected.id === lead.id ? " is-selected" : ""}${called ? " is-called" : ""}`}
                aria-current={selected.id === lead.id || undefined}
                onClick={() => onSelect(lead.id)}
              >
                {selected.id === lead.id && <ArrowRight className="call-list-item__arrow" size={14} aria-hidden="true" />}
                <i aria-hidden="true" className="lead-avatar lead-avatar--small"><LeadFace id={lead.id} /></i>
                <span>
                  <b>{isNext && <span className="call-list-item__dot" title="Next" />}{label}</b>
                  {due ? <small className={due.overdue ? "is-overdue" : undefined}>Callback {due.text}</small> : subtitle !== label && <small>{subtitle}</small>}
                </span>
                <span className="call-list-item__side">
                  {zone && <time>{localTime(zone.zone)}</time>}
                  <StageCircle lead={lead} calls={state.calls} called={called} />
                </span>
                {isNext && <span className="sr-only">Next</span>}
              </button>
            );
          })}
          <MoreRows remaining={Math.max(0, shown.length - visibleQueue)} onMore={() => setVisibleQueue((count) => count + 20)} />
        </aside>
        <article className="call-panel">
          {selected.dnc && (
            <div className="call-panel__bar">
              <Status tone="alert">Suppressed</Status>
            </div>
          )}
          <div className="lead-heading">
            <div className="lead-heading__identity">
              <i aria-hidden="true" className="lead-avatar"><LeadFace id={selected.id} /></i>
              <div>
                <h2>{leadLabel(selected)}</h2>
                <p>{leadSubtitle(selected)}</p>
              </div>
            </div>
            <div className="lead-heading__actions">
              <button className="quiet-button" onClick={() => onAddTask(selected)}>
                <ListTodo size={16} aria-hidden="true" /> Add task
              </button>
              <button className="quiet-button" onClick={() => onEdit(selected)}>
                Edit
              </button>
              <button
                className="quiet-button"
                onClick={() => onDnc(selected, !selected.dnc)}
              >
                {selected.dnc ? "Restore calling" : "Do not call"}
              </button>
            </div>
          </div>
          <section className="dial-strip" aria-label="Dial">
            <div className="dial-strip__number">
              <a href={`tel:${selected.phone.replace(/[^\d+]/g, "")}${selected.extension ? `,${selected.extension}` : ""}`}>{formatPhone(selected.phone, selected.extension)}</a>
              <div className="dial-strip__meta">
                <span className="dial-strip__where">{(() => { const zone = leadZone(selected); const hours = leadHours(selected); return zone ? <>{`${localTime(zone.zone)} in ${zone.place}`}{hours && <em className={hours.open ? "is-open" : "is-closed"}>{hours.text}</em>}</> : <button type="button" className="text-link" onClick={() => onEdit(selected)}>Set the state to see local time</button>; })()}</span>
                <select className="status-select" value={selected.status} disabled={selected.dnc} onChange={(event) => onStatus(selected, event.target.value)} aria-label="Pipeline stage">
                  {leadStages.map((stage) => <option key={stage}>{stage}</option>)}
                </select>
                <FollowUpTag lead={selected} calls={state.calls} />
              </div>
              {followUpInfo(selected, state.calls)?.exhausted && (
                <p className="fu-nudge">{followUpLimit} follow-ups with no reply. <button type="button" className="text-link" onClick={() => onStatus(selected, "Lost")}>Move to Lost</button></p>
              )}
            </div>
            <div className="dial-strip__actions">
              <button className="call-button" onClick={() => onPrepare(selected)} disabled={selected.dnc || calling}>
                <Phone size={17} /> {state.connection ? "Call lead" : "Call via Twilio"}
              </button>
              <button type="button" className="icon-button" onClick={() => onCompose(selected, "sms")} aria-label="Send SMS" title="Send SMS"><MessageSquare size={17} /></button>
              <button type="button" className="icon-button" onClick={() => onCompose(selected, "email")} aria-label="Send email" title="Send email"><Mail size={17} /></button>
              <button className="quiet-button" onClick={() => onRecord(selected)}>Log outcome</button>
            </div>
            {(() => {
              const last = state.calls.find((call) => call.leadId === selected.id);
              if (!last || !["In progress", "Didn't connect", "Call ended"].includes(last.outcome)) return null;
              const text = last.outcome === "In progress" ? "Call in progress." : last.note;
              return (
                <div className={`dial-strip__last${last.outcome === "Didn't connect" ? " is-failed" : ""}`} role="status">
                  <p>Last attempt, {new Date(last.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}: {text}</p>
                  {last.outcome === "Didn't connect" && <TwilioWhy callId={last.id} />}
                </div>
              );
            })()}
            <p className="dial-strip__note">
              <LockKeyhole size={14} aria-hidden="true" />
              <span>
                {selected.dnc ? "On the do-not-call list" : "Do-not-call clear"} ·{" "}
                {state.connection ? (
                  usesAppPhone(state.connection)
                    ? `The lead sees ${state.connection.selectedNumber}. You talk through this app's microphone and speaker.`
                    : `The lead sees ${state.connection.selectedNumber}. ${state.connection.bridgeNumber!.startsWith("sip:") ? "Zoiper" : "Your phone"} rings first, then the lead.`
                ) : (
                  <>
                    <button onClick={onSettings}>Connect Twilio</button> to call from here, or dial yourself and log the outcome.
                  </>
                )}
              </span>
            </p>
          </section>
          {pinnedEntries.length > 0 && (
            <dl className="call-pinned" aria-label="Pinned details">
              {pinnedEntries.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}{pin(label)}</dt>
                  <dd>{/^(state|st|state\/province|province)$/i.test(label.trim()) && leadState(selected)
                    ? <><StateFlag lead={selected} />{leadState(selected)![0]} · {leadState(selected)![1]}</>
                    : <DetailValue value={value} />}</dd>
                </div>
              ))}
            </dl>
          )}
          {pinned.includes("@sources") && sourcesSection}
          {pinned.includes("@research") && researchSection}
          {groups.quick.length > 0 && (
            <dl className="call-facts">
              {groups.quick.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}{pin(label)}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <section className="call-script" aria-label="Talking points">
            {realNote(selected) && (
              <div>
                <h3>Note</h3>
                <p>{realNote(selected)}</p>
              </div>
            )}
            {groups.say.map(([label, value]) => (
              <div key={label}>
                <h3>{label}{pin(label)}</h3>
                <p>{value}</p>
              </div>
            ))}
            {!realNote(selected) && !groups.say.length && !pinnedEntries.length && <p className="call-script__empty">No talking points yet. <button type="button" className="text-link" onClick={() => onEdit(selected)}>Add a note</button></p>}
          </section>
          {(() => {
            const lines = automationSteps("lead", selected, state.automations, state.campaignSettings || {}).flatMap(({ campaign, step }) => (step.type === "say" && step.text.trim() ? [{ campaign, text: step.text }] : []));
            return lines.length > 0 && (
              <section className="automation-lines" aria-label="From your automations">
                {lines.map((line, index) => <blockquote className="script-say" key={index}><ScriptInline text={line.text} lead={selected} variables={scriptMappings(state.campaignSettings?.[line.campaign])} /></blockquote>)}
              </section>
            );
          })()}
          {scriptCampaign && script && (
            <details className="call-more call-script-full" open>
              <summary><ChevronRight size={16} aria-hidden="true" /> Script <small>{scriptCampaign}</small></summary>
              <div className="call-script-full__body">
                <div className="call-script-full__tools">
                  {script.pdf && <button type="button" className="quiet-button" onClick={() => onOpenPdf(scriptCampaign)}><FileText size={16} aria-hidden="true" /> Open {script.pdf.name}</button>}
                  <button type="button" className="quiet-button" onClick={() => onEditScript(scriptCampaign)}>Edit script</button>
                  {cleanable && <button type="button" className="quiet-button" disabled={cleaning} onClick={() => void clean(cleanupItems([selected], state.campaignSettings || {}, true, campaign), true)}><Sparkles size={16} aria-hidden="true" /> {cleaning ? "Cleaning…" : "Regenerate"}</button>}
                </div>
                {script.script && <ScriptView text={script.script} lead={selected} variables={scriptMappings(script)} />}
                {script.pdf && !script.script && <PdfPages campaign={scriptCampaign} />}
              </div>
            </details>
          )}
          {!pinned.includes("@research") && researchSection}
          {!pinned.includes("@sources") && sourcesSection}
        </article>
      </section>
    </div>
  );
}

function LeadList({
  leads,
  onOpen,
  onImport,
  onDncList,
  calls,
  onEdit,
  onDelete,
  onTag,
  team,
  onAssign,
  campaigns,
  initialSegment,
  onCampaign,
  onStatus,
}: {
  leads: Lead[];
  calls: CallRecord[];
  onEdit: (lead: Lead) => void;
  onDelete: (ids: string[]) => Promise<void>;
  onTag: (ids: string[], campaign: string) => Promise<boolean>;
  team: Member[];
  onAssign: (ids: string[], userId: string) => Promise<boolean>;
  campaigns: string[];
  initialSegment: "all" | "to-call" | "try-again" | "follow-up" | "closed";
  onCampaign: (name: string) => void;
  onStatus: (lead: Lead, status: string) => void;
  onOpen: (id: string) => void;
  onImport: () => void;
  onDncList: () => void;
}) {
  const [query, setQuery] = useState("");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(20);
  const [tagName, setTagName] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [sort, setSort] = useState<"newest" | "name">("newest");
  const [segment, setSegment] = useState<
    "all" | "to-call" | "try-again" | "follow-up" | "closed"
  >(initialSegment);
  useEffect(() => setVisibleCount(20), [query, sort, segment, leads.length, leads[0]?.id]);
  const calledIds = new Set(calls.filter((call) => call.direction !== "incoming").map((call) => call.leadId));
  const groups = {
    // New splits by call history: never called vs called without reaching anyone.
    "to-call": leads.filter((lead) => !lead.dnc && lead.status === "New" && !calledBefore(lead, calledIds)),
    "try-again": leads.filter((lead) => !lead.dnc && lead.status === "New" && calledBefore(lead, calledIds)),
    "follow-up": leads.filter((lead) => !lead.dnc && ["Follow-up", "Meeting booked"].includes(lead.status)),
    closed: leads.filter((lead) => lead.dnc || ["Won", "Lost"].includes(lead.status)),
  };
  const tabs = [
    { key: "all" as const, icon: Users, label: "All leads", detail: "Every active prospect", count: leads.length },
    { key: "to-call" as const, icon: Phone, label: "To call", detail: "New, not called yet", count: groups["to-call"].length },
    { key: "try-again" as const, icon: RotateCcw, label: "Try again", detail: "Called, no one reached yet", count: groups["try-again"].length },
    { key: "follow-up" as const, icon: CalendarClock, label: "Follow up", detail: "Follow-ups and meetings", count: groups["follow-up"].length },
    { key: "closed" as const, icon: Ban, label: "Closed", detail: "Won, lost or do not call", count: groups.closed.length },
  ];
  const visibleLeads = (segment === "all" ? leads : groups[segment])
    .filter((lead) => [lead.name, lead.company, lead.role, lead.phone, lead.status, lead.note, ...Object.values(lead.details || {})].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
    .sort((left, right) => sort === "name" ? leadLabel(left).localeCompare(leadLabel(right)) : 0);
  const shownLeads = visibleLeads.slice(0, visibleCount);
  const lastCall = new Map<string, CallRecord>();
  for (const call of calls) if (!lastCall.has(call.leadId)) lastCall.set(call.leadId, call);
  const picked = visibleLeads.filter((lead) => checked.has(lead.id));
  const allPicked = shownLeads.length > 0 && shownLeads.every((lead) => checked.has(lead.id));
  const toggle = (id: string) => setChecked((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const tagPicked = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tagName.trim()) return;
    if (await onTag(picked.map((lead) => lead.id), tagName)) {
      setChecked(new Set());
      setTagName("");
    }
  };
  const removePicked = async () => {
    if (!window.confirm(`Delete ${picked.length} lead${picked.length === 1 ? "" : "s"}? This cannot be undone.`)) return;
    await onDelete(picked.map((lead) => lead.id));
    setChecked(new Set());
  };

  return (
    <section className="lead-workspace">
      <section className="lead-records" aria-label="Lead list">
      <header className="lead-records__heading"><div><h2>Lead list</h2><p>{leads.length} {leads.length === 1 ? "lead" : "leads"} · {shownLeads.length} shown</p></div></header>
      <div className="lead-buckets" role="group" aria-label="Lead status">
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab.key}
            aria-pressed={segment === tab.key}
            className={segment === tab.key ? "lead-bucket is-active" : "lead-bucket"}
            onClick={() => setSegment(tab.key)}
          >
            <span>{tab.label}</span>
            <strong>{tab.count}</strong>
          </button>
        ))}
      </div>

      <div className="lead-toolbar">
        <label className="lead-search">
          <Search size={18} aria-hidden="true" />
          <span className="sr-only">Search leads</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search leads…"
          />
        </label>
        <div className="lead-toolbar__actions">
          <button className="toolbar-button" type="button" aria-expanded={filterOpen} onClick={() => setFilterOpen((open) => !open)}>
            <Filter size={16} /> Filters
          </button>
          <button className="toolbar-button toolbar-button--select" type="button" onClick={() => setSort((current) => current === "newest" ? "name" : "newest")}>
            {sort === "newest" ? "Newest first" : "Name A–Z"} <ChevronRight size={15} />
          </button>
          <button className="toolbar-button" type="button" onClick={onImport}>
            <FileUp size={16} /> Import CSV
          </button>
          <button className="toolbar-button" type="button" onClick={() => exportLeads(visibleLeads, "open-dialer-leads.csv")} disabled={!visibleLeads.length}>
            Export
          </button>
          <button className="toolbar-button" type="button" onClick={onDncList}>
            DNC list
          </button>
        </div>
      </div>
      {picked.length > 0 && (
        <div className="lead-bulk-bar" role="region" aria-label="Selected leads">
          <b>{picked.length} selected</b>
          <form className="lead-bulk-tag" onSubmit={(event) => void tagPicked(event)}>
            <input value={tagName} onChange={(event) => setTagName(event.target.value)} placeholder="Campaign name" list="bulk-campaign-options" autoComplete="off" aria-label="Campaign for the selected leads" />
            <datalist id="bulk-campaign-options">{campaigns.map((name) => <option key={name} value={name} />)}</datalist>
            <button type="submit" className="toolbar-button" disabled={!tagName.trim()}><Tag size={16} aria-hidden="true" /> Add to campaign</button>
          </form>
          {team.length > 1 && (
            <select className="lead-bulk-assign" value="" aria-label="Assign the selected leads" onChange={(event) => { const value = event.target.value; if (value) void onAssign(picked.map((lead) => lead.id), value === "none" ? "" : value).then((done) => done && setChecked(new Set())); }}>
              <option value="">Assign to…</option>
              {team.map((member) => <option key={member.id} value={member.id}>{member.name}{member.role === "owner" ? " (manager)" : ""}</option>)}
              <option value="none">No one (managers only)</option>
            </select>
          )}
          <button type="button" className="toolbar-button" onClick={() => exportLeads(picked, "open-dialer-selected-leads.csv")}>Export selected</button>
          <button type="button" className="toolbar-button danger-button" onClick={() => void removePicked()}>Delete selected</button>
          <button type="button" className="toolbar-button" onClick={() => setChecked(new Set())}>Clear</button>
        </div>
      )}
      {filterOpen && <div className="lead-filter-menu" role="group" aria-label="Filter leads by status">{tabs.map((tab) => <button className={segment === tab.key ? "is-active" : ""} key={tab.key} type="button" onClick={() => { setSegment(tab.key); setFilterOpen(false); }}>{tab.label}</button>)}</div>}

      <div className="lead-table-wrap">
        <table className="lead-list-table">
          <colgroup>
            <col className="lead-col--select" />
            <col className="lead-col--prospect" />
            <col className="lead-col--contact" />
            <col className="lead-col--status" />
            <col className="lead-col--last-call" />
            <col className="lead-col--email" />
            <col className="lead-col--actions" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col"><input type="checkbox" aria-label="Select all visible leads" checked={allPicked} onChange={() => setChecked((current) => { const next = new Set(current); for (const lead of shownLeads) { if (allPicked) next.delete(lead.id); else next.add(lead.id); } return next; })} /></th>
              <th scope="col">Prospect</th>
              <th scope="col">Contact</th>
              <th scope="col">Status</th>
              <th scope="col">Last call</th>
              <th scope="col">Campaign</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {shownLeads.map((lead) => {
              const tag = lead.dnc ? "do not call" : lead.due && !["Unscheduled", "Won", "Lost", "Follow up"].includes(lead.due) ? `next: ${lead.due.replace("T", " ")}` : lead.status.toLowerCase();
              const statusLabel = lead.dnc ? "DNC" : lead.status;
              const latest = lastCall.get(lead.id);
              return (
                <tr key={lead.id}>
                <td><input type="checkbox" aria-label={`Select ${leadLabel(lead)}`} checked={checked.has(lead.id)} onChange={() => toggle(lead.id)} /></td>
                <td>
                  <button className="prospect-button" type="button" onClick={() => onOpen(lead.id)}>
                    <span className="prospect-identity">
                      <i aria-hidden="true" className="lead-avatar"><LeadFace id={lead.id} /></i>
                      <span>
                        <b>{leadLabel(lead)}</b>
                        <small>{leadSubtitle(lead)}</small>
                        <em>{tag}</em>
                      </span>
                    </span>
                  </button>
                </td>
                <td>
                  <span className="contact-phone">{formatPhone(lead.phone, lead.extension)}</span>
                  <small>{(() => { const zone = leadZone(lead); return zone ? `${localTime(zone.zone)} in ${zone.place}` : <button type="button" className="text-link" onClick={() => onEdit(lead)}>Set the state</button>; })()}</small>
                </td>
                <td>
                  {/* The stage pill opens the stage list: the native select sits invisibly over it. */}
                  <span className={`lead-status-menu ${lead.dnc || lead.status === "Lost" ? "lead-status is-dnc" : lead.status === "Won" ? "lead-status is-ready" : "lead-status"}`}>
                    {!lead.dnc && <Plus size={13} aria-hidden="true" />}
                    {statusLabel}
                    {!lead.dnc && (
                      <select value={lead.status} onChange={(event) => onStatus(lead, event.target.value)} aria-label={`Stage for ${leadLabel(lead)}`}>
                        {leadStages.map((option) => <option key={option}>{option}</option>)}
                      </select>
                    )}
                  </span>
                  <FollowUpTag lead={lead} calls={calls} />
                </td>
                <td><span className="next-step">{latest ? <>{latest.outcome}<small>{new Date(latest.at).toLocaleDateString()}</small></> : "Not yet"}</span></td>
                <td>{lead.campaigns?.length ? <span className="campaign-tags">{lead.campaigns.map((name, index) => <span key={name}>{index > 0 && ", "}<button type="button" className="text-link" onClick={() => onCampaign(name)} title={`Show only ${name}`}>{name}</button></span>)}</span> : <span className="empty-cell">—</span>}{team.length > 1 && <small className="lead-assignee">{team.find((member) => member.id === lead.assignedTo)?.name || "Unassigned"}</small>}</td>
                <td className="lead-row-actions">
                  <button type="button" onClick={() => onEdit(lead)}>Edit</button>
                  <button type="button" onClick={() => onOpen(lead.id)}>View</button>
                </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visibleLeads.length && (
          <div className="lead-list-empty">
            <Search size={19} /> No leads match this view.
            {query.trim() && <button type="button" className="text-link" onClick={() => setQuery("")}>Clear search</button>}
            {segment !== "all" && <button type="button" className="text-link" onClick={() => setSegment("all")}>Show all leads</button>}
          </div>
        )}
      </div>
      <footer className="lead-pagination">
        <span>Showing <b>{shownLeads.length}</b> of {visibleLeads.length} leads</span>
        <MoreRows remaining={visibleLeads.length - shownLeads.length} onMore={() => setVisibleCount((count) => count + 20)} />
      </footer>
      </section>
    </section>
  );
}

// "2026-11-21T10:00" reads as "Tomorrow, 10:00 AM"; free text like "Follow up" stays as typed.
function dueLabel(due: string) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(due)) return { text: due && due !== "Unscheduled" ? due : "No date", overdue: false };
  const at = new Date(due);
  const today = new Date();
  const days = Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000);
  const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(at);
  const time = due.includes("T") ? `, ${new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(at)}` : "";
  return { text: `${day}${time}`, overdue: at.getTime() < Date.now() };
}

function FollowUps({
  leads,
  allLeads,
  calls,
  tasks,
  onOpenTask,
  onQuickAdd,
  onChangeTask,
  done,
  onToggle,
  onSelect,
}: {
  leads: Lead[];
  allLeads: Lead[];
  calls: CallRecord[];
  tasks: Task[];
  onOpenTask: (task: Task) => void;
  onQuickAdd: (fields: TaskFields) => Promise<void>;
  onChangeTask: (task: Task, change: { done: boolean } | "delete") => void;
  done: Lead[];
  onToggle: (lead: Lead, done: boolean) => void;
  onSelect: (id: string) => void;
}) {
  const [taskLimits, setTaskLimits] = useState<Record<string, number>>({});
  const moreTasks = (key: string) => setTaskLimits((limits) => ({ ...limits, [key]: (limits[key] || 20) + 20 }));
  const leadOption = (lead: Lead) => `${leadLabel(lead)} · ${lead.company}`;
  const [addOpen, setAddOpen] = useState(() => { try { return localStorage.getItem("open-dialer-task-add") !== "folded"; } catch { return true; } });
  const toggleAdd = () => setAddOpen((open) => { try { localStorage.setItem("open-dialer-task-add", open ? "folded" : "open"); } catch {} return !open; });
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [leadText, setLeadText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const quickAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const lead = leadText.trim() ? allLeads.find((item) => leadOption(item) === leadText.trim()) : null;
    if (leadText.trim() && !lead) return setFormError("Pick the lead from the list, or leave it empty.");
    setFormError(null);
    try {
      await onQuickAdd({ title, details: "", due, leadId: lead?.id || null });
      setTitle("");
      setDue("");
      setLeadText("");
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Could not add the task.");
    }
  };
  // Dated first, soonest on top; undated after.
  const soonest = (left: string, right: string) => (/^\d{4}-/.test(left) ? new Date(left).getTime() : Infinity) - (/^\d{4}-/.test(right) ? new Date(right).getTime() : Infinity);
  const open = [...leads].sort((left, right) => soonest(left.due, right.due));
  // The app's own tasks are grouped: one for booked meetings (they have a set time, so they come first), one for callbacks.
  const groups = [
    { key: "meetings", title: (count: number) => `${count} booked meeting${count === 1 ? "" : "s"}`, leads: open.filter((lead) => lead.status === "Meeting booked"), icon: CalendarClock, startOpen: true },
    { key: "callbacks", title: (count: number) => `Call back ${count} lead${count === 1 ? "" : "s"}`, leads: open.filter((lead) => lead.status !== "Meeting booked"), icon: PhoneOutgoing, startOpen: true },
  ].filter((group) => group.leads.length);
  const mine = tasks.filter((task) => !task.doneAt).sort((left, right) => soonest(left.due, right.due) || right.createdAt.localeCompare(left.createdAt));
  const leadById = new Map(allLeads.map((lead) => [lead.id, lead]));
  // Done recently: your tasks and callbacks together, newest first.
  const finished = [
    ...tasks.filter((task) => task.doneAt).map((task) => ({ key: task.id, at: task.doneAt!, label: task.title, undo: () => onChangeTask(task, { done: false }) })),
    ...done.map((lead) => ({ key: lead.id, at: lead.taskDone!.at, label: leadLabel(lead), undo: () => onToggle(lead, false) })),
  ].sort((left, right) => right.at.localeCompare(left.at)).slice(0, 12);
  return (
    <section className="tasks-page">
      <div className="tasks-main">
        <div className="tasks-open">
          <header>
            <h2>To do</h2>
            <span className="tasks-open__tools">
              <span>{mine.length + open.length}</span>
              <button type="button" className="icon-button" onClick={toggleAdd} aria-expanded={addOpen} aria-label={addOpen ? "Hide the add row" : "Show the add row"} title={addOpen ? "Hide the add row" : "Show the add row"}>
                <ChevronDown size={18} className={addOpen ? "is-flipped" : undefined} />
              </button>
            </span>
          </header>
          {addOpen && (
            <form className="task-add" onSubmit={(event) => void quickAdd(event)}>
              <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Add a task" aria-label="Task" maxLength={200} required />
              <TaskDuePicker value={due} onChange={setDue} />
              <input value={leadText} onChange={(event) => setLeadText(event.target.value)} placeholder="Lead (optional)" aria-label="Lead (optional)" list="task-lead-options" autoComplete="off" />
              <datalist id="task-lead-options">{allLeads.map((lead) => <option key={lead.id} value={leadOption(lead)} />)}</datalist>
              <button type="submit" className="primary-button" disabled={!title.trim()}><Plus size={16} aria-hidden="true" /> Add</button>
              {formError && <p className="form-error" role="alert">{formError}</p>}
            </form>
          )}
          {mine.slice(0, taskLimits.mine || 20).map((task) => {
            const lead = task.leadId ? leadById.get(task.leadId) : undefined;
            const when = task.due ? dueLabel(task.due) : null;
            return (
              <article className="task-item" key={task.id}>
                <button type="button" className="task-item__body" onClick={() => onOpenTask(task)}>
                  <b>{task.title}</b>
                  {lead && <small>{leadOption(lead)}</small>}
                </button>
                {when ? <span className={`task-item__due${when.overdue ? " is-overdue" : ""}`}><CalendarClock size={16} aria-hidden="true" />{when.text}</span> : <span />}
                <button type="button" className="icon-button" onClick={() => onChangeTask(task, "delete")} aria-label={`Delete "${task.title}"`}><Trash2 size={16} /></button>
                <CompletingCheckbox onDone={() => onChangeTask(task, { done: true })} label={`Mark "${task.title}" done`} />
              </article>
            );
          })}
          <MoreRows remaining={Math.max(0, mine.length - (taskLimits.mine || 20))} onMore={() => moreTasks("mine")} />
          {groups.map((group) => {
            const overdue = group.leads.filter((lead) => dueLabel(lead.due).overdue).length;
            const next = group.leads.find((lead) => /^\d{4}-/.test(lead.due));
            return (
              <details className="task-group" key={group.key} open={group.startOpen}>
                <summary>
                  <group.icon size={18} aria-hidden="true" />
                  <b>{group.title(group.leads.length)}</b>
                  <span className={`task-item__due${overdue ? " is-overdue" : ""}`}>{overdue ? `${overdue} overdue` : next ? `Next: ${dueLabel(next.due).text}` : ""}</span>
                  <ChevronRight size={18} aria-hidden="true" className="task-group__chevron" />
                </summary>
                {group.leads.slice(0, taskLimits[group.key] || 20).map((lead) => {
                  const when = dueLabel(lead.due);
                  return (
                    <article className="task-item" key={lead.id}>
                      <button type="button" className="task-item__body" onClick={() => onSelect(lead.id)}>
                        <b>{leadLabel(lead)}</b>
                        <small>{[leadSubtitle(lead), realNote(lead)].filter(Boolean).join(" · ")}</small>
                        <FollowUpTag lead={lead} calls={calls} />
                      </button>
                      <span className={`task-item__due${when.overdue ? " is-overdue" : ""}`}><CalendarClock size={16} aria-hidden="true" />{when.text}</span>
                      <button type="button" className="icon-button" onClick={() => onSelect(lead.id)} aria-label={`Open ${leadLabel(lead)}`}><ChevronRight size={18} /></button>
                      <CompletingCheckbox onDone={() => onToggle(lead, true)} label={`Mark ${leadLabel(lead)} done`} />
                    </article>
                  );
                })}
                <MoreRows remaining={Math.max(0, group.leads.length - (taskLimits[group.key] || 20))} onMore={() => moreTasks(group.key)} />
              </details>
            );
          })}
          {!mine.length && !groups.length && <p className="tasks-done__empty">Nothing to do. Add a task with the button above, or log a callback or meeting on a call.</p>}
        </div>
      </div>
      <aside className="tasks-done" aria-label="Done recently">
        <header><h2>Done recently</h2><span>{finished.length}</span></header>
        {finished.map((item) => (
          <article className="task-done" key={item.key}>
            <span>
              <b>{item.label}</b>
              <small>Done {dueLabel(item.at).text}</small>
            </span>
            <input type="checkbox" checked onChange={item.undo} aria-label={`Undo ${item.label}`} />
          </article>
        ))}
        {!finished.length && <p className="tasks-done__empty">Checked-off tasks land here.</p>}
      </aside>
    </section>
  );
}

// A quick look at one lead from the board: who they are, where they stand, what was said. Stage changes here
// also cover keyboard and touch, where dragging doesn't work.
function LeadPeek({ lead, calls, onClose, onMove, onEdit, onCall, onAddTask }: { lead: Lead; calls: CallRecord[]; onClose: () => void; onMove: (lead: Lead, stage: string) => void; onEdit: (lead: Lead) => void; onCall: (id: string) => void; onAddTask: (lead: Lead) => void }) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  const zone = leadZone(lead);
  const due = lead.due && !["Unscheduled", "Won", "Lost", "Suppressed"].includes(lead.due) ? dueLabel(lead.due) : null;
  const history = calls.filter((call) => call.leadId === lead.id).sort((left, right) => right.at.localeCompare(left.at)).slice(0, 3);
  const details = Object.entries(lead.details || {}).filter(([, value]) => value?.trim());
  return (
    <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="lead-form lead-peek" role="dialog" aria-modal="true" aria-labelledby="lead-peek-title">
        <button type="button" className="close-button" onClick={onClose} aria-label="Close" autoFocus><X /></button>
        <header>
          <h2 id="lead-peek-title">{leadLabel(lead)}</h2>
          {leadSubtitle(lead) && <p>{leadSubtitle(lead)}</p>}
        </header>
        <dl className="lead-peek__facts">
          <div><dt>Phone</dt><dd>{formatPhone(lead.phone, lead.extension)}{lead.dnc && <em> · Do not call</em>}{zone && <small>{localTime(zone.zone)} in {zone.place}</small>}</dd></div>
          <div><dt>Stage</dt><dd><select value={lead.status} onChange={(event) => onMove(lead, event.target.value)} aria-label="Stage">{leadStages.map((option) => <option key={option}>{option}</option>)}</select></dd></div>
          {due && <div><dt>Next step</dt><dd className={due.overdue ? "is-overdue" : undefined}>{due.text}</dd></div>}
          {!!lead.value && <div><dt>Deal value</dt><dd>${lead.value.toLocaleString()}</dd></div>}
          {!!lead.campaigns?.length && <div><dt>Campaign</dt><dd>{lead.campaigns.join(", ")}</dd></div>}
        </dl>
        {realNote(lead) && <section className="lead-peek__block"><h3>Note</h3><p>{realNote(lead)}</p></section>}
        <section className="lead-peek__block">
          <h3>Recent calls</h3>
          {history.length ? (
            <ul>{history.map((call) => <li key={call.id}><b>{call.outcome}</b> <small>{dueLabel(call.at).text}</small>{call.note && <p>{call.note}</p>}</li>)}</ul>
          ) : <p>Not called yet.</p>}
        </section>
        {!!details.length && (
          <details className="lead-peek__block">
            <summary>From the import ({details.length})</summary>
            <dl className="lead-peek__facts">{details.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
          </details>
        )}
        <div className="lead-peek__actions">
          <button type="button" className="quiet-button" onClick={() => onAddTask(lead)}><ListTodo size={16} aria-hidden="true" /> Add task</button>
          <button type="button" className="quiet-button" onClick={() => onEdit(lead)}>Edit</button>
          <button type="button" className="primary-button" onClick={() => onCall(lead.id)} disabled={lead.dnc}><Phone size={16} aria-hidden="true" />Open in dialer</button>
        </div>
      </div>
    </div>
  );
}

// ---- Call scripts ----
// Pasted scripts use a few plain-text markers and render like the district call script:
//   # Section            ## Branch heading        > What you say (a "say this" box)
//   Label:               Note: call-flow note     Example: a muted example
//   - list item          lines indented by 2 spaces sit inside a branch
//   **bold**             {{variable}} fills in from the lead on a call (each campaign maps its own variables)
const scriptHelp = "# Section · ## Branch · > What you say · Label: · Note: · Example: · - list · indent 2 spaces for a branch · {{variable}} fills in";

// ---- Script variables ----
// A script names its own variables, like {{fact}}. Each campaign says where each one comes from: a lead field
// ("name", "first_name", "company", "state", "phone", "role") or a CSV column kept as a lead detail ("detail:Short fact").
// Without a choice, common names are matched for you; anything else stays highlighted until you map it.
const variablePattern = /\{\{\s*([^{}]+?)\s*\}\}/g;
function scriptVariables(text: string) {
  return [...new Set([...text.matchAll(variablePattern)].map((match) => match[1].trim()))];
}
const variableFields: [string, string][] = [["name", "Contact name"], ["first_name", "First name"], ["company", "Organization"], ["state", "State"], ["phone", "Phone"], ["role", "Role"]];
const simplify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
// The source a variable gets when nobody picked one: a lead field by its usual names, or a detail column of the same name.
function guessVariable(name: string, detailKeys: string[]) {
  const key = simplify(name);
  if (/^(firstname|first)$/.test(key)) return "first_name";
  if (/^(name|fullname|contact|contactname|theirname|ownername|owner)$/.test(key)) return "name";
  if (/^(company|companyname|district|districtname|organization|organisation|business|businessname|schooldistrict|schoolsystem)$/.test(key)) return "company";
  if (/^(state|province)$/.test(key)) return "state";
  if (/^(phone|phonenumber|number)$/.test(key)) return "phone";
  if (/^(role|title|jobtitle)$/.test(key)) return "role";
  const column = detailKeys.find((label) => simplify(label) === key);
  return column ? `detail:${column}` : "";
}
function variableValue(source: string, lead: Lead) {
  if (source === "first_name") return lead.name ? lead.name.replace(/^(dr|mr|mrs|ms|mx)\.?\s+/i, "").split(/\s+/)[0] : "";
  if (source === "name") return lead.name || "";
  if (source === "company") return lead.company && lead.company !== "Unassigned" ? lead.company : "";
  if (source === "state") return leadState(lead)?.[1] || "";
  if (source === "phone") return formatPhone(lead.phone, lead.extension);
  if (source === "role") return lead.role && lead.role !== "Contact" ? lead.role : "";
  if (source.startsWith("detail:")) return lead.details?.[source.slice(7)]?.trim() || "";
  return "";
}
function scriptMappings(config: CampaignSettings | undefined) {
  return { ...config?.variables, ...Object.fromEntries(Object.entries(config?.smartVariables || {}).map(([name, value]) => [name, `smart:${JSON.stringify(value)}`])) };
}
function smartForLead(config: SmartVariable, lead: Lead | undefined, now = new Date()) {
  const field = lead && config.field ? variableValue(config.field, lead) : "";
  let hours: ReturnType<typeof hoursStatus> | null = null;
  if (lead && config.source === "open") {
    const zone = leadZone(lead)?.zone;
    const text = Object.entries(lead.details || {}).find(([key]) => /hours|opening|open time|working time/i.test(key))?.[1];
    const week = text ? parseHours(text) : null;
    if (zone && week) { const clock = nowIn(zone, now); if (week.has(clock.day)) hours = hoursStatus(week, clock.day, clock.minute); }
  }
  return smartValue(config, now, lead ? leadZone(lead)?.zone : undefined, field, hours ? (hours.open ? "Open" : "Closed") : "Unknown", (name) => smartLeadField(lead, name));
}
function smartLeadField(lead: Lead | undefined, name: string) {
  if (!lead) return "";
  const known = variableFields.find(([key, label]) => key.toLowerCase() === name.toLowerCase() || label.toLowerCase() === name.toLowerCase());
  if (known) return variableValue(known[0], lead);
  return Object.entries(lead.details || {}).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] || "";
}
function rawVariable(name: string, lead: Lead | undefined, variables: Record<string, string> | undefined) {
  const configured = variables?.[name];
  if (configured?.startsWith("smart:")) {
    try { return smartForLead(JSON.parse(configured.slice(6)), lead); } catch { return ""; }
  }
  if (!lead) return "";
  const source = variables?.[name] || guessVariable(name, Object.keys(lead.details || {}));
  return source ? variableValue(source, lead) : "";
}
// The AI-cleaned version when there is one for this exact value, else the value as imported.
function fillVariable(name: string, lead: Lead | undefined, variables: Record<string, string> | undefined) {
  const raw = rawVariable(name, lead, variables);
  const spoken = variables?.[name]?.startsWith("smart:") ? undefined : lead?.spoken?.[name];
  return spoken && spoken.from === raw ? spoken.text : raw;
}
// The campaign whose script a lead's call screen shows: its first campaign with a script.
// A campaign's scripts; one saved before campaigns could hold several counts as "Script 1" (the server does the same).
function campaignScripts(settings: CampaignSettings): CampaignScript[] {
  if (settings.scripts?.length) return settings.scripts;
  return settings.script ? [{ id: "s1", name: "Script 1", script: settings.script }] : [];
}

function scriptCampaignOf(lead: Lead, settings: Record<string, CampaignSettings>) {
  return lead.campaigns?.find((name) => settings[name]?.script || settings[name]?.pdf);
}

function bookingCriteriaFor(lead: Lead, settings: Record<string, CampaignSettings>) {
  const campaign = scriptCampaignOf(lead, settings) || lead.campaigns?.[0] || "";
  return settings[campaign]?.bookingCriteria || [];
}
// What still needs AI cleanup for these leads: variables with an example or notes whose value has no cleaned version yet.
function cleanupItems(leads: Lead[], settings: Record<string, CampaignSettings>, force = false, selectedCampaign?: string) {
  return leads.flatMap((lead) => {
    const campaign = selectedCampaign ? (lead.campaigns?.includes(selectedCampaign) && settings[selectedCampaign]?.script ? selectedCampaign : undefined) : scriptCampaignOf(lead, settings);
    const config = campaign ? settings[campaign] : undefined;
    return Object.keys(config?.clean || {}).flatMap((variable) => {
      const text = rawVariable(variable, lead, config!.variables);
      return text && (force || lead.spoken?.[variable]?.from !== text) ? [{ leadId: lead.id, campaign: campaign!, variable, text }] : [];
    });
  });
}

function ScriptInline({ text, lead, variables }: { text: string; lead?: Lead; variables?: Record<string, string> }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|\{\{[^{}]+\}\})/).map((part, index) => {
        if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={index}>{part.slice(2, -2)}</strong>;
        if (/^\{\{[^{}]+\}\}$/.test(part)) {
          const name = part.slice(2, -2).trim();
          const value = fillVariable(name, lead, variables);
          return <mark key={index} className={value ? "script-fill" : "script-slot"} title={value ? `{{${name}}}` : `No value for {{${name}}} on this lead`}>{value || `{{${name}}}`}</mark>;
        }
        return part;
      })}
    </>
  );
}

function ScriptView({ text, lead, variables }: { text: string; lead?: Lead; variables?: Record<string, string> }) {
  const [, setClock] = useState(0);
  useEffect(() => { const timer = window.setInterval(() => setClock((value) => value + 1), 30_000); return () => window.clearInterval(timer); }, []);
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flushList = () => {
    if (list.length) blocks.push(<ul key={`list-${blocks.length}`}>{list.map((item, index) => <li key={index}><ScriptInline text={item} lead={lead} variables={variables} /></li>)}</ul>);
    list = [];
  };
  // "If {{variable}} rule:" and "Otherwise:" pick which indented block is said for this lead. A chain of them
  // shows the first match (or Otherwise); with no lead (a preview), every block shows under its rule.
  let chainMatched: boolean | null = null;
  const indented = (text: string | undefined) => /^(\s{2,}|\t)\S/.test(text || "");
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    const condition = indented(raw) ? null : parseCondition(raw);
    const otherwise = !condition && chainMatched !== null && !indented(raw) && isOtherwise(raw);
    if (condition || otherwise) {
      flushList();
      const body: string[] = [];
      while (index + 1 < lines.length && (indented(lines[index + 1]) || (!lines[index + 1].trim() && indented(lines[index + 2])))) body.push(lines[++index].replace(/^(\s{2}|\t)/, ""));
      const matches: boolean = condition ? !chainMatched && checkCondition(condition, lead ? rawVariable(condition.variable, lead, variables) : "") : !chainMatched;
      if (condition) chainMatched = Boolean(chainMatched) || matches;
      else chainMatched = null;
      if (lead ? matches : true) blocks.push(
        <div className="script-branch script-if" key={`if-${index}`}>
          <small className="script-if__rule">{condition ? `Because ${describeCondition(condition)}` : "Otherwise"}</small>
          <ScriptView text={body.join("\n")} lead={lead} variables={variables} />
        </div>,
      );
      continue;
    }
    if (raw.trim() && !indented(raw)) chainMatched = null;
    // A run of indented lines is a branch: rendered the same way, inside an indented rule.
    if (/^(\s{2,}|\t)\S/.test(raw)) {
      flushList();
      const branch: string[] = [];
      while (index < lines.length && (/^(\s{2,}|\t)\S/.test(lines[index]) || (!lines[index].trim() && /^(\s{2,}|\t)\S/.test(lines[index + 1] || "")))) branch.push(lines[index++].replace(/^(\s{2}|\t)/, ""));
      index -= 1;
      blocks.push(<div className="script-branch" key={`branch-${index}`}><ScriptView text={branch.join("\n")} lead={lead} variables={variables} /></div>);
      continue;
    }
    const line = raw.trim();
    if (/^[-*]\s+/.test(line)) { list.push(line.replace(/^[-*]\s+/, "")); continue; }
    flushList();
    if (!line) continue;
    const key = `line-${index}`;
    if (/^##\s+/.test(line)) blocks.push(<h4 className="script-sub" key={key}><ScriptInline text={line.replace(/^##\s+/, "")} lead={lead} variables={variables} /></h4>);
    else if (/^#\s+/.test(line)) blocks.push(<h3 className="script-section" key={key}><ScriptInline text={line.replace(/^#\s+/, "")} lead={lead} variables={variables} /></h3>);
    else if (/^>\s?/.test(line)) blocks.push(<blockquote className="script-say" key={key}><ScriptInline text={line.replace(/^>\s?/, "")} lead={lead} variables={variables} /></blockquote>);
    else if (/^["“].+["”]$/.test(line)) blocks.push(<blockquote className="script-say" key={key}><ScriptInline text={line.slice(1, -1)} lead={lead} variables={variables} /></blockquote>);
    else if (/^(note|flow):\s*/i.test(line)) blocks.push(<blockquote className="script-note" key={key}><ScriptInline text={line.replace(/^(note|flow):\s*/i, "")} lead={lead} variables={variables} /></blockquote>);
    else if (/^example:\s*/i.test(line)) blocks.push(<p className="script-example" key={key}><ScriptInline text={line} lead={lead} variables={variables} /></p>);
    else if (line.endsWith(":") && line.length <= 70 && !/[.!?]\s/.test(line)) blocks.push(<p className="script-label" key={key}><ScriptInline text={line.slice(0, -1)} lead={lead} variables={variables} /></p>);
    else blocks.push(<p key={key}><ScriptInline text={line} lead={lead} variables={variables} /></p>);
  }
  flushList();
  return <div className="script">{blocks}</div>;
}

// ---- Live script editor ----
// Each line is a block styled as it will look on the call card. Typing a marker at the start of a line
// ("# ", "## ", "> ", "- ", "Note: ") turns the line into that block; the script still saves as plain text.
type ScriptBlockType = "p" | "section" | "sub" | "say" | "note" | "example" | "li";
const blockPrefix: Record<ScriptBlockType, string> = { p: "", section: "# ", sub: "## ", say: "> ", note: "Note: ", example: "", li: "- " };
const blockShortcuts: [RegExp, ScriptBlockType, boolean][] = [
  // [what was typed at the start of a plain line, block it becomes, keep the typed text?]
  [/^##\s/, "sub", false], [/^#\s/, "section", false], [/^>\s/, "say", false], [/^[-*]\s/, "li", false],
  [/^note:\s/i, "note", false], [/^example:\s/i, "example", true],
];

function parseScriptBlocks(text: string) {
  return text.replace(/\r\n/g, "\n").split("\n").map((raw) => {
    const indent = Math.min(3, (raw.match(/^(?: {2}|\t)*/)?.[0] || "").replace(/\t/g, "  ").length / 2);
    const line = raw.trim();
    const block = (type: ScriptBlockType, value: string) => ({ type, indent: Math.floor(indent), text: value });
    if (/^##\s+/.test(line)) return block("sub", line.replace(/^##\s+/, ""));
    if (/^#\s+/.test(line)) return block("section", line.replace(/^#\s+/, ""));
    if (/^>\s?/.test(line)) return block("say", line.replace(/^>\s?/, ""));
    if (/^["“].+["”]$/.test(line)) return block("say", line.slice(1, -1));
    if (/^(note|flow):\s*/i.test(line)) return block("note", line.replace(/^(note|flow):\s*/i, ""));
    if (/^example:\s*/i.test(line)) return block("example", line);
    if (/^[-*]\s+/.test(line)) return block("li", line.replace(/^[-*]\s+/, ""));
    return block("p", line);
  });
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// **bold** shows as bold while editing; {{variables}} show as chips that delete as one piece.
const variableChip = (name: string) => `<span class="se-var" contenteditable="false" role="button" tabindex="0" title="Edit this variable">{{${escapeHtml(name)}}}</span>`;
const inlineToHtml = (text: string) => escapeHtml(text).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, name) => variableChip(name));
const isLabelText = (text: string) => text.trim().endsWith(":") && text.trim().length <= 70 && !/[.!?]\s/.test(text);

function blockElement(type: ScriptBlockType, indent: number, html: string) {
  const line = document.createElement("div");
  line.className = "se-line";
  line.dataset.type = type;
  line.dataset.indent = String(indent);
  line.innerHTML = html || "<br>";
  return line;
}

// Text of one line, with bold written back as **bold**.
function lineText(node: Node): string {
  let out = "";
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) out += child.textContent || "";
    else if (child instanceof HTMLElement && child.tagName !== "BR") {
      const inner = lineText(child);
      out += /^(B|STRONG)$/.test(child.tagName) && inner.trim() ? `**${inner}**` : inner;
    }
  });
  return out.replace(/\u00a0/g, " ").replace(/\u200b/g, "");
}

function serializeScript(editor: HTMLElement) {
  const lines = [...editor.querySelectorAll<HTMLElement>(":scope > .se-line")].map((line) => {
    const type = (line.dataset.type || "p") as ScriptBlockType;
    let text = lineText(line).replace(/\*\*\*\*/g, "").trimEnd();
    if (type === "example" && !/^example:/i.test(text)) text = `Example: ${text}`;
    if (!text.trim() && type === "p") return "";
    return "  ".repeat(Number(line.dataset.indent || 0)) + blockPrefix[type] + text.trimStart();
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function ScriptEditor({ initial, editorRef, onTextChange, onEditVariable }: { initial: string; editorRef: { current: HTMLDivElement | null }; onTextChange?: (text: string) => void; onEditVariable: (name: string) => void }) {
  const [empty, setEmpty] = useState(!initial.trim());
  const [variableOpen, setVariableOpen] = useState(false);
  const [variableName, setVariableName] = useState("");
  const savedRange = useRef<Range | null>(null);
  const changed = () => { if (editorRef.current && onTextChange) onTextChange(serializeScript(editorRef.current)); };
  const known = () => (editorRef.current ? scriptVariables(serializeScript(editorRef.current)) : []);
  // Puts {{name}} where the cursor was before the variable box opened.
  const insertVariable = (name: string) => {
    const clean = name.replace(/[{}]/g, "").trim();
    if (!clean) return;
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    // Into the line the cursor was in; with no cursor, at the end of the last line.
    const start = savedRange.current?.startContainer;
    const line = (start && (start.nodeType === Node.ELEMENT_NODE ? (start as Element) : start.parentElement)?.closest<HTMLElement>(".se-line")) || editor.querySelector<HTMLElement>(".se-line:last-child");
    if (!line) return;
    let range = savedRange.current && line.contains(savedRange.current.startContainer) ? savedRange.current : null;
    if (!range) { range = document.createRange(); range.selectNodeContents(line); range.collapse(false); }
    line.querySelector(":scope > br:only-child")?.remove();
    const holder = document.createElement("span");
    holder.innerHTML = variableChip(clean);
    const chip = holder.firstChild!;
    // An invisible character to put the cursor after the tag; it is dropped when the script is saved.
    const space = document.createTextNode("​");
    range.deleteContents();
    range.insertNode(space);
    range.insertNode(chip);
    const after = document.createRange();
    after.setStart(space, 1);
    after.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(after);
    setVariableOpen(false);
    setVariableName("");
    normalize();
    changed();
    onEditVariable(clean);
  };
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.replaceChildren(...(initial.trim() ? parseScriptBlocks(initial) : [{ type: "p" as const, indent: 0, text: "" }]).map((block) => blockElement(block.type, block.indent, inlineToHtml(block.text))));
    editor.querySelectorAll<HTMLElement>(".se-line").forEach(markLabel);
  }, []);
  const currentLine = () => {
    const node = window.getSelection()?.anchorNode;
    const element = node && (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement);
    const line = element?.closest<HTMLElement>(".se-line");
    return line && editorRef.current?.contains(line) ? line : null;
  };
  const caretOffset = (line: HTMLElement) => {
    const selection = window.getSelection();
    if (!selection?.rangeCount) return 0;
    const range = selection.getRangeAt(0).cloneRange();
    range.selectNodeContents(line);
    range.setEnd(selection.getRangeAt(0).startContainer, selection.getRangeAt(0).startOffset);
    return range.toString().length;
  };
  const placeCaret = (line: HTMLElement, offset: number) => {
    const selection = window.getSelection();
    const range = document.createRange();
    let left = offset;
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = node.textContent?.length || 0;
      if (left <= length) {
        range.setStart(node, left);
        range.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(range);
        return;
      }
      left -= length;
    }
    range.selectNodeContents(line);
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
  function markLabel(line: HTMLElement) {
    const rule = line.dataset.type === "p" && (Boolean(parseCondition(lineText(line))) || isOtherwise(lineText(line)));
    line.classList.toggle("is-condition", rule);
    line.classList.toggle("is-otherwise", rule && isOtherwise(lineText(line)));
    line.classList.toggle("is-label", !rule && line.dataset.type === "p" && isLabelText(line.textContent || ""));
  }
  const setType = (line: HTMLElement, type: ScriptBlockType) => {
    line.dataset.type = type;
    markLabel(line);
  };
  const setIndent = (line: HTMLElement, change: number) => {
    line.dataset.indent = String(Math.max(0, Math.min(3, Number(line.dataset.indent || 0) + change)));
  };
  // Keep every piece of text inside a line block (browsers sometimes type straight into the editor).
  const normalize = () => {
    const editor = editorRef.current;
    if (!editor) return;
    [...editor.childNodes].forEach((node) => {
      if (node instanceof HTMLElement && node.classList.contains("se-line")) return;
      const line = blockElement("p", 0, "");
      line.replaceChildren();
      editor.insertBefore(line, node);
      line.appendChild(node);
    });
    if (!editor.querySelector(".se-line")) editor.appendChild(blockElement("p", 0, ""));
    setEmpty(!editor.textContent?.trim() && editor.querySelectorAll(".se-line").length === 1);
  };
  // A {{name}} typed by hand becomes a tag as soon as its closing braces are typed, same as the Variable button makes.
  const tagTypedVariable = () => {
    const line = currentLine();
    if (!line) return;
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (node.parentElement?.closest(".se-var")) continue;
      const match = node.data.match(/\{\{\s*([^{}]+?)\s*\}\}|\(\(\s*([^()]+?)\s*\)\)/);
      if (!match) continue;
      const start = node.splitText(match.index!);
      const rest = start.splitText(match[0].length);
      const holder = document.createElement("span");
      holder.innerHTML = variableChip(match[1] || match[2]);
      start.replaceWith(holder.firstChild!);
      // The cursor goes after the tag; an invisible character holds its place and is dropped on save.
      if (!rest.data.startsWith("​")) rest.insertData(0, "​");
      const after = document.createRange();
      after.setStart(rest, 1);
      after.collapse(true);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(after);
      return;
    }
  };
  const onInput = () => {
    tagTypedVariable();
    normalize();
    changed();
    const line = currentLine();
    if (!line) return;
    if (line.dataset.type === "p") {
      const text = (line.textContent || "").replace(/\u00a0/g, " ");
      for (const [pattern, type, keep] of blockShortcuts) {
        const match = text.match(pattern);
        if (!match) continue;
        const offset = caretOffset(line);
        if (!keep) {
          line.innerHTML = inlineToHtml(text.slice(match[0].length)) || "<br>";
          setType(line, type);
          placeCaret(line, Math.max(0, offset - match[0].length));
        } else setType(line, type);
        return;
      }
    }
    markLabel(line);
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const chip = (event.target as HTMLElement).closest(".se-var");
    if (chip && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onEditVariable((chip.textContent || "").replace(/^\{\{|\}\}$/g, "").trim()); return; }
    const line = currentLine();
    if (!line) return;
    const type = (line.dataset.type || "p") as ScriptBlockType;
    const atStart = caretOffset(line) === 0 && (window.getSelection()?.isCollapsed ?? true);
    if (event.key === "Tab") {
      event.preventDefault();
      setIndent(line, event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === "Backspace" && atStart) {
      // Undo formatting first, then indentation, before joining with the line above.
      if (type !== "p") { event.preventDefault(); setType(line, "p"); return; }
      if (Number(line.dataset.indent || 0) > 0) { event.preventDefault(); setIndent(line, -1); return; }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      const isEmpty = !(line.textContent || "").trim();
      // Enter on an empty formatted line ends that format, like a word processor's lists.
      if (isEmpty && type !== "p") { setType(line, "p"); return; }
      const selection = window.getSelection();
      if (!selection?.rangeCount) return;
      const range = selection.getRangeAt(0);
      range.deleteContents();
      const tail = document.createRange();
      tail.setStart(range.startContainer, range.startOffset);
      tail.setEnd(line, line.childNodes.length);
      const moved = tail.extractContents();
      const next = blockElement(type === "li" ? "li" : "p", Number(line.dataset.indent || 0), "");
      if (moved.textContent) next.replaceChildren(moved);
      if (!line.textContent && !line.querySelector("br")) line.innerHTML = "<br>";
      // Enter at the very start of a formatted line pushes it down as-is and opens a plain line above.
      if (atStart && !isEmpty) {
        const above = blockElement("p", Number(line.dataset.indent || 0), "");
        line.replaceChildren(...[...next.childNodes]);
        line.parentElement!.insertBefore(above, line);
        placeCaret(line, 0);
        markLabel(line);
        return;
      }
      line.after(next);
      markLabel(line);
      markLabel(next);
      placeCaret(next, 0);
    }
  };
  const onPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    // Scripts written elsewhere often mark blanks as ((NAME)); those become {{NAME}} variables too.
    const text = event.clipboardData.getData("text/plain").replace(/\(\(\s*([^()]+?)\s*\)\)/g, "{{$1}}");
    if (!text.includes("\n")) {
      // One line: tag every variable in it, not just the first.
      if (/\{\{[^{}]+\}\}/.test(text)) document.execCommand("insertHTML", false, inlineToHtml(text));
      else document.execCommand("insertText", false, text);
      return;
    }
    // Several lines: paste them as blocks after the current line (into it, if it's empty).
    const line = currentLine();
    const blocks = parseScriptBlocks(text).map((block) => blockElement(block.type, block.indent, inlineToHtml(block.text)));
    blocks.forEach(markLabel);
    if (line && !(line.textContent || "").trim()) line.replaceWith(...blocks);
    else if (line) line.after(...blocks);
    else editorRef.current?.append(...blocks);
    placeCaret(blocks[blocks.length - 1], Number.MAX_SAFE_INTEGER);
    normalize();
    changed();
  };
  const apply = (type: ScriptBlockType | "indent" | "outdent" | "bold") => {
    editorRef.current?.focus();
    if (type === "bold") return void document.execCommand("bold");
    const line = currentLine() || editorRef.current?.querySelector<HTMLElement>(".se-line:last-child");
    if (!line) return;
    if (type === "indent" || type === "outdent") return setIndent(line, type === "indent" ? 1 : -1);
    setType(line, line.dataset.type === type ? "p" : type);
  };
  const tools: [ScriptBlockType | "indent" | "outdent" | "bold", string, string][] = [
    ["section", "Section", "# "], ["sub", "Branch", "## "], ["say", "Say this", "> "], ["note", "Note", "Note: "],
    ["li", "List", "- "], ["p", "Text", ""], ["bold", "Bold", "Ctrl+B"], ["indent", "Indent", "Tab"], ["outdent", "Outdent", "Shift+Tab"],
  ];
  return (
    <div className="script-editor-wrap">
      <div className="script-editor__toolbar" role="toolbar" aria-label="Formatting">
        {tools.map(([type, label, hint]) => (
          <button type="button" key={type} title={hint ? `${label} (${hint})` : label} onMouseDown={(event) => event.preventDefault()} onClick={() => apply(type)}>{label}</button>
        ))}
        <button
          type="button"
          title="Insert a variable, like {{fact}}, that fills in from each lead"
          aria-expanded={variableOpen}
          onMouseDown={(event) => { event.preventDefault(); const selection = window.getSelection(); savedRange.current = selection?.rangeCount && editorRef.current?.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null; }}
          onClick={() => setVariableOpen((open) => !open)}
        >{"{{ }}"} Variable</button>
        <button
          type="button"
          title="Lines that only show when a lead's value matches, e.g. If {{lead_type}} is no website"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            // A rule line plus one indented line to say; change the variable, the rule and the words in place.
            const editor = editorRef.current;
            if (!editor) return;
            const variable = known()[0] || "lead_type";
            const rule = blockElement("p", 0, `If ${variableChip(variable)}&#8203; is no website:`);
            const say = blockElement("say", 1, "What to say when it matches");
            markLabel(rule);
            const line = currentLine();
            if (line && editor.contains(line)) line.after(rule, say);
            else editor.append(rule, say);
            placeCaret(rule, Number.MAX_SAFE_INTEGER);
            normalize();
            changed();
          }}
        >Only if</button>
      </div>
      {variableOpen && (
        <div className="script-variable-box" role="group" aria-label="Insert a variable">
          {known().map((name) => <button type="button" key={name} className="se-var" onClick={() => insertVariable(name)}>{`{{${name}}}`}</button>)}
          <input value={variableName} onChange={(event) => setVariableName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); insertVariable(variableName); } if (event.key === "Escape") setVariableOpen(false); }} placeholder="New variable, like fact" aria-label="New variable name" autoFocus />
          <button type="button" className="quiet-button" onClick={() => insertVariable(variableName)} disabled={!variableName.trim()}>Insert</button>
        </div>
      )}
      <div
        ref={editorRef}
        className={`script-editor script${empty ? " is-empty" : ""}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Script"
        spellCheck
        onInput={onInput}
        onClick={(event) => { const chip = (event.target as HTMLElement).closest(".se-var"); if (chip) onEditVariable((chip.textContent || "").replace(/^\{\{|\}\}$/g, "").trim()); }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        data-placeholder="Type your script. Start a line with # for a section, > for what you say, - for a list."
      />
      <small className="script-dialog__help">Shortcuts at the start of a line: <b># </b> section · <b>## </b> branch · <b>&gt; </b> say this · <b>- </b> list · <b>Note: </b> note · a short line ending in <b>:</b> is a label · Tab indents into a branch · <b>{"{{fact}}"}</b> is a variable you fill from each lead</small>
    </div>
  );
}

// Where each script variable gets its value. Columns are the CSV's (at import) or the leads' saved details.
function VariableMap({ names, value, columns, onChange, auto }: { names: string[]; value: Record<string, string>; columns: string[]; onChange: (next: Record<string, string>) => void; auto: (name: string) => string }) {
  if (!names.length) return null;
  const label = (source: string) => variableFields.find(([key]) => key === source)?.[1] || source.replace(/^detail:/, "");
  return (
    <div className="variable-map">
      {names.map((name) => {
        const guess = auto(name);
        return (
          <label key={name}>
            <span className="se-var">{`{{${name}}}`}</span>
            <select value={value[name] || ""} onChange={(event) => onChange({ ...value, [name]: event.target.value })}>
              <option value="">{guess ? `Automatic: ${label(guess)}` : "Not set, shows as a blank"}</option>
              <optgroup label="Lead fields">{variableFields.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</optgroup>
              {columns.length > 0 && <optgroup label="Columns">{columns.map((column) => <option key={column} value={`detail:${column}`}>{column}</option>)}</optgroup>}
            </select>
          </label>
        );
      })}
    </div>
  );
}

// Add or edit a campaign's script: write it in the live editor and/or upload a PDF.
// One campaign's settings, one part at a time from a sidebar: General (name, deal value, leads), Script (text, PDF),
// Variables (what fills each {{variable}}, and how AI should clean it). Every part stays mounted, so switching keeps edits.
type CampaignTab = "general" | "script" | "variables" | "booking";
function ScriptDialog({ campaign, initialTab = "script", scriptId, settings, columns, leads, aiReady, vault = [], onOpenVault = () => {}, onImport, onViewPdf, onClose, onChanged }: { campaign: string; initialTab?: CampaignTab; scriptId?: string; settings: CampaignSettings; columns: string[]; leads: Lead[]; aiReady: boolean; vault?: Recording[]; onOpenVault?: () => void; onImport: () => void; onViewPdf: () => void; onClose: () => void; onChanged: (message: string, close: boolean, name: string) => Promise<void> }) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  // An empty campaign name means a new campaign: name it, write the script, then import its leads.
  const isNew = !campaign;
  const [name, setName] = useState(campaign);
  const [value, setValue] = useState(settings.value ? String(settings.value) : "");
  const scripts = campaignScripts(settings);
  const editing = scriptId === "new" ? undefined : scripts.find((item) => item.id === (scriptId || settings.activeScript)) || scripts[0];
  const initialText = scriptId === "new" ? "" : editing?.script || "";
  const [scriptName, setScriptName] = useState(editing?.name || `Script ${scripts.length + 1}`);
  const [text, setText] = useState(initialText);
  const [variables, setVariables] = useState<Record<string, string>>(settings.variables || {});
  const [smartVariables, setSmartVariables] = useState<Record<string, SmartVariable>>(settings.smartVariables || {});
  const [clean, setClean] = useState<Record<string, CleanRule>>(settings.clean || {});
  const [bookingCriteria, setBookingCriteria] = useState(settings.bookingCriteria || []);
  const [criterion, setCriterion] = useState("");
  const [tab, setTab] = useState<CampaignTab>(isNew ? "general" : initialTab === "variables" ? "script" : initialTab);
  const [selectedVariable, setSelectedVariable] = useState<string | null>(initialTab === "variables" ? scriptVariables(initialText)[0] || null : null);
  const settingsPanel = useRef<HTMLDivElement | null>(null);
  const variablePanel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!selectedVariable) return;
    const frame = requestAnimationFrame(() => {
      const panel = settingsPanel.current, target = variablePanel.current;
      if (panel && target && target.getBoundingClientRect().top > panel.getBoundingClientRect().bottom - 150) panel.scrollTop += target.getBoundingClientRect().top - panel.getBoundingClientRect().top - 24;
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedVariable]);
  const names = scriptVariables(text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  const run = async (work: () => Promise<unknown>, message: string, close: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await onChanged(message, close, name.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the script.");
    } finally {
      setBusy(false);
    }
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const script = editorRef.current ? serializeScript(editorRef.current) : initialText;
    if (!name.trim()) return setError("Name the campaign first.");
    // Only keep choices for variables still used, in this script or in the campaign's other scripts.
    const used = new Set([...scriptVariables(script), ...scripts.filter((item) => item.id !== editing?.id).flatMap((item) => scriptVariables(item.script))]);
    const kept = Object.fromEntries(Object.entries(variables).filter(([key, source]) => source && used.has(key)));
    const rules = Object.fromEntries(Object.entries(clean).filter(([key, rule]) => used.has(key) && (rule.to.trim() || rule.notes.trim())));
    const smart = Object.fromEntries(Object.entries(smartVariables).filter(([key]) => used.has(key)));
    if (Object.values(smart).some((item) => (item.source === "field" && !item.field) || (item.source === "formula" && !item.formula?.trim()) || item.rules.some((rule) => !rule.when.trim() || !rule.then.trim()))) return setError("Complete the Smart variable fields and rules before saving.");
    for (const item of Object.values(smart)) if (item.source === "formula") { try { evaluateFormula(item.formula || "", new Date(), () => "", true); } catch (cause) { return setError(`Check the formula: ${cause instanceof Error ? cause.message : "Invalid formula."}`); } }
    void run(() => api("/api/campaigns/script", { method: "PUT", body: JSON.stringify({ campaign: name.trim(), script, scriptId: editing?.id || "new", scriptName: scriptName.trim(), variables: kept, smartVariables: smart, clean: rules, value: value.replace(/[$,\s]/g, ""), bookingCriteria: [...bookingCriteria, criterion.trim()].filter(Boolean) }) }), isNew ? `${name.trim()} created.` : `${name.trim()} settings saved.`, true);
  };
  const upload = (file: File | undefined) => {
    if (!file) return;
    // Uploads are capped at 5 MB of text, and base64 adds a third.
    if (file.size > 3_500_000) return setError("That PDF is over 3.5 MB. Export a smaller one, or paste the script as text.");
    const reader = new FileReader();
    if (!name.trim()) return setError("Name the campaign first.");
    reader.onload = () => void run(() => api("/api/campaigns/script-pdf", { method: "POST", body: JSON.stringify({ campaign: name.trim(), fileName: file.name, data: String(reader.result).split(",")[1] || "" }) }), `${file.name} added to ${name.trim()}.`, false);
    reader.readAsDataURL(file);
  };
  return (
    <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="lead-form script-dialog campaign-settings" onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="script-dialog-title">
        <button type="button" className="close-button" onClick={onClose} aria-label="Close"><X /></button>
        <h2 id="script-dialog-title">{isNew ? "New campaign" : campaign}</h2>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="campaign-settings__body">
          <nav className="campaign-settings__nav" aria-label="Campaign settings">
            {([["general", "General"], ["script", "Script"], ["booking", "Qualifiers"]] as [CampaignTab, string][]).map(([id, label]) => (
              <button key={id} type="button" className={tab === id ? "is-active" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="campaign-settings__panel" ref={settingsPanel}>
            <section hidden={tab !== "general"} className="campaign-settings__section">
              {isNew && <label>Campaign name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="NC school districts" required autoFocus /></label>}
              <label><span>Deal value<small>for each won lead</small></span><input value={value} onChange={(event) => setValue(event.target.value)} inputMode="decimal" placeholder="$0" /></label>
              {!isNew && (
                <label className="campaign-settings__check">
                  <input type="checkbox" checked={settings.transcribe !== false} onChange={(event) => void run(() => api("/api/campaigns/script", { method: "PUT", body: JSON.stringify({ campaign, transcribe: event.target.checked }) }), event.target.checked ? "Calls in this campaign will be transcribed when Live transcription is on." : "Calls in this campaign won't be transcribed.", false)} />
                  <span>Transcribe calls in this campaign<small>When Live transcription is on in Settings → Live transcription ({money(prices.twilioTranscription.amount)} a minute)</small></span>
                </label>
              )}
              {!isNew && (
                <div className="campaign-settings__leads">
                  <span>Leads<b>{leads.length}</b></span>
                  <button type="button" className="quiet-button" onClick={onImport}><FileUp size={16} aria-hidden="true" /> Import leads</button>
                </div>
              )}
              {isNew && <p className="campaign-settings__hint">Next, write the script. Put {"{{variables}}"} where each lead's details go; you'll match them to your CSV's columns when you import the leads.</p>}
            </section>
            <section hidden={tab !== "script"} className={`campaign-settings__section${selectedVariable && names.includes(selectedVariable) ? " is-editing-variable" : ""}`}>
              <label>Script name<input value={scriptName} onChange={(event) => setScriptName(event.target.value)} placeholder="Opener A" maxLength={60} /></label>
              <p className="campaign-settings__hint">{scripts.length > 1 || scriptId === "new" ? "Pick which script the call screen shows on the Scripts page." : "Shows on the call screen for every lead in this campaign."}</p>
              <ScriptEditor initial={initialText} editorRef={editorRef} onTextChange={setText} onEditVariable={setSelectedVariable} />
              <p className="campaign-settings__hint">Click a highlighted variable in the script to change its value, or choose one below. Use the Variable button above to add one.</p>
              {names.length > 0 && <div className="script-variable-picker" aria-label="Variables in this script">{names.map((variable) => <button type="button" key={variable} className={`se-var${selectedVariable === variable ? " is-selected" : ""}`} aria-pressed={selectedVariable === variable} onClick={() => setSelectedVariable((current) => current === variable ? null : variable)}>{`{{${variable}}}`}</button>)}</div>}
              {selectedVariable && names.includes(selectedVariable) && <div ref={variablePanel}><VariableCard key={selectedVariable} variable={selectedVariable} campaign={campaign} source={variables[selectedVariable] || ""} columns={columns} leads={leads} rule={clean[selectedVariable]} smart={smartVariables[selectedVariable]} aiReady={aiReady} onSource={(source) => setVariables((current) => ({ ...current, [selectedVariable]: source }))} onRule={(rule) => setClean((current) => { const next = { ...current }; if (rule) next[selectedVariable] = rule; else delete next[selectedVariable]; return next; })} onSmart={(smart) => { setSmartVariables((current) => { const next = { ...current }; if (smart) next[selectedVariable] = smart; else delete next[selectedVariable]; return next; }); if (smart) setClean((current) => { const next = { ...current }; delete next[selectedVariable]; return next; }); }} /></div>}
              <div className="script-dialog__pdf">
                <FileText size={18} aria-hidden="true" />
                {settings.pdf ? (
                  <>
                    <span><b>{settings.pdf.name}</b><small>{Math.max(1, Math.round(settings.pdf.size / 1024))} KB</small></span>
                    <button type="button" className="quiet-button" onClick={onViewPdf}>View</button>
                    <label className="quiet-button script-dialog__file">Replace<input type="file" accept="application/pdf,.pdf" onChange={(event) => upload(event.target.files?.[0])} /></label>
                    <button type="button" className="quiet-button" disabled={busy} onClick={() => void run(() => api(`/api/campaigns/script-pdf?campaign=${encodeURIComponent(campaign)}`, { method: "DELETE" }), `PDF removed from ${campaign}.`, false)}>Remove</button>
                  </>
                ) : (
                  <>
                    <span><b>Script PDF</b><small>Optional. Opens in a viewer from the call screen</small></span>
                    <label className="quiet-button script-dialog__file">Upload PDF<input type="file" accept="application/pdf,.pdf" onChange={(event) => upload(event.target.files?.[0])} /></label>
                  </>
                )}
              </div>
            </section>
            <section hidden={tab !== "booking"} className="campaign-settings__section">
              <p className="campaign-settings__hint">Add the criteria a lead should meet before booking. Leave the list empty to open the booking page straight away.</p>
              <div className="booking-criteria__add">
                <input aria-label="Qualifier" value={criterion} onChange={(event) => setCriterion(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); const next = criterion.trim(); if (next && bookingCriteria.length < 12) { setBookingCriteria((current) => [...current, next]); setCriterion(""); } } }} placeholder="e.g. Confirm this is the right contact" maxLength={160} disabled={bookingCriteria.length >= 12} />
                <button type="button" className="quiet-button" onClick={() => { const next = criterion.trim(); if (next) { setBookingCriteria((current) => [...current, next]); setCriterion(""); } }} disabled={!criterion.trim() || bookingCriteria.length >= 12}>Add</button>
              </div>
              {bookingCriteria.length ? <ul className="booking-criteria__list">{bookingCriteria.map((item, index) => <li key={`${item}-${index}`}><span>{item}</span><button type="button" className="icon-button" aria-label={`Remove ${item}`} onClick={() => setBookingCriteria((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X size={16} /></button></li>)}</ul> : <p className="campaign-settings__hint">No qualifiers for this campaign yet.</p>}
            </section>
          </div>
        </div>
        <div className="task-dialog__actions">
          <button type="button" className="quiet-button" onClick={onClose}>Cancel</button>
          <button className="primary-button" disabled={busy}>{busy ? "Saving…" : isNew ? "Create campaign" : "Save"}</button>
        </div>
      </form>
    </div>
  );
}

// The first voicemail line in a campaign's script (a Note or a line mentioning voicemail), shown as a prompt to read.
function voicemailLine(settings: CampaignSettings | undefined) {
  return (settings?.script || "").split("\n").map((line) => line.trim()).find((line) => /voicemail/i.test(line) && line.length > 20)?.replace(/^(>|note:|example:)\s*/i, "") || "";
}

function RecorderDialog({ campaigns, settings, defaultCampaign, onClose, onSaved }: { campaigns: string[]; settings: Record<string, CampaignSettings>; defaultCampaign: string; onClose: () => void; onSaved: (message: string) => Promise<void> }) {
  const [name, setName] = useState("");
  // Pick the campaign first: it tags the recording, and its script's voicemail line is what to read (saved as "what it says").
  const [campaign, setCampaign] = useState(campaigns.includes(defaultCampaign) ? defaultCampaign : campaigns[0] || "");
  const script = voicemailLine(settings[campaign]);
  // Starts empty: the script's "voicemail" line is sometimes a note about the call, not the words, so copying it is a choice.
  const [says, setSays] = useState("");
  const [state, setState] = useState<"idle" | "recording" | "ready" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [take, setTake] = useState<{ blob: Blob; seconds: number; url: string; fileName: string } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  useEffect(() => {
    if (state !== "recording") return;
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [state]);
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url); }, [take]);
  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      media.ondataavailable = (event) => chunks.push(event.data);
      media.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        void toWav(new Blob(chunks, { type: media.mimeType })).then(({ blob, seconds }) => { setTake({ blob, seconds, url: URL.createObjectURL(blob), fileName: "recording.wav" }); setState("ready"); }).catch(() => { setError("Couldn't read that recording. Try again."); setState("idle"); });
      };
      recorder.current = media;
      setElapsed(0);
      media.start();
      setState("recording");
    } catch {
      setError("Allow the microphone for this site to record, or upload an MP3 or WAV instead.");
    }
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setTake({ blob: file, seconds: await audioSeconds(file), url: URL.createObjectURL(file), fileName: file.name });
    if (!name.trim()) setName(file.name.replace(/\.(mp3|wav)$/i, ""));
    setState("ready");
  };
  const save = async () => {
    if (!take) return;
    if (take.blob.size > 3_500_000) return setError("That recording is over 3.5 MB. Keep voicemails short.");
    setState("saving");
    try {
      await api("/api/voicemails", { method: "POST", body: JSON.stringify({ name: name.trim() || "Voicemail", seconds: take.seconds, data: await blobToBase64(take.blob), campaigns: campaign ? [campaign] : [], says }) });
      await onSaved(`${name.trim() || "Voicemail"} saved.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save the recording.");
      setState("ready");
    }
  };
  return (
    <div className="modal-backdrop">
      <section className="lead-form recorder" role="dialog" aria-modal="true" aria-labelledby="recorder-title">
        <button type="button" className="close-button" onClick={onClose} aria-label="Close"><X /></button>
        <h2 id="recorder-title">New voicemail</h2>
        {error && <p className="form-error" role="alert">{error}</p>}
        {campaigns.length > 0 && <label>For campaign<select value={campaign} onChange={(event) => setCampaign(event.target.value)}>{campaigns.map((item) => <option key={item}>{item}</option>)}<option value="">Any campaign</option></select></label>}
        <label>Name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="No website, friendly" maxLength={80} autoFocus /></label>
        {script && <div className="recorder__script"><small>What to say</small><p>{script}</p></div>}
        <label><span>What it says<small>So you can pick it later without listening</small></span><textarea rows={2} value={says} onChange={(event) => setSays(event.target.value)} placeholder="Hey, this is Bayu with Growth for Locals…" maxLength={500} /></label>
        {script && says !== script && <button type="button" className="text-link recorder__use-line" onClick={() => setSays(script)}>Use the line above</button>}
        <div className="recorder__stage">
          {state === "recording"
            ? <button type="button" className="recorder__button is-recording" onClick={() => recorder.current?.stop()} aria-label="Stop recording"><span /></button>
            : <button type="button" className="recorder__button" onClick={() => void start()} disabled={state === "saving"} aria-label={take ? "Record again" : "Start recording"}><Mic size={28} aria-hidden="true" /></button>}
          <b>{state === "recording" ? clockOf(elapsed) : take ? clockOf(take.seconds) : "0:00"}</b>
          <small>{state === "recording" ? "Recording. Press to stop." : take ? "Listen back, then save or record again." : "Press to record."}</small>
          {state === "recording" && elapsed >= 30 && <small className="recorder__warn">Over 30 seconds: many voicemail boxes cut off around here.</small>}
          {take && state !== "recording" && <audio controls src={take.url} />}
          {take && take.seconds > 30 && state !== "recording" && <small className="recorder__warn">{clockOf(take.seconds)} long. Many voicemail boxes cut off around 30 seconds.</small>}
        </div>
        <div className="task-dialog__actions">
          <label className="quiet-button script-dialog__file">Upload MP3 or WAV<input type="file" accept="audio/mpeg,audio/wav,.mp3,.wav" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} /></label>
          <button type="button" className="primary-button" disabled={!take || state !== "ready"} onClick={() => void save()}>{state === "saving" ? "Saving…" : "Save to Voicemails"}</button>
        </div>
      </section>
    </div>
  );
}

// The voicemail vault: every recording once, reusable in any campaign.
// Voicemails for the whole workspace. Each one is tagged with the campaigns it's for and says what's in it, so you can
// find and pick one without listening again. Tags only organize; automations decide where a recording is dropped.
function VoicemailsPage({ actionHost, vault, automations, settings, campaigns, defaultCampaign, onRefresh, onNotice }: { actionHost: HTMLElement | null; vault: Recording[]; automations: Automation[]; settings: Record<string, CampaignSettings>; campaigns: string[]; defaultCampaign: string; onRefresh: () => Promise<unknown>; onNotice: (message: string) => void }) {
  const [recording, setRecording] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState("");
  const [visibleVault, setVisibleVault] = useState(20);
  useEffect(() => { setVisibleVault(20); }, [filter]);
  const [editing, setEditing] = useState<{ id: string; campaigns: string[]; says: string } | null>(null);
  const usedIn = (id: string) => automations.filter((item) => flowSteps(item).some((step) => step.type === "play" && step.recordingId === id)).map((item) => item.name);
  const act = async (work: () => Promise<unknown>, message: string) => {
    try { await work(); await onRefresh(); onNotice(message); } catch (cause) { onNotice(errorNotice(cause, "Something went wrong.")); }
  };
  const tagged = (item: Recording) => !filter || (filter === "-" ? !item.campaigns?.length : item.campaigns?.includes(filter));
  const shown = vault.filter(tagged);
  const tags = campaigns.filter((name) => vault.some((item) => item.campaigns?.includes(name)));
  return (
    <section className="campaigns-page">
      {actionHost && createPortal(<button type="button" className="primary-button" onClick={() => setRecording(true)}><Mic size={16} aria-hidden="true" /> New voicemail</button>, actionHost)}
      {vault.length > 0 && (tags.length > 0 || vault.some((item) => !item.campaigns?.length)) && (
        <div className="call-list__views vault-filter" role="group" aria-label="Show voicemails for">
          <button type="button" className={!filter ? "is-active" : ""} aria-pressed={!filter} onClick={() => setFilter("")}>All <small>{vault.length}</small></button>
          {tags.map((name) => <button key={name} type="button" className={filter === name ? "is-active" : ""} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name} <small>{vault.filter((item) => item.campaigns?.includes(name)).length}</small></button>)}
          {vault.some((item) => !item.campaigns?.length) && <button type="button" className={filter === "-" ? "is-active" : ""} aria-pressed={filter === "-"} onClick={() => setFilter("-")}>No campaign <small>{vault.filter((item) => !item.campaigns?.length).length}</small></button>}
        </div>
      )}
      {!vault.length && <div className="vault-welcome"><span className="vault-welcome__icon" aria-hidden="true"><Mic size={24} /></span><div><h2>Your voice, ready when you need it</h2><p>Record a voicemail or upload an MP3, then use it in your automations.</p><button type="button" className="quiet-button" onClick={() => setRecording(true)}>Create your first voicemail <ArrowRight size={16} aria-hidden="true" /></button></div></div>}
      {vault.length > 0 && !shown.length && <p className="empty-state">No voicemails match this campaign. Choose another filter to see your recordings.</p>}
      <div className="vault-list">
        {shown.slice(0, visibleVault).map((item) => {
          const used = usedIn(item.id);
          return (
            <article className="vault-item" key={item.id}>
              <div className="vault-item__head">
                {renaming === item.id
                  ? <form onSubmit={(event) => { event.preventDefault(); setRenaming(null); void act(() => api(`/api/voicemails/${item.id}`, { method: "PATCH", body: JSON.stringify({ name: draft }) }), "Renamed."); }}><input value={draft} onChange={(event) => setDraft(event.target.value)} autoFocus maxLength={80} aria-label="New name" onBlur={() => setRenaming(null)} /></form>
                  : <button type="button" className="vault-item__name" title="Rename" onClick={() => { setRenaming(item.id); setDraft(item.name); }}>{item.name}</button>}
                <small>{clockOf(item.seconds)}{item.seconds > 30 ? " · long" : ""}</small>
              </div>
              {editing?.id === item.id ? (
                <form className="vault-item__edit" onSubmit={(event) => { event.preventDefault(); const next = editing; setEditing(null); void act(() => api(`/api/voicemails/${item.id}`, { method: "PATCH", body: JSON.stringify({ campaigns: next.campaigns, says: next.says }) }), `${item.name} updated.`); }}>
                  <fieldset><legend>For campaigns</legend>{campaigns.map((name) => <label key={name}><input type="checkbox" checked={editing.campaigns.includes(name)} onChange={(event) => setEditing({ ...editing, campaigns: event.target.checked ? [...editing.campaigns, name] : editing.campaigns.filter((tag) => tag !== name) })} />{name}</label>)}</fieldset>
                  <label>What it says<textarea rows={2} value={editing.says} onChange={(event) => setEditing({ ...editing, says: event.target.value })} maxLength={500} /></label>
                  <div><button type="button" className="quiet-button" onClick={() => setEditing(null)}>Cancel</button><button type="submit" className="primary-button">Save</button></div>
                </form>
              ) : (
                <>
                  {item.says ? <p className="vault-item__says">"{item.says}"</p> : <p className="vault-item__says is-empty">No text yet. Add what it says so you can pick it without listening.</p>}
                  <div className="vault-item__tags">{item.campaigns?.length ? item.campaigns.map((name) => <span key={name}>{name}</span>) : <span className="is-any">Any campaign</span>}</div>
                </>
              )}
              <audio controls preload="none" src={`/api/voicemails/${item.id}/audio`} />
              <div className="vault-item__foot">
                <small>{used.length ? `Used in ${used.join(", ")}` : "Not used in an automation yet"}</small>
                {editing?.id !== item.id && <button type="button" className="text-link" onClick={() => setEditing({ id: item.id, campaigns: item.campaigns || [], says: item.says || "" })}>Edit details</button>}
                <button type="button" className="text-link" onClick={() => { if (window.confirm(`Delete ${item.name}?${used.length ? " Automations using it will stop dropping it." : ""}`)) void act(() => api(`/api/voicemails/${item.id}`, { method: "DELETE" }), `${item.name} deleted.`); }}>Delete</button>
              </div>
            </article>
          );
        })}
      </div>
      <MoreRows remaining={Math.max(0, shown.length - visibleVault)} onMore={() => setVisibleVault((count) => count + 20)} />
      {recording && <RecorderDialog campaigns={campaigns} settings={settings} defaultCampaign={defaultCampaign} onClose={() => setRecording(false)} onSaved={async (message) => { setRecording(false); await onRefresh(); onNotice(message); }} />}
    </section>
  );
}

// One variable: where its value comes from, and (optionally) how AI should clean it, with a try-out on real leads.
function SmartVariableEditor({ config, columns, leads, onChange }: { config: SmartVariable; columns: string[]; leads: Lead[]; onChange: (config: SmartVariable) => void }) {
  const [leadId, setLeadId] = useState(leads[0]?.id || "");
  const [previewTime, setPreviewTime] = useState("");
  const lead = leads.find((item) => item.id === leadId);
  const previewAt = previewTime ? new Date(previewTime) : new Date();
  const preview = smartForLead(config, lead, previewAt);
  let formulaError = "";
  if (config.source === "formula" && config.formula?.trim()) {
    try { smartFormulaValue(config, previewAt, lead ? leadZone(lead)?.zone : undefined, (name) => smartLeadField(lead, name)); }
    catch (error) { formulaError = error instanceof Error ? error.message : "Couldn't calculate this formula."; }
  }
  const changeRule = (index: number, change: Partial<SmartVariable["rules"][number]>) => onChange({ ...config, rules: config.rules.map((item, i) => i === index ? { ...item, ...change } : item) });
  const dateSource = ["weekday", "date", "month", "year"].includes(config.source);
  return <div className="smart-variable">
    <label>Calculate from<select value={config.source} onChange={(event) => onChange({ ...config, source: event.target.value as SmartSource, rules: [] })}>{smartSources.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    {config.source === "field" ? <label>Lead field or CSV column<select value={config.field} onChange={(event) => onChange({ ...config, field: event.target.value })}><option value="">Choose a field</option><optgroup label="Lead fields">{variableFields.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</optgroup>{columns.length > 0 && <optgroup label="CSV columns">{columns.map((column) => <option key={column} value={`detail:${column}`}>{column}</option>)}</optgroup>}</select></label> : config.source === "open" ? <p className="campaign-settings__hint">Uses the lead's opening hours and time zone. Missing or unreadable hours show Unknown.</p> : <label>Time zone<select value={config.zone} onChange={(event) => onChange({ ...config, zone: event.target.value as "lead" | "caller" })}><option value="lead">Lead's local time</option><option value="caller">My time (this device)</option></select></label>}
    {config.source === "formula" && <><label>Formula<textarea rows={3} value={config.formula || ""} onChange={(event) => onChange({ ...config, formula: event.target.value })} placeholder={'=IF(WEEKDAY(TODAY()+4,2)>5,"this weekend",TEXT(TODAY()+4,"dddd"))'} maxLength={1000} /><small>Use TODAY, IF, WEEKDAY, TEXT, DAY, MONTH, YEAR, AND, OR and FIELD. For a CSV column, use FIELD("Website").</small></label>{formulaError && <p className="form-error" role="alert">{formulaError}</p>}</>}
    {dateSource && <label>Days from today<input type="number" min={-365} max={365} step={1} value={config.offset} onChange={(event) => onChange({ ...config, offset: Math.max(-365, Math.min(365, Math.trunc(Number(event.target.value) || 0))) })} /><small>Use 0 for today, 4 for four days from now, or a negative number for days ago.</small></label>}
    <div className="smart-variable__rules"><b>Choose different words</b><small>Rules are checked from top to bottom. The first match is used.</small>
      {config.rules.map((item, index) => <div className="smart-variable__rule" key={index}>
        <label>When {config.source === "weekday" ? <select value={item.when} onChange={(event) => changeRule(index, { when: event.target.value })}><option value="">Choose a day</option>{["Weekend", "Weekday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day) => <option key={day}>{day}</option>)}</select> : config.source === "open" ? <select value={item.when} onChange={(event) => changeRule(index, { when: event.target.value })}><option value="">Choose a status</option>{["Open", "Closed", "Unknown"].map((status) => <option key={status}>{status}</option>)}</select> : <input value={item.when} onChange={(event) => changeRule(index, { when: event.target.value })} placeholder={config.source === "field" ? "Value, (empty), or (not empty)" : "Value to match"} maxLength={200} />}</label>
        <label>Use this text<input value={item.then} onChange={(event) => changeRule(index, { then: event.target.value })} placeholder="e.g. this weekend" maxLength={500} /></label>
        <button type="button" className="quiet-button" onClick={() => onChange({ ...config, rules: config.rules.filter((_, i) => i !== index) })} aria-label={`Remove rule ${index + 1}`}>Remove</button>
      </div>)}
      <button type="button" className="quiet-button" disabled={config.rules.length >= 20} onClick={() => onChange({ ...config, rules: [...config.rules, { when: "", then: "" }] })}>Add rule</button>
    </div>
    <label>Otherwise or when unavailable<input value={config.fallback} onChange={(event) => onChange({ ...config, fallback: event.target.value })} placeholder="Leave empty to use the calculated value" maxLength={500} /><small>Used when no rule matches or the value is unavailable.</small></label>
    <div className="smart-variable__preview"><b>Preview</b>{leads.length > 0 && <label>Lead<select value={leadId} onChange={(event) => setLeadId(event.target.value)}>{leads.map((item) => <option key={item.id} value={item.id}>{leadLabel(item)}</option>)}</select></label>}<label>Date and time on this device<input type="datetime-local" value={previewTime} onChange={(event) => setPreviewTime(event.target.value)} /><small>Leave empty to preview the current time.</small></label><p>{preview || (config.zone === "lead" && config.source !== "field" && (!lead || !leadZone(lead)) ? "Lead time zone is unknown. Set a time zone or choose My time." : "No value to show yet.")}</p></div>
  </div>;
}

function VariableCard({ variable, campaign, source, columns, leads, rule, smart, aiReady, onSource, onRule, onSmart }: { variable: string; campaign: string; source: string; columns: string[]; leads: Lead[]; rule?: CleanRule; smart?: SmartVariable; aiReady: boolean; onSource: (source: string) => void; onRule: (rule: CleanRule | null) => void; onSmart: (config: SmartVariable | null) => void }) {
  const mapping = source ? { [variable]: source } : {};
  const raws = [...new Set(leads.map((lead) => rawVariable(variable, lead, mapping)).filter(Boolean))];
  const cleaned = leads.filter((lead) => { const raw = rawVariable(variable, lead, mapping); return raw && lead.spoken?.[variable]?.from === raw; }).length;
  const [preview, setPreview] = useState<{ busy: boolean; results?: [string, string][]; error?: string }>({ busy: false });
  const [forgot, setForgot] = useState(false);
  const runPreview = async () => {
    if (!rule) return;
    const texts = raws.slice(0, 3);
    setPreview({ busy: true });
    try {
      const result = await api<{ results: string[] }>("/api/ai/preview", { method: "POST", body: JSON.stringify({ variable, rule, texts }) });
      setPreview({ busy: false, results: texts.map((text, index) => [text, result.results[index]]) });
    } catch (cause) {
      setPreview({ busy: false, error: cause instanceof Error ? cause.message : "The try-out failed." });
    }
  };
  return (
    <article className="variable-card">
      <label className="variable-card__toggle"><input type="checkbox" checked={Boolean(smart)} onChange={(event) => onSmart(event.target.checked ? suggestedSmartVariable(variable) : null)} />Smart variable (Alpha) <small>{`{{${variable}}}`}</small></label>
      {smart && <p className="campaign-settings__hint">Alpha: this is an early version. Check the preview before using it in a call.</p>}
      {smart ? <SmartVariableEditor config={smart} columns={columns} leads={leads} onChange={onSmart} /> : <>
      <VariableMap names={[variable]} value={mapping} columns={columns} onChange={(next) => onSource(next[variable] || "")} auto={(name) => guessVariable(name, columns)} />
      {/* What this variable actually says on calls, from real leads, so you can judge whether it needs cleaning. */}
      <div className="variable-card__samples" aria-label={`Values of {{${variable}}} from your leads`}>
        {raws.length
          ? <>{raws.slice(0, 3).map((value) => <span key={value}>{value}</span>)}{raws.length > 3 && <small>+{raws.length - 3} more</small>}</>
          : <small>{leads.length ? "None of this campaign's leads has a value for this yet." : "Import leads to see what this says."}</small>}
      </div>
      <label className="variable-card__toggle">
        <input type="checkbox" checked={Boolean(rule)} disabled={!aiReady && !rule} onChange={(event) => onRule(event.target.checked ? { from: raws[0] || "", to: "", notes: "" } : null)} />
        Clean with AI
        {rule && leads.length > 0 && <small>{cleaned} of {leads.length} leads cleaned so far</small>}
      </label>
      {rule && (
        <div className="variable-card__rule">
          <label>Example from a lead<textarea rows={2} value={rule.from} onChange={(event) => onRule({ ...rule, from: event.target.value })} placeholder="14 of 36 graded schools received D/F grades in 2024-25" /></label>
          <label>How you'd say it<textarea rows={2} value={rule.to} onChange={(event) => onRule({ ...rule, to: event.target.value })} placeholder="14 of your schools got a D or below last year" /></label>
          <label><span>Notes<small>optional</small></span><textarea rows={2} value={rule.notes} onChange={(event) => onRule({ ...rule, notes: event.target.value })} placeholder="Under 15 words. Say 'your schools'. Drop titles in brackets." /></label>
          <div className="variable-card__actions">
            <button type="button" className="quiet-button" disabled={preview.busy || !raws.length || !(rule.to.trim() || rule.notes.trim())} onClick={() => void runPreview()}><Sparkles size={16} aria-hidden="true" /> {preview.busy ? "Trying…" : "Try on 3 leads"}</button>
            {!!campaign && leads.some((lead) => lead.spoken?.[variable]) && <button type="button" className="text-link" disabled={forgot} onClick={() => void api("/api/ai/forget", { method: "POST", body: JSON.stringify({ campaign, variable }) }).then(() => setForgot(true))}>{forgot ? "Will regenerate as you call" : "Regenerate for all leads"}</button>}
          </div>
          {preview.error && <p className="form-error" role="alert">{preview.error}</p>}
          {preview.results && <ul className="variable-card__preview">{preview.results.map(([from, to], index) => <li key={index}><small>{from}</small><b>{to}</b></li>)}</ul>}
          <small className="variable-card__note">Changes apply to leads not cleaned yet. Leads already cleaned keep theirs until you regenerate.</small>
        </div>
      )}</>}
    </article>
  );
}

// The PDF's pages drawn with pdf.js, fitted to the column width: no browser toolbar or thumbnail sidebar.
function PdfPages({ campaign }: { campaign: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!width || !box.current) return;
    let cancelled = false;
    (async () => {
      const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const pdf = await pdfjs.getDocument(`/api/campaigns/script-pdf?campaign=${encodeURIComponent(campaign)}`).promise;
      const canvases: HTMLCanvasElement[] = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        const viewport = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * devicePixelRatio });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.setAttribute("aria-label", `Page ${number} of ${pdf.numPages}`);
        await page.render({ canvas, viewport }).promise;
        if (cancelled) return;
        canvases.push(canvas);
      }
      if (!cancelled && box.current) box.current.replaceChildren(...canvases);
    })().catch(() => { if (!cancelled) setError("Couldn't show this PDF. Try opening it in a new tab."); });
    return () => { cancelled = true; };
  }, [campaign, width]);
  return <>{error && <p className="call-script__empty">{error}</p>}<div className="pdf-pages" ref={box} /></>;
}

// The campaign's script PDF, large enough to read during a call.
function PdfViewer({ campaign, name, onClose }: { campaign: string; name: string; onClose: () => void }) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  const src = `/api/campaigns/script-pdf?campaign=${encodeURIComponent(campaign)}`;
  return (
    <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="pdf-viewer" role="dialog" aria-modal="true" aria-label={name}>
        <header>
          <b>{name}</b>
          <a className="quiet-button" href={src} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden="true" /> Open in a new tab</a>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="pdf-viewer__body"><PdfPages campaign={campaign} /></div>
      </div>
    </div>
  );
}

function TaskDuePicker({ value, onChange, name }: { value: string; onChange: (value: string) => void; name?: string }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => { const d = value ? localInputDate(value.slice(0, 10)) : new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  const selected = value.slice(0, 10);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const weekdays = Array.from({ length: 7 }, (_, day) => new Date(2023, 0, day + 1).toLocaleDateString(undefined, { weekday: "short" }));
  return <div className="dashboard-dates task-due-picker" ref={ref}>
    {name && <input type="hidden" name={name} value={value} />}
    <button type="button" className="quiet-button task-due-picker__trigger" aria-label="Due date and time" aria-expanded={open} onClick={() => { if (!open) { const d = value ? localInputDate(selected) : new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); } setOpen(!open); }}><CalendarDays size={16} aria-hidden="true" />{value ? new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Choose due date"}</button>
    {open && <div className="dashboard-dates__panel task-due-picker__panel" role="dialog" aria-label="Choose a due date">
      <div className="dashboard-dates__calendar"><div className="dashboard-dates__heading"><button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16} /></button><b>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b><button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16} /></button></div>
        <div className="dashboard-dates__grid">{weekdays.map((day, i) => <span key={i} aria-hidden="true">{day.slice(0, 2)}</span>)}{Array.from({ length: month.getDay() }, (_, i) => <span key={`blank-${i}`} />)}{Array.from({ length: days }, (_, i) => { const date = new Date(month.getFullYear(), month.getMonth(), i + 1); const day = dateInputValue(date); return <button type="button" key={day} aria-label={date.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })} aria-pressed={selected === day} className={selected === day ? "is-range-edge" : ""} onClick={() => onChange(`${day}T${value.slice(11, 16) || "09:00"}`)}>{i + 1}</button>; })}</div>
        <div className="task-due-picker__actions"><label>Time <input type="time" value={value.slice(11, 16) || "09:00"} disabled={!selected} onChange={(event) => { if (selected && event.target.value) onChange(`${selected}T${event.target.value}`); }} /></label><button type="button" className="text-link" onClick={() => { onChange(""); setOpen(false); }}>Clear</button><button type="button" className="quiet-button" onClick={() => setOpen(false)}>Done</button></div>
      </div>
    </div>}
  </div>;
}
// Add, view and edit one task. Details live here and stay out of the list.
function TaskDialog({ task, leadId, leads, onSave, onDelete, onOpenLead, onClose }: { task?: Task; leadId?: string; leads: Lead[]; onSave: (fields: TaskFields, task?: Task) => Promise<void>; onDelete: (task: Task) => void; onOpenLead: (id: string) => void; onClose: () => void }) {
  const leadOption = (lead: Lead) => `${leadLabel(lead)} · ${lead.company}`;
  const linkedId = task?.leadId || leadId;
  const linked = linkedId ? leads.find((lead) => lead.id === linkedId) : undefined;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [due, setDue] = useState(/^\d{4}-\d{2}-\d{2}T/.test(task?.due || "") ? task!.due : "");
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const leadText = String(form.get("lead") || "").trim();
    const lead = leadText ? leads.find((item) => leadOption(item) === leadText) : null;
    if (leadText && !lead) return setError("Pick the lead from the list, or leave it empty.");
    setBusy(true);
    setError(null);
    try {
      await onSave({ title: String(form.get("title") || ""), details: String(form.get("details") || ""), due: String(form.get("due") || ""), leadId: lead?.id || null }, task);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the task.");
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="lead-form task-dialog" onSubmit={(event) => void submit(event)} role="dialog" aria-modal="true" aria-labelledby="task-dialog-title">
        <button type="button" className="close-button" onClick={onClose} aria-label="Close"><X /></button>
        <h2 id="task-dialog-title">{task ? "Task" : "Add a task"}</h2>
        {error && <p className="form-error" role="alert">{error}</p>}
        <label>What to do<input name="title" defaultValue={task?.title} placeholder="Email Andrea Lilley the NC math sample" maxLength={200} required autoFocus={!task} /></label>
        <label>Details<textarea name="details" defaultValue={task?.details} placeholder="Anything you need to remember: what was promised, links, who to ask for" rows={5} maxLength={4000} /></label>
        <div className="task-dialog__due"><span>Due</span><TaskDuePicker name="due" value={due} onChange={setDue} /></div>
        <label>Lead<input name="lead" defaultValue={linked ? leadOption(linked) : ""} placeholder="Optional. Start typing a name or district" list="task-dialog-leads" autoComplete="off" /></label>
        <datalist id="task-dialog-leads">{leads.map((lead) => <option key={lead.id} value={leadOption(lead)} />)}</datalist>
        <div className="task-dialog__actions">
          {task && <button type="button" className="quiet-button task-dialog__delete" onClick={() => onDelete(task)}><Trash2 size={16} aria-hidden="true" /> Delete</button>}
          {linked && task && <button type="button" className="quiet-button" onClick={() => onOpenLead(linked.id)}><Phone size={16} aria-hidden="true" /> Open lead</button>}
          <button className="primary-button" disabled={busy}>{busy ? "Saving…" : task ? "Save" : "Add task"}</button>
        </div>
      </form>
    </div>
  );
}

function Pipeline({
  leads,
  calls,
  onMove,
  onEdit,
  onCall,
  onAddTask,
  settings,
}: {
  leads: Lead[];
  calls: CallRecord[];
  onMove: (lead: Lead, stage: string) => void;
  onEdit: (lead: Lead) => void;
  onCall: (id: string) => void;
  onAddTask: (lead: Lead) => void;
  settings: Record<string, CampaignSettings>;
}) {
  const [stageLimits, setStageLimits] = useState<Record<string, number>>({});
  useEffect(() => { setStageLimits({}); }, [leads.length, leads[0]?.id]);
  const [dragging, setDragging] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [peekId, setPeekId] = useState<string | null>(null);
  const peek = leads.find((lead) => lead.id === peekId);
  const [over, setOver] = useState<string | null>(null);
  return (
    <section className="pipeline-page">
      <nav className="pipeline-stage-nav" aria-label="Jump to pipeline stage"><span>Jump to</span>{leadStages.map((stage, index) => <button type="button" key={stage} onClick={() => boardRef.current?.children[index]?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest", inline: "start" })}>{stage}</button>)}</nav>
      <div className="pipeline-board" ref={boardRef}>
        {leadStages.map((stage) => {
          const items = leads.filter((lead) => lead.status === stage);
          return (
            <section
              key={stage}
              className={`pipeline-column${over === stage ? " is-over" : ""}`}
              onDragOver={(event) => { event.preventDefault(); setOver(stage); }}
              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null); }}
              onDrop={(event) => {
                event.preventDefault();
                setOver(null);
                const lead = leads.find((item) => item.id === event.dataTransfer.getData("text/plain"));
                if (lead && lead.status !== stage) onMove(lead, stage);
              }}
            >
              <header>
                <b>{stage}</b><span>{items.length}</span>
                <p className="stage-legend" aria-label={`${stage} legend`}>{stageLegends[stage].map(([tone, label]) => <span key={label}><Dots tones={[tone]} />{label}</span>)}</p>
              </header>
              <div className="pipeline-cards">
                {items.slice(0, stageLimits[stage] || 20).map((lead) => (
                  <article
                    key={lead.id}
                    className={`pipeline-card${dragging === lead.id ? " is-dragging" : ""}`}
                    draggable
                    onDragStart={(event) => { event.dataTransfer.setData("text/plain", lead.id); event.dataTransfer.effectAllowed = "move"; setDragging(lead.id); }}
                    onDragEnd={() => setDragging(null)}
                    role="button"
                    tabIndex={0}
                    aria-label={`Details for ${leadLabel(lead)}`}
                    onClick={() => setPeekId(lead.id)}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setPeekId(lead.id); } }}
                  >
                    <span className="pipeline-card__who"><i aria-hidden="true" className="lead-avatar lead-avatar--small"><LeadFace id={lead.id} /></i><b>{leadLabel(lead)}</b></span>
                    <small>{leadSubtitle(lead)}</small>
                    <span className="pipeline-card__meta">{formatPhone(lead.phone, lead.extension)}</span>
                    <StageLine lead={lead} calls={calls} value={dealValue(lead, settings)} />
                    {lead.campaigns?.length ? <span className="pipeline-card__meta">{lead.campaigns.join(", ")}</span> : null}
                  </article>
                ))}
                <MoreRows remaining={Math.max(0, items.length - (stageLimits[stage] || 20))} onMore={() => setStageLimits((limits) => ({ ...limits, [stage]: (limits[stage] || 20) + 20 }))} />
                {!items.length && <p className="pipeline-empty">Drop a lead here</p>}
              </div>
            </section>
          );
        })}
      </div>
      {peek && <LeadPeek lead={peek} calls={calls} onClose={() => setPeekId(null)} onMove={onMove} onEdit={(lead) => { setPeekId(null); onEdit(lead); }} onCall={onCall} onAddTask={(lead) => { setPeekId(null); onAddTask(lead); }} />}
    </section>
  );
}

// Campaigns with leads, plus new ones that so far only have a script.
function allCampaigns(leads: Lead[], settings: Record<string, CampaignSettings>) {
  return [...new Set([...campaignsOf(leads), ...Object.keys(settings), "No campaign"])].sort((left, right) => left === "No campaign" ? 1 : right === "No campaign" ? -1 : left.localeCompare(right));
}

function Campaigns({ leads, onStart, onView, onStage, onImport, settings, onScript }: { leads: Lead[]; onStart: (name: string) => void; onView: (name: string) => void; onStage: (name: string) => void; onImport: (name?: string) => void; settings: Record<string, CampaignSettings>; onScript: (name: string) => void }) {
  const names = allCampaigns(leads, settings);
  const [visibleCount, setVisibleCount] = useState(20);
  const untagged = leads.filter((lead) => !lead.campaigns?.length).length;
  return (
    <section className="campaigns-page">
      {!names.length && <div className="empty-state">No campaigns yet. Start one with New campaign, or import a CSV and give it a campaign name.</div>}
      <div className="campaign-list">
        {names.slice(0, visibleCount).map((name) => {
          const items = leads.filter((lead) => lead.campaigns?.includes(name));
          const toCall = items.filter(inQueue).length;
          return (
            <article className="campaign-card" key={name}>
              <header><h2>{name}</h2><span>{items.length} lead{items.length === 1 ? "" : "s"}{settings[name]?.script || settings[name]?.pdf ? " · Script ready" : " · No script yet"}{settings[name]?.value ? ` · $${settings[name]!.value!.toLocaleString()} a deal` : ""}</span></header>
              {/* One bar for the whole campaign: each stage's share of its leads, same colors as the counts below. */}
              <div className="campaign-bar" aria-hidden="true">
                {leadStages.map((stage) => { const count = items.filter((lead) => lead.status === stage).length; return count ? <i key={stage} className={`dot--${campaignStageTone[stage]}`} style={{ flexGrow: count }} /> : null; })}
              </div>
              <dl className="campaign-stages">
                {leadStages.map((stage) => <div key={stage}><dt><button type="button" className="stretch-link" onClick={() => onStage(name)} title={`Open ${name} on the pipeline`}><Dots tones={[campaignStageTone[stage]]} />{stage === "Meeting booked" ? "Meetings" : stage}</button></dt><dd>{items.filter((lead) => lead.status === stage).length}</dd></div>)}
              </dl>
              <div className="campaign-card__actions">
                <button type="button" className="icon-button" data-tour="campaign-settings" aria-label={`Settings for ${name}`} title="Campaign settings" onClick={() => onScript(name)}><SlidersHorizontal size={16} aria-hidden="true" /></button>
                {items.length ? <button type="button" className="icon-button" aria-label={`View leads in ${name}`} title="View leads" onClick={() => onView(name)}><Users size={16} aria-hidden="true" /></button> : null}
                {items.length
                  ? <button type="button" className="primary-button" disabled={!toCall} onClick={() => onStart(name)}><PhoneCall size={16} aria-hidden="true" /> Start calling ({toCall})</button>
                  : <button type="button" className="primary-button" onClick={() => onImport(name)}><FileUp size={16} aria-hidden="true" /> Import leads</button>}
              </div>
            </article>
          );
        })}
      </div>
      <MoreRows remaining={Math.max(0, names.length - visibleCount)} onMore={() => setVisibleCount((count) => count + 20)} />
      {untagged > 0 && names.length > 0 && <p className="campaigns-note">{untagged} lead{untagged === 1 ? " isn't" : "s aren't"} in a campaign. Add one when you edit a lead, or import the CSV again into a campaign.</p>}
    </section>
  );
}

// The "If {{variable}} rule:" lines in a script (not the indented lines under them), as plain words.
function scriptRules(text = "") {
  return text.replace(/\r\n/g, "\n").split("\n").filter((line) => !/^(\s{2,}|\t)\S/.test(line)).map((line) => parseCondition(line)).filter((rule): rule is NonNullable<typeof rule> => Boolean(rule)).map((rule) => `If ${describeCondition(rule)}`);
}
// One card per campaign: what its script has, with links into that campaign's Settings popup.
// The campaign picker for setting up one campaign (Scripts): a panel on the left. Record pages use the top dropdown.
// "All campaigns" is the first row, only where the page can show every campaign at once.
function CampaignRail({ campaigns, value, onPick, detail, allowAll = false }: { campaigns: string[]; value: string; onPick: (name: string) => void; detail: (name: string) => string; allowAll?: boolean }) {
  const row = (name: string, label: string, sub: string) => (
    <button key={name} type="button" className={name === value ? "is-active" : ""} aria-current={name === value || undefined} onClick={() => onPick(name)}>
      <b>{label}</b>
      <small>{sub}</small>
    </button>
  );
  return (
    <nav className="campaign-rail" aria-label="Campaigns">
      <p>Campaigns</p>
      {allowAll && row(allCampaignsValue, "All campaigns", detail(allCampaignsValue))}
      {campaigns.map((name) => row(name, name, detail(name)))}
    </nav>
  );
}

// For pages that need one campaign when "All campaigns" is picked: says why, and lists the campaigns to pick from.
function PickCampaign({ title, body, campaigns, detail, onPick }: { title: string; body: string; campaigns: string[]; detail: (name: string) => string; onPick: (name: string) => void }) {
  return (
    <div className="pick-campaign">
      <FileText size={20} aria-hidden="true" />
      <b>{title}</b>
      <span>{body}</span>
      <CampaignRail campaigns={campaigns} value="" onPick={onPick} detail={detail} />
    </div>
  );
}

function ScriptPreview({ item, campaign, onClose, onEdit }: { item: CampaignScript; campaign: string; onClose: () => void; onEdit: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialogRef.current?.showModal(); }, []);
  return <dialog ref={dialogRef} className="script-preview" aria-labelledby="script-preview-title" onClose={onClose}>
    <div className="script-preview__toolbar"><button type="button" className="script-preview__back" onClick={onClose}><ArrowRight size={16} aria-hidden="true" /> All scripts</button><button type="button" className="quiet-button" onClick={onEdit}>Edit script</button></div>
    <article className="script-preview__page">
      <header className="script-preview__header">
        <div className="script-preview__symbol" aria-hidden="true"><ScrollText size={24} /></div>
        <div><p className="script-preview__campaign">{campaign}</p><h2 id="script-preview-title">{item.name}</h2></div>
      </header>
      <div className="script-preview__divider"><span>THE SCRIPT</span><span aria-hidden="true" /></div>
      <div className="script-preview__body">{item.script.trim() ? <ScriptView text={item.script} /> : <p>No script text yet.</p>}</div>
      <footer className="script-preview__end"><ScrollText size={16} aria-hidden="true" /><span>End of script</span></footer>
    </article>
  </dialog>;
}

// Scripts, per campaign: every script it has, and a radio to pick the one the call screen shows.
// A campaign has to be picked first (left), so it's always clear whose scripts you're looking at and adding to.
function ScriptsPage({ leads, calls, settings, campaign, onPick, onEdit, onChanged }: { leads: Lead[]; calls: CallRecord[]; settings: Record<string, CampaignSettings>; campaign: string; onPick: (name: string) => void; onEdit: (name: string, tab: CampaignTab, scriptId?: string) => void; onChanged: (message: string) => Promise<void> }) {
  const all = allCampaigns(leads, settings);
  const names = all.includes(campaign) ? [campaign] : [];
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ campaign: string; item: CampaignScript } | null>(null);
  const change = async (name: string, body: Record<string, string>, message: string) => {
    setBusy(true);
    try {
      await api("/api/campaigns/script", { method: "PUT", body: JSON.stringify({ campaign: name, ...body }) });
      await onChanged(message);
    } catch (error) {
      await onChanged(error instanceof Error ? error.message : "Couldn't change the script.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="scripts-page">
      {!all.length && <div className="empty-state">No campaigns yet. Start one on the Campaigns page.</div>}
      {all.length > 0 && <div>
      {!names.length && <PickCampaign title="Scripts belong to one campaign" body="Pick the campaign whose scripts you want to see, add to or switch. The sidebar switches to it too." campaigns={all} detail={(name) => { const count = campaignScripts(settings[name] || {}).length; return `${count} script${count === 1 ? "" : "s"}`; }} onPick={onPick} />}
      {names.map((name) => {
        const own = settings[name] || {};
        const scripts = campaignScripts(own);
        const inUse = scripts.some((item) => item.id === own.activeScript) ? own.activeScript : scripts[0]?.id;
        const count = leads.filter((lead) => lead.campaigns?.includes(name)).length;
        const performance = scripts.map((script) => {
          const attempts = calls.filter((call) => call.scriptCampaign === name && call.scriptId === script.id);
          const results = attempts.map((call) => calls.find((result) => result.sourceCallId === call.id)).filter((call): call is CallRecord => Boolean(call));
          const connects = results.filter((call) => conversationOutcomes.includes(call.outcome)).length;
          const meetings = results.filter((call) => call.outcome === "Meeting booked").length;
          return { id: script.id, attempts: attempts.length, results: results.length, connects, meetings };
        });
        const eligible = performance.filter((item) => item.connects >= 20 && item.meetings > 0).sort((left, right) => right.meetings / right.connects - left.meetings / left.connects);
        const leader = eligible.length >= 2 && eligible[0].meetings / eligible[0].connects > eligible[1].meetings / eligible[1].connects ? eligible[0].id : null;
        return (
          <section className="scripts-campaign" key={name} aria-label={`Scripts for ${name}`}>
            <header>
              <div><h2>{name}</h2><span>{count} lead{count === 1 ? "" : "s"}{own.pdf ? " · PDF attached" : ""}</span></div>
              <button type="button" className="quiet-button" onClick={() => onEdit(name, "variables")}>Variables</button>
            </header>
            {!scripts.length && <p className="scripts-campaign__empty">No script yet. <button type="button" className="text-link" onClick={() => onEdit(name, "script", "new")}>Write the first one</button></p>}
            <ul className="script-cards" aria-label={`Scripts for ${name}`}>
              {scripts.map((item) => {
                const variables = scriptVariables(item.script).length;
                const rules = scriptRules(item.script).length;
                const { attempts, results, connects, meetings } = performance.find((entry) => entry.id === item.id)!;
                return (
                  <li key={item.id} className={`script-card${item.id === inUse ? " is-in-use" : ""}`}>
                    <div className="script-card__heading"><div className="script-card__title"><span className="script-card__icon" aria-hidden="true"><ScrollText size={16} /></span><h3><button type="button" className="script-card__open" onClick={() => setPreview({ campaign: name, item })} aria-label={`Preview ${item.name}`}>{item.name}</button></h3></div>{item.id === inUse && <span className="script-card__badge">In use</span>}</div>
                    <p className="script-card__meta">{variables} variable{variables === 1 ? "" : "s"}{rules ? ` · ${rules} only-if rule${rules === 1 ? "" : "s"}` : ""}</p>
                    <div className="script-card__performance"><b>Script performance · All time{item.id === leader ? " · Highest meeting rate" : ""}</b>{attempts ? <><span>{attempts} call{attempts === 1 ? "" : "s"} · {connects} connect{connects === 1 ? "" : "s"} · {meetings} meeting{meetings === 1 ? "" : "s"}</span><span>{connects ? `${Math.round(meetings / connects * 100)}% meeting rate${connects < 20 ? " · Early results" : ""}` : "No logged connects yet"}{attempts > results ? ` · ${attempts - results} without a linked outcome` : ""}</span></> : <span>No tracked calls yet. Results start with new calls.</span>}</div>
                    <div className="script-card__actions">
                      {item.id !== inUse && <button type="button" className="quiet-button" disabled={busy} onClick={() => void change(name, { activate: item.id }, `${item.name} is now the script for ${name}.`)}>Use this script</button>}
                      <button type="button" className="text-link" onClick={() => onEdit(name, "script", item.id)}>Edit</button>
                      <button type="button" className="text-link" disabled={busy} onClick={() => { if (window.confirm(`Delete ${item.name}? This cannot be undone.`)) void change(name, { remove: item.id }, `${item.name} deleted.`); }}>Delete</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      </div>}
      {preview && <ScriptPreview item={preview.item} campaign={preview.campaign} onClose={() => setPreview(null)} onEdit={() => { setPreview(null); onEdit(preview.campaign, "script", preview.item.id); }} />}
    </section>
  );
}

// ---- Automations, n8n style ----
const triggerInfo: Record<AutomationTrigger, { title: string; detail: string; icon: typeof PhoneCall }> = {
  sms_received: { title: "Text received", detail: "When a text arrives from a matched lead", icon: MessageSquare },
  qualified: { title: "Qualifiers answered", detail: "When a caller saves a lead's qualifier answers", icon: ListChecks },
  lead: { title: "Lead comes up", detail: "When a lead opens on the call screen", icon: UserRound },
  outcome: { title: "Call outcome logged", detail: "After you log how a call went", icon: ClipboardList },
  voicemail: { title: "Voicemail dropped", detail: "When you press Drop voicemail at the beep", icon: Voicemail },
  transcribed: { title: "Call transcribed", detail: "After a transcribed call ends and you log the outcome", icon: FileText },
};
const stepInfo: Record<AutomationStep["type"], { title: string; detail: string; icon: typeof PhoneCall }> = {
  if: { title: "If", detail: "Check the lead, then go down Yes or No", icon: Filter },
  say: { title: "Show a line", detail: "A line to say, at the top of the call screen", icon: MessageSquare },
  ask: { title: "Ask AI", detail: "Ask about the call and save the answer to a lead field", icon: Sparkles },
  ai: { title: "AI", detail: "Run your prompts and pass the output to later steps", icon: Sparkles },
  wait: { title: "Wait", detail: "Pause, then carry on with the next steps", icon: Hourglass },
  email: { title: "Send email", detail: "Email the lead from your own domain (Settings → Email)", icon: Mail },
  sms: { title: "Send text", detail: "Text the lead from your Twilio number", icon: Send },
  play: { title: "Play a voicemail", detail: "One of your Voicemails, then hang up", icon: Volume2 },
  stage: { title: "Move to stage", detail: "Put the lead in another pipeline stage", icon: Tag },
  followup: { title: "Follow up later", detail: "Set the follow-up some business days out", icon: CalendarClock },
};
// Which steps make sense after each trigger.
const stepsFor: Record<AutomationTrigger, AutomationStep["type"][]> = { lead: ["if", "say"], outcome: ["ai", "if", "wait", "email", "sms", "stage", "followup"], voicemail: ["if", "play"], transcribed: ["ai", "ask", "if", "wait", "email", "sms", "stage", "followup"], qualified: ["if", "wait", "email", "sms", "stage", "followup"], sms_received: ["ai", "if", "wait", "email", "sms", "stage", "followup"] };
const conditionOps: ConditionOp[] = ["is", "is not", "contains", "is empty", "is not empty"];
function newStep(type: AutomationStep["type"]): AutomationStep {
  if (type === "if") return { type, field: "", op: "is", value: "" };
  if (type === "say") return { type, text: "" };
  if (type === "ask") return { type, prompt: "", field: "Call summary" };
  if (type === "ai") return { type, system: "", assistant: "", prompt: "", field: "AI output" };
  if (type === "wait") return { type, amount: 1, unit: "days" };
  if (type === "email") return { type, to: "", subject: "", body: "" };
  if (type === "sms") return { type, text: "" };
  if (type === "play") return { type, recordingId: "" };
  if (type === "stage") return { type, stage: "Follow-up" };
  return { type, days: 2 };
}
function fieldLabel(field: string) {
  if (field === "message") return "Received text";
  if (field === "qualifier:__all__") return "All qualifiers met";
  if (field.startsWith("qualifier:")) return field.slice(10);
  if (field.startsWith("detail:")) return field.slice(7);
  return variableFields.find(([key]) => key === field)?.[1] || `{{${field}}}`;
}
function stepSummary(step: AutomationStep, vault: Recording[]) {
  if (step.type === "if") return step.field ? `${fieldLabel(step.field)} ${step.op}${step.op.includes("empty") ? "" : ` "${step.value}"`}` : "Pick a field";
  if (step.type === "say") return step.text.trim() || "Write the line";
  if (step.type === "ask") return step.prompt.trim() ? `${step.field}: ${step.prompt}` : "Write the question";
  if (step.type === "ai") return step.prompt.trim() ? `Output: ${step.field}` : "Write a prompt";
  if (step.type === "wait") return `${step.amount} ${step.amount === 1 ? step.unit.replace(/s$/, "") : step.unit}`;
  if (step.type === "email") return step.subject.trim() || "Write the email";
  if (step.type === "sms") return step.text.trim() || "Write the text";
  if (step.type === "play") return vault.find((item) => item.id === step.recordingId)?.name || (step.recordingId ? "Recording deleted" : "Pick a voicemail");
  if (step.type === "stage") return step.stage;
  return `${step.days} business day${step.days === 1 ? "" : "s"} out, 10:00`;
}
function triggerSummary(item: Automation) {
  const where = item.campaigns?.length ? `Runs for ${item.campaigns.join(", ")}` : "Runs for every campaign";
  if (!automationTriggers(item).some((trigger) => trigger === "outcome" || trigger === "transcribed")) return where;
  return `${where} · ${item.outcomes?.length ? item.outcomes.join(", ") : "any outcome"}`;
}
// A step isn't done until its main field is filled in.
const stepReady = (step: AutomationStep) => (step.type === "if" ? Boolean(step.field) : step.type === "say" ? Boolean(step.text.trim()) : step.type === "ask" || step.type === "ai" ? Boolean(step.prompt.trim() && step.field.trim()) : step.type === "email" ? Boolean(step.to && step.subject.trim() && step.body.trim()) : step.type === "sms" ? Boolean(step.text.trim()) : step.type === "play" ? Boolean(step.recordingId) : true);

function AutomationExport({ item }: { item: Automation }) {
  const download = (format: "open-dialer" | "n8n") => {
    const data = format === "n8n" ? n8nTemplate(item) : openDialerExport(item);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${item.name.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "automation"}-${format}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <details className="automation-export"><summary><FileDown size={15} aria-hidden="true" /> Export</summary><div className="automation-export__menu"><button type="button" aria-label="Download Open Dialer JSON" onClick={() => download("open-dialer")}>Open Dialer JSON</button><button type="button" aria-label="Download n8n template" onClick={() => download("n8n")}>n8n template</button><p>The n8n template preserves the diagram. Set up its triggers and actions in n8n before using it.</p></div></details>;
}

// The Automations page: every automation in the workspace. New ones start by picking a trigger, then open on the
// canvas, where the trigger node says which campaigns it listens to.
function AutomationsPage({ actionHost, automations, leads, settings, vault, onRefresh, onOpenVault }: { actionHost: HTMLElement | null; automations: Automation[]; leads: Lead[]; settings: Record<string, CampaignSettings>; vault: Recording[]; onRefresh: () => Promise<unknown>; onOpenVault: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [visibleAutomations, setVisibleAutomations] = useState(20);
  // A new automation opens at once, before the save comes back.
  const [created, setCreated] = useState<Automation | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const list = automations;
  const save = async (next: Automation[]) => {
    setError(null);
    setSaving(true);
    try {
      await api("/api/automations", { method: "PUT", body: JSON.stringify({ automations: next }) });
      await onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save the automation.");
    } finally {
      setSaving(false);
    }
  };
  const create = (trigger: AutomationTrigger) => {
    const item: Automation = { id: `au_${Date.now()}`, name: triggerInfo[trigger].title, on: false, trigger, campaigns: [], ...(trigger === "outcome" || trigger === "transcribed" ? { outcomes: [] } : {}), nodes: [{ id: "trigger", step: null, x: 0, y: 0 }], edges: [] };
    setPicking(false);
    setCreated(item);
    setOpenId(item.id);
    void save([...list, item]);
  };
  const open = list.find((item) => item.id === openId) || (created?.id === openId ? created : undefined);
  if (open) {
    return (
      <AutomationEditor key={open.id} automation={open} leads={leads} settings={settings} vault={vault} error={error}
        onBack={() => setOpenId(null)}
        onSave={(next) => save(list.some((item) => item.id === next.id) ? list.map((item) => (item.id === next.id ? next : item)) : [...list, next])}
        onDelete={() => { setOpenId(null); void save(list.filter((item) => item.id !== open.id)); }}
        onOpenVault={onOpenVault} />
    );
  }
  return (
    <section className="flow-page">
      {actionHost && createPortal(<button type="button" className="primary-button" onClick={() => setPicking(true)}><Plus size={16} aria-hidden="true" /> New automation</button>, actionHost)}
      {error && <p className="form-error" role="alert">{error}</p>}
      {list.length ? (
        <div className="automation-list">
          {list.slice(0, visibleAutomations).map((item) => {
            const Icon = triggerInfo[item.trigger].icon;
            return (
              <article className={`automation-row${item.on ? "" : " is-off"}`} key={item.id}>
                <button type="button" className="automation-row__open" onClick={() => setOpenId(item.id)}>
                  <span className="automation-row__icon" aria-hidden="true"><Icon size={18} /></span>
                  <span className="automation-row__text"><b>{item.name}</b><small>{automationTriggers(item).map((trigger) => triggerInfo[trigger].title).join(" or ")} · {triggerSummary(item)} · {flowSteps(item).length ? flowSteps(item).map((step) => stepInfo[step.type].title).join(" → ") : "No steps yet"}</small></span>
                </button>
                <label className="automation-switch">
                  <input type="checkbox" role="switch" checked={item.on} onChange={() => void save(list.map((entry) => (entry.id === item.id ? { ...entry, on: !entry.on } : entry)))} />
                  <span>{item.on ? "Active" : "Off"}</span>
                </label>
                <AutomationExport item={item} />
              </article>
            );
          })}
          <MoreRows remaining={Math.max(0, list.length - visibleAutomations)} onMore={() => setVisibleAutomations((count) => count + 20)} />
        </div>
      ) : (
        <button type="button" className="flow-empty" onClick={() => setPicking(true)}>
          <span className="flow-empty__plus" aria-hidden="true"><Plus size={28} /></span>
          <b>Add your first automation</b>
          <small>Pick what starts it: a lead coming up, a call outcome, or a voicemail drop.</small>
        </button>
      )}
      {picking && (
        <aside className="flow-panel" role="dialog" aria-labelledby="flow-panel-title">
          <header>
            <h2 id="flow-panel-title">What starts this automation?</h2>
            <button type="button" className="close-button" onClick={() => setPicking(false)} aria-label="Close"><X size={18} /></button>
          </header>
          <div className="flow-options">
            {(Object.keys(triggerInfo) as AutomationTrigger[]).map((trigger) => {
              const Icon = triggerInfo[trigger].icon;
              return (
                <button type="button" className="flow-option" key={trigger} onClick={() => create(trigger)}>
                  <span className="flow-option__icon flow-option__icon--trigger" aria-hidden="true"><Icon size={18} /></span>
                  <span><b>{triggerInfo[trigger].title}</b><small>{triggerInfo[trigger].detail}</small></span>
                </button>
              );
            })}
          </div>
        </aside>
      )}
    </section>
  );
}

// One automation on the canvas: the trigger, its steps joined by wires, and a + to add the next step. Clicking a
// node opens its settings on the right. Changes save half a second after the last edit.
// The automation editor, n8n style: nodes on a canvas you pan and zoom. Drag from a node's output dot to another
// node to connect them (one output can feed several nodes); an If has Yes and No outputs. The + on an output adds a
// node already connected there. Loops are refused. Clicking a node opens its settings on the right.
type FlowCardData = { id: string };
const FlowContext = createContext<{ draft: Automation; vault: Recording[]; selected: string | null; onAdd: (id: string, port: FlowEdge["port"]) => void } | null>(null);
function FlowCard({ id }: { id: string }) {
  const flow = useContext(FlowContext)!;
  const node = flow.draft.nodes?.find((entry) => entry.id === id);
  if (!node) return null;
  const step = node.step;
  const Icon = step ? stepInfo[step.type].icon : triggerInfo[flow.draft.trigger].icon;
  const kind = !step ? "trigger" : step.type === "if" ? "switch" : "action";
  const ports: [FlowEdge["port"], string][] = step?.type === "if" ? [["yes", "Yes"], ["no", "No"]] : [["out", ""]];
  return (
    <div className={`flow-card${flow.selected === id ? " is-selected" : ""}`}>
      {step && <Handle type="target" position={Position.Left} className="flow-handle" />}
      <div className={`flow-node flow-node--${kind}${step && !stepReady(step) ? " is-unfinished" : ""}`}>
        <span className="flow-node__icon" aria-hidden="true"><Icon size={18} /></span>
        <span className="flow-node__text"><b>{step ? stepInfo[step.type].title : automationTriggers(flow.draft).map((trigger) => triggerInfo[trigger].title).join(" or ")}</b><small>{step ? stepSummary(step, flow.vault) : triggerSummary(flow.draft)}</small></span>
      </div>
      {ports.map(([port, label], index) => {
        const top = ports.length === 1 ? "50%" : `${30 + index * 40}%`;
        return (
          <Fragment key={port}>
            <Handle type="source" position={Position.Right} id={port} className={`flow-handle flow-handle--${port}`} style={{ top }} />
            {label && <span className={`flow-port flow-port--${port}`} style={{ top }}>{label}</span>}
            <button type="button" className="flow-plus nodrag" style={{ top }} onClick={(event) => { event.stopPropagation(); flow.onAdd(id, port); }} aria-label={`Add a node after ${step ? stepInfo[step.type].title : "the trigger"}${label ? ` (${label})` : ""}`}><Plus size={14} /></button>
          </Fragment>
        );
      })}
    </div>
  );
}
const flowNodeTypes = { card: ({ id }: { id: string }) => <FlowCard id={id} /> };
const toFlowNode = (node: FlowNode) => ({ id: node.id, type: "card", position: { x: node.x, y: node.y }, data: { id: node.id } as FlowCardData, deletable: node.id !== "trigger" });
const toFlowEdge = (edge: FlowEdge) => ({ id: `${edge.from}:${edge.port}:${edge.to}`, source: edge.from, sourceHandle: edge.port, target: edge.to, className: `flow-edge flow-edge--${edge.port}` });

function AutomationEditor({ automation, leads: allLeads, settings: allSettings, vault, error, onBack, onSave, onDelete, onOpenVault }: { automation: Automation; leads: Lead[]; settings: Record<string, CampaignSettings>; vault: Recording[]; error: string | null; onBack: () => void; onSave: (next: Automation) => Promise<void>; onDelete: () => void; onOpenVault: () => void }) {
  const [draft, setDraft] = useState<Automation>(() => { const { steps: _old, ...rest } = automation; return { ...rest, ...flowGraph(automation) }; });
  const nodes = draft.nodes || [];
  const edges = draft.edges || [];
  const selectedTriggers = automationTriggers(draft);
  // The panel shows the trigger, a node's settings (its id), or the list of nodes to add after `addFrom`.
  const [panel, setPanel] = useState<string | null>(nodes.length > 1 ? null : "add");
  const [addFrom, setAddFrom] = useState<{ id: string; port: FlowEdge["port"] } | null>(nodes.length > 1 ? null : { id: "trigger", port: "out" });
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState(nodes.map(toFlowNode));
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState(edges.map(toFlowEdge));
  const dirty = useRef(false);
  useEffect(() => {
    if (!dirty.current) return;
    const timer = window.setTimeout(() => { dirty.current = false; void onSave(draft); }, 500);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const change = (next: Automation) => { dirty.current = true; setDraft(next); };
  const back = () => { if (dirty.current) { dirty.current = false; void onSave(draft); } onBack(); };
  const campaignNames = allCampaigns(allLeads, allSettings);
  // The leads this trigger hears from: the picked campaigns' leads, or everyone.
  const leads = draft.campaigns?.length ? allLeads.filter((lead) => lead.campaigns?.some((name) => draft.campaigns!.includes(name))) : allLeads;
  const scripts = (draft.campaigns?.length ? draft.campaigns : campaignNames).map((name) => allSettings[name]?.script || "").join("\n");
  const columns = [...new Set(leads.flatMap((lead) => Object.keys(lead.details || {})))].sort();
  const asked = flowSteps(draft).flatMap((item) => ((item.type === "ask" || item.type === "ai") && item.field.trim() ? [[`output:${item.field.trim()}`, `${item.field.trim()} (this run's AI output)`] as [string, string]] : []));
  const qualifiers = [...new Set((draft.campaigns?.length ? draft.campaigns : campaignNames).flatMap((name) => allSettings[name]?.bookingCriteria || []))];
  const fields: [string, string][] = [...(selectedTriggers.includes("sms_received") ? [["message", "Received text"]] as [string, string][] : []), ...(selectedTriggers.includes("qualified") ? [["qualifier:__all__", "All qualifiers met"], ...qualifiers.map((item) => [`qualifier:${item}`, `Qualifier: ${item}`])] as [string, string][] : []), ...asked, ...scriptVariables(scripts).map((name) => [name, `{{${name}}}`] as [string, string]), ...variableFields.filter(([key]) => key !== "phone"), ...columns.map((column) => [`detail:${column}`, column] as [string, string])];
  const openNode = panel && panel !== "trigger" && panel !== "add" ? nodes.find((node) => node.id === panel) : undefined;
  const step = openNode?.step || undefined;
  const connect = (edge: FlowEdge) => {
    if (edge.to === "trigger" || edge.from === edge.to || flowReaches(edges, edge.to, edge.from) || edges.some((item) => item.from === edge.from && item.port === edge.port && item.to === edge.to)) return false;
    change({ ...draft, edges: [...edges, edge] });
    setFlowEdges((current) => [...current, toFlowEdge(edge)]);
    return true;
  };
  const addNode = (type: AutomationStep["type"]) => {
    const source = addFrom ? nodes.find((node) => node.id === addFrom.id) : undefined;
    const siblings = source ? edges.filter((edge) => edge.from === source.id).length : 0;
    const node: FlowNode = { id: `n${Date.now().toString(36)}`, step: newStep(type), x: (source?.x ?? 0) + 300, y: (source?.y ?? 0) + siblings * 110 + (addFrom?.port === "no" ? 60 : 0) };
    const edge: FlowEdge | null = source && addFrom ? { from: source.id, port: addFrom.port, to: node.id } : null;
    change({ ...draft, nodes: [...nodes, node], edges: edge ? [...edges, edge] : edges });
    setFlowNodes((current) => [...current, toFlowNode(node)]);
    if (edge) setFlowEdges((current) => [...current, toFlowEdge(edge)]);
    setAddFrom(null);
    setPanel(node.id);
  };
  const removeNodes = (ids: string[]) => {
    const gone = new Set(ids.filter((id) => id !== "trigger"));
    if (!gone.size) return;
    change({ ...draft, nodes: nodes.filter((node) => !gone.has(node.id)), edges: edges.filter((edge) => !gone.has(edge.from) && !gone.has(edge.to)) });
    setFlowNodes((current) => current.filter((node) => !gone.has(node.id)));
    setFlowEdges((current) => current.filter((edge) => !gone.has(edge.source) && !gone.has(edge.target)));
    if (panel && gone.has(panel)) setPanel(null);
  };
  const setStep = (id: string, next: AutomationStep) => change({ ...draft, nodes: nodes.map((node) => (node.id === id ? { ...node, step: next } : node)) });
  const addTitle = addFrom ? (() => { const from = nodes.find((node) => node.id === addFrom.id); const name = from?.step ? stepInfo[from.step.type].title : triggerInfo[draft.trigger].title; return addFrom.port === "out" ? `After ${name}` : `If ${addFrom.port === "yes" ? "Yes" : "No"}`; })() : "Add a node";
  return (
    <section className={`flow-page${panel !== null ? " has-panel" : ""}`}>
      <div className="flow-editor-summary">
        <div className="flow-editor-head">
          <button type="button" className="quiet-button" onClick={back}><ChevronRight size={16} className="flip" aria-hidden="true" /> All automations</button>
          <input className="flow-editor-head__name" value={draft.name} onChange={(event) => change({ ...draft, name: event.target.value })} aria-label="Automation name" title="Click to edit" />
          <label className="automation-switch">
            <input type="checkbox" role="switch" checked={draft.on} onChange={() => change({ ...draft, on: !draft.on })} />
            <span>{draft.on ? "Active" : "Off"}</span>
          </label>
          <AutomationExport item={draft} />
          <button type="button" className="text-link" onClick={() => { if (window.confirm(`Delete ${draft.name}?`)) { dirty.current = false; onDelete(); } }}><Trash2 size={16} aria-hidden="true" /> Delete</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <p className="flow-editor-status">{draft.on ? "Active · " : "Off · "}{selectedTriggers.map((trigger) => triggerInfo[trigger].title).join(" or ")}. {triggerSummary(draft)}. {flowSteps(draft).length ? `${flowSteps(draft).length} step${flowSteps(draft).length === 1 ? "" : "s"} added.` : "Add a step, then turn it on when you're ready."} Changes save automatically.</p>
      </div>
      <FlowContext.Provider value={{ draft, vault, selected: panel, onAdd: (id, port) => { setAddFrom({ id, port }); setPanel("add"); } }}>
        <div className="flow-board">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={flowNodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={(connection) => { if (connection.source && connection.target) connect({ from: connection.source, port: (connection.sourceHandle || "out") as FlowEdge["port"], to: connection.target }); }}
            isValidConnection={(connection) => Boolean(connection.source && connection.target && connection.target !== "trigger" && connection.source !== connection.target && !flowReaches(edges, connection.target, connection.source))}
            onNodeClick={(_, node) => { setAddFrom(null); setPanel(node.id === "trigger" ? "trigger" : node.id); }}
            onPaneClick={() => setPanel(null)}
            onNodeDragStop={(_, __, moved) => { const at = new Map(moved.map((node) => [node.id, node.position])); change({ ...draft, nodes: nodes.map((node) => (at.has(node.id) ? { ...node, x: Math.round(at.get(node.id)!.x), y: Math.round(at.get(node.id)!.y) } : node)) }); }}
            onNodesDelete={(deleted) => removeNodes(deleted.map((node) => node.id))}
            onEdgesDelete={(deleted) => { const gone = new Set(deleted.map((edge) => edge.id)); change({ ...draft, edges: edges.filter((edge) => !gone.has(toFlowEdge(edge).id)) }); }}
            deleteKeyCode={["Backspace", "Delete"]}
            fitView
            fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
            minZoom={0.3}
            maxZoom={1.5}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} size={1.2} />
            <Controls showInteractive={false} />
          </ReactFlow>
          <p className="flow-board__hint">Drag from a dot to connect. Click a line or node and press Delete to remove it.</p>
        </div>
      </FlowContext.Provider>
      {panel !== null && (
        <aside className="flow-panel" role="dialog" aria-labelledby="flow-panel-title">
          <header>
            <h2 id="flow-panel-title">{panel === "trigger" ? "What starts this automation?" : panel === "add" ? addTitle : step ? stepInfo[step.type].title : ""}</h2>
            <button type="button" className="close-button" onClick={() => setPanel(null)} aria-label="Close"><X size={18} /></button>
          </header>
          {panel === "trigger" && (
            <>
              <p className="campaign-settings__hint">Runs each time any selected event happens. A call can trigger it more than once if multiple events occur.</p>
              <fieldset className="flow-outcomes"><legend>Triggers</legend>{(Object.keys(triggerInfo) as AutomationTrigger[]).map((trigger) => {
                const checked = selectedTriggers.includes(trigger);
                const incompatible = flowSteps(draft).some((item) => !stepsFor[trigger].includes(item.type));
                return <label key={trigger}><input type="checkbox" checked={checked} disabled={checked ? selectedTriggers.length === 1 : incompatible} onChange={(event) => { const triggers = event.target.checked ? [...selectedTriggers, trigger] : selectedTriggers.filter((item) => item !== trigger); change({ ...draft, trigger: triggers[0], triggers }); }} /> {triggerInfo[trigger].title}{!checked && incompatible ? " · Remove incompatible actions to select" : ""}</label>;
              })}</fieldset>
              <fieldset className="flow-outcomes">
                <legend>From which campaigns? None ticked means any.</legend>
                {campaignNames.map((name) => (
                  <label key={name}><input type="checkbox" checked={Boolean(draft.campaigns?.includes(name))} onChange={(event) => change({ ...draft, campaigns: event.target.checked ? [...(draft.campaigns || []), name] : (draft.campaigns || []).filter((item) => item !== name) })} /> {name}</label>
                ))}
              </fieldset>
              {selectedTriggers.includes("transcribed") && <p className="campaign-settings__hint">Call transcribed needs Live transcription switched on in Settings → Live transcription. It runs once the transcript is in and you've logged the outcome.</p>}
              {selectedTriggers.includes("sms_received") && <p className="campaign-settings__hint">Runs when the sender matches exactly one lead. Unknown or shared numbers and opt-out texts don't start this automation. Use Received text in an If step, or {"{{message}}"} in a message or prompt.</p>}
              {selectedTriggers.some((trigger) => trigger === "outcome" || trigger === "transcribed") && (
                <fieldset className="flow-outcomes">
                  <legend>Which outcomes for call events? None ticked means any.</legend>
                  {callOutcomes.map((outcome) => (
                    <label key={outcome}><input type="checkbox" checked={Boolean(draft.outcomes?.includes(outcome))} onChange={(event) => change({ ...draft, outcomes: event.target.checked ? [...(draft.outcomes || []), outcome] : (draft.outcomes || []).filter((item) => item !== outcome) })} /> {outcome}</label>
                  ))}
                </fieldset>
              )}
            </>
          )}
          {panel === "add" && (
            <div className="flow-options">
              {!addFrom && <p className="campaign-settings__hint">It's added on its own. Drag from another node's dot to connect it, or use the + on a node to add one already connected.</p>}
              {selectedTriggers.length > 1 && <p className="campaign-settings__hint">Showing actions available for every selected trigger.</p>}
              {stepsFor[draft.trigger].filter((type) => selectedTriggers.every((trigger) => stepsFor[trigger].includes(type))).map((type) => {
                const Icon = stepInfo[type].icon;
                return (
                  <button type="button" className="flow-option" key={type} onClick={() => addNode(type)}>
                    <span className={`flow-option__icon flow-option__icon--${type === "if" ? "switch" : "action"}`} aria-hidden="true"><Icon size={18} /></span>
                    <span><b>{stepInfo[type].title}</b><small>{type === "if" ? "Goes down Yes or No, so each answer can lead somewhere different" : stepInfo[type].detail}</small></span>
                  </button>
                );
              })}
            </div>
          )}
          {step && openNode && (
            <StepSettings step={step} fields={fields} leads={leads} settings={allSettings} vault={vault} campaigns={draft.campaigns || []} onOpenVault={onOpenVault}
              onChange={(next) => setStep(openNode.id, next)}
              onRemove={() => removeNodes([openNode.id])} />
          )}
        </aside>
      )}
    </section>
  );
}

// One step's settings in the side panel.
function StepSettings({ step, fields, leads, settings, vault, campaigns = [], onOpenVault, onChange, onRemove }: { step: AutomationStep; fields: [string, string][]; leads: Lead[]; settings: Record<string, CampaignSettings>; vault: Recording[]; campaigns?: string[]; onOpenVault: () => void; onChange: (step: AutomationStep) => void; onRemove: () => void }) {
  const [gmail, setGmail] = useState<State["gmail"]>(null);
  useEffect(() => { if (step.type === "email") void api<State>("/api/state").then((state) => setGmail(state.gmail)).catch(() => {}); }, [step.type]);
  const variablesOf = (lead: Lead) => settings[scriptCampaignOf(lead, settings) || ""]?.variables;
  const values = step.type === "if" && step.field ? [...new Set(leads.map((lead) => fieldValue(step.field, lead, variablesOf(lead))).filter(Boolean))].slice(0, 50) : [];
  const matching = step.type === "if" && step.field ? leads.filter((lead) => matches(step, lead, variablesOf(lead))).length : 0;
  return (
    <div className="flow-step-settings">
      <p className="campaign-settings__hint">{stepInfo[step.type].detail}.</p>
      {step.type === "if" && (
        <>
          <label>Field<select value={step.field} onChange={(event) => onChange({ ...step, field: event.target.value })}><option value="" disabled>Pick a field…</option>{fields.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Rule<select value={step.op} onChange={(event) => onChange({ ...step, op: event.target.value as ConditionOp })}>{conditionOps.map((op) => <option key={op}>{op}</option>)}</select></label>
          {!step.op.includes("empty") && (
            <label>Value{step.field.startsWith("qualifier:") ? <select value={step.value} onChange={(event) => onChange({ ...step, value: event.target.value })}><option value="">Choose…</option><option>Yes</option><option>No</option></select> : <><input value={step.value} list="flow-values" onChange={(event) => onChange({ ...step, value: event.target.value })} placeholder={values[0] || "no website"} /><datalist id="flow-values">{values.map((value) => <option key={value} value={value} />)}</datalist></>}</label>
          )}
          {step.field && step.field !== "message" && !step.field.startsWith("qualifier:") && <small className="flow-step-settings__count">{matching} of {leads.length} lead{leads.length === 1 ? "" : "s"} match.</small>}
        </>
      )}
      {step.type === "ask" && (
        <>
          <label>Question<textarea rows={3} value={step.prompt} onChange={(event) => onChange({ ...step, prompt: event.target.value })} placeholder="Did they agree to a meeting? Answer yes or no." /><small>The AI reads the whole transcript ("You" and "Them") and answers this.</small></label>
          <label>Save the answer to<input value={step.field} onChange={(event) => onChange({ ...step, field: event.target.value })} list="flow-ask-fields" placeholder="Call summary" /><datalist id="flow-ask-fields">{fields.filter(([value]) => value.startsWith("detail:")).map(([value]) => <option key={value} value={value.slice(7)} />)}</datalist><small>A lead field. Add Only continue if after this step to act on the answer. Uses your AI key (Settings → AI).</small></label>
        </>
      )}
      {step.type === "ai" && <>
        <label>System prompt<textarea rows={3} value={step.system} onChange={(event) => onChange({ ...step, system: event.target.value })} placeholder="Describe the AI's role and instructions" /><small>Optional instructions for the AI.</small></label>
        <label>Assistant message<textarea rows={2} value={step.assistant} onChange={(event) => onChange({ ...step, assistant: event.target.value })} placeholder="Optional example of an assistant response" /><small>Sent as a prior assistant message.</small></label>
        <label>User prompt<textarea rows={4} value={step.prompt} onChange={(event) => onChange({ ...step, prompt: event.target.value })} placeholder={'Summarize this call: {{transcript}}'} /><small>Use {"{{first_name}}"}, {"{{company}}"}, {"{{outcome}}"}, {"{{call_time}}"} (UTC), and {"{{transcript}}"} when available. Prompts are sent to your configured AI provider.</small></label>
        <label>Save output to lead field<input value={step.field} onChange={(event) => onChange({ ...step, field: event.target.value })} placeholder="AI output" /><small>Use {`{{output:${step.field || "AI output"}}}`} in later prompts, emails, or texts; If nodes can select it too. The lead field also keeps the latest result.</small></label>
      </>}
      {step.type === "wait" && (
        <div className="flow-wait">
          <label>For<input type="number" min={1} max={365} value={step.amount} onChange={(event) => onChange({ ...step, amount: Math.max(1, Math.min(365, Number(event.target.value) || 1)) })} /></label>
          <label>&nbsp;<select value={step.unit} onChange={(event) => onChange({ ...step, unit: event.target.value as "minutes" | "hours" | "days" })}><option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option></select></label>
          <small>Then the steps after this one run. Turning the automation off cancels what's waiting.</small>
        </div>
      )}
      {step.type === "email" && (
        <>
          {gmail && <label>From<select value={step.from || ""} onChange={(event) => onChange({ ...step, from: event.target.value })}><option value="">Default ({gmail.from})</option>{gmail.aliases.map((alias) => <option key={alias.email} value={alias.email}>{alias.email}</option>)}</select></label>}
          <label>Send to<select value={step.to} onChange={(event) => onChange({ ...step, to: event.target.value })}><option value="" disabled>The lead's email field…</option>{fields.filter(([value]) => value.startsWith("detail:")).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><small>Leads without an email there are skipped.</small></label>
          <label>Subject<input value={step.subject} onChange={(event) => onChange({ ...step, subject: event.target.value })} placeholder="Following up, {{first_name}}" /></label>
          <label>Email<textarea rows={6} value={step.body} onChange={(event) => onChange({ ...step, body: event.target.value })} placeholder={"Hi {{first_name}},\n\n{{output:AI output}}"} /><small>Use {"{{call_time}}"} (UTC), {"{{outcome}}"}, {"{{transcript}}"}, lead fields, or {"{{output:AI output}}"} from an earlier AI node. Missing call context or AI output stops this branch. Sent from Settings → Email.</small></label>
        </>
      )}
      {step.type === "sms" && (
        <label>Text<textarea rows={4} value={step.text} onChange={(event) => onChange({ ...step, text: event.target.value })} placeholder="Hi {{first_name}}, this is Bayu from Datastreams. Sorry I missed you today." /><small>{step.text.length} characters{step.text.length > 160 ? ` (${Math.ceil(step.text.length / 153)} texts)` : ""}. Sent from your Twilio number, about {money(prices.twilioSms.amount)} a text. Texting US numbers needs your number registered for 10DLC in Twilio first. Leads on Do not call are skipped.</small></label>
      )}
      {step.type === "say" && <label>Line<textarea rows={4} value={step.text} onChange={(event) => onChange({ ...step, text: event.target.value })} placeholder="Hey {{first_name}}, I see you don't have a website yet." /><small>Use {"{{variables}}"} like in the script.</small></label>}
      {step.type === "play" && (vault.length ? (
        <>
          {(() => {
            // Voicemails tagged for this automation's campaigns first, each with what it says, so you pick by reading.
            const fits = (item: Recording) => !campaigns.length || !item.campaigns?.length || item.campaigns.some((name) => campaigns.includes(name));
            const option = (item: Recording) => <option key={item.id} value={item.id}>{item.name}{item.seconds ? ` (${clockOf(item.seconds)})` : ""}{item.says ? ` · ${item.says.slice(0, 60)}` : ""}</option>;
            const picked = vault.find((item) => item.id === step.recordingId);
            const others = vault.filter((item) => !fits(item));
            return (
              <>
                <label>Voicemail<select value={step.recordingId} onChange={(event) => onChange({ ...step, recordingId: event.target.value })}>
                  <option value="" disabled>Pick a voicemail…</option>
                  {others.length ? <><optgroup label={campaigns.length ? "For these campaigns" : "Voicemails"}>{vault.filter(fits).map(option)}</optgroup><optgroup label="Other voicemails">{others.map(option)}</optgroup></> : vault.map(option)}
                </select></label>
                {picked?.says && <p className="campaign-settings__hint">"{picked.says}"</p>}
                {picked && <audio controls preload="none" src={`/api/voicemails/${picked.id}/audio`} />}
              </>
            );
          })()}
          <small>After it plays, the call ends and the lead is logged as Voicemail.</small>
        </>
      ) : <p className="campaign-settings__hint">No voicemails yet. <button type="button" className="text-link" onClick={onOpenVault}>Record one in Voicemails</button></p>)}
      {step.type === "stage" && <label>Stage<select value={step.stage} onChange={(event) => onChange({ ...step, stage: event.target.value })}>{leadStages.map((stage) => <option key={stage}>{stage}</option>)}</select></label>}
      {step.type === "followup" && <label>Business days out<input type="number" min={0} max={60} value={step.days} onChange={(event) => onChange({ ...step, days: Math.max(0, Math.min(60, Number(event.target.value) || 0)) })} /><small>At 10:00. A time you pick when logging the call wins.</small></label>}
      <button type="button" className="text-link flow-step-settings__remove" onClick={onRemove}><Trash2 size={16} aria-hidden="true" /> Remove this node</button>
    </div>
  );
}

// Open-Meteo weather codes in a word or two.
function weatherWords(code: number) {
  if (code === 0) return "Clear";
  if (code <= 2) return "Partly cloudy";
  if (code === 3) return "Cloudy";
  if (code <= 48) return "Fog";
  if (code <= 57) return "Drizzle";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow";
  if (code <= 82) return "Showers";
  if (code <= 86) return "Snow showers";
  return "Thunderstorms";
}
// States with callable leads, using each state's most common known city.
function leadsPlaces(leads: Lead[]) {
  const places = new Map<string, { state: [string, string, string]; count: number; cities: Map<string, { name: string; count: number; zones: Set<string> }>; zones: Set<string> }>();
  for (const lead of leads) {
    const state = leadState(lead);
    if (lead.dnc || !state) continue;
    const city = Object.entries(lead.details || {}).find(([key]) => /^(city|town|city\/town)$/i.test(key.trim()))?.[1]?.trim() || "";
    const place = places.get(state[0]) || { state, count: 0, cities: new Map(), zones: new Set<string>() };
    place.count += 1;
    if (isTimeZone(lead.timezone)) place.zones.add(lead.timezone);
    if (city) {
      const key = city.toLowerCase();
      const entry = place.cities.get(key) || { name: city, count: 0, zones: new Set<string>() };
      entry.count += 1;
      if (isTimeZone(lead.timezone)) entry.zones.add(lead.timezone);
      place.cities.set(key, entry);
    }
    places.set(state[0], place);
  }
  return [...places.values()].sort((a, b) => b.count - a.count || a.state[1].localeCompare(b.state[1])).map((place) => {
    const city = [...place.cities.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0];
    const splitZones = ["AK", "FL", "ID", "IN", "KS", "KY", "MI", "NE", "ND", "OR", "SD", "TN", "TX"];
    const zones = city ? city.zones : place.zones;
    if (!zones.size && !splitZones.includes(place.state[0])) zones.add(place.state[2]);
    return { key: `${city?.name.toLowerCase() || ""}|${place.state[0]}`, label: city ? `${city.name}, ${place.state[0]}` : place.state[1], search: city?.name || "", state: place.state[1], zones };
  });
}
const weatherIcons = import.meta.glob<string>("/node_modules/@meteocons/svg/flat/{clear-day,clear-night,partly-cloudy-day,partly-cloudy-night,cloudy,fog,drizzle,rain,snow,thunderstorms}.svg", { eager: true, query: "?url", import: "default" });
const stillWeatherIcons = import.meta.glob<string>("/node_modules/@meteocons/svg-static/flat/{clear-day,clear-night,partly-cloudy-day,partly-cloudy-night,cloudy,fog,drizzle,rain,snow,thunderstorms}.svg", { eager: true, query: "?url", import: "default" });
function weatherIcon(code: number, day: boolean) {
  if (code === 0) return day ? "clear-day" : "clear-night";
  if (code <= 2) return day ? "partly-cloudy-day" : "partly-cloudy-night";
  if (code === 3) return "cloudy";
  if (code <= 48) return "fog";
  if (code <= 57) return "drizzle";
  if (code <= 67) return "rain";
  if (code <= 77) return "snow";
  if (code <= 82) return "rain";
  if (code <= 86) return "snow";
  return "thunderstorms";
}
type CurrentWeather = { temperature: number; code: number; day: boolean; timezone?: string };
const weatherCache = new Map<string, { until: number; result: Promise<CurrentWeather | null> }>();
function fetchWeather(place: { search: string; state: string }) {
  const key = `${place.search}|${place.state}`;
  const cached = weatherCache.get(key);
  if (cached && cached.until > Date.now()) return cached.result;
  const result = (async () => {
      if (!place.search) return null;
      const found = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place.search)}&count=10&countryCode=US`).then((response) => response.json());
      const results: { latitude: number; longitude: number; name: string; admin1?: string; timezone?: string }[] = found.results || [];
      const spot = results.find((result) => result.admin1 === place.state && result.name.toLowerCase() === place.search.toLowerCase());
      if (!spot) return null;
      const weather = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${spot.latitude}&longitude=${spot.longitude}&current=temperature_2m,weather_code,is_day&temperature_unit=fahrenheit`).then((response) => response.json());
      const current = weather.current;
      return typeof current?.temperature_2m === "number" && typeof current?.weather_code === "number" ? { temperature: Math.round(current.temperature_2m), code: current.weather_code, day: current.is_day !== 0, timezone: spot.timezone } : null;
    })().catch(() => null);
  weatherCache.set(key, { until: Date.now() + 10 * 60_000, result });
  void result.then((weather) => { if (!weather && weatherCache.get(key)?.result === result) weatherCache.delete(key); });
  return result;
}
function WeatherLocation({ place, now }: { place: ReturnType<typeof leadsPlaces>[number]; now: Date }) {
  const [result, setResult] = useState<{ key: string; weather: CurrentWeather | null } | null>(null);
  useEffect(() => {
    let live = true;
    void fetchWeather(place).then((weather) => { if (live) setResult({ key: place.key, weather }); });
    return () => { live = false; };
  }, [place.key]);
  const loading = result?.key !== place.key;
  const weather = loading ? null : result?.weather;
  const icon = weather ? weatherIcon(weather.code, weather.day) : null;
  const zone = place.zones.size === 1 ? [...place.zones][0] : place.zones.size === 0 && isTimeZone(weather?.timezone) ? weather!.timezone : undefined;
  return (
    <li className="home-weather__place" aria-busy={loading}>
      <div className="home-weather__location"><b>{place.label}</b><span>{zone ? zoneClock(zone, now)?.label : place.zones.size > 1 ? "Multiple time zones" : "Time unavailable"}</span></div>
      {loading ? <div className="home-weather__reading" role="status"><span className="sr-only">Loading weather for {place.label}</span><span className="skeleton home-weather__skeleton-temperature" aria-hidden="true" /><span className="skeleton home-weather__skeleton-icon" aria-hidden="true" /></div> : weather && icon ? <div className="home-weather__reading">
        <span className="home-weather__condition">{weatherWords(weather.code)}</span><b className="home-weather__temperature">{weather.temperature}°</b><picture aria-hidden="true">
          <source media="(prefers-reduced-motion: reduce)" srcSet={stillWeatherIcons[`/node_modules/@meteocons/svg-static/flat/${icon}.svg`]} />
          <img src={weatherIcons[`/node_modules/@meteocons/svg/flat/${icon}.svg`]} alt="" width="44" height="44" />
        </picture>
      </div> : <span className="home-weather__hint">Weather unavailable</span>}
    </li>
  );
}
function WeatherCard({ leads }: { leads: Lead[] }) {
  const places = leadsPlaces(leads);
  const [now, setNow] = useState(() => new Date());
  const [showAll, setShowAll] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (showAll && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [showAll]);
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(timer); }, []);
  if (!places.length) return null;
  return (
    <section className="analytics-card home-weather">
      <div className="home-weather__heading"><h2>Lead weather &amp; time</h2><span>Right now</span></div>
      <p className="home-weather__hint">Where most of your leads are · °F</p>
      <ul className="home-weather__places">{places.slice(0, 4).map((place) => <WeatherLocation key={place.key} place={place} now={now} />)}</ul>
      {places.length > 4 && <button type="button" className="text-link home-weather__more" onClick={() => setShowAll(true)}>See all {places.length} locations <ArrowRight size={14} aria-hidden="true" /></button>}
      <dialog ref={dialog} className="modal-card home-weather-dialog" aria-labelledby="weather-dialog-title" onClose={() => setShowAll(false)}>
        <button type="button" className="close-button" aria-label="Close" onClick={() => dialog.current?.close()}><X /></button>
        <h2 id="weather-dialog-title">Lead weather &amp; time</h2>
        <p className="home-weather__hint">Where most of your leads are · °F</p>
        {showAll && <ul className="home-weather__places">{places.map((place) => <WeatherLocation key={place.key} place={place} now={now} />)}</ul>}
      </dialog>
    </section>
  );
}

function DashboardSearch({ leads, onOpen }: { leads: Lead[]; onOpen: (lead: Lead) => void }) {
  const [search, setSearch] = useState("");
  const searchTerm = search.trim().toLocaleLowerCase();
  const matches = searchTerm ? leads.filter((lead) => [lead.name, lead.company, lead.phone].some((text) => text?.toLocaleLowerCase().includes(searchTerm))).slice(0, 8) : [];
  const openSearchResult = (lead: Lead) => { setSearch(""); onOpen(lead); };
  return (<form className="home-search" role="search" onSubmit={(event) => { event.preventDefault(); if (matches[0]) openSearchResult(matches[0]); }}><label><Search size={16} aria-hidden="true" /><input aria-label="Search leads and deals" aria-expanded={Boolean(searchTerm)} aria-controls="home-search-results" placeholder="Search leads and deals" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setSearch(""); }} /></label>{searchTerm && <div className="home-search__results" id="home-search-results" aria-live="polite">{matches.length ? matches.map((lead) => <button key={lead.id} type="button" onClick={() => openSearchResult(lead)}><span><b>{leadLabel(lead)}</b><small>{lead.company && lead.company !== leadLabel(lead) ? `${lead.company} · ` : ""}{lead.status}</small></span><ArrowRight size={15} aria-hidden="true" /></button>) : <p>No matching leads or deals.</p>}</div>}</form>);
}

// The Dashboard: how today and this month are going, at a glance.
function dateInputValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function localInputDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}
function DashboardDatePicker({ period, label, from, to, onPreset, onCustom }: { period: DashboardPeriod; label: string; from: string; to: string; onPreset: (period: DashboardPeriod) => void; onCustom: (from: string, to: string) => void }) {
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState<string | null>(null);
  const [month, setMonth] = useState(() => { const date = new Date(); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const ref = useRef<HTMLDivElement>(null);
  const today = dateInputValue(new Date());
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); ref.current?.querySelector<HTMLButtonElement>("button")?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  const firstDay = month.getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const weekdayNames = Array.from({ length: 7 }, (_, day) => new Date(2023, 0, 1 + day).toLocaleDateString(undefined, { weekday: "short" }));
  const selectDay = (value: string) => {
    if (!first) { setFirst(value); return; }
    onCustom(value < first ? value : first, value < first ? first : value);
    setFirst(null);
    setOpen(false);
  };
  return <div className="dashboard-dates" ref={ref}>
    <button type="button" className="quiet-button dashboard-dates__trigger" aria-label={`Date range: ${label}`} aria-expanded={open} onClick={() => { if (!open) { const date = period === "custom" ? localInputDate(to) : new Date(); setMonth(new Date(date.getFullYear(), date.getMonth(), 1)); setFirst(null); } setOpen(!open); }}><CalendarDays size={16} aria-hidden="true" /><span>{label}</span><ChevronDown size={15} aria-hidden="true" /></button>
    {open && <div className="dashboard-dates__panel" role="dialog" aria-label="Choose a date range">
      <div className="dashboard-dates__presets" aria-label="Quick ranges">{dashboardPeriods.filter(([value]) => value !== "custom").map(([value, text]) => <button type="button" key={value} className={period === value ? "is-active" : ""} onClick={() => { onPreset(value); setOpen(false); }}>{text}</button>)}</div>
      <div className="dashboard-dates__calendar">
        <div className="dashboard-dates__heading"><button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16} /></button><b>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b><button type="button" aria-label="Next month" disabled={month.getFullYear() === new Date().getFullYear() && month.getMonth() === new Date().getMonth()} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16} /></button></div>
        <p aria-live="polite">{first ? "Choose an end date" : "Choose a start and end date"}</p>
        <div className="dashboard-dates__grid">{weekdayNames.map((day, index) => <span key={index} aria-hidden="true">{day.slice(0, 2)}</span>)}{Array.from({ length: firstDay }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: days }, (_, index) => {
          const date = new Date(month.getFullYear(), month.getMonth(), index + 1);
          const value = dateInputValue(date);
          const selected = first ? value === first : period === "custom" && value >= from && value <= to;
          const edge = first ? value === first : period === "custom" && (value === from || value === to);
          return <button type="button" key={value} disabled={value > today} aria-label={date.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })} aria-pressed={selected} className={`${selected ? "is-in-range" : ""}${edge ? " is-range-edge" : ""}`} onClick={() => selectDay(value)}>{index + 1}</button>;
        })}</div>
      </div>
    </div>}
  </div>;
}
function Home({ state, all, followUps, onOpenLead, onStart, onGo }: { state: State; all: State; followUps: Lead[]; onOpenLead: (id: string) => void; onStart: (campaign: string) => void; onGo: (screen: Screen) => void }) {
  const [period, setPeriod] = useState<DashboardPeriod>("30days");
  const [customFrom, setCustomFrom] = useState(() => dateInputValue(dashboardPeriodStart("30days", new Date())));
  const [customTo, setCustomTo] = useState(() => dateInputValue(new Date()));
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEnd = dayStart.getTime() + 86_400_000;
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const settings = all.campaignSettings || {};
  const totals = (since: Date, until = now) => {
    const calls = state.calls.filter((call) => new Date(call.at) >= since && new Date(call.at) <= until);
    const attempts = callAttempts(calls);
    const won = state.leads.filter((lead) => lead.status === "Won" && lead.wonAt && new Date(lead.wonAt) >= since && new Date(lead.wonAt) <= until);
    return {
      calls: attempts.length,
      conversations: attempts.filter((attempt) => attempt.conversation).length,
      meetings: new Set(calls.filter((call) => call.outcome === "Meeting booked").map((call) => call.leadId)).size,
      won: won.length,
      value: won.reduce((sum, lead) => sum + dealValue(lead, settings), 0),
    };
  };
  const today = totals(dayStart);
  const month = totals(monthStart);
  const periodStart = dashboardPeriodStart(period, now, localInputDate(customFrom));
  const customEnd = localInputDate(customTo);
  customEnd.setDate(customEnd.getDate() + 1);
  const periodEnd = period === "custom" ? new Date(Math.min(now.getTime(), customEnd.getTime() - 1)) : now;
  const periodLabel = period === "custom" ? `${localInputDate(customFrom).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} – ${localInputDate(customTo).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : dashboardPeriods.find(([value]) => value === period)![1];
  const periodTotals = totals(periodStart, periodEnd);
  const wonInPeriod = state.leads.filter((lead) => lead.status === "Won" && (lead.wonAt ? new Date(lead.wonAt) >= periodStart && new Date(lead.wonAt) <= periodEnd : period === "all"));
  const wonValue = wonInPeriod.reduce((sum, lead) => sum + dealValue(lead, settings), 0);
  const missingWonValue = wonInPeriod.filter((lead) => !dealValue(lead, settings)).length;
  const openDeals = state.leads.filter((lead) => ["Follow-up", "Meeting booked"].includes(lead.status));
  const pipelineValue = openDeals.reduce((sum, lead) => sum + dealValue(lead, settings), 0);
  const missingPipelineValue = openDeals.filter((lead) => !dealValue(lead, settings)).length;
  const { buckets: wonBuckets, interval } = dashboardWonSeries(period, periodEnd, state.leads.filter((lead) => lead.status === "Won" && lead.wonAt).map((lead) => ({ at: new Date(lead.wonAt!).getTime(), value: dealValue(lead, settings) })), periodStart);
  const peakWonValue = Math.max(0, ...wonBuckets.map((bucket) => bucket.value));
  const chartPeak = peakWonValue || 1000;
  const chartStep = Math.pow(10, Math.floor(Math.log10(chartPeak)));
  const chartMax = Math.ceil(chartPeak / chartStep) * chartStep;
  const chartPoints = wonBuckets.map((bucket, index) => ({ x: wonBuckets.length === 1 ? 325 : 70 + index * 510 / (wonBuckets.length - 1), y: 155 - bucket.value / chartMax * 135 }));
  const labelEvery = Math.max(1, Math.ceil(wonBuckets.length / 7));
  const recentWins = wonInPeriod.filter((lead) => lead.wonAt).sort((a, b) => (b.wonAt || "").localeCompare(a.wonAt || "")).slice(0, 4);
  const ids = new Set(state.leads.map((lead) => lead.id));
  const due = followUps
    .filter((lead) => ids.has(lead.id) && /^\d{4}-\d{2}-\d{2}/.test(lead.due) && new Date(lead.due).getTime() < dayEnd)
    .sort((left, right) => left.due.localeCompare(right.due));
  const followUpDue = (lead: Lead) => lead.status === "Follow-up" && !lead.dnc && (!/^\d{4}-\d{2}-\d{2}/.test(lead.due) || new Date(lead.due).getTime() < dayEnd);
  const money = (value: number) => `$${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const campaigns = campaignsOf(state.leads);
  return (
    <section className="analytics-page home-dashboard">
      <section className="home-results" aria-label={`Results for ${periodLabel}`}>
        <div className="home-results__bar"><h2>Overview</h2><DashboardDatePicker period={period} label={periodLabel} from={customFrom} to={customTo} onPreset={setPeriod} onCustom={(from, to) => { setCustomFrom(from); setCustomTo(to); setPeriod("custom"); }} /></div>
        <div className="home-results__primary"><span>Won</span><strong title={missingWonValue ? `${missingWonValue} won deal${missingWonValue === 1 ? " has" : "s have"} no value set` : undefined} aria-label={`${money(wonValue)}${missingWonValue ? `; ${missingWonValue} won deal${missingWonValue === 1 ? " has" : "s have"} no value set` : ""}`}>{money(wonValue)}</strong><p>{wonInPeriod.length.toLocaleString()} deal{wonInPeriod.length === 1 ? "" : "s"} won</p></div>
        <div className="home-results__secondary"><div><span>Open pipeline <small>· Current</small></span><b title={missingPipelineValue ? `${missingPipelineValue} lead${missingPipelineValue === 1 ? " has" : "s have"} no value set` : undefined} aria-label={`${money(pipelineValue)}${missingPipelineValue ? `; ${missingPipelineValue} lead${missingPipelineValue === 1 ? " has" : "s have"} no value set` : ""}`}>{money(pipelineValue)}</b><small>{openDeals.length.toLocaleString()} lead{openDeals.length === 1 ? "" : "s"} in pipeline</small></div><div><span>Meetings booked</span><b>{periodTotals.meetings.toLocaleString()}</b><small>Leads with a meeting</small></div><div><span>Conversations</span><b>{periodTotals.conversations.toLocaleString()}</b><small>From {periodTotals.calls.toLocaleString()} call{periodTotals.calls === 1 ? "" : "s"}</small></div></div>
      </section>
      <div className="home-progress-grid">
        <section className="analytics-card home-wins-chart"><div className="home-card-heading"><div><h2>Won value over time</h2><p>{interval} · {periodLabel}</p></div><button type="button" className="text-link" onClick={() => onGo("pipeline")}>View pipeline <ArrowRight size={14} aria-hidden="true" /></button></div>
          <svg className="home-wins-chart__plot" viewBox="0 0 600 185" role="img" aria-label={`${interval} won deal value, ${periodLabel}: ${wonBuckets.map((bucket) => `${bucket.fullLabel} ${money(bucket.value)}, ${bucket.count} won`).join("; ")}`}>
            {[0, 0.5, 1].map((level) => <g key={level}><line className="home-wins-chart__grid" x1="70" x2="580" y1={155 - level * 135} y2={155 - level * 135} /><text className="home-wins-chart__axis" x="60" y={159 - level * 135} textAnchor="end">{new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(chartMax * level)}</text></g>)}
            <polyline className="home-wins-chart__line" points={chartPoints.map(({ x, y }) => `${x},${y}`).join(" ")} />
            {wonBuckets.map((bucket, index) => <g key={index}><circle className="home-wins-chart__point" cx={chartPoints[index].x} cy={chartPoints[index].y} r="3" /><circle className="home-wins-chart__hit" cx={chartPoints[index].x} cy={chartPoints[index].y} r="10"><title>{`${bucket.fullLabel}: ${money(bucket.value)} · ${bucket.count} won`}</title></circle>{(index % labelEvery === 0 || index === wonBuckets.length - 1) && <text className="home-wins-chart__axis" x={chartPoints[index].x} y="178" textAnchor="middle">{bucket.label}</text>}</g>)}
          </svg>
          {!wonBuckets.some((bucket) => bucket.value) && <p className="home-wins-chart__empty">Won deals with values will appear here.</p>}</section>
        <section className="analytics-card home-recent-wins"><div className="home-card-heading"><div><h2>Recent wins</h2><p>{periodLabel}</p></div><button type="button" className="text-link" onClick={() => onGo("pipeline")}>View pipeline <ArrowRight size={14} aria-hidden="true" /></button></div>{recentWins.length ? <ul>{recentWins.map((lead) => <li key={lead.id}><button type="button" onClick={() => onOpenLead(lead.id)}><span><b>{leadLabel(lead)}</b><small>{new Date(lead.wonAt!).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</small></span><strong>{dealValue(lead, settings) ? money(dealValue(lead, settings)) : "No value set"}</strong></button></li>)}</ul> : <p className="analytics-empty">No recent wins.</p>}</section>
      </div>
      <section className="home-focus"><div><h2>{due.length ? `${due.length} follow-up${due.length === 1 ? "" : "s"} to check` : "Ready for your next call?"}</h2><p>{due.length ? "Callbacks and meetings due today are waiting in Tasks." : "Choose a campaign and pick up where you left off."}</p></div><button type="button" className="primary-button" onClick={() => due.length ? onGo("followups") : campaigns.length === 1 ? onStart(campaigns[0]) : onGo("campaigns")}>{due.length ? "Open Tasks" : campaigns.length === 1 ? "Start calling" : "View campaigns"} <ArrowRight size={16} aria-hidden="true" /></button></section>
      <div className="analytics-grid">
        <section className="analytics-card home-today-month">
          <h2>Today and this month</h2>
          <table className="analytics-table">
            <thead><tr><th scope="col"><span className="sr-only">Measure</span></th><th scope="col">Today</th><th scope="col">This month</th></tr></thead>
            <tbody>
              <tr><td>Calls</td><td>{today.calls}</td><td>{month.calls}</td></tr>
              <tr><td>Connects</td><td>{today.conversations}</td><td>{month.conversations}</td></tr>
              <tr><td>Connect rate</td><td>{today.calls ? `${Math.round(today.conversations / today.calls * 100)}%` : "–"}</td><td>{month.calls ? `${Math.round(month.conversations / month.calls * 100)}%` : "–"}</td></tr>
              <tr><td>Meetings booked</td><td>{today.meetings}</td><td>{month.meetings}</td></tr>
              <tr><td>Deals won</td><td>{today.won}</td><td>{month.won}</td></tr>
            </tbody>
          </table>
        </section>
        <section className="analytics-card">
          <h2>Due today</h2>
          {due.length ? (
            <ul className="home-due">
              {due.slice(0, 8).map((lead) => (
                <li key={lead.id}>
                  <button type="button" className="text-link" onClick={() => onOpenLead(lead.id)}>{leadLabel(lead)}</button>
                  <span>{lead.status === "Meeting booked" ? "Meeting" : "Callback"} · {dueLabel(lead.due).text}</span>
                </li>
              ))}
            </ul>
          ) : <p className="analytics-empty">No callbacks or meetings due today.</p>}
          <button type="button" className="text-link home-more" onClick={() => onGo("followups")}>{due.length > 8 ? `See all ${due.length} in Tasks` : "Open Tasks"}</button>
        </section>
        <WeatherCard leads={state.leads} />
      </div>
      {/* This month so far; in a month's first week, the last 7 days. */}
      <CallsChart calls={state.calls} range={Math.max(7, now.getDate())} onOpenCalls={() => onGo("calls")} />
      <section className="analytics-card">
        <h2>Campaigns</h2>
        {campaigns.length ? (
          <ul className="home-campaigns">
            {campaigns.map((name) => {
              const items = state.leads.filter((lead) => lead.campaigns?.includes(name));
              const left = items.filter(inQueue).length;
              const done = items.length - left;
              const followUpsDue = items.filter(followUpDue).length;
              return (
                <li key={name}>
                  <div><b>{name}</b>{left > 0 && <button type="button" className="text-link" onClick={() => onStart(name)}>Start calling</button>}</div>
                  <div className="dash-progress">
                    <span><i style={{ width: `${items.length ? Math.round((done / items.length) * 100) : 0}%` }} /></span>
                    <em>{left} left to call · {followUpsDue} follow-up{followUpsDue === 1 ? "" : "s"} due · {done} of {items.length} done</em>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p className="analytics-empty">No campaigns yet. Start one on the Campaigns page.</p>}
      </section>
    </section>
  );
}

type ImportTarget = "phone" | "name" | "company" | "role" | "state" | "note" | "stage";
const importTargets: { key: ImportTarget; label: string; hint: string; guesses: string[] }[] = [
  { key: "phone", label: "Phone", hint: "Required", guesses: ["phone", "phonenumber", "mainphone", "directphone", "telephone", "tel", "mobile", "cell", "number"] },
  { key: "name", label: "Contact name", hint: "Optional. Leave blank for front desks and gatekeepers", guesses: ["name", "fullname", "contact", "contactname", "person", "firstname", "superintendent", "principal", "leader", "owner"] },
  { key: "company", label: "Organization", hint: "Optional. A company, business, school district…", guesses: ["company", "companyname", "organization", "organisation", "account", "accountname", "business", "district", "school", "agency"] },
  { key: "role", label: "Role or title", hint: "Optional", guesses: ["role", "title", "jobtitle", "position"] },
  { key: "state", label: "State / province", hint: "Optional. Sets the lead's local time and its spot on the dashboard map (US states, as NC or North Carolina)", guesses: ["state", "st", "province", "stateprovince", "stateorprovince", "statename", "region"] },
  { key: "note", label: "Notes", hint: "Optional. Becomes the lead note", guesses: ["notes", "note", "comments", "comment", "description"] },
  { key: "stage", label: "Pipeline stage", hint: "Optional. New, Follow-up, Meeting booked, Won or Lost; anything else starts as New", guesses: ["stage", "pipelinestage", "leadstage", "status", "leadstatus"] },
];

function parseCsv(source: string) {
  const text = source.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const delimiter = [",", ";", "\t"].reduce((best, candidate) => (firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best), ",");
  const rows: string[][] = [];
  let cell = "";
  let row: string[] = [];
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (character === delimiter && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else cell += character;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function guessMapping(headers: string[], rows: string[][]) {
  const sample = rows.slice(0, 25);
  const words = headers.map((header) => header.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const looksLikePhone = (value = "") => value.replace(/\D/g, "").length >= 7 && /^[\d\s()+.extEXT-]+$/.test(value);
  const share = (index: number, test: (value: string) => boolean) => {
    const values = sample.map((row) => row[index] || "").filter(Boolean);
    return values.length ? values.filter(test).length / values.length : 0;
  };
  const fits = (target: ImportTarget, index: number) =>
    target === "phone" ? share(index, looksLikePhone) >= 0.5 : ["name", "company", "role"].includes(target) ? share(index, (value) => /[a-z]{2}/i.test(value)) >= 0.5 : true;
  const matches = (target: (typeof importTargets)[number], index: number) => {
    const parts = words[index];
    if (target.guesses.includes(parts.join(""))) return true;
    if (parts.some((part) => ["id", "date", "count", "at", "on", "by"].includes(part))) return false;
    return parts.some((part, position) => target.guesses.includes(part) || target.guesses.includes(part + (parts[position + 1] || "")));
  };
  const used = new Set<number>();
  const mapping = {} as Record<ImportTarget, number | null>;
  for (const target of importTargets) {
    const found = headers.findIndex((_, index) => !used.has(index) && matches(target, index) && fits(target.key, index));
    mapping[target.key] = found >= 0 ? found : null;
    if (found >= 0) used.add(found);
  }
  if (mapping.phone === null) {
    const phoneLike = headers.findIndex((_, index) => !used.has(index) && share(index, looksLikePhone) >= 0.6);
    if (phoneLike >= 0) {
      mapping.phone = phoneLike;
      used.add(phoneLike);
    }
  }
  if (mapping.company === null && mapping.name === null) {
    const textColumn = headers.findIndex((_, index) => !used.has(index) && share(index, (value) => /[a-z]{3}/i.test(value) && value.length > 3) >= 0.8 && new Set(sample.map((row) => row[index])).size > Math.min(5, sample.length / 2));
    if (textColumn >= 0) mapping.company = textColumn;
  }
  return mapping;
}

function ImportLeads({ campaigns, settings, fields = [], defaultCampaign, requireCampaign, onClose, onSaved }: { campaigns: string[]; settings: Record<string, CampaignSettings>; fields?: string[]; defaultCampaign: string; requireCampaign: boolean; onClose: () => void; onSaved: (message: string, campaign: string) => Promise<void> }) {
  const [campaign, setCampaign] = useState(defaultCampaign);
  const campaignSetup = settings[campaign.trim()] || {};
  const variableNames = scriptVariables(campaignSetup.script || "");
  // Variable → CSV column index, or a lead field key.
  const [variableColumns, setVariableColumns] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<ImportTarget, number | null> | null>(null);
  // Custom field → CSV column index (matched by name when the file is read).
  const [fieldColumns, setFieldColumns] = useState<Record<string, number | null>>({});
  const [keepOthers, setKeepOthers] = useState(true);
  const [cleanPhones, setCleanPhones] = useState(true);
  const readFile = async (file: File | undefined) => {
    setError(null);
    setMapping(null);
    if (!file) return;
    setFileName(file.name);
    const parsed = parseCsv(await file.text());
    if (parsed.length < 2) return setError("This file needs a header row and at least one lead row.");
    // Spreadsheet exports often put title/summary rows above the real header: use the first well-filled row.
    const filled = parsed.slice(0, 20).map((row) => row.filter(Boolean).length);
    const headerIndex = filled.findIndex((count) => count >= Math.max(2, Math.max(...filled) * 0.6));
    const [head, ...body] = parsed.slice(Math.max(0, headerIndex));
    if (!body.length) return setError("This file needs a header row and at least one lead row.");
    const width = Math.max(...parsed.map((row) => row.length));
    const names = Array.from({ length: width }, (_, index) => head[index] || `Column ${index + 1}`);
    setHeaders(names);
    setRows(body);
    setMapping(guessMapping(names, body));
    setFieldColumns(Object.fromEntries(fields.map((field) => { const index = names.findIndex((header) => simplify(header) === simplify(field)); return [field, index < 0 ? null : index]; })));
    setVariableColumns({});
  };
  // What a variable is filled from after import: its chosen column (kept as a detail) or lead field, else the campaign's earlier choice.
  const variableSource = (name: string) => {
    const choice = variableColumns[name];
    if (choice?.startsWith("detail:")) return choice;
    if (choice) return choice;
    return campaignSetup.variables?.[name] || "";
  };
  const mapped = new Set([...Object.values(mapping || {}), ...Object.values(fieldColumns)].filter((value): value is number => value !== null));
  const others = headers.map((header, index) => ({ header, index })).filter(({ index }) => !mapped.has(index));
  const shown = importTargets.filter((target) => mapping?.[target.key] != null);
  const cell = (row: string[], target: ImportTarget) => (mapping?.[target] == null ? "" : row[mapping[target] as number] || "");
  const buildLeads = () =>
    rows.map((row) => ({
      ...(cleanPhones ? normalizePhone(cell(row, "phone")) : { phone: cell(row, "phone"), extension: "" }),
      name: cell(row, "name"),
      company: cell(row, "company"),
      role: cell(row, "role"),
      timezone: "",
      note: cell(row, "note"),
      stage: cell(row, "stage"),
      details: {
        ...(keepOthers ? Object.fromEntries(others.map(({ header, index }) => [header, row[index] || ""]).filter(([, text]) => text)) : {}),
        // Columns picked for script variables are always kept, even with "keep the other columns" off.
        ...Object.fromEntries(Object.values(variableColumns).filter((source) => source.startsWith("detail:")).map((source) => source.slice(7)).map((header) => [header, row[headers.indexOf(header)] || ""]).filter(([, text]) => text)),
        // Custom fields are saved under the field's name, whatever the column was called.
        ...Object.fromEntries(Object.entries(fieldColumns).filter(([, index]) => index !== null).map(([field, index]) => [field, row[index as number] || ""]).filter(([, text]) => text)),
        // Saved under one name whatever the column was called, so local time and the map always find it.
        ...(cell(row, "state") ? { State: cell(row, "state") } : {}),
      },
    }));
  const unreadable = cleanPhones && mapping?.phone != null ? rows.map((row) => cell(row, "phone")).filter((value) => value.replace(/\D/g, "").length >= 7 && !normalizePhone(value).ok) : [];
  const shownCell = (row: string[], target: ImportTarget) => {
    if (target === "state" && cell(row, "state")) {
      const zone = leadZone({ details: { State: cell(row, "state") } } as unknown as Lead);
      return `${cell(row, "state")} · ${zone ? `${localTime(zone.zone)} there` : "not recognized"}`;
    }
    if (target !== "phone" || !cleanPhones) return cell(row, target);
    const result = normalizePhone(cell(row, "phone"));
    return result.ok ? formatPhone(result.phone, result.extension) : cell(row, "phone");
  };
  const withPhone = mapping?.phone == null ? 0 : rows.filter((row) => cell(row, "phone").replace(/\D/g, "").length >= 7).length;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!mapping) return setError("Choose a CSV file first.");
    if (mapping.phone === null) return setError("Pick which column holds the phone number.");
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ imported: number; duplicates: number; invalid: number; tagged: number }>("/api/leads/import", { method: "POST", body: JSON.stringify({ leads: buildLeads(), campaign }) });
      // Remember the variable choices on the campaign, so every call fills them the same way.
      const chosen = Object.fromEntries(variableNames.map((name) => [name, variableSource(name)]).filter(([, source]) => source));
      if (campaign.trim() && Object.keys(chosen).length) await api("/api/campaigns/script", { method: "PUT", body: JSON.stringify({ campaign: campaign.trim(), variables: { ...(campaignSetup.variables || {}), ...chosen } }) });
      const skipped = [result.duplicates && `${result.duplicates} already in the workspace${result.tagged ? ` (${result.tagged} added to ${campaign.trim()})` : ""}`, result.invalid && `${result.invalid} without a usable phone number`].filter(Boolean).join(", ");
      await onSaved(result.imported === 0 && result.tagged
        ? `Added ${result.tagged} leads already in your workspace to ${campaign.trim()}.`
        : `${result.imported} lead${result.imported === 1 ? "" : "s"} imported${campaign.trim() ? ` into ${campaign.trim()}` : ""}${skipped ? `. Skipped ${skipped}` : ""}.`, campaign.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import this CSV.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop">
      <form className={mapping ? "lead-form import-form import-form--mapping" : "lead-form import-form"} onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="import-leads-title">
        <button type="button" className="close-button" onClick={onClose} aria-label="Close"><X /></button>
        <h2 id="import-leads-title">Import leads</h2>
        <p>Any CSV works. Pick the file, then tell Open Dialer v2 which column is which. Only a phone number is required.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <label>Campaign{requireCampaign && <small>Required</small>}<input value={campaign} onChange={(event) => setCampaign(event.target.value)} placeholder="NC school districts" list="campaign-options" autoComplete="off" required={requireCampaign} autoFocus={requireCampaign && !campaign} /></label>
        <datalist id="campaign-options">{campaigns.map((name) => <option key={name} value={name} />)}</datalist>
        <label>CSV file<input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={(event) => void readFile(event.target.files?.[0])} /></label>
        {mapping && (
          <>
            <div className="import-mapping">
              {importTargets.map((target) => (
                <label key={target.key}>
                  <span>{target.label} <small>{target.hint}</small></span>
                  <select value={mapping[target.key] ?? ""} onChange={(event) => setMapping({ ...mapping, [target.key]: event.target.value === "" ? null : Number(event.target.value) })}>
                    <option value="">{target.key === "phone" ? "Choose a column…" : "Not in this file"}</option>
                    {headers.map((header, index) => <option key={index} value={index}>{header}</option>)}
                  </select>
                  {mapping[target.key] != null && (
                    <small className="import-example">e.g. {rows.find((row) => row[mapping[target.key] as number])?.[mapping[target.key] as number] || "empty column"}</small>
                  )}
                </label>
              ))}
              {fields.map((field) => (
                <label key={`field:${field}`}>
                  <span>{field} <small>Custom field</small></span>
                  <select value={fieldColumns[field] ?? ""} onChange={(event) => setFieldColumns({ ...fieldColumns, [field]: event.target.value === "" ? null : Number(event.target.value) })}>
                    <option value="">Not in this file</option>
                    {headers.map((header, index) => <option key={index} value={index}>{header}</option>)}
                  </select>
                  {fieldColumns[field] != null && (
                    <small className="import-example">e.g. {rows.find((row) => row[fieldColumns[field] as number])?.[fieldColumns[field] as number] || "empty column"}</small>
                  )}
                </label>
              ))}
            </div>
            <label className="import-keep">
              <input type="checkbox" checked={cleanPhones} onChange={(event) => setCleanPhones(event.target.checked)} />
              <span>Clean up phone numbers <small>(saved as +13365706060 and shown as (336) 570-6060; extensions like "ext. 10257" are saved separately and dialed after the call connects)</small></span>
            </label>
            {variableNames.length > 0 && (
              <section className="import-variables" aria-label="Script variables">
                <b>Script variables in {campaign.trim()}</b>
                <small>Pick the column that fills each one on a call.</small>
                <VariableMap
                  names={variableNames}
                  value={Object.fromEntries(variableNames.map((name) => [name, variableColumns[name] || campaignSetup.variables?.[name] || ""]))}
                  columns={headers}
                  onChange={(next) => setVariableColumns(Object.fromEntries(Object.entries(next).filter(([, source]) => source)))}
                  auto={(name) => guessVariable(name, headers)}
                />
              </section>
            )}
            {others.length > 0 && (
              <label className="import-keep">
                <input type="checkbox" checked={keepOthers} onChange={(event) => setKeepOthers(event.target.checked)} />
                <span>Keep the other {others.length} columns as lead details <small>({others.map(({ header }) => header).join(", ")})</small></span>
              </label>
            )}
            {shown.length > 0 && (
              <div className="import-preview" aria-label="Import preview">
                <table>
                  <thead><tr>{shown.map((target) => <th key={target.key}>{target.label}</th>)}</tr></thead>
                  <tbody>{rows.slice(0, 4).map((row, rowIndex) => <tr key={rowIndex}>{shown.map((target) => <td key={target.key}>{shownCell(row, target.key) || "—"}</td>)}</tr>)}</tbody>
                </table>
              </div>
            )}
            <p className="import-summary">{fileName}: {rows.length} rows, {withPhone} with a phone number{rows.length - withPhone ? `. ${rows.length - withPhone} will be skipped` : ""}.{unreadable.length > 0 && ` ${unreadable.length} number${unreadable.length === 1 ? "" : "s"} couldn't be read and will be kept as written: ${unreadable.slice(0, 3).join(", ")}${unreadable.length > 3 ? "…" : ""}`}</p>
          </>
        )}
        <button className="primary-button" disabled={busy || !mapping || mapping.phone === null}>{busy ? "Importing…" : <><FileUp size={17} /> {mapping ? `Import ${withPhone} leads` : "Import leads"}</>}</button>
      </form>
    </div>
  );
}

function DncList({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => Promise<void> }) {
  const [numbers, setNumbers] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => { event.preventDefault(); setBusy(true); setError(null); try { const result = await api<{ suppressed: number; matched: number }>("/api/dnc", { method: "POST", body: JSON.stringify({ numbers: numbers.split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean) }) }); await onSaved(`${result.suppressed} numbers added to DNC; ${result.matched} existing leads suppressed.`); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update the DNC list."); } finally { setBusy(false); } };
  return <div className="modal-backdrop"><form className="lead-form" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="dnc-list-title"><button type="button" className="close-button" onClick={onClose} aria-label="Close"><X /></button><h2 id="dnc-list-title">Do-not-call list</h2><p>Paste one phone number per line. Matching leads are immediately suppressed.</p>{error && <p className="form-error" role="alert">{error}</p>}<label>Phone numbers<textarea value={numbers} onChange={(event) => setNumbers(event.target.value)} placeholder={"+15551234567\n+15557654321"} required /></label><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Suppress numbers"}</button></form></div>;
}

function QuickCall({ onClose, onCall }: { onClose: () => void; onCall: (number: string) => Promise<void> }) {
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = normalizePhone(number);
    if (!parsed.ok || parsed.extension) { setError("Enter a valid phone number with its country code."); return; }
    setBusy(true); setError("");
    try { await onCall(parsed.phone); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not start the call."); } finally { setBusy(false); }
  };
  return <div className="modal-backdrop"><form className="lead-form" onSubmit={(event) => void submit(event)} role="dialog" aria-modal="true" aria-labelledby="quick-call-title">
    <button type="button" className="close-button" onClick={onClose} aria-label="Close" disabled={busy}><X size={18} /></button>
    <h2 id="quick-call-title">Call a number</h2>
    <p>Enter a number to call. It will be saved under No campaign for your call history.</p>
    <label>Phone number<input type="tel" autoFocus value={number} onChange={(event) => setNumber(event.target.value)} placeholder="+1 (555) 123-4567" autoComplete="tel" required /></label>
    <div className="quick-call__keys" role="group" aria-label="Phone keypad">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9", "+", "0"].map((key) => <button key={key} type="button" className="quiet-button" disabled={busy || (key === "+" && number.length > 0)} onClick={() => { setNumber((current) => current + key); setError(""); }}>{key}</button>)}
      <button type="button" className="quiet-button" aria-label="Delete last character" title="Delete last character" disabled={busy || !number} onClick={() => { setNumber((current) => current.slice(0, -1)); setError(""); }}><Delete size={18} aria-hidden="true" /></button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="primary-button" disabled={busy || !number.trim()}><Phone size={16} /> {busy ? "Starting…" : "Call number"}</button>
  </form></div>;
}

function CallOutcome({ lead, callId, automations, settings, bookingUrl, onBook, onClose, onSaved }: { lead: Lead; callId?: string; automations?: Automation[]; settings: Record<string, CampaignSettings>; bookingUrl: string; onBook: () => void; onClose: () => void; onSaved: (outcome: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [linkToCall, setLinkToCall] = useState(Boolean(callId));
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  // A follow-up from the campaign's "Call outcome logged" automations, or two business days out for a voicemail,
  // unless a time is already set.
  const pickOutcome = (value: string) => {
    setOutcome(value);
    if (followUpAt) return;
    const date = outcomeActions(lead, automations, settings, value).followUpAt || (value === "Voicemail" ? voicemailFollowUp() : "");
    if (date) setFollowUpAt(date);
  };
  // A callback or a meeting without a time never becomes a task, so those two need one.
  const needsDate = outcome === "Callback" || outcome === "Meeting booked";
  const submit = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); setBusy(true); setError(null); const form = new FormData(event.currentTarget); try { await api("/api/calls/record", { method: "POST", body: JSON.stringify({ leadId: lead.id, callId: linkToCall ? callId : undefined, outcome: form.get("outcome"), note: form.get("note"), followUpAt: form.get("followUpAt") }) }); await onSaved(String(form.get("outcome"))); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this call outcome."); } finally { setBusy(false); } };
  return (
    <div className="modal-backdrop call-outcome-backdrop">
      <form className="lead-form call-outcome-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="outcome-title">
        <button type="button" className="close-button" onClick={onClose} aria-label="Close"><X /></button>
        <div className="call-outcome-dialog__intro">
          <h2 id="outcome-title">Log call outcome</h2>
          <p>Record the result for {leadLabel(lead)}. This updates the lead and call history, then moves you to the next lead.</p>
        </div>
        {callId && <label className="call-outcome-dialog__link"><input type="checkbox" checked={linkToCall} onChange={(event) => setLinkToCall(event.target.checked)} /><span>Link this result to your last call to this lead</span></label>}
        <div className="call-outcome-dialog__fields">
          {error && <p className="form-error" role="alert">{error}</p>}
          <label>Outcome<select name="outcome" value={outcome} onChange={(event) => pickOutcome(event.target.value)} required><option value="" disabled>Choose what happened…</option><option>Interested</option><option>Meeting booked</option><option>Callback</option><option>Maybe later</option><option>No answer</option><option>Busy</option><option>Voicemail</option><option>Not interested</option><option>Wrong number</option><option>Do not call</option></select></label>
          {outcome === "Meeting booked" && (bookingUrl || bookingCriteriaFor(lead, settings).length
            ? <button type="button" className="quiet-button outcome-book" onClick={onBook}><CalendarPlus size={16} aria-hidden="true" /> Open your booking page</button>
            : <p className="outcome-hint">Add your Calendly or Cal.com link in Settings to book from here.</p>)}
          <label>{outcome === "Meeting booked" ? "Meeting date and time" : outcome === "Callback" ? "Call back on" : outcome === "Voicemail" ? "Follow up on" : "Follow-up date and time"}{needsDate && <small>Required</small>}<input name="followUpAt" type="datetime-local" required={needsDate} value={followUpAt} onChange={(event) => setFollowUpAt(event.target.value)} /></label>
          <label>Notes<textarea name="note" placeholder="What happened on this call?" /></label>
        </div>
        <div className="call-outcome-dialog__actions"><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save outcome"}</button></div>
      </form>
    </div>
  );
}

function BookingChecklist({ lead, campaign, criteria, onBook, onClose }: { lead: Lead; campaign: string; criteria: string[]; onBook: () => void; onClose: () => void }) {
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const complete = criteria.every((item) => typeof answers[item] === "boolean");
  const save = async () => {
    setBusy(true); setError("");
    try {
      await api("/api/qualifiers", { method: "POST", body: JSON.stringify({ leadId: lead.id, campaign, answers }) });
      setSaved(true);
      if (criteria.every((item) => answers[item])) onBook();
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn't save qualifiers."); }
    finally { setBusy(false); }
  };
  useEffect(() => { const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close); }, [onClose]);
  return (
    <div className="modal-backdrop booking-checklist-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="lead-form booking-checklist" role="dialog" aria-modal="true" aria-labelledby="booking-checklist-title">
        <button type="button" className="close-button" onClick={onClose} aria-label="Close"><X /></button>
        <h2 id="booking-checklist-title">Ready to book?</h2>
        <p>Answer the qualifiers for {leadLabel(lead)}. Saving answers starts any matching automations.</p>
        <div className="booking-checklist__items">{criteria.map((item) => <fieldset key={item} disabled={saved || busy}><legend>{item}</legend>{[true, false].map((value) => <label key={String(value)}><input type="radio" name={item} checked={answers[item] === value} onChange={() => setAnswers((current) => ({ ...current, [item]: value }))} /> {value ? "Yes" : "No"}</label>)}</fieldset>)}</div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {saved && <p role="status">Answers saved{criteria.every((item) => answers[item]) ? "." : ". This lead did not meet every qualifier."}</p>}
        <div className="task-dialog__actions"><button type="button" className="quiet-button" onClick={onClose}>{saved ? "Close" : "Cancel"}</button>{!saved ? <button type="button" className="primary-button" disabled={!complete || busy} onClick={() => void save()}>{busy ? "Saving…" : complete && !criteria.every((item) => answers[item]) ? "Save answers" : "Next"}</button> : criteria.every((item) => answers[item]) && <button type="button" className="primary-button" onClick={onBook}>Open booking page</button>}</div>
      </section>
    </div>
  );
}

function ActivityLog({ activity, leads, onOpenLead }: { activity: State["activity"]; leads: Lead[]; onOpenLead: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All activity");
  const categoryOf = (action: string) => /call|outcome|voicemail|interested|meeting booked|no answer|busy|wrong number/i.test(action) ? "Calls" : /script|campaign/i.test(action) ? "Scripts & campaigns" : /task|follow-up/i.test(action) ? "Tasks" : /lead|dnc/i.test(action) ? "Leads" : "Workspace";
  const icons: Record<string, typeof Phone> = { Calls: PhoneCall, "Scripts & campaigns": ScrollText, Tasks: ListChecks, Leads: UserRound, Workspace: SlidersHorizontal };
  const filtered = activity.filter((event) => (category === "All activity" || categoryOf(event.action) === category) && `${event.action} ${event.detail} ${event.at}`.toLowerCase().includes(query.trim().toLowerCase()));
  const groups: { label: string; events: State["activity"] }[] = [];
  for (const event of filtered) {
    const label = event.at.includes(",") ? event.at.split(",")[0] : event.at || "Earlier";
    if (groups.at(-1)?.label !== label) groups.push({ label, events: [] });
    groups.at(-1)!.events.push(event);
  }
  return (
    <section className="activity-log" aria-label="Workspace activity">
      <div className="activity-log__controls">
        <label className="activity-log__search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search activity</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search activity" /></label>
        <label className="activity-log__filter"><span className="sr-only">Activity type</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{["All activity", "Calls", "Leads", "Scripts & campaigns", "Tasks", "Workspace"].map((option) => <option key={option}>{option}</option>)}</select></label>
      </div>
      <p className="activity-log__count" aria-live="polite">{filtered.length} {filtered.length === 1 ? "event" : "events"}{activity.length >= 500 ? " · Showing the latest 500 events" : ""}</p>
      {groups.map((group, groupIndex) => <section className="activity-log__day" key={`${group.label}-${groupIndex}`}>
        <h3>{group.label}</h3>
        <div className="activity-log__events">{group.events.map((event) => {
          const matches = leads.filter((lead) => leadLabel(lead) === event.detail.split(" · ")[0]);
          const lead = event.leadId ? leads.find((candidate) => candidate.id === event.leadId) : matches.length === 1 ? matches[0] : undefined;
          const kind = categoryOf(event.action);
          const Icon = icons[kind];
          return <article key={event.id}>
            <span className="activity-mark" aria-hidden="true"><Icon size={16} /></span>
            <div className="activity-log__event"><h4>{event.action}</h4>{event.detail && <p>{lead ? <button type="button" className="text-link" onClick={() => onOpenLead(lead.id)}>{event.detail}</button> : event.detail}</p>}<span>{kind}</span></div>
            <time>{event.at.includes(",") ? event.at.split(",").slice(1).join(",").trim() : ""}</time>
          </article>;
        })}</div>
      </section>)}
      {!filtered.length && <div className="activity-log__empty"><ClipboardList size={22} aria-hidden="true" /><strong>{activity.length ? "No matching activity" : "No activity yet"}</strong><span>{activity.length ? "Try a different search or activity type." : "Workspace activity will appear here as you work."}</span></div>}
    </section>
  );
}

type GuideTarget = "settings" | "leads" | "queue" | "campaigns";

// screen: the page the tour opens for this step. spot: what it highlights there, as data-tour names to try in
// order (the first one on screen wins); none means the card sits in the middle.
type SetupStep = { done: boolean; title: string; body: string; target: GuideTarget | null; action: string; optional?: boolean; screen?: Screen; spot?: string };

// The setup steps, used by the checklist and the guided tour. Owners set up calling for their company; callers only
// need their leads and a first call. Optional steps never hold back "set up", since plenty of people call alone.
function setupSteps(state: State, localSetup: boolean): SetupStep[] {
  const realCalls = state.calls.filter((call) => call.outcome !== "In progress" || "sid" in call);
  const firstCall: SetupStep = { done: realCalls.length > 0, title: "Make your first call", body: "Pick a campaign and press Start calling. The lead's details and script sit under the phone number; hover any detail and click the pin to keep it at the top for the whole campaign. After the call, log the outcome and the next lead comes up on its own.", target: "queue", action: "Open Dialer", screen: "queue", spot: "start-calling" };
  if (state.me.role !== "owner")
    return [
      { done: Boolean(state.connection?.selectedNumber), title: "Calling is set up for you", body: "Your company's manager connects Twilio and the number leads see. If calls don't start, ask them to finish setup.", target: null, action: "" },
      { done: state.leads.length > 0, title: "Get your leads", body: "You see the leads your manager assigns to you, here on the Leads page. If it's empty, ask them to assign some.", target: "leads", action: "Open Leads", spot: "nav-leads" },
      { done: true, title: "Use a headset", body: "Calls play through this browser. Allow the microphone when your browser asks, and use a headset so the lead doesn't hear an echo. Your password lives in Settings → Account → Profile.", target: null, action: "" },
      firstCall,
    ];
  const scripts = Object.values(state.campaignSettings || {}).some((settings) => settings.script || settings.pdf);
  return [
    { done: Boolean(state.connection), title: "Connect your Twilio account", body: "Paste your Account SID and Auth Token here and press Validate. Both are on your Twilio Console home page; the link above the fields opens it. They're checked and stored encrypted.", target: "settings", action: "Open Settings", screen: "settings", spot: "twilio" },
    { done: Boolean(state.connection?.selectedNumber), title: "Pick the number leads will see", body: "Once Twilio is connected, your numbers are listed here. Choose the one leads see as caller ID and save it. Need a number? The link here opens your Twilio numbers.", target: "settings", action: "Open Settings", screen: "settings", spot: "number,twilio" },
    { done: featuresOf(state).incomingCalls, title: "Turn on incoming calls", body: "Optional: open Incoming calls and texts in Settings, then review the Twilio routing and start listening from Calls. Your server and browser need to stay online.", target: "settings", action: "Open Settings", optional: true, screen: "settings", spot: "settings-incoming" },
    { done: Boolean(state.connection), title: "Choose how you take calls", body: "\"In this app\" plays calls through your browser: use a headset and allow the microphone. You can switch to Zoiper or your phone here instead.", target: "settings", action: "Open Settings", screen: "settings", spot: "answer-on,twilio" },
    // Optional: whether Twilio can reach the app depends on the address it was opened at (localhost never counts),
    // so as a required step it flickered and could never tick off for good.
    ...(localSetup ? [{ done: Boolean(state.callbackReachable), title: "Start Open Dialer the easy way", body: "On your computer, start with Start Open Dialer.bat. It starts the app and opens a tunnel for Twilio. Keep its window open while you call.", target: null, action: "", optional: true }] : []),
    { done: state.leads.length > 0, title: "Add your leads", body: "New campaign: name it and write the script first, then import its CSV. Match the columns; only a phone number is required. Leads → Import CSV works too.", target: "campaigns", action: "Open Campaigns", screen: "campaigns", spot: "new-campaign" },
    { done: scripts, title: "Set up each campaign", body: "Settings on a campaign card, or Campaigns → Scripts in the sidebar for every campaign's script at a glance. Script: use the Variable button to add a variable, then click it to choose what fills it or add rules.", target: "campaigns", action: "Open Campaigns", optional: true, screen: "campaigns", spot: "campaign-settings,new-campaign" },
    { done: Boolean(state.settings?.fields?.length), title: "Add custom fields", body: "Extra details your team fills in on every lead, like Territory. They show on each lead's form, in the CSV import, and as script variables.", target: "settings", action: "Open Settings", optional: true, screen: "settings", spot: "settings-fields" },
    { done: Boolean(state.ai?.ready), title: "Connect AI", body: "Turns on Open Dialer's AI features, like cleaning script variables and Ask AI in automations. Pick Groq (fast and free), paste a key (the link opens Groq's keys page) and press Check and save.", target: "settings", action: "Open Settings", optional: true, screen: "settings", spot: "settings-ai" },
    { done: Boolean(state.settings?.bookingUrl), title: "Add your booking link", body: "Your Calendly or Cal.com link, so Book a call opens it during a call. The links there take you to your event types to copy it.", target: "settings", action: "Open Settings", optional: true, screen: "settings", spot: "settings-booking" },
    { done: state.team.length > 1, title: "Invite your callers", body: "Team → Send invite. Then select leads on the Leads page and use Assign to; callers only see what you assign them. Skip this if you call alone.", target: "settings", action: "Open Settings", optional: true, screen: "settings", spot: "settings-team" },
    { done: Boolean(state.emailReady), title: "Connect email (Resend)", body: "Needed so invites and password resets go out by email. Verify your domain in Resend, create an API key, then save the key and a sender on that domain in Settings, Email.", target: "settings", action: "Open Settings", optional: false, screen: "settings", spot: "settings-email" },
    firstCall,
  ];
}

// Settings → Email: the click-by-click Google Cloud setup for Connect Gmail. Always available (open until set up),
// so the feature is never hidden behind missing server settings.
function GmailSetupGuide({ configured, callback = `${window.location.origin}/api/gmail/callback` }: { configured: boolean; callback?: string }) {
  const link = (href: string, label: string) => <a className="settings-link" href={href} target="_blank" rel="noreferrer">{label} <ExternalLink size={12} aria-hidden="true" /></a>;
  return (
    <details className="settings-help gmail-guide" open={!configured}>
      <summary>{configured ? "How the Gmail connection was set up" : "Set up the Gmail connection (about 10 minutes, once)"}</summary>
      <p>{configured ? "The server already has its Google app. These steps are here for reference or to set it up again." : "A server admin does this once in Google Cloud. After that, each company's manager can press Connect Gmail."}</p>
      <ol>
        <li><b>Open Google Cloud.</b> Go to {link("https://console.cloud.google.com/", "console.cloud.google.com")} and sign in with the Google account that will own the setup.</li>
        <li><b>Create a new project.</b> At the top left, next to the "Google Cloud" logo, click the project picker button (it shows your current project name or "Select a project"). In the window that opens, click <b>New project</b> at the top right, name it <code>Open Dialer</code>, and click <b>Create</b>. When it's ready, open the same picker again and make sure <b>Open Dialer</b> is the selected project.</li>
        <li><b>Turn on the Gmail API.</b> In the search bar at the top, type <code>Gmail API</code>, open it, and click <b>Enable</b>.</li>
        <li><b>Start the credentials.</b> On the Gmail API page click <b>Create credentials</b> (or go to APIs &amp; Services → Credentials → Create credentials → OAuth client ID). For "Which API are you using?" pick <b>Gmail API</b>. For "What data will you be accessing?" pick <b>User data</b>, then <b>Next</b>.</li>
        <li><b>Fill in the project configuration.</b> Google sends you to the Google Auth Platform to set up branding first:
          <ul>
            <li><b>App information:</b> app name <code>Open Dialer</code>, and your email as the support email. Next.</li>
            <li><b>Audience:</b> choose <b>External</b>. Next.</li>
            <li><b>Contact information:</b> your email. Next.</li>
            <li><b>Finish:</b> tick "I agree to the Google API Services: User Data Policy", click <b>Continue</b>, then <b>Create</b>.</li>
          </ul>
        </li>
        <li><b>Add the two Gmail permissions.</b> In the left menu open <b>Data Access</b> → <b>Add or remove scopes</b>. Add <code>https://www.googleapis.com/auth/gmail.send</code> (send email as you) and <code>https://www.googleapis.com/auth/gmail.readonly</code> (read the lead's replies into Unibox). Click <b>Update</b>, then <b>Save</b>.</li>
        <li><b>Add yourself as a test user.</b> Still in Google Auth Platform (to get back: <b>APIs &amp; Services</b> → <b>OAuth consent screen</b>, or search "Google Auth Platform"), open <b>Audience</b> in the left menu. Leave the app in <b>Testing</b> (don't click Publish app). Scroll to <b>Test users</b>, click <b>+ Add users</b>, type the exact Gmail address you'll connect, and click <b>Save</b>. Skip this and Google shows "Access blocked: Open Dialer has not completed the Google verification process" (Error 403: access_denied).</li>
        <li><b>Create the OAuth client.</b> In the left menu open <b>Clients</b> → <b>Create client</b>. Application type: <b>Web application</b>. Name: <code>Open Dialer</code>. Under <b>Authorized redirect URIs</b> click <b>Add URI</b> and paste exactly <code>{callback}</code>. Click <b>Create</b>.</li>
        <li><b>Copy the keys.</b> Google shows a <b>Client ID</b> and <b>Client secret</b>. Copy both now (or download the JSON); the secret may only be shown once.</li>
        <li><b>Give them to Open Dialer.</b> A server admin pastes both into <b>Settings → Admin → Server → Gmail app</b> and saves. No restart needed. Then press <b>Connect Gmail</b> in Settings → Email.</li>
        <li><b>Allow access.</b> Pick the Gmail account you added as a test user. Google warns "Google hasn't verified this app": click <b>Continue</b>. Tick both permissions (send email, and read email so replies reach Unibox) and click <b>Continue</b>. You land back here with the Gmail tab marked <b>Connected</b>, and the email window's From line becomes a dropdown of your Gmail send-as addresses.</li>
      </ol>
      <p><b>"Access blocked" or Error 403?</b> The Gmail address isn't in <b>Audience → Test users</b> yet (or was added a moment ago: wait a minute and press Connect Gmail again).</p>
      <p><b>Good to know:</b> in Testing, Google may ask you to reconnect every 7 days. The redirect address must match exactly, including <code>http</code>/<code>https</code> and the port; a hosted app needs a stable HTTPS address. Publishing the app for anyone to use may need Google verification and a security review.</p>
    </details>
  );
}

// Settings → Email → Resend: the steps to get a verified domain and an API key.
function ResendSetupGuide({ saved }: { saved: boolean }) {
  const link = (href: string, label: string) => <a className="settings-link" href={href} target="_blank" rel="noreferrer">{label} <ExternalLink size={12} aria-hidden="true" /></a>;
  return (
    <details className="settings-help gmail-guide" open={!saved}>
      <summary>{saved ? "How Resend was set up" : "Set up Resend (about 10 minutes, once)"}</summary>
      <ol>
        <li><b>Create a Resend account</b> at {link("https://resend.com/signup", "resend.com")} and sign in.</li>
        <li><b>Add your domain.</b> Open {link("https://resend.com/domains", "Domains")} → <b>Add domain</b>, type the domain you send from (for example <code>yourcompany.com</code>), and click <b>Add</b>.</li>
        <li><b>Verify it.</b> Resend lists a few DNS records (TXT and MX). Add each one at your domain provider (GoDaddy, Namecheap, Cloudflare…) exactly as shown, then click <b>Verify DNS records</b> in Resend. It can take a few minutes; wait until the domain shows <b>Verified</b>.</li>
        <li><b>Create an API key.</b> Open {link("https://resend.com/api-keys", "API Keys")} → <b>Create API key</b>. Name it <code>Open Dialer</code>, permission <b>Sending access</b>, then <b>Add</b>. Copy the key (it starts with <code>re_</code>); Resend only shows it once.</li>
        <li><b>Save it below.</b> Paste the key, set <b>Send from</b> to an address on that verified domain (for example <code>Sam &lt;sam@yourcompany.com&gt;</code>), and click <b>Save</b>.</li>
        <li><b>Check it.</b> Click <b>Send me a test email</b> and look for it in your inbox (and spam, the first time).</li>
      </ol>
    </details>
  );
}

// Settings → Roadmap: what's coming, from src/roadmap.ts.
function Roadmap() {
  return (
    <section className="settings-panel roadmap">
      <header className="roadmap__intro"><div><h2>What's ahead</h2><p>A look at where Open Dialer is going, from the next improvements to ideas for later.</p></div><span className="roadmap__intro-icon" aria-hidden="true"><Workflow size={27} /></span></header>
      {roadmap.map((group) => (
        <section key={group.stage} className={`roadmap__group${group.stage === "Unibox" ? " roadmap__group--feature" : ""}`} aria-labelledby={`roadmap-${group.stage}`}>
          <header><span className="roadmap__marker" aria-hidden="true" /><div><h3 id={`roadmap-${group.stage}`}>{group.stage}</h3><p>{group.note}</p></div></header>
          <ul>
            {group.items.map((item) => (
              <li key={item.title}>
                <b>{item.title}{item.undecided && <em>Undecided</em>}</b>
                <small>{item.detail}</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

// The checklist (Settings → Setup): what's done, plus the guided tour, from the start or from any step.
function SetupChecklist({ state, onTour, local, onLocal, onRunSetup }: { state: State; onTour: (step: number) => void; local: boolean; onLocal: (local: boolean) => void; onRunSetup?: () => void }) {
  const steps = setupSteps(state, local);
  const required = steps.filter((step) => !step.optional);
  const done = required.filter((step) => step.done).length;
  return (
    <section className="settings-panel setup-guide">
      <header className="setup-hero">
        <div>
          <span className="panel-kicker">Getting started</span>
          <h2>Setup</h2>
          <p>{done === required.length ? "Everything you need is set up. Take the tour any time for a refresher." : "Each step ticks itself off once it's finished."}</p>
          <button type="button" className="primary-button setup-guide__tour" onClick={() => onTour(Math.max(0, steps.findIndex((step) => !step.done)))}><Play size={16} aria-hidden="true" /> {done === required.length ? "Take the tour" : "Continue with the tour"}</button>
          {onRunSetup && <button type="button" className="quiet-button setup-guide__again" onClick={onRunSetup}>Run setup again</button>}
        </div>
        <div className="setup-ring" style={{ "--pct": `${Math.round((done / required.length) * 100)}%` } as CSSProperties} role="img" aria-label={`${done} of ${required.length} required steps done`}>
          <b>{done}/{required.length}</b><small>required</small>
        </div>
      </header>
      <label className="setup-local">
        <input type="checkbox" checked={local} onChange={(event) => onLocal(event.target.checked)} />
        <span><b>I'm running Open Dialer on this computer</b><small>Leave it unchecked if Open Dialer runs on a server. Saved in this browser; it changes the steps below.</small></span>
      </label>
      {local && (
        <details className="setup-local__more">
          <summary>What happens when my computer is off?</summary>
          <p>When your computer or tunnel is off, Open Dialer cannot receive calls or record missed calls. A separately hosted Twilio Function can keep sending Discord alerts and can be configured to forward calls or take voicemail. That fallback is not set up by Open Dialer yet. Discord alerts do not carry live call audio.</p>
        </details>
      )}
      {([["Required", false], ["Optional", true]] as const).map(([label, optional]) => {
        const group = steps.map((step, index) => ({ step, index })).filter(({ step }) => Boolean(step.optional) === optional);
        if (!group.length) return null;
        return (
          <section key={label} className="setup-group" aria-label={`${label} steps`}>
            <h3>{label}<span>{group.filter(({ step }) => step.done).length} of {group.length} done</span></h3>
            <ol className="setup-steps">
              {group.map(({ step, index }, position) => (
                <li key={step.title} className={step.done ? "is-done" : undefined}>
                  <span className="setup-steps__mark" aria-hidden="true">{step.done ? <Check size={14} /> : position + 1}</span>
                  <div>
                    <b>{step.title}<span className="sr-only">{step.done ? " (done)" : " (to do)"}</span></b>
                    {!step.done && <small>{step.body}</small>}
                  </div>
                  <button type="button" className="quiet-button" onClick={() => onTour(index)}>Show me <ArrowRight size={14} aria-hidden="true" /></button>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </section>
  );
}

// The guided tour: one step at a time, it opens the right page and lights up the thing to use, with a card beside it.
// Nothing is blocked: you can click the highlighted part (or anything else) while the card stays up.
function SetupTour({ steps, start, onScreen, onClose }: { steps: SetupStep[]; start: number; onScreen: (screen: Screen) => void; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  const step = steps[Math.min(index, steps.length - 1)];
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const last = index >= steps.length - 1;
  useEffect(() => { if (step.screen) onScreen(step.screen); }, [index]);
  useEffect(() => {
    // The page may still be opening, and things move as you scroll, so keep looking for the spot.
    let scrolled = false;
    const find = () => {
      const element = (step.spot || "").split(",").map((name) => document.querySelector<HTMLElement>(`[data-tour="${name}"]`)).find((found) => found && found.offsetParent !== null);
      if (element && !scrolled) { element.scrollIntoView({ block: "center", behavior: "smooth" }); scrolled = true; }
      const box = element?.getBoundingClientRect();
      const next = box ? { top: Math.round(box.top), left: Math.round(box.left), width: Math.round(box.width), height: Math.round(box.height) } : null;
      setRect((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };
    find();
    const timer = window.setInterval(find, 200);
    return () => window.clearInterval(timer);
  }, [index]);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight" && !last) setIndex((current) => current + 1);
      if (event.key === "ArrowLeft" && index > 0) setIndex((current) => current - 1);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [index, last, onClose]);
  const pad = 8;
  const cardWidth = Math.min(360, window.innerWidth - 32);
  // Below the spot if it fits, else above, else beside it, else in the bottom corner (for spots taller than the window).
  const room = 260;
  const left = rect ? Math.min(Math.max(16, rect.left), window.innerWidth - cardWidth - 16) : 0;
  const cardStyle = !rect
    ? { left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: cardWidth }
    : window.innerHeight - (rect.top + rect.height + pad) > room
      ? { left, top: rect.top + rect.height + pad + 12, width: cardWidth }
      : rect.top - pad > room
        ? { left, bottom: window.innerHeight - rect.top + pad + 12, width: cardWidth }
        : window.innerWidth - (rect.left + rect.width + pad) > cardWidth + 28
          ? { left: rect.left + rect.width + pad + 12, top: Math.min(Math.max(16, rect.top), window.innerHeight - room - 16), width: cardWidth }
          : rect.left - pad > cardWidth + 28
            ? { left: rect.left - pad - 12 - cardWidth, top: Math.min(Math.max(16, rect.top), window.innerHeight - room - 16), width: cardWidth }
            : { right: 16, bottom: 16, width: cardWidth };
  return (
    <div className="setup-tour" aria-live="polite">
      {rect
        ? <div className="setup-tour__spot" style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
        : <div className="setup-tour__dim" />}
      <section className="setup-tour__card" style={cardStyle} role="dialog" aria-labelledby="setup-tour-title">
        <header>
          <small>Step {index + 1} of {steps.length}{step.optional && " · Optional"}{step.done && " · Done"}</small>
          <button type="button" className="close-button" onClick={onClose} aria-label="Close the tour"><X size={16} /></button>
        </header>
        <h3 id="setup-tour-title">{step.done && <Check size={16} aria-hidden="true" />} {step.title}</h3>
        <p>{step.body}</p>
        <div className="setup-tour__dots" aria-hidden="true">{steps.map((item, dot) => <i key={item.title} className={dot === index ? "is-current" : item.done ? "is-done" : undefined} />)}</div>
        <footer>
          <button type="button" className="quiet-button" onClick={() => setIndex(index - 1)} disabled={index === 0}>Back</button>
          {last
            ? <button type="button" className="primary-button" onClick={onClose}>Finish</button>
            : <button type="button" className="primary-button" onClick={() => setIndex(index + 1)}>Next <ChevronRight size={16} aria-hidden="true" /></button>}
        </footer>
      </section>
    </div>
  );
}

function AudioSettings() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [mic, setMic] = useState(() => { try { return localStorage.getItem("open-dialer-mic") || "default"; } catch { return "default"; } });
  const [speaker, setSpeaker] = useState(() => { try { return localStorage.getItem("open-dialer-speaker") || "default"; } catch { return "default"; } });
  const [testing, setTesting] = useState(false);
  const [level, setLevel] = useState(0);
  const [testingDevice, setTestingDevice] = useState("");
  const [error, setError] = useState("");
  const supportsOutput = typeof HTMLMediaElement.prototype.setSinkId === "function";
  useEffect(() => {
    const refresh = () => { void navigator.mediaDevices?.enumerateDevices().then(setDevices).catch(() => setError("Could not list audio devices.")); };
    refresh();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => navigator.mediaDevices?.removeEventListener("devicechange", refresh);
  }, []);
  useEffect(() => {
    if (!testing) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let frame = 0;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: mic } } });
        if (stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
        const listed = await navigator.mediaDevices.enumerateDevices();
        if (stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
        setDevices(listed);
        setTestingDevice(stream.getAudioTracks()[0]?.label || "Selected microphone");
        context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        context.createMediaStreamSource(stream).connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);
        const measure = () => {
          analyser.getByteTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length);
          setLevel(Math.min(1, rms * 5));
          frame = requestAnimationFrame(measure);
        };
        measure();
      } catch {
        if (!stopped) { setError("Could not use that microphone. Check browser permission and device connection."); setTesting(false); }
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(frame); stream?.getTracks().forEach((track) => track.stop()); void context?.close(); setLevel(0); setTestingDevice(""); };
  }, [testing, mic]);
  const choose = async (kind: "mic" | "speaker", id: string) => {
    setError("");
    try {
      if (kind === "mic") { if (id === "default") await phoneDevice?.audio?.unsetInputDevice(); else await phoneDevice?.audio?.setInputDevice(id); setMic(id); }
      else { await phoneDevice?.audio?.speakerDevices.set(id); setSpeaker(id); }
      try { localStorage.setItem(`open-dialer-${kind}`, id); } catch { /* private mode */ }
    } catch { setError(`Could not select that ${kind === "mic" ? "microphone" : "speaker"}. Check its connection and try again.`); }
  };
  const testSpeaker = async () => {
    setError("");
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const destination = context.createMediaStreamDestination();
    const audio = new Audio();
    oscillator.frequency.value = 440;
    gain.gain.value = 0.15;
    oscillator.connect(gain).connect(destination);
    audio.srcObject = destination.stream;
    try {
      if (supportsOutput) await audio.setSinkId(speaker);
      await audio.play();
      oscillator.start();
      oscillator.stop(context.currentTime + 0.6);
      oscillator.onended = () => { audio.pause(); destination.stream.getTracks().forEach((track) => track.stop()); void context.close(); };
    } catch { destination.stream.getTracks().forEach((track) => track.stop()); void context.close(); setError("Could not play the test sound. Check your speaker and browser permissions."); }
  };
  const inputs = devices.filter((device) => device.kind === "audioinput" && device.deviceId !== "communications" && device.deviceId !== "default");
  const outputs = devices.filter((device) => device.kind === "audiooutput" && device.deviceId !== "communications" && device.deviceId !== "default");
  return <section className="settings-panel audio-settings">
    <h2>Audio</h2>
    <p>Choose the microphone and speaker for calls in this browser. Test them without making a call.</p>
    <label>Microphone<select value={mic} onChange={(event) => void choose("mic", event.target.value)}><option value="default">System default</option>{mic !== "default" && !inputs.some((device) => device.deviceId === mic) && <option value={mic}>Selected microphone unavailable</option>}{inputs.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}</select></label>
    <button className="quiet-button" type="button" onClick={() => { setError(""); setTesting(!testing); }}>{testing ? "Stop microphone test" : "Test microphone"}</button>
    {testing && <div><p>{testingDevice ? `Testing: ${testingDevice}. Speak into your microphone; the level moves when sound is detected.` : "Opening the selected microphone…"}</p><meter min="0" max="1" value={level} aria-label="Microphone input level" /></div>}
    <label>Speaker<select value={speaker} disabled={!supportsOutput} onChange={(event) => void choose("speaker", event.target.value)}><option value="default">System default</option>{outputs.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Speaker ${index + 1}`}</option>)}</select></label>
    {!supportsOutput && <p>Speaker selection is unavailable in this browser. Calls use your system default.</p>}
    <button className="quiet-button" type="button" onClick={() => void testSpeaker()}>Test speaker</button>
    {error && <p role="alert">{error}</p>}
  </section>;
}

// First-time setup for a new company, one question at a time. Each answer saves through the same requests as
// Settings, anything already set up is skipped, and every question can wait. Closing or finishing marks the company
// as having seen it; Settings → Setup → Run setup again brings it back.
type WizardStep = "welcome" | "where" | "address" | "twilio" | "sid" | "token" | "number" | "email" | "resendKey" | "resendFrom" | "gmail" | "googleApp" | "googleId" | "googleSecret" | "ai" | "aiKey" | "done";
const wizardStepKey = "open-dialer-setup-step";
function SetupWizard({ state, local, onLocal, onRefresh, onClose }: { state: State; local: boolean; onLocal: (local: boolean) => void; onRefresh: () => Promise<unknown>; onClose: () => void }) {
  const me = state.me;
  // Connecting Gmail leaves for Google and comes back; pick up where it left off.
  const [step, setStep] = useState<WizardStep>(() => { try { return (sessionStorage.getItem(wizardStepKey) as WizardStep) || "welcome"; } catch { return "welcome"; } });
  const [history, setHistory] = useState<WizardStep[]>([]);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Answers kept between questions until they're saved together.
  const draft = useRef<{ sid?: string; token?: string; resendKey?: string; googleId?: string; provider?: string }>({});
  const [numbers, setNumbers] = useState<NumberOption[]>([]);
  const [server, setServer] = useState<ServerInfo | null>(null);
  useEffect(() => { try { sessionStorage.setItem(wizardStepKey, step); } catch { /* private mode */ } }, [step]);
  useEffect(() => { if (me.serverRole) void api<ServerInfo>("/api/admin/server").then(setServer, () => undefined); }, [me.serverRole]);
  const twilioDone = Boolean(state.connection?.selectedNumber);
  const emailDone = Boolean(state.email?.saved);
  const gmailDone = Boolean(state.gmail);
  const aiDone = Boolean(state.ai?.ready);
  // The questions in order; a question shows only when it still has something to ask.
  const order: [WizardStep, boolean][] = [
    ["welcome", true], ["where", true],
    ["address", !local && Boolean(me.serverRole) && Boolean(server) && !server?.publicUrl],
    ["twilio", !twilioDone], ["sid", !twilioDone], ["token", !twilioDone], ["number", !twilioDone],
    ["email", !emailDone], ["resendKey", !emailDone], ["resendFrom", !emailDone],
    ["gmail", !gmailDone && Boolean(state.gmailConfigured)],
    ["googleApp", !gmailDone && !state.gmailConfigured], ["googleId", !gmailDone && !state.gmailConfigured && Boolean(me.serverRole)], ["googleSecret", !gmailDone && !state.gmailConfigured && Boolean(me.serverRole)],
    ["ai", !aiDone], ["aiKey", !aiDone],
    ["done", true],
  ];
  const shown = order.filter(([, show]) => show).map(([id]) => id);
  const go = (next: WizardStep) => { setHistory((list) => [...list, step]); setStep(next); setValue(""); setError(""); };
  // The next question after `from` that still applies; `skip` jumps past a whole group ("Do this later").
  const nextAfter = (from: WizardStep, skipTo?: WizardStep) => {
    const all = order.map(([id]) => id);
    const start = skipTo ? all.indexOf(skipTo) : all.indexOf(from) + 1;
    return order.slice(start).find(([, show]) => show)?.[0] || "done";
  };
  const back = () => { const previous = history[history.length - 1]; if (!previous) return; setHistory(history.slice(0, -1)); setStep(previous); setValue(""); setError(""); };
  const save = async (work: () => Promise<unknown>, then: WizardStep) => {
    setBusy(true);
    setError("");
    try { await work(); await onRefresh(); go(then); } catch (cause) { setError(cause instanceof Error ? cause.message : "That didn't work."); } finally { setBusy(false); }
  };
  const finish = () => { try { sessionStorage.removeItem(wizardStepKey); } catch { /* private mode */ } onClose(); };
  const later: Partial<Record<WizardStep, WizardStep>> = { address: "twilio", twilio: "email", sid: "email", token: "email", number: "email", email: "gmail", resendKey: "gmail", resendFrom: "gmail", gmail: "ai", googleApp: "ai", googleId: "ai", googleSecret: "ai", ai: "done", aiKey: "done" };
  const skip = () => go(nextAfter(step, later[step]));
  const typed = value.trim();
  // What "OK" (or Enter) does on each typed question.
  const submit = () => {
    if (busy) return;
    if (step === "address") return void save(() => api("/api/admin/server/url", { method: "PUT", body: JSON.stringify({ publicUrl: typed }) }), nextAfter(step));
    if (step === "sid") { if (!/^AC[0-9a-f]{32}$/i.test(typed)) return setError("An Account SID starts with AC and has 34 characters."); draft.current.sid = typed; return go("token"); }
    if (step === "token") return void (async () => {
      setBusy(true); setError("");
      try {
        const result = await api<{ numbers: NumberOption[] }>("/api/twilio/validate", { method: "POST", body: JSON.stringify({ accountSid: draft.current.sid, authToken: typed }) });
        draft.current.token = typed;
        setNumbers(result.numbers);
        go("number");
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Twilio didn't accept those."); } finally { setBusy(false); }
    })();
    if (step === "resendKey") { if (!/^re_\w+/.test(typed)) return setError("A Resend API key starts with re_."); draft.current.resendKey = typed; return go("resendFrom"); }
    if (step === "resendFrom") return void save(() => api("/api/email/settings", { method: "PUT", body: JSON.stringify({ key: draft.current.resendKey, from: typed }) }), nextAfter(step));
    if (step === "googleId") { if (!/\.apps\.googleusercontent\.com$/.test(typed)) return setError("The Client ID ends in .apps.googleusercontent.com."); draft.current.googleId = typed; return go("googleSecret"); }
    if (step === "googleSecret") return void save(() => api("/api/admin/server/gmail", { method: "PUT", body: JSON.stringify({ clientId: draft.current.googleId, secret: typed }) }), "gmail");
    if (step === "aiKey") return void save(() => api("/api/ai/settings", { method: "PUT", body: JSON.stringify({ provider: draft.current.provider, model: aiModels[draft.current.provider || "groq"], key: typed }) }), "done");
  };
  const connectGmail = () => void (async () => {
    setBusy(true); setError("");
    try { sessionStorage.setItem(wizardStepKey, nextAfter("gmail", "ai")); const result = await api<{ url: string }>("/api/gmail/start", { method: "POST" }); window.location.assign(result.url); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn't start Gmail."); setBusy(false); }
  })();
  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") finish(); };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, []);
  const link = (href: string, label: string) => <a href={href} target="_blank" rel="noreferrer">{label} <ExternalLink size={14} aria-hidden="true" /></a>;
  const choice = (label: string, hint: string, onPick: () => void) => <button type="button" className="wizard-choice" onClick={onPick} disabled={busy}><b>{label}</b><small>{hint}</small></button>;
  const input = (props: { label: string; placeholder?: string; type?: string; mono?: boolean }) => <input className={`wizard-input${props.mono ? " is-mono" : ""}`} aria-label={props.label} value={value} onChange={(event) => setValue(event.target.value)} placeholder={props.placeholder} type={props.type || "text"} autoComplete="off" spellCheck={false} autoFocus />;
  // Each question: title, a line of help, and its answer.
  const questions: Record<WizardStep, { title: ReactNode; help?: ReactNode; body?: ReactNode; typed?: boolean; noLater?: boolean }> = {
    welcome: { title: <>Let's set up {state.workspace.name}.</>, help: "A few questions, one at a time. Each one takes a minute, and anything can wait until later.", body: <button type="button" className="primary-button wizard-ok" onClick={() => go(nextAfter("welcome"))} autoFocus>Start <ArrowRight size={18} aria-hidden="true" /></button>, noLater: true },
    where: { title: "Where is Open Dialer running?", help: "This changes a few of the steps. You can change it later in Settings → Setup.", noLater: true, body: <div className="wizard-choices">
      {choice("On this computer", "Running on your own PC or Mac. Incoming calls work while this computer and its tunnel are on.", () => { onLocal(true); go(nextAfter("where")); })}
      {choice("On a server", "Hosted online (Dokploy, a VPS…). Always on, reachable at its own web address.", () => { onLocal(false); go(nextAfter("where")); })}
    </div> },
    address: { title: "What's this server's web address?", help: "The address you type to open Open Dialer, like https://dialer.yourcompany.com. Sign-in links, incoming calls and Gmail use it.", body: input({ label: "Public address", placeholder: "https://dialer.yourcompany.com", type: "url", mono: true }), typed: true },
    twilio: { title: "Do you have a Twilio account?", help: <>Open Dialer calls and texts through your own Twilio account and phone number. You pay Twilio directly, usually a cent or two a minute.</>, body: <div className="wizard-choices">
      {choice("Yes, I have one", "You'll need its Account SID and Auth Token.", () => go("sid"))}
      {choice("Not yet", "Create a free trial, buy a number, then come back.", () => window.open("https://www.twilio.com/try-twilio", "_blank", "noreferrer"))}
    </div> },
    sid: { title: "Paste your Twilio Account SID.", help: <>On your {link("https://console.twilio.com/", "Twilio Console")} home page, under Account Info. It starts with AC.</>, body: input({ label: "Account SID", placeholder: "AC…", mono: true }), typed: true },
    token: { title: "Now your Auth Token.", help: "Right under the Account SID (click Show). It's checked with Twilio now, encrypted, and never shown again.", body: input({ label: "Auth Token", type: "password", mono: true }), typed: true },
    number: { title: "Which number should leads see?", help: numbers.length ? "Your calls and texts come from this number." : <>This Twilio account has no number that can make calls. {link("https://console.twilio.com/us1/develop/phone-numbers/manage/search", "Buy one in Twilio")}, then go back and try again.</>, body: <div className="wizard-choices is-list">
      {numbers.map((item) => choice(item.number, item.label, () => void save(() => api("/api/twilio/connection", { method: "POST", body: JSON.stringify({ accountSid: draft.current.sid, authToken: draft.current.token, number: item }) }), nextAfter("number"))))}
    </div> },
    email: { title: "Send invites and password resets by email?", help: <>With Resend, your team gets their invite and reset links by email. Without it, you copy each link and send it yourself. {local ? "Works the same on this computer." : ""}</>, body: <div className="wizard-choices">
      {choice("Yes, set up Resend", "Free for up to 3,000 emails a month. Needs a domain you own.", () => go("resendKey"))}
    </div> },
    resendKey: { title: "Paste your Resend API key.", help: <>In {link("https://resend.com/api-keys", "Resend → API Keys")}, create a key with sending access. It starts with re_.</>, body: input({ label: "Resend API key", placeholder: "re_…", type: "password", mono: true }), typed: true },
    resendFrom: { title: "Who should the emails come from?", help: <>A name and an address on a domain you verified in {link("https://resend.com/domains", "Resend → Domains")}.</>, body: input({ label: "Sender", placeholder: `${me.name} <${me.name.split(" ")[0].toLowerCase()}@yourcompany.com>` }), typed: true },
    gmail: { title: "Email leads from your Gmail?", help: "Connect a Gmail inbox to send emails to leads from it, and see their replies in Unibox. Google will ask you to allow it.", body: <div className="wizard-choices">
      {choice("Connect Gmail", "Opens Google, then brings you back here.", connectGmail)}
    </div> },
    googleApp: me.serverRole
      ? { title: "Gmail needs a Google app first.", help: <>Once per server: create an OAuth client in {link("https://console.cloud.google.com/", "Google Cloud")} (Settings → Email has the full steps), and add this as an Authorized redirect URI:<code className="wizard-code">{server?.redirect || `${window.location.origin}/api/gmail/callback`}</code></>, body: <button type="button" className="primary-button wizard-ok" onClick={() => go("googleId")}>I have the Client ID <ArrowRight size={18} aria-hidden="true" /></button> }
      : { title: "Gmail isn't set up on this server yet.", help: "Your server admin adds a Google app once. After that, connect Gmail in Settings → Email.", body: <button type="button" className="primary-button wizard-ok" onClick={() => go(nextAfter("googleApp", "ai"))}>Continue <ArrowRight size={18} aria-hidden="true" /></button>, noLater: true },
    googleId: { title: "Paste the Google Client ID.", help: "It ends in .apps.googleusercontent.com.", body: input({ label: "Google Client ID", placeholder: "1234567890-abc.apps.googleusercontent.com", mono: true }), typed: true },
    googleSecret: { title: "And the Client secret.", help: "Stored encrypted for the whole server. Every company uses this app to connect its own Gmail.", body: input({ label: "Google Client secret", placeholder: "GOCSPX-…", type: "password", mono: true }), typed: true },
    ai: { title: "Turn on AI?", help: "Cleans up script variables and summarizes calls. Optional, and both choices have a free tier.", body: <div className="wizard-choices">
      {choice("Groq", "Fast, free tier. Get a key at console.groq.com.", () => { draft.current.provider = "groq"; go("aiKey"); })}
      {choice("OpenRouter", "Many models, some free. Get a key at openrouter.ai.", () => { draft.current.provider = "openrouter"; go("aiKey"); })}
    </div> },
    aiKey: { title: `Paste your ${draft.current.provider === "openrouter" ? "OpenRouter" : "Groq"} API key.`, help: <>From {draft.current.provider === "openrouter" ? link("https://openrouter.ai/keys", "openrouter.ai/keys") : link("https://console.groq.com/keys", "console.groq.com/keys")}. It's tested once, then stored encrypted.</>, body: input({ label: "AI API key", type: "password", mono: true }), typed: true },
    done: { title: "You're ready to call.", noLater: true, help: local ? "Remember: on this computer, keep Open Dialer and its tunnel running to receive calls and texts." : "Anything you skipped is in Settings, and Settings → Setup shows what's left.", body: <>
      <ul className="wizard-summary">
        {([["Phone (Twilio)", twilioDone, "twilio"], ["Email invites (Resend)", emailDone || Boolean(state.email?.envFallback), "email"], ["Gmail", gmailDone, state.gmailConfigured ? "gmail" : "googleApp"], ["AI", aiDone, "ai"]] as [string, boolean, WizardStep][]).map(([label, ok, target]) => (
          <li key={label}><span className={`status status--${ok ? "good" : "quiet"}`}>{ok ? <Check size={12} aria-hidden="true" /> : <Minus size={12} aria-hidden="true" />}{ok ? "Set up" : "Later"}</span><b>{label}</b>{!ok && <button type="button" className="text-link" onClick={() => go(target)}>Set it up now</button>}</li>
        ))}
      </ul>
      <button type="button" className="primary-button wizard-ok" onClick={finish} autoFocus>Start using Open Dialer <ArrowRight size={18} aria-hidden="true" /></button>
    </> },
  };
  const question = questions[step];
  const position = Math.max(0, shown.indexOf(step));
  return (
    <div className="setup-wizard" role="dialog" aria-modal="true" aria-label={`Set up ${state.workspace.name}`}>
      <div className="setup-wizard__progress" role="progressbar" aria-valuemin={0} aria-valuemax={shown.length - 1} aria-valuenow={position} aria-label="Setup progress"><span style={{ width: `${(position / Math.max(1, shown.length - 1)) * 100}%` }} /></div>
      <header className="setup-wizard__bar">
        <span className="brand-logo" role="img" aria-label="Open Dialer" />
        <button type="button" className="text-link" onClick={finish}>{step === "done" ? "Close" : "Finish later"}</button>
      </header>
      <form className="setup-wizard__question" key={step} onSubmit={(event) => { event.preventDefault(); if (question.typed) submit(); }}>
        {step !== "welcome" && step !== "done" && <span className="setup-wizard__count">{position} <ArrowRight size={14} aria-hidden="true" /></span>}
        <h1>{question.title}</h1>
        {question.help && <p className="setup-wizard__help">{question.help}</p>}
        {question.body}
        {error && <p className="form-error" role="alert">{error}</p>}
        {question.typed && (
          <div className="setup-wizard__ok">
            <button type="submit" className="primary-button wizard-ok" disabled={busy || !typed}>{busy ? "Checking…" : "OK"} {!busy && <Check size={18} aria-hidden="true" />}</button>
            <small>or press <kbd>Enter</kbd></small>
          </div>
        )}
        <div className="setup-wizard__nav">
          {history.length > 0 && <button type="button" className="text-link" onClick={back}>Back</button>}
          {!question.noLater && later[step] && <button type="button" className="text-link" onClick={skip}>Do this later</button>}
        </div>
      </form>
    </div>
  );
}

function WallpaperSettings({ wallpaper, onChange }: { wallpaper: string; onChange: (value: string) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) return setError("Choose a PNG, JPEG or WebP image smaller than 10 MB.");
    setBusy(true); setError("");
    const url = URL.createObjectURL(file);
    try {
      const image = new Image(); image.src = url; await image.decode();
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 100_000_000) throw new Error("This image is too large to use as a wallpaper.");
      const scale = Math.min(1, 1920 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d"); if (!context) throw new Error("Could not process this image.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/webp", 0.82);
      if (!data.startsWith("data:image/webp;")) throw new Error("This browser cannot convert images to WebP.");
      localStorage.setItem("open-dialer-wallpaper", data); onChange(data);
    } catch (cause) { setError(cause instanceof DOMException && cause.name === "QuotaExceededError" ? "Not enough browser storage for this wallpaper. Try a smaller image." : cause instanceof Error ? cause.message : "Could not use this image."); }
    finally { URL.revokeObjectURL(url); setBusy(false); }
  };
  return <div className="wallpaper-settings" aria-label="Wallpaper">
    <b>Wallpaper</b>
    <div className="wallpaper-settings__actions">
      <label className={wallpaper ? "wallpaper-settings__upload wallpaper-settings__thumbnail" : "quiet-button wallpaper-settings__upload"} title={wallpaper ? "Change wallpaper" : "Choose wallpaper"}>
        {wallpaper ? <><img src={wallpaper} alt="" />{busy && <span className="wallpaper-settings__busy">Processing…</span>}</> : busy ? "Processing…" : "Choose image"}
        <input type="file" aria-label={wallpaper ? "Change wallpaper" : "Choose wallpaper"} accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { void upload(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
      </label>
      {wallpaper && <button type="button" className="wallpaper-settings__reset" aria-label="Use theme wallpaper" title="Use theme wallpaper" disabled={busy} onClick={() => { try { localStorage.removeItem("open-dialer-wallpaper"); onChange(""); setError(""); } catch { setError("Could not remove the wallpaper from browser storage."); } }}><X size={14} aria-hidden="true" /></button>}
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}

function Settings({
  me,
  workspace,
  team,
  emailReady,
  onSignOut,
  connection,
  bookingUrl,
  ai,
  campaignSettings,
  leads,
  fields,
  fullState,
  onRefresh,
  onNotice,
  initialPage,
  onTour,
  localSetup,
  onLocalSetup,
  appearance,
  onTheme,
  glass,
  onGlass,
  wallpaper,
  onWallpaper,
  onOpenLead,
  incomingActive,
  onOpenCalls,
  onOpenVoicemails,
  onRunSetup,
}: {
  initialPage?: SettingsPage;
  // Opens the setup wizard again (Settings → Setup).
  onRunSetup?: () => void;
  onTour: (step: number) => void;
  localSetup: boolean;
  onLocalSetup: (local: boolean) => void;
  appearance: Appearance;
  onTheme: (appearance: Appearance) => void;
  glass: boolean;
  onGlass: (enabled: boolean) => void;
  wallpaper: string;
  onWallpaper: (value: string) => void;
  onOpenLead: (id: string) => void;
  incomingActive: boolean;
  onOpenCalls: () => void;
  onOpenVoicemails: () => void;
  fullState: State;
  fields?: string[];
  campaignSettings: Record<string, CampaignSettings>;
  leads: Lead[];
  me: Member;
  workspace: { id: string; name: string };
  team: Member[];
  emailReady: boolean;
  onSignOut: () => void;
  connection: Connection | null;
  bookingUrl: string;
  ai: State["ai"];
  onRefresh: () => Promise<unknown>;
  onNotice: (message: string) => void;
}) {
  const [accountSid, setAccountSid] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [numbers, setNumbers] = useState<NumberOption[]>([]);
  const [selected, setSelected] = useState<NumberOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [answerOn, setAnswerOn] = useState<"browser" | "voip" | "sim">(usesAppPhone(connection) ? "browser" : connection!.bridgeNumber!.startsWith("sip:") ? "voip" : "sim");
  const [bridgeNumber, setBridgeNumber] = useState(usesAppPhone(connection) ? "" : (connection?.bridgeNumber || "").replace(/^sip:/i, ""));
  const owner = me.role === "owner";
  const fromPath = initialPage ? null : settingsFromPath(me);
  const [area, setArea] = useState<SettingsArea>(fromPath?.area || (initialPage && settingsPages.admin.includes(initialPage) ? "admin" : owner ? "general" : "account"));
  const [page, setPage] = useState<SettingsPage>(fromPath?.page || initialPage || (owner ? "numbers" : "profile"));
  useEffect(() => {
    const path = `/settings/${area}/${page}`;
    if (window.location.pathname === path) return;
    // Arriving from another screen adds a history entry; moving between settings pages replaces it.
    if (pathParts().page === "settings") window.history.replaceState(null, "", path);
    else window.history.pushState(null, "", path);
  }, [area, page]);
  const validate = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await api<{ numbers: NumberOption[] }>(
        "/api/twilio/validate",
        { method: "POST", body: JSON.stringify({ accountSid, authToken }) },
      );
      setNumbers(result.numbers);
      setSelected(result.numbers[0] || null);
      onNotice(
        result.numbers.length
          ? "Credentials checked. Choose the outbound number to save."
          : "Connected, but no voice-capable numbers were returned.",
      );
    } catch (error) {
      onNotice(errorNotice(error, "Could not validate the connection."));
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await api("/api/twilio/connection", {
        method: "POST",
        body: JSON.stringify({ accountSid, authToken, number: selected }),
      });
      setAuthToken("");
      await onRefresh();
      onNotice("Twilio connection saved with encrypted credentials.");
    } catch (error) {
      onNotice(errorNotice(error, "Could not save the connection."));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    try {
      await api("/api/twilio/connection", { method: "DELETE" });
      await onRefresh();
      onNotice("Telephony connection removed.");
    } catch (error) {
      onNotice(errorNotice(error, "Could not remove the connection."));
    }
  };
  const saveBridge = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/api/twilio/connection", { method: "PATCH", body: JSON.stringify({ bridgeNumber: answerOn === "browser" ? "browser" : answerOn === "voip" ? `sip:${bridgeNumber.trim().replace(/^sip:/i, "")}` : bridgeNumber }) });
      await onRefresh();
      onNotice(answerOn === "browser" ? "Saved. You'll talk through this app's microphone and speaker." : answerOn === "voip" ? "Saved. Zoiper will ring first; answer it and the lead is dialed." : "Saved. Your phone will ring first; answer it and the lead is dialed.");
    } catch (error) {
      onNotice(errorNotice(error, "Could not save the calling bridge."));
    } finally {
      setBusy(false);
    }
  };
  const selectPage = (nextArea: SettingsArea, nextPage: SettingsPage) => {
    setArea(nextArea);
    setPage(nextPage);
  };
  // Each tab's sidebar is a few titled groups of pages.
  const sections: Record<SettingsArea, { title: string; items: { id: SettingsPage; label: string; icon: typeof Phone }[] }[]> = {
    general: [
      { title: "Getting started", items: [{ id: "setup", label: "Setup", icon: BadgeCheck }, { id: "roadmap", label: "Roadmap", icon: Workflow }] },
      { title: "Costs", items: [{ id: "costs", label: "Features & costs", icon: ChartColumn }] },
      { title: "Calling", items: [{ id: "audio", label: "Audio", icon: Volume2 }, { id: "numbers", label: "Phone numbers", icon: Phone }, { id: "incoming", label: "Incoming calls and texts", icon: Phone }, { id: "transcription", label: "Live transcription", icon: ClipboardList }, { id: "sms", label: "Text messages", icon: MessageSquare }, { id: "voicemail", label: "Voicemail drops", icon: Voicemail }, { id: "booking", label: "Booking link", icon: CalendarPlus }] },
      { title: "Integrations", items: [{ id: "ai", label: "AI", icon: Sparkles }, { id: "email", label: "Email", icon: Mail }] },
      { title: "Workspace", items: [{ id: "team", label: "Team", icon: Users }, { id: "fields", label: "Custom fields", icon: SlidersHorizontal }, { id: "logs", label: "Logs", icon: ClipboardList }] },
    ],
    account: [
      ...(owner ? [] : [{ title: "Getting started", items: [{ id: "setup" as const, label: "Setup", icon: BadgeCheck }, { id: "roadmap" as const, label: "Roadmap", icon: Workflow }] }]),
      { title: "Account", items: [...(owner ? [] : [{ id: "audio" as const, label: "Audio", icon: Volume2 }]), { id: "profile", label: "Profile", icon: UserRound }, { id: "appearance", label: "Appearance", icon: appearance === "dark" ? Moon : Sun }, ...(owner ? [] : [{ id: "logs" as const, label: "Logs", icon: ClipboardList }]), { id: "privacy", label: "Privacy", icon: ShieldCheck }, { id: "about", label: "About", icon: BadgeCheck }] },
    ],
    // Only for people who run this server (any server role), whatever their role in their own company.
    admin: [{ title: "Admin", items: [{ id: "companies", label: "Companies", icon: Building2 }, { id: "admins", label: "Admins", icon: ShieldCheck }, { id: "server", label: "Server", icon: Globe }] }],
  };
  const areas: SettingsArea[] = [...(owner ? ["general" as const] : []), "account", ...(me.serverRole ? ["admin" as const] : [])];
  return (
    <section className="settings-page">
      <div className="settings-tabs" role="tablist" aria-label="Settings sections">
        {areas.map((item) => (
          <button key={item} type="button" role="tab" aria-selected={area === item} className={area === item ? "is-active" : ""} onClick={() => selectPage(item, sections[item][0].items[0].id)}>
            {item}
          </button>
        ))}
      </div>
      <div className="settings-layout">
        <aside className="settings-nav" aria-label={`${area} settings`}>
          {sections[area].map((group) => (
            <div key={group.title} className="settings-nav__group">
              <span>{group.title}</span>
              {group.items.map((item) => (
                <button key={item.id} type="button" data-tour={`settings-${item.id}`} className={page === item.id ? "is-active" : ""} onClick={() => setPage(item.id)}><item.icon size={16} aria-hidden="true" />{item.label}</button>
              ))}
            </div>
          ))}
        </aside>
        <div className="settings-content">
        {page === "audio" ? <AudioSettings /> : page === "setup" ? <SetupChecklist state={fullState} onTour={onTour} local={localSetup} onLocal={onLocalSetup} onRunSetup={owner ? onRunSetup : undefined} /> : page === "incoming" ? <IncomingSettings state={fullState} onRefresh={onRefresh} onNotice={onNotice} incomingActive={incomingActive} onOpenCalls={onOpenCalls} localSetup={localSetup} /> : page === "roadmap" ? <Roadmap /> : page === "appearance" ? (
          <section className="settings-panel appearance-page">
            <span className="panel-kicker">Account</span>
            <div className="appearance-heading">
              <h2>Appearance</h2>
              <div className="appearance-controls">
                <div className="appearance-glass" title="Liquid Glass may take up more resources"><b>Liquid Glass</b><FeatureSwitch label="Liquid Glass" checked={glass} onChange={onGlass} /></div>
                <WallpaperSettings wallpaper={wallpaper} onChange={onWallpaper} />
              </div>
            </div>
            <p>Choose a theme and wallpaper for this device. Uploaded images are converted to WebP and stay in this browser.</p>
            <div className="appearance-grid" role="radiogroup" aria-label="Theme">
              {settingsThemes.map(({ value, label, icon: Icon, shot, note }) => (
                <button key={value} type="button" role="radio" aria-checked={appearance === value} className={`appearance-card${appearance === value ? " is-active" : ""}`} onClick={() => onTheme(value)}>
                  <img src={shot} alt={`Open Dialer in the ${label} theme`} loading="lazy" />
                  <span className="appearance-card__body">
                    <b><Icon size={16} aria-hidden="true" /> {label}{appearance === value && <em><Check size={13} aria-hidden="true" /> In use</em>}</b>
                    <small>{note}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : page === "logs" ? (
          <section className="settings-panel settings-panel--wide">
            <h2>Logs</h2>
            <p>Recent workspace activity, newest first. Up to 500 events are kept.</p>
            <ActivityLog activity={fullState.activity} leads={fullState.leads} onOpenLead={onOpenLead} />
          </section>
        ) : page === "numbers" ? (
          <section className="settings-grid">
      <article className="settings-card connection-card" data-tour="twilio">
        <div>
          <span className="panel-kicker">Telephony</span>
          <h2>Your Twilio connection</h2>
          <p>
            Credentials travel directly to the Open Dialer v2 server for validation.
            The Auth Token is never returned to the browser and is encrypted
            before it is stored.
          </p>
        </div>
        {connection ? (
          <div className="connection-summary">
            <Status tone="good">
              <Check size={14} /> Connected
            </Status>
            <dl>
              <div>
                <dt>Account</dt>
                <dd>{connection.accountSid.slice(0, 6)}••••••••</dd>
              </div>
              <div>
                <dt>Outbound number</dt>
                <dd>{connection.selectedNumber}</dd>
              </div>
              <div>
                <dt>You answer on</dt>
                <dd>{usesAppPhone(connection) ? "This app (microphone and speaker)" : connection.bridgeNumber!.startsWith("sip:") ? `Calling app (${connection.bridgeNumber!.slice(4)})` : `Phone ${connection.bridgeNumber}`}</dd>
              </div>
            </dl>
            <AccountCheck />
            <form className="bridge-form" data-tour="answer-on" onSubmit={saveBridge}>
              <label>
                How will you take calls?
                <select value={answerOn} onChange={(event) => { setAnswerOn(event.target.value as "browser" | "voip" | "sim"); setBridgeNumber(""); }}>
                  <option value="browser">In this app (microphone and speaker)</option>
                  <option value="voip">On a calling app like Zoiper (VoIP)</option>
                  <option value="sim">On my phone (SIM card)</option>
                </select>
              </label>
              {answerOn === "browser" ? (
                <p className="bridge-form__hint">Press Call and talk straight away through your headset or computer's microphone and speaker. Your browser asks for microphone access the first time.</p>
              ) : (
              <label>
                {answerOn === "voip" ? "Your Zoiper address" : "Your phone number"}
                <input
                  value={bridgeNumber}
                  onChange={(event) => setBridgeNumber(event.target.value)}
                  placeholder={answerOn === "voip" ? "bayu@yourname.sip.twilio.com" : "+62 812 3456 7890"}
                  inputMode={answerOn === "voip" ? "email" : "tel"}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
                <small>
                  {answerOn === "voip"
                    ? "In Zoiper, open Settings → Accounts. It's your username and domain joined with @. Keep Zoiper open while you call."
                    : "Include the country code, like +62 for Indonesia. Your phone rings first; answer it and the lead is dialed."}
                </small>
              </label>
              )}
              <button className="primary-button" type="submit" disabled={busy}>Save</button>
            </form>
            <button className="quiet-button danger-button" onClick={remove}>
              Remove connection
            </button>
          </div>
        ) : (
          <form onSubmit={validate}>
            <p className="settings-help">Both are on your Twilio Console home page, under Account Info. <a className="settings-link" href="https://console.twilio.com/" target="_blank" rel="noreferrer">Open Twilio Console <ExternalLink size={12} aria-hidden="true" /></a></p>
            <label>
              Account SID
              <input
                value={accountSid}
                onChange={(event) => setAccountSid(event.target.value)}
                placeholder="AC…"
                autoComplete="off"
                required
              />
            </label>
            <label>
              Auth Token
              <input
                type="password"
                value={authToken}
                onChange={(event) => setAuthToken(event.target.value)}
                placeholder="Your token stays server-side"
                autoComplete="new-password"
                required
              />
            </label>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? (
                <LoaderCircle className="spin" size={17} />
              ) : (
                <ShieldCheck size={17} />
              )}{" "}
              Validate securely
            </button>
          </form>
        )}
      </article>
      <article className="settings-card" data-tour="number">
        <span className="panel-kicker">Outbound line</span>
        <h2>Select an existing number</h2>
        <p>
          Open Dialer v2 only lists numbers already owned by the connected Twilio
          account. It never purchases numbers.
        </p>
        <p className="settings-help">Need a number? Buy one in Twilio, then validate again. <a className="settings-link" href="https://console.twilio.com/us1/develop/phone-numbers/manage/incoming" target="_blank" rel="noreferrer">Your Twilio numbers <ExternalLink size={12} aria-hidden="true" /></a></p>
        {numbers.length > 0 ? (
          <>
            <div className="number-list">
              {numbers.map((number) => (
                <label
                  key={number.sid}
                  className={
                    selected?.sid === number.sid
                      ? "number-option is-selected"
                      : "number-option"
                  }
                >
                  <input
                    type="radio"
                    name="number"
                    checked={selected?.sid === number.sid}
                    onChange={() => setSelected(number)}
                  />
                  <span>
                    <b>{number.label}</b>
                    <small>{number.number}</small>
                  </span>
                </label>
              ))}
            </div>
            <button
              className="call-button"
              disabled={busy || !selected}
              onClick={save}
            >
              Save selected number
            </button>
          </>
        ) : (
          <div className="empty-state">
            <Phone size={22} />
            <span>
              Validate a Twilio account to list eligible voice numbers here.
            </span>
          </div>
        )}
      </article>
      <article className="settings-card settings-card--wide">
        <span className="panel-kicker">Production checklist</span>
        <div className="checklist">
          <span>
            <Check /> Set <code>OPEN_DIALER_ENCRYPTION_KEY</code> in Dokploy
          </span>
          <span>
            <Check /> Save the phone number that should ring before each outbound call
          </span>
          <span>
            <Check /> Invite your callers under Workspace, Team
          </span>
        </div>
      </article>
          </section>
        ) : (
          <SettingsPanel page={page} fullState={fullState} onOpenVoicemails={onOpenVoicemails} me={me} workspace={workspace} team={team} emailReady={emailReady} onSignOut={onSignOut} connection={connection} onNotice={onNotice} bookingUrl={bookingUrl} ai={ai} campaignSettings={campaignSettings} leads={leads} savedFields={fields} onRefresh={onRefresh} />
        )}
        </div>
      </div>
    </section>
  );
}

// Every {{variable}} used in a campaign script: where it fills from and whether AI cleans it. Edited in each campaign's settings.
function ScriptVariablesList({ settings, leads }: { settings: Record<string, CampaignSettings>; leads: Lead[] }) {
  const label = (source: string) => variableFields.find(([key]) => key === source)?.[1] || (source ? `Column: ${source.replace(/^detail:/, "")}` : "Not set");
  const rows = Object.entries(settings).flatMap(([campaign, config]) => {
    const columns = [...new Set(leads.filter((lead) => lead.campaigns?.includes(campaign)).flatMap((lead) => Object.keys(lead.details || {})))];
    return scriptVariables(config.script || "").map((name) => ({ name, campaign, source: config.variables?.[name] || guessVariable(name, columns), smart: config.smartVariables?.[name], picked: Boolean(config.variables?.[name]), ai: Boolean(config.clean?.[name]) }));
  });
  return (
    <div className="script-variables-list">
      <h3>Script variables</h3>
      <p>The {"{{variables}}"} in your campaign scripts. Click a variable in the campaign's script editor to change it.</p>
      {rows.length ? (
        <table>
          <thead><tr><th>Variable</th><th>Campaign</th><th>Fills from</th><th>AI cleanup</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.campaign}:${row.name}`}>
                <td><span className="se-var">{`{{${row.name}}}`}</span></td>
                <td>{row.campaign}</td>
                <td>{row.smart ? `Smart (Alpha): ${smartSources.find(([key]) => key === row.smart?.source)?.[1] || row.smart.source}` : <>{label(row.source)}{row.source && !row.picked ? <small> (automatic)</small> : null}</>}</td>
                <td>{row.ai ? "On" : "Off"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <span className="script-variables-list__empty">No variables yet. Add one to a script with the Variable button.</span>}
    </div>
  );
}

// The company's own AI key, used to clean script variables. Saving checks the key with one tiny request.
const aiModels: Record<string, string> = { groq: "openai/gpt-oss-20b", openrouter: "google/gemma-4-26b-a4b-it:free" };
// ---- Settings → Features & costs ----
type Features = { transcription: boolean; captions: boolean; saveTranscripts: boolean; ai: boolean; email: boolean; sms: boolean; incomingCalls: boolean };
const featureDefaults: Features = { transcription: false, captions: true, saveTranscripts: true, ai: true, email: true, sms: true, incomingCalls: true };
const featuresOf = (state: State) => ({ ...featureDefaults, ...(state.settings?.features || {}) });
function IncomingSettings({ state, onRefresh, onNotice, incomingActive, onOpenCalls, localSetup }: { state: State; onRefresh: () => Promise<unknown>; onNotice: (message: string) => void; incomingActive: boolean; onOpenCalls: () => void; localSetup: boolean }) {
  const [busy, setBusy] = useState(false);
  const enabled = featuresOf(state).incomingCalls;
  const change = async (next: boolean) => {
    setBusy(true);
    try {
      await api("/api/settings/features", { method: "PATCH", body: JSON.stringify({ incomingCalls: next }) });
      await onRefresh();
      onNotice(next ? "Incoming calls are enabled. Review your routing, then start listening in Calls." : "Incoming calls are off.");
    } catch (error) { onNotice(errorNotice(error, "Could not update incoming calls.")); }
    finally { setBusy(false); }
  };
  return <section className="settings-panel"><span className="panel-kicker">Calling</span><h2>Incoming calls and texts</h2><p>Receive calls in this browser and texts in Unibox. See incoming and missed calls in Calls.</p>
    <div className="incoming-preference"><div><b>Allow incoming calls</b><p>Your Open Dialer server and its public connection must stay online. Keep this browser open and listening to answer.</p></div><FeatureSwitch label="Allow incoming calls" checked={enabled} disabled={busy || incomingActive} onChange={(next) => void change(next)} /></div>
    <IncomingSetup localSetup={localSetup} />{enabled && <button type="button" className="primary-button" onClick={onOpenCalls}>Go to Calls</button>}
    <div className="incoming-preference"><div><b>Incoming text messages</b><p>Configure the message webhook above to receive SMS in Unibox. Email receiving is not connected yet.</p></div></div>
  </section>;
}
// Twilio bills each call leg by the started minute.
const billedMinutes = (seconds = 0) => (seconds > 0 ? Math.ceil(seconds / 60) : 0);

function PriceTag({ text, free }: { text: string; free?: boolean }) {
  return <span className={`price-tag${free ? " is-free" : ""}`}>{text}</span>;
}
function FeatureSwitch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void }) {
  return (
    <label className="automation-switch">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>{checked ? "On" : "Off"}</span>
    </label>
  );
}

function FeaturePreference({ label, description, setting, enabled, onRefresh, onNotice }: { label: string; description: string; setting: keyof Features; enabled: boolean; onRefresh: () => Promise<unknown>; onNotice: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const change = async (next: boolean) => {
    setBusy(true);
    try {
      await api("/api/settings/features", { method: "PATCH", body: JSON.stringify({ [setting]: next }) });
      await onRefresh();
    } catch (error) { onNotice(errorNotice(error, "Couldn't save this setting.")); }
    finally { setBusy(false); }
  };
  return <div className="incoming-preference"><div><b>{label}</b><p>{description}</p></div><FeatureSwitch label={label} checked={enabled} disabled={busy} onChange={(next) => void change(next)} /></div>;
}

function FeatureSettings({ page, state, onRefresh, onNotice }: { page: "transcription" | "sms"; state: State; onRefresh: () => Promise<unknown>; onNotice: (message: string) => void }) {
  const on = featuresOf(state);
  if (page === "sms") return <section className="settings-panel"><span className="panel-kicker">Calling</span><h2>Text messages</h2><p>Control whether automations can send texts from your Twilio number. Incoming texts and manual messages are managed separately.</p><FeaturePreference label="Text messages in automations" description="When off, text steps in automations are skipped." setting="sms" enabled={on.sms} onRefresh={onRefresh} onNotice={onNotice} /><p>US texting may require 10DLC registration in Twilio. Configure incoming texts under Incoming calls and texts.</p></section>;
  return <section className="settings-panel"><span className="panel-kicker">Calling</span><h2>Live transcription</h2><p>Twilio transcribes both sides of calls made in this app. Transcription is billed per minute by Twilio and can be stopped during a call.</p>
    <FeaturePreference label="Live transcription" description="Enable transcription for calls, including transcript-based automations." setting="transcription" enabled={on.transcription} onRefresh={onRefresh} onNotice={onNotice} />
    {on.transcription && <><FeaturePreference label="Show live captions" description="Show the transcript during calls." setting="captions" enabled={on.captions} onRefresh={onRefresh} onNotice={onNotice} /><FeaturePreference label="Save transcripts in call history" description="When off, transcripts are used for automations and then deleted." setting="saveTranscripts" enabled={on.saveTranscripts} onRefresh={onRefresh} onNotice={onNotice} /></>}
    <p>Individual campaigns can opt out in their General settings.</p>
  </section>;
}

function CostsSettings({ state }: { state: State }) {
  const on = featuresOf(state);
  const [hours, setHours] = useState(3);
  const [days, setDays] = useState(22);
  const [included, setIncluded] = useState({ calling: true, transcription: on.transcription, ai: on.ai, email: true, sms: on.sms, voicemail: true, booking: true, automations: true });
  const [texts, setTexts] = useState(0);
  const [smsFees, setSmsFees] = useState(0);
  const [aiCost, setAiCost] = useState(0);
  const [emailCost, setEmailCost] = useState(0);
  const [bookingCost, setBookingCost] = useState(0);
  const browser = usesAppPhone(state.connection);
  const perMinute = prices.twilioCall.amount + (browser ? prices.twilioBrowser.amount : 0);
  // This month so far, from the app's own call log.
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const thisMonth = state.calls.filter((call) => call.seconds && new Date(call.at).getTime() >= monthStart);
  const talkMinutes = thisMonth.reduce((sum, call) => sum + billedMinutes(call.seconds), 0);
  const heardMinutes = thisMonth.filter((call) => call.transcribing).reduce((sum, call) => sum + billedMinutes(call.seconds), 0);
  const soFar = (state.connection ? prices.twilioNumber.amount : 0) + talkMinutes * perMinute + heardMinutes * prices.twilioTranscription.amount;
  // The calculator is independent of the saved feature settings.
  const planMinutes = hours * 60 * days;
  const plan = { calling: included.calling ? planMinutes * perMinute : 0, transcription: included.transcription ? planMinutes * prices.twilioTranscription.amount : 0, number: included.calling ? prices.twilioNumber.amount : 0, sms: included.sms ? texts * prices.twilioSms.amount + smsFees : 0, ai: included.ai ? aiCost : 0, email: included.email ? emailCost : 0, booking: included.booking ? bookingCost : 0 };
  const oldest = Object.values(prices).map((item) => item.checked).sort()[0];
  const stale = Date.now() - new Date(oldest).getTime() > 90 * 86_400_000;
  const rows: { key: keyof typeof included; name: string; what: string; price: ReactNode }[] = [
    {
      key: "calling",
      name: "Calling",
      what: "Twilio phone number and call minutes. Your own Twilio account bills you directly.",
      price: <><PriceTag text={`${money(prices.twilioNumber.amount)} a month for the number`} /><PriceTag text={`${money(perMinute)} a minute${browser ? " (call + in-app audio)" : ""}`} /></>,
    },
    {
      key: "transcription",
      name: "Live transcription",
      what: "Twilio writes down both sides while you talk. No audio is recorded. Needed for Call transcribed automations. Works on calls made in this app.",
      price: <PriceTag text={`${money(prices.twilioTranscription.amount)} a minute, only on transcribed calls`} />,
    },
    {
      key: "ai",
      name: "AI (Groq or OpenRouter)",
      what: "Powers every AI feature in Open Dialer, like cleaning script variables and Ask AI in automations, plus new ones as they arrive. Uses your own key.",
      price: <PriceTag text="Free to start" free />,
    },
    {
      key: "email",
      name: "Email",
      what: "Send lead emails through Gmail or Resend. Resend also sends team invites and password resets.",
      price: <PriceTag text="Free to start" free />,
    },
    {
      key: "sms",
      name: "Text messages (SMS)",
      what: "Send texts from your Twilio number. US texting may need 10DLC registration in Twilio.",
      price: <><PriceTag text={`about ${money(prices.twilioSms.amount)} a text`} /><PriceTag text={prices.twilioSms.setup} /></>,
    },
    { key: "voicemail", name: "Voicemail drop", what: "Plays one of your recordings to the lead's voicemail and hangs up. Only the call minutes you're already on.", price: <PriceTag text="No additional app cost" free /> },
    { key: "booking", name: "Booking link", what: "Opens your own Calendly or Cal.com page during a call. Your booking provider may charge separately.", price: <PriceTag text="No additional app cost" free /> },
    { key: "automations", name: "Automations", what: "Run inside this app. Steps that use AI, email, texts or transcription cost what those do.", price: <PriceTag text="No additional app cost" free /> },
  ];
  return (
    <section className="settings-panel costs">
      <h2>Features & costs</h2>
      <p>Explore what's included and estimate your costs. Providers bill you directly; these are estimates based on their list prices.</p>
      <div className="costs-summary">
        <article>
          <small>This month so far</small>
          <b>about {money(soFar)}</b>
          <span>{talkMinutes} call minute{talkMinutes === 1 ? "" : "s"}{heardMinutes ? `, ${heardMinutes} transcribed` : ""}{state.connection ? ", plus the number" : ""}. An estimate from this app's call log; your Twilio console has the real bill.</span>
        </article>
        <article>
          <small>A month like this</small>
          <b>about {money(Object.values(plan).reduce((sum, amount) => sum + amount, 0))}</b>
          <span className="costs-plan">
            <label><input type="number" min={0} max={12} step={0.5} value={hours} onChange={(event) => setHours(Math.max(0, Number(event.target.value) || 0))} /> hours of talk a day</label>
            <label><input type="number" min={0} max={31} value={days} onChange={(event) => setDays(Math.max(0, Number(event.target.value) || 0))} /> days</label>
          </span>
          <span>Based on the features selected below. {included.transcription ? "All talk time is assumed to be transcribed. " : ""}Provider fees and usage not entered below are excluded.</span>
        </article>
      </div>
      <h3 className="costs__features-heading">Features and pricing</h3>
      <p className="costs__calculator-note">Choose what to include in this estimate. These switches do not change your settings.</p>
      <div className="feature-rows">
        {rows.map((row) => (
          <article className="feature-row" key={row.name}>
            <div className="feature-row__text"><b>{row.name}</b><span>{row.what}</span>
              {included[row.key] && row.key === "sms" && <div className="costs-inputs"><label>Texts per month<input type="number" min={0} step={1} value={texts} onChange={(event) => setTexts(Math.max(0, Number(event.target.value) || 0))} /></label><label>Monthly registration fees ($)<input type="number" min={0} step="0.01" value={smsFees} onChange={(event) => setSmsFees(Math.max(0, Number(event.target.value) || 0))} /></label><small>Enter your monthly 10DLC fees if applicable. One-time registration fees are excluded.</small></div>}
              {included[row.key] && row.key === "ai" && <div className="costs-inputs"><label>Estimated AI provider cost per month ($)<input type="number" min={0} step="0.01" value={aiCost} onChange={(event) => setAiCost(Math.max(0, Number(event.target.value) || 0))} /></label><small>Enter your provider's estimate; rates vary by model and usage.</small></div>}
              {included[row.key] && row.key === "email" && <div className="costs-inputs"><label>Estimated email provider cost per month ($)<input type="number" min={0} step="0.01" value={emailCost} onChange={(event) => setEmailCost(Math.max(0, Number(event.target.value) || 0))} /></label><small>Enter your provider's estimate if your plan has a cost.</small></div>}
              {included[row.key] && row.key === "booking" && <div className="costs-inputs"><label>Booking provider cost per month ($)<input type="number" min={0} step="0.01" value={bookingCost} onChange={(event) => setBookingCost(Math.max(0, Number(event.target.value) || 0))} /></label></div>}
            </div>
            <div className="feature-row__aside"><FeatureSwitch label={`Include ${row.name} in estimate`} checked={included[row.key]} onChange={(next) => setIncluded((current) => ({ ...current, [row.key]: next }))} /><div className="feature-row__prices">{row.price}</div></div>
          </article>
        ))}
      </div>
      <p className={`costs-checked${stale ? " is-stale" : ""}`}>{stale ? <CircleAlert size={14} aria-hidden="true" /> : null} Prices last checked {new Date(oldest).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}{stale ? ". That's over 3 months ago: re-check them with PRICES.md in the project folder." : "."}</p>
    </section>
  );
}

// ---- Settings → Email ----
function EmailSettings({ email, gmail, gmailConfigured, onRefresh, onNotice }: { email: State["email"]; gmail: State["gmail"]; gmailConfigured: boolean; onRefresh: () => Promise<unknown>; onNotice: (message: string) => void }) {
  const [key, setKey] = useState("");
  const [tab, setTab] = useState<"gmail" | "resend" | "outlook">(!gmail && (email?.saved || email?.envFallback) ? "resend" : "gmail");
  const [from, setFrom] = useState(email?.from || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (task: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await task();
      await onRefresh();
      onNotice(done);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="settings-panel">
      <span className="panel-kicker">Integrations</span>
      <h2>Email</h2>
      {error && <p className="form-error" role="alert">{error}</p>}
      {/* One tab per provider, so each setup reads on its own instead of one long page. */}
      <div className="call-list__views email-tabs" role="tablist" aria-label="Email provider">
        {([["gmail", "Gmail", gmail ? "Connected" : ""], ["resend", "Resend", email?.saved || email?.envFallback ? "Saved" : ""], ["outlook", "Outlook", "Soon"]] as const).map(([id, label, badge]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "is-active" : ""} onClick={() => setTab(id)}>{label}{badge && <em className={`email-tabs__badge${badge === "Soon" ? " is-soon" : ""}`}>{badge}</em>}</button>
        ))}
      </div>
      {tab === "gmail" && <div className="email-tab" role="tabpanel">
        <p>Connect Gmail to send lead emails from the account or an available send-as address. Everyone in this workspace can use the connected sender. Google will ask for permission to send and read email so replies to Open Dialer threads can appear in Unibox.</p>
      {gmail ? <div className="settings-form"><p>Connected: {gmail.address}</p><label>Default sending address<select value={gmail.from} disabled={busy} onChange={(event) => void run(() => api("/api/gmail/sender", { method: "POST", body: JSON.stringify({ from: event.target.value }) }), "Gmail sender updated.")}>{gmail.aliases.map((alias) => <option key={alias.email} value={alias.email}>{alias.email}</option>)}</select></label><div className="settings-form-actions"><button type="button" className="quiet-button" disabled={busy} onClick={() => void run(() => api("/api/gmail/connection", { method: "DELETE" }), "Gmail disconnected.")}>Disconnect Gmail</button><button type="button" className="quiet-button" disabled={busy} onClick={() => void run(async () => { const result = await api<{ url: string }>("/api/gmail/start", { method: "POST" }); window.location.assign(result.url); }, "")}>Refresh addresses</button></div></div> : <div><button type="button" className="quiet-button" disabled={busy || !gmailConfigured} onClick={() => void run(async () => { const result = await api<{ url: string }>("/api/gmail/start", { method: "POST" }); window.location.assign(result.url); }, "")}>Connect Gmail</button><GmailSetupGuide configured={gmailConfigured} /></div>}
      </div>}
      {tab === "resend" && <div className="email-tab" role="tabpanel">
        <p>Invites and password resets go out through your own Resend account, from your own domain. Lead emails use it too when Gmail isn't connected. <PriceTag text="Free to start" free /> {prices.resend.free}.</p>
        {/* Resend has one sender at a time: the server's .env one, unless this workspace saves its own here. */}
        {email?.envFallback && <p className="email-tab__status">{email.saved ? <><b>Using this workspace's own Resend key.</b> It replaces the sender in the server's .env file. Remove it to go back to that one.</> : <><b>Already set up from the server's .env file.</b> Emails go out from the sender there. Save a key below only if this workspace should send from its own domain instead; it replaces the .env sender, it doesn't add a second one.</>}</p>}
        <ResendSetupGuide saved={Boolean(email?.saved || email?.envFallback)} />
      <form className="settings-form" onSubmit={(event) => { event.preventDefault(); void run(() => api("/api/email/settings", { method: "PUT", body: JSON.stringify({ key, from }) }).then(() => setKey("")), "Email sender saved."); }}>
        <label>Resend API key<input type="password" value={key} onChange={(event) => setKey(event.target.value)} placeholder={email?.hint ? `Saved: ${email.hint}. Paste a new one to replace it` : "re_…"} autoComplete="off" spellCheck={false} /></label>
        <label>Send from<input value={from} onChange={(event) => setFrom(event.target.value)} placeholder="Bayu <bayu@yourdomain.com>" autoComplete="off" spellCheck={false} required /><small>An address on the domain you verified in Resend.</small></label>
        <div className="settings-form-actions">
          <button className="primary-button" type="submit" disabled={busy}>Save</button>
          {(email?.saved || email?.envFallback) && <button type="button" className="quiet-button" disabled={busy} onClick={() => void run(async () => { const result = await api<{ sentTo: string }>("/api/email/test", { method: "POST" }); onNotice(`Test email sent to ${result.sentTo}.`); }, "Test email sent.")}>Send me a test email</button>}
          {email?.saved && <button type="button" className="quiet-button" disabled={busy} onClick={() => void run(() => api("/api/email/settings", { method: "DELETE" }), "Email key removed.")}>Remove key</button>}
        </div>
      </form>
      </div>}
      {tab === "outlook" && <div className="email-tab" role="tabpanel">
        <p>Send lead emails from an Outlook or Microsoft 365 mailbox, with replies in Unibox, the same way Gmail works today.</p>
        <button type="button" className="quiet-button" disabled title="Outlook isn't available yet">Connect Outlook</button>
        <p className="email-tab__soon">Coming soon. Until then, use Gmail or Resend.</p>
      </div>}
    </section>
  );
}

function CallWidgetDock({ active, count, children }: { active: boolean; count: number; children: ReactNode }) {
  const [barSpace, setBarSpace] = useState(120);
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => { if (active && dock.current) dock.current.scrollLeft = dock.current.scrollWidth; }, [active, count]);
  useEffect(() => {
    if (!active) return;
    const bar = document.querySelector<HTMLElement>(".in-call-bar");
    if (!bar) return;
    const measure = () => setBarSpace(Math.max(16, Math.ceil(window.innerHeight - bar.getBoundingClientRect().top + 12)));
    const observer = new ResizeObserver(measure);
    observer.observe(bar); window.addEventListener("resize", measure); measure();
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, [active]);
  return <div ref={dock} className={active && count ? "call-workspace" : undefined} aria-label={active && count ? "Call widgets" : undefined} style={active && count ? { "--call-workspace-bottom": `${barSpace}px`, "--call-widget-count": count, "--call-widget-width": `${count * 400 + (count - 1) * 16}px` } as CSSProperties : undefined}>{children}</div>;
}

function CallWorkspace({ lead, callId, campaign, settings, automations, transcription, captions, onEditScript, onOpenPdf, scriptOpen, transcriptOpen, widgetOrder }: { scriptOpen: boolean; transcriptOpen: boolean; widgetOrder: string[]; lead: Lead; callId?: string; campaign: string; settings: Record<string, CampaignSettings>; automations: Automation[]; transcription: boolean; captions: boolean; onEditScript: (campaign: string, tab?: CampaignTab) => void; onOpenPdf: (campaign: string) => void }) {
  const config = settings[campaign];
  const lines = automationSteps("lead", lead, automations, settings).flatMap(({ campaign, step }) => step.type === "say" && step.text.trim() ? [{ campaign, text: step.text }] : []);
  const reason = !transcription ? "Live transcription is off in Settings → Live transcription." : !captions ? "Live captions are off in Settings → Live transcription." : config?.transcribe === false ? "Transcription is off for this campaign." : "";
  return <>
    {scriptOpen && <section className="call-widget call-script-widget" style={{ order: widgetOrder.indexOf("script") }} aria-label="Script widget">
      <header className="call-widget__header"><div><h2>Script</h2><p>{campaign || "Current call"}</p></div>{campaign && <button type="button" className="quiet-button" onClick={() => onEditScript(campaign, "script")}>Edit script</button>}</header>
      <div className="call-script-widget__body">
        {lines.map((line, index) => <blockquote className="script-say" key={index}><ScriptInline text={line.text} lead={lead} variables={scriptMappings(settings[line.campaign])} /></blockquote>)}
        {config?.script ? <ScriptView text={config.script} lead={lead} variables={scriptMappings(config)} /> : <p className="call-widget__empty">No script for this campaign yet.</p>}
        {config?.pdf && <button type="button" className="quiet-button" onClick={() => onOpenPdf(campaign)}>Open {config.pdf.name}</button>}
      </div>
    </section>}
    {transcriptOpen && <LiveCaptions key={callId || "preparing"} callId={callId} disabledReason={reason} order={widgetOrder.indexOf("transcript")} />}
  </>;
}

// Live captions while a transcribed call runs: both sides, newest at the bottom, and a way to stop it.
function LiveCaptions({ callId, disabledReason, order }: { callId?: string; disabledReason: string; order: number }) {
  const [data, setData] = useState<{ on: boolean; stopped: boolean; lines: { who: string; text: string }[]; partial: Record<string, string> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [following, setFollowing] = useState(true);
  const linesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!callId || disabledReason) return;
    let alive = true;
    let loaded = false;
    const tick = async () => {
      try {
        const next = await api<NonNullable<typeof data>>(`/api/calls/${callId}/transcript`);
        if (alive) { loaded = true; setOffline(false); setData(next); }
      } catch { if (alive && loaded) setOffline(true); /* the call may not be saved yet */ }
    };
    void tick();
    const timer = window.setInterval(tick, 1500);
    return () => { alive = false; window.clearInterval(timer); };
  }, [callId, disabledReason]);
  useEffect(() => { const lines = linesRef.current; if (lines && following) lines.scrollTop = lines.scrollHeight; }, [data?.lines.length, data?.partial.you, data?.partial.lead, following]);
  const partial = Object.entries(data?.partial || {}).filter(([, text]) => text);
  return (
    <aside className="call-widget live-captions" style={{ order }} aria-label="Live transcript widget">
      <header className="call-widget__header">
        <div><h2>Live transcript</h2><p>{disabledReason ? "Not active" : offline ? "Connection interrupted · retrying" : data?.stopped ? "Transcription stopped" : "Following the conversation"}</p></div>
      </header>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="live-captions__lines" ref={linesRef} role="log" aria-label="Conversation transcript" aria-live="off" tabIndex={0} onScroll={(event) => { const el = event.currentTarget; setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 48); }}>
          {disabledReason ? <p className="live-captions__empty">{disabledReason}</p> : !data ? <p className="live-captions__empty">Preparing transcript…</p> : !data.on ? <p className="live-captions__empty">Transcription is not active for this call.</p> : !data.lines.length && !partial.length && <p className="live-captions__empty">{data.stopped ? "Transcription stopped." : "Listening for the conversation…"}{!data.stopped && <small>What you and the lead say will appear here.</small>}</p>}
          {data?.lines.map((line, index) => <div key={index} className={`live-captions__message ${line.who === "you" ? "is-you" : "is-lead"}`}><b>{line.who === "you" ? "You" : "Lead"}</b><p>{line.text}</p></div>)}
          {partial.map(([who, text]) => <div key={who} className={`live-captions__message ${who === "you" ? "is-you" : "is-lead"} is-partial`}><b>{who === "you" ? "You" : "Lead"} · Listening</b><p>{text}</p></div>)}
        </div>
        <footer>{!following && <button type="button" className="text-link" onClick={() => setFollowing(true)}>Jump to latest</button>}{data?.on && !data.stopped && <button type="button" className="text-link" onClick={() => void api("/api/calls/transcript/stop", { method: "POST", body: JSON.stringify({ callId }) }).catch((cause) => setError(cause instanceof Error ? cause.message : "Couldn't stop it."))}>Stop transcribing</button>}</footer>
    </aside>
  );
}

function AiSettings({ ai, enabled, onRefresh, onNotice }: { ai: State["ai"]; enabled: boolean; onRefresh: () => Promise<unknown>; onNotice: (message: string) => void }) {
  const [provider, setProvider] = useState(ai?.provider || "groq");
  const [model, setModel] = useState(ai?.model || aiModels[ai?.provider || "groq"]);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/ai/settings", { method: "PUT", body: JSON.stringify({ provider, model, key }) });
      setKey("");
      await onRefresh();
      onNotice("AI key checked and saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save the key.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    await api("/api/ai/settings", { method: "DELETE" }).catch(() => {});
    await onRefresh();
    onNotice("AI key removed.");
  };
  return (
    <section className="settings-panel">
      <h2>AI</h2>
      <p>Powers every AI feature in Open Dialer: cleaning script variables, Ask AI in automations, and the ones still to come. Each feature sends only what it needs, like a variable's text or a call's transcript, never phone numbers.</p>
      <FeaturePreference label="AI features" description="Allow AI features to use your configured provider." setting="ai" enabled={enabled} onRefresh={onRefresh} onNotice={onNotice} />
      <form className="settings-form" onSubmit={save}>
        {error && <p className="form-error" role="alert">{error}</p>}
        <label>
          Provider
          <select value={provider} onChange={(event) => { setProvider(event.target.value); setModel(aiModels[event.target.value]); }}>
            <option value="groq">Groq (fast, free plan)</option>
            <option value="openrouter">OpenRouter</option>
          </select>
        </label>
        <label>
          API key
          <input type="password" value={key} onChange={(event) => setKey(event.target.value)} placeholder={ai?.hint && ai.provider === provider ? `Saved: ${ai.hint}. Paste a new one to replace it` : provider === "groq" ? "gsk_…" : "sk-or-…"} autoComplete="off" spellCheck={false} />
          <small>{provider === "groq" ? <>Create a free one in Groq's console. <a className="settings-link" href="https://console.groq.com/keys" target="_blank" rel="noreferrer">Get a Groq key <ExternalLink size={12} aria-hidden="true" /></a></> : <>Create one in your OpenRouter account. <a className="settings-link" href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">Get an OpenRouter key <ExternalLink size={12} aria-hidden="true" /></a></>}</small>
        </label>
        <label>
          Model
          <input value={model} onChange={(event) => setModel(event.target.value)} autoComplete="off" spellCheck={false} />
        </label>
        <div className="settings-form-actions">
          <button className="primary-button" type="submit" disabled={busy}>{busy ? "Checking…" : "Check and save"}</button>
          {ai?.hint && <button type="button" className="quiet-button" onClick={() => void remove()}>Remove key</button>}
        </div>
        {!ai?.hint && ai?.ready && <small>Using the key from the server's .env file. A key saved here replaces it for this company.</small>}
      </form>
    </section>
  );
}

// Shows Twilio's own explanation for a failed call (read from its alerts log).
function TwilioWhy({ callId }: { callId: string }) {
  const [state, setState] = useState<{ busy: boolean; alerts?: { code: string; message: string; moreInfo: string }[]; error?: string }>({ busy: false });
  useEffect(() => setState({ busy: false }), [callId]);
  const ask = async () => {
    setState({ busy: true });
    try {
      const result = await api<{ alerts: { code: string; message: string; moreInfo: string }[] }>(`/api/calls/${callId}/why`);
      setState({ busy: false, alerts: result.alerts });
    } catch (cause) {
      setState({ busy: false, error: cause instanceof Error ? cause.message : "Could not ask Twilio." });
    }
  };
  return (
    <div className="twilio-why">
      <button type="button" onClick={() => void ask()} disabled={state.busy}>{state.busy ? "Asking Twilio…" : state.alerts ? "Ask again" : "Ask Twilio why"}</button>
      {state.error && <p>{state.error}</p>}
      {state.alerts && (state.alerts.length
        ? state.alerts.map((alert, index) => <p key={index}><b>Twilio {alert.code}:</b> {alert.message}{alert.moreInfo && <> (<a href={alert.moreInfo} target="_blank" rel="noreferrer">details</a>)</>}</p>)
        : <p>Twilio has no alert for this call yet. Alerts can take a minute to appear; try again shortly.</p>)}
    </div>
  );
}

type AccountCheckResult = {
  account: { type?: string; status?: string; name?: string; error?: string };
  verifiedNumbers: { numbers?: string[]; error?: string };
  countries: Record<"US", { allowed?: boolean; error?: string }>;
};

// Read-only check of the connected Twilio account, for people who have its credentials but no Console access.
function AccountCheck() {
  const [result, setResult] = useState<AccountCheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await api<AccountCheckResult>("/api/twilio/account-check"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not check the account.");
    } finally {
      setBusy(false);
    }
  };
  const trial = result?.account.type === "Trial";
  const country = (code: "US", name: string) => {
    const item = result?.countries[code];
    return <li key={code}><b>Calls to {name}</b><span>{item?.error ? `Couldn't read (${item.error})` : item?.allowed ? "Allowed" : "Not allowed. Ask the account owner to enable it under Voice → Settings → Geographic permissions"}</span></li>;
  };
  return (
    <section className="account-check" aria-label="Calling account check">
      <div className="account-check__head">
        <b>Calling account check</b>
        <button type="button" className="quiet-button" onClick={() => void run()} disabled={busy}>{busy ? "Checking…" : result ? "Check again" : "Check account"}</button>
      </div>
      <p>Looks up whether this Twilio account can call US numbers. Read-only: nothing in the account is changed.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {result && (
        <ul>
          <li>
            <b>Account type</b>
            <span>{result.account.error ? `Couldn't read (${result.account.error})` : `${result.account.type}${result.account.status && result.account.status !== "active" ? ` (${result.account.status})` : ""}${trial ? ". Trial accounts can only call the verified numbers below." : ". Can call any number its permissions allow."}`}</span>
          </li>
          <li>
            <b>Verified caller IDs</b>
            <span>{result.verifiedNumbers.error ? `Couldn't read (${result.verifiedNumbers.error})` : trial
              ? (result.verifiedNumbers.numbers?.length ? `${result.verifiedNumbers.numbers.join(", ")}. On a trial account these are the only numbers you can call.` : "None. On a trial account no number can be called until the owner verifies one.")
              : `${result.verifiedNumbers.numbers?.length ? `${result.verifiedNumbers.numbers.join(", ")}. ` : ""}Not needed on a full account: these are other numbers the company may show as caller ID, not a limit on who you can call.`}</span>
          </li>
          {country("US", "the US")}
        </ul>
      )}
    </section>
  );
}

function SettingsPanel({
  page,
  fullState,
  onOpenVoicemails,
  me,
  workspace,
  team,
  emailReady,
  onSignOut,
  connection,
  onNotice,
  bookingUrl,
  ai,
  campaignSettings,
  leads,
  savedFields,
  onRefresh,
}: {
  fullState: State;
  onOpenVoicemails: () => void;
  savedFields?: string[];
  ai: State["ai"];
  campaignSettings: Record<string, CampaignSettings>;
  leads: Lead[];
  page: Exclude<SettingsPage, "numbers">;
  me: Member;
  workspace: { id: string; name: string };
  team: Member[];
  emailReady: boolean;
  onSignOut: () => void;
  connection: Connection | null;
  onNotice: (message: string) => void;
  bookingUrl: string;
  onRefresh: () => Promise<unknown>;
}) {
  const [booking, setBooking] = useState(bookingUrl);

  const [fieldName, setFieldName] = useState("");
  const fields = savedFields || [];
  const saveFields = async (next: string[]) => {
    try {
      await api("/api/settings/fields", { method: "PUT", body: JSON.stringify({ fields: next }) });
      await onRefresh();
    } catch (error) {
      onNotice(errorNotice(error, "Couldn't save the custom fields."));
    }
  };
  // Fields made before they were saved for the company lived only in this browser: move them over once.
  useEffect(() => {
    try {
      const local: string[] = JSON.parse(localStorage.getItem("open-dialer-lead-fields") || "[]");
      if (local.length && !fields.length && me.role === "owner") void saveFields(local).then(() => localStorage.removeItem("open-dialer-lead-fields"));
    } catch {}
  }, []);

  if (page === "booking") {
    const save = async (event: FormEvent) => {
      event.preventDefault();
      try {
        await api("/api/settings", { method: "PATCH", body: JSON.stringify({ bookingUrl: booking }) });
        await onRefresh();
        onNotice(booking.trim() ? "Booking link saved. Book a call opens it during a call." : "Booking link removed.");
      } catch (error) {
        onNotice(errorNotice(error, "Couldn't save the booking link."));
      }
    };
    return (
      <section className="settings-panel">
        <h2>Booking link</h2>
        <p>Paste your Calendly or Cal.com scheduling link. During a call, Book a call opens it so you can pick a time with the lead.</p>
        <p className="settings-help">Copy the link of the event you book calls with: <a className="settings-link" href="https://calendly.com/event_types/user/me" target="_blank" rel="noreferrer">Calendly event types <ExternalLink size={12} aria-hidden="true" /></a> <a className="settings-link" href="https://app.cal.com/event-types" target="_blank" rel="noreferrer">Cal.com event types <ExternalLink size={12} aria-hidden="true" /></a></p>
        <form className="settings-form" onSubmit={save}>
          <label>
            Calendly or Cal.com link
            <input value={booking} onChange={(event) => setBooking(event.target.value)} placeholder="https://calendly.com/your-name/30min" inputMode="url" autoComplete="off" spellCheck={false} />
          </label>
          <div className="settings-form-actions">
            <button className="primary-button" type="submit">Save booking link</button>
            {bookingUrl && <button type="button" className="quiet-button" onClick={() => openBooking(bookingUrl, "").catch((error) => onNotice(errorNotice(error, "Couldn't open the booking page.")))}>Preview</button>}
          </div>
        </form>
      </section>
    );
  }
  if (page === "ai") return <AiSettings ai={ai} enabled={featuresOf(fullState).ai} onRefresh={onRefresh} onNotice={onNotice} />;
  if (page === "transcription" || page === "sms") return <FeatureSettings page={page} state={fullState} onRefresh={onRefresh} onNotice={onNotice} />;
  if (page === "voicemail") return <section className="settings-panel"><span className="panel-kicker">Calling</span><h2>Voicemail drops</h2><p>Record and manage voicemail messages, then choose which recording to use for each campaign.</p><button type="button" className="quiet-button" onClick={onOpenVoicemails}>Manage voicemails</button></section>;
  if (page === "costs") return <CostsSettings state={fullState} />;
  if (page === "email") return <EmailSettings email={fullState.email} gmail={fullState.gmail} gmailConfigured={Boolean(fullState.gmailConfigured)} onRefresh={onRefresh} onNotice={onNotice} />;
  if (page === "team") return <TeamSettings me={me} workspace={workspace} team={team} emailReady={emailReady} onRefresh={onRefresh} onNotice={onNotice} />;
  if (page === "companies") return <CompaniesSettings me={me} workspace={workspace} emailReady={emailReady} onNotice={onNotice} />;
  if (page === "server") return <ServerSettings onNotice={onNotice} />;
  if (page === "admins") return <AdminsSettings me={me} onRefresh={onRefresh} onNotice={onNotice} />;
  if (page === "fields") {
    return (
      <section className="settings-panel">
        <h2>Custom fields</h2>
        <p>Extra details your team fills in on every lead, like Territory. They show on each lead's form for everyone in this company, and you can use them as script variables.</p>
        <form className="inline-form" onSubmit={(event) => { event.preventDefault(); const value = fieldName.trim(); if (!value || fields.includes(value)) return; setFieldName(""); void saveFields([...fields, value]); }}>
          <input value={fieldName} onChange={(event) => setFieldName(event.target.value)} placeholder="e.g. Territory" maxLength={60} />
          <button className="primary-button" type="submit">Add field</button>
        </form>
        <div className="field-pills">{fields.length ? fields.map((field) => <button key={field} type="button" aria-label={`Remove ${field}`} onClick={() => void saveFields(fields.filter((item) => item !== field))}>{field} <X size={13} /></button>) : <span>No custom fields yet.</span>}</div>
        <ScriptVariablesList settings={campaignSettings} leads={leads} />
      </section>
    );
  }
  if (page === "about") {
    return (
      <section className="settings-panel about">
        <span className="panel-kicker">Account</span>
        <h2>About {about.name}</h2>
        <p className="about__credit">Powered by {about.name} · by {about.author}</p>
        <dl className="about__facts">
          <div><dt>Version</dt><dd>{__APP_VERSION__}</dd></div>
          <div><dt>License</dt><dd>{about.license}. Free to use, change and host; keep the credit visible and share the source of any changed version you let others use.</dd></div>
          <div><dt>Source code</dt><dd><a className="settings-link" href={about.sourceUrl} target="_blank" rel="noreferrer">{about.sourceUrl.replace(/^https:\/\//, "")} <ExternalLink size={12} aria-hidden="true" /></a></dd></div>
          <div><dt>White-label or commercial use</dt><dd>Want it under your own brand, without the credit, or closed source? That needs a commercial license from {about.author}. See COMMERCIAL.md in the source.</dd></div>
        </dl>
        <h3>Contributors</h3>
        <ul className="about__people">{about.contributors.map((person) => <li key={person.name}><b>{person.name}</b><small>{person.role}</small></li>)}</ul>
      </section>
    );
  }
  if (page === "profile") return <ProfileSettings me={me} onRefresh={onRefresh} onNotice={onNotice} onSignOut={onSignOut} />;
  return <section className="settings-panel"><span className="panel-kicker">Account</span><h2>Privacy</h2><p>Telephony credentials are encrypted server-side. This browser stores only non-sensitive workspace preferences such as your profile and custom field names.</p><div className="settings-callout"><ShieldCheck size={20} /><span>Never enter Twilio credentials into a third-party integration field.</span></div></section>;
}

// Shows a sign-in link the server couldn't email, with a copy button.
function LinkCallout({ who, link, onClose }: { who: string; link: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="settings-callout team-issued" role="status">
      <KeyRound size={20} aria-hidden="true" />
      <span>Send {who} this sign-in link yourself. It works once.<code>{link}</code></span>
      <button type="button" className="quiet-button" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? "Copied" : "Copy link"}</button>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Hide link"><X size={16} /></button>
    </div>
  );
}
const linkNotice = (result: LinkResult, who: string, email: string, what: string) => (result.emailed ? `${what} emailed to ${email}.` : result.emailError ? `${result.emailError} Copy the link below and send it to ${who} yourself.` : `${what} ready for ${who}. Copy the link below.`);

// Owner only: the company name and who can sign in. People are invited by email and set their own password.
function TeamSettings({ me, workspace, team, emailReady, onRefresh, onNotice }: { me: Member; workspace: { id: string; name: string }; team: Member[]; emailReady: boolean; onRefresh: () => Promise<unknown>; onNotice: (message: string) => void }) {
  const [company, setCompany] = useState(workspace.name);
  const [issued, setIssued] = useState<{ who: string; link: string } | null>(null);
  const run = async <T,>(work: () => Promise<T>, done: (result: T) => string) => {
    try {
      const result = await work();
      await onRefresh();
      onNotice(done(result));
    } catch (error) {
      onNotice(errorNotice(error, "That didn't work."));
    }
  };
  const showLink = (who: string, result: LinkResult) => setIssued(result.link ? { who, link: result.link } : null);
  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    await run(async () => {
      const result = await api<{ user: Member } & LinkResult>("/api/team", { method: "POST", body: JSON.stringify(fields) });
      showLink(result.user.name, result);
      form.reset();
      return result;
    }, (result) => linkNotice(result, result.user.name, result.user.email || "", "Invite"));
  };
  const sendLink = (member: Member) => {
    if (!member.pending && !window.confirm(`Send ${member.name} a link to choose a new password? Their current password keeps working until they use it.`)) return;
    void run(async () => {
      const result = await api<{ user: Member } & LinkResult>(`/api/team/${member.id}`, { method: "PATCH", body: JSON.stringify({ sendLink: true }) });
      showLink(member.name, result);
      return result;
    }, (result) => linkNotice(result, member.name, member.email || "", member.pending ? "New invite" : "Reset link"));
  };
  const remove = (member: Member) => {
    if (!window.confirm(`Remove ${member.name}? They can't sign in anymore and their leads go back to unassigned.`)) return;
    void run(() => api(`/api/team/${member.id}`, { method: "DELETE" }), () => `${member.name} removed.`);
  };
  return (
    <section className="settings-panel">
      <h2>Team</h2>
      <form className="inline-form" onSubmit={(event) => { event.preventDefault(); void run(() => api("/api/workspace", { method: "PATCH", body: JSON.stringify({ name: company }) }), () => "Company name saved."); }}>
        <input value={company} onChange={(event) => setCompany(event.target.value)} aria-label="Company name" required />
        <button className="quiet-button" type="submit" disabled={company.trim() === workspace.name}>Save name</button>
      </form>
      <p>Managers see every lead and change settings. Callers only see the leads you assign to them on the Leads page.</p>
      <ul className="team-list">
        {team.map((member) => (
          <li key={member.id}>
            <span className="account-summary__avatar"><img src={faceUrl(member)} alt="" /></span>
            <span><b>{member.name}{member.id === me.id ? " (you)" : ""}</b><small>{member.email}{member.pending ? " · invite not accepted yet" : ""}{member.serverRole ? ` · ${serverRoleLabels[member.serverRole]} of this Open Dialer` : ""}</small></span>
            {member.id === me.id || !canManagePerson(me, member) ? <em>{member.role === "owner" ? "Manager" : "Caller"}</em> : (
              <>
                <select value={member.role} aria-label={`${member.name}'s role`} onChange={(event) => void run(() => api(`/api/team/${member.id}`, { method: "PATCH", body: JSON.stringify({ role: event.target.value }) }), () => `${member.name} is now ${event.target.value === "owner" ? "a manager" : "a caller"}.`)}>
                  <option value="caller">Caller</option>
                  <option value="owner">Manager</option>
                </select>
                <button type="button" className="text-link" onClick={() => sendLink(member)}>{member.pending ? "Resend invite" : "Send reset link"}</button>
                <button type="button" className="text-link danger-link" onClick={() => remove(member)}>Remove</button>
              </>
            )}
          </li>
        ))}
      </ul>
      {issued && <LinkCallout who={issued.who} link={issued.link} onClose={() => setIssued(null)} />}
      <h3>Invite someone</h3>
      {!emailReady && <p className="field-hint">Email isn't set up on this server yet, so you'll get a link to send them yourself.</p>}
      <form className="settings-form team-add" onSubmit={(event) => void add(event)}>
        <label>Name<input name="name" autoComplete="off" required /></label>
        <label>Email<input name="email" type="email" autoComplete="off" required /></label>
        <label>Role<select name="role" defaultValue="caller"><option value="caller">Caller</option><option value="owner">Manager</option></select></label>
        <button className="primary-button" type="submit"><Mail size={16} aria-hidden="true" /> Send invite</button>
      </form>
    </section>
  );
}

// Admin settings. Anyone with a server role: every company on this server, its status, and adding, renaming or deleting one.
type AdminCompany = { id: string; name: string; people: Member[]; twilio: boolean; email: boolean; gmail: boolean; ai: boolean };
function useAdminCompanies(onNotice: (message: string) => void) {
  const [companies, setCompanies] = useState<AdminCompany[] | null>(null);
  const load = () => api<{ companies: AdminCompany[] }>("/api/admin/companies").then((result) => setCompanies(result.companies)).catch((error) => onNotice(errorNotice(error, "Couldn't load the companies.")));
  useEffect(() => { void load(); }, []);
  return [companies, load] as const;
}
// The "…" menu at the end of an admin row. Closes on a pick, a click elsewhere, or Escape.
function RowMenu({ label, icon, children }: { label: string; icon?: ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", escape); };
  }, [open]);
  return (
    <div className="row-menu" ref={box}>
      <button type="button" className="icon-button" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{icon || <MoreHorizontal size={18} aria-hidden="true" />}</button>
      {open && <div className="row-menu__list" role="menu">{children(() => setOpen(false))}</div>}
    </div>
  );
}
function SetupChip({ on, label }: { on: boolean; label: string }) {
  return <span className={`status status--${on ? "good" : "quiet"} setup-chip`} aria-label={`${label} ${on ? "set up" : "not set up"}`}>{on ? <Check size={12} aria-hidden="true" /> : <Minus size={12} aria-hidden="true" />}{label}</span>;
}
function CompaniesSettings({ me, workspace, emailReady, onNotice }: { me: Member; workspace: { id: string; name: string }; emailReady: boolean; onNotice: (message: string) => void }) {
  const [companies, load] = useAdminCompanies(onNotice);
  const [issued, setIssued] = useState<{ who: string; link: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const run = async <T,>(work: () => Promise<T>, done: (result: T) => string) => {
    try {
      const result = await work();
      await load();
      onNotice(done(result));
      return true;
    } catch (error) {
      onNotice(errorNotice(error, "That didn't work."));
      return false;
    }
  };
  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    void run(async () => {
      const result = await api<{ user: Member } & LinkResult>("/api/companies", { method: "POST", body: JSON.stringify(fields) });
      setIssued(result.link ? { who: result.user.name, link: result.link } : null);
      form.reset();
      setAdding(false);
      return result;
    }, (result) => linkNotice(result, result.user.name, result.user.email || "", "Manager invite"));
  };
  const resend = (person: Member) => void run(async () => {
    const result = await api<{ user: Member } & LinkResult>("/api/admin/people/link", { method: "POST", body: JSON.stringify({ id: person.id }) });
    setIssued(result.link ? { who: person.name, link: result.link } : null);
    return result;
  }, (result) => linkNotice(result, person.name, person.email || "", "New invite"));
  const remove = (company: AdminCompany) => {
    const typed = window.prompt(`Delete ${company.name}? This removes its leads, calls, recordings, messages, scripts, automations, voicemails and its ${company.people.length} ${company.people.length === 1 ? "person" : "people"}. It can't be undone. Phone numbers stay in its Twilio account.\n\nType the company's name to delete it:`);
    if (typed === null) return;
    if (typed.trim() !== company.name) return onNotice("The name didn't match, so nothing was deleted.");
    void run(() => api(`/api/admin/companies/${company.id}`, { method: "DELETE", body: JSON.stringify({ name: typed.trim() }) }), () => `${company.name} deleted.`);
  };
  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!renaming) return;
    void run(() => api(`/api/admin/companies/${renaming.id}`, { method: "PATCH", body: JSON.stringify({ name: renaming.name }) }), () => "Company renamed.").then((ok) => { if (ok) setRenaming(null); });
  };
  const query = search.trim().toLowerCase();
  const shown = (companies || []).filter((company) => !query || `${company.name} ${company.people.map((person) => `${person.name} ${person.email}`).join(" ")}`.toLowerCase().includes(query));
  return (
    <section className="settings-panel admin-page">
      <span className="panel-kicker">Admin</span>
      <header className="admin-page__head">
        <div>
          <h2>Companies{companies ? <span className="admin-page__count">{companies.length}</span> : null}</h2>
          <p>Each company has its own workspace. Its people only see their own company's leads, calls and scripts.</p>
        </div>
        {!adding && <button type="button" className="primary-button" onClick={() => setAdding(true)}><Plus size={16} aria-hidden="true" /> Add company</button>}
      </header>
      {adding && (
        <form className="admin-add" onSubmit={add}>
          <h3>Add a company</h3>
          <p className="field-hint">{emailReady ? "The manager gets an email invite to set their password." : `Email isn't set up in ${workspace.name} yet, so you'll get a link to send the manager yourself.`}</p>
          <div className="settings-form team-add">
            <label>Company<input name="company" autoComplete="off" required autoFocus /></label>
            <label>Manager's name<input name="name" autoComplete="off" required /></label>
            <label>Manager's email<input name="email" type="email" autoComplete="off" required /></label>
          </div>
          <div className="admin-add__actions">
            <button className="primary-button" type="submit"><Mail size={16} aria-hidden="true" /> Invite manager</button>
            <button className="quiet-button" type="button" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}
      {issued && <LinkCallout who={issued.who} link={issued.link} onClose={() => setIssued(null)} />}
      {(companies?.length || 0) > 8 && <input className="admin-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search companies or people" aria-label="Search companies" />}
      {!companies ? <p className="field-hint">Loading companies…</p> : (
        <div className="admin-table" role="table" aria-label="Companies">
          <div className="admin-table__row admin-table__head admin-table__row--companies" role="row">
            <span role="columnheader">Company</span><span role="columnheader">People</span><span role="columnheader">Set up</span><span role="columnheader"><span className="sr-only">Actions</span></span>
          </div>
          {shown.map((company) => {
            const managers = company.people.filter((person) => person.role === "owner");
            const waiting = managers.filter((person) => person.pending);
            const hasAdmins = company.people.some((person) => person.serverRole);
            const yours = company.id === (me.home || workspace.id);
            const inside = company.id === workspace.id && !yours;
            return (
              <div key={company.id} className="admin-table__row admin-table__row--companies" role="row">
                <div role="cell" className="admin-table__main">
                  {renaming?.id === company.id ? (
                    <form className="admin-rename" onSubmit={rename}>
                      <input value={renaming.name} onChange={(event) => setRenaming({ id: company.id, name: event.target.value })} aria-label="Company name" required autoFocus onKeyDown={(event) => { if (event.key === "Escape") setRenaming(null); }} />
                      <button className="quiet-button" type="submit" disabled={!renaming.name.trim() || renaming.name.trim() === company.name}>Save</button>
                      <button className="text-link" type="button" onClick={() => setRenaming(null)}>Cancel</button>
                    </form>
                  ) : (
                    <>
                      <b>{company.name}{yours && <span className="status status--quiet">Your company</span>}{inside && <span className="status status--good">Open now</span>}</b>
                      <small>{managers.length ? managers.map((person) => person.name).join(", ") : "No manager"}{waiting.length ? ` · ${waiting.length === managers.length ? "invite not accepted yet" : `${waiting.length} invite${waiting.length === 1 ? "" : "s"} waiting`}` : ""}</small>
                    </>
                  )}
                </div>
                <div role="cell" className="admin-table__num">{company.people.length}</div>
                <div role="cell" className="admin-table__chips"><SetupChip on={company.twilio} label="Twilio" /><SetupChip on={company.email || company.gmail} label="Email" /><SetupChip on={company.ai} label="AI" /></div>
                <div role="cell" className="admin-table__end">
                  {!yours && !inside && <button type="button" className="quiet-button admin-open" aria-label={`Open ${company.name}`} onClick={() => void switchCompany(company.id).catch((error) => onNotice(errorNotice(error, "Couldn't open that company.")))}>Open</button>}
                  <RowMenu label={`Actions for ${company.name}`}>
                    {(close) => (
                      <>
                        <button type="button" role="menuitem" onClick={() => { close(); setRenaming({ id: company.id, name: company.name }); }}><Pencil size={15} aria-hidden="true" /> Rename</button>
                        {waiting.map((person) => <button key={person.id} type="button" role="menuitem" onClick={() => { close(); resend(person); }}><Send size={15} aria-hidden="true" /> Resend invite{waiting.length > 1 ? ` to ${person.name}` : ""}</button>)}
                        {hasAdmins
                          ? <p>{yours ? "Your own company can't be deleted." : "Has admins, so it can't be deleted. Remove their admin role first."}</p>
                          : <button type="button" role="menuitem" className="is-danger" onClick={() => { close(); remove(company); }}><Trash2 size={15} aria-hidden="true" /> Delete company…</button>}
                      </>
                    )}
                  </RowMenu>
                </div>
              </div>
            );
          })}
          {!shown.length && <p className="admin-table__empty">No company matches “{search.trim()}”.</p>}
        </div>
      )}
    </section>
  );
}

// Everyone who runs this server. Sudo admins and the Owner change admins; the Owner can hand the server to someone else.
function AdminsSettings({ me, onRefresh, onNotice }: { me: Member; onRefresh: () => Promise<unknown>; onNotice: (message: string) => void }) {
  const [companies, load] = useAdminCompanies(onNotice);
  const [adding, setAdding] = useState(false);
  const canChange = (me.serverRole ? serverRanks[me.serverRole] : 0) >= 2;
  const run = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      await Promise.all([load(), onRefresh()]);
      onNotice(done);
      return true;
    } catch (error) {
      onNotice(errorNotice(error, "That didn't work."));
      return false;
    }
  };
  const people = (companies || []).flatMap((company) => company.people.map((person) => ({ ...person, company: company.name })));
  const admins = people.filter((person) => person.serverRole).sort((a, b) => serverRanks[b.serverRole!] - serverRanks[a.serverRole!] || a.name.localeCompare(b.name));
  const setRole = (person: { id?: string; email?: string; name?: string }, serverRole: "admin" | "sudo" | null) =>
    run(() => api("/api/admin/people", { method: "PATCH", body: JSON.stringify({ ...(person.id ? { id: person.id } : { email: person.email }), serverRole }) }), serverRole ? `${person.name || person.email} is now ${serverRole === "sudo" ? "a sudo admin" : "an admin"}.` : `${person.name} is no longer an admin.`);
  const transfer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = String(new FormData(event.currentTarget).get("id") || "");
    const next = people.find((person) => person.id === id);
    if (!next || !window.confirm(`Make ${next.name} the Owner of this Open Dialer? You become a sudo admin, and only ${next.name} can hand it back.`)) return;
    void run(() => api("/api/admin/transfer", { method: "POST", body: JSON.stringify({ id }) }), `${next.name} is now the Owner.`);
  };
  return (
    <section className="settings-panel admin-page">
      <span className="panel-kicker">Admin</span>
      <header className="admin-page__head">
        <div>
          <h2>Admins{companies ? <span className="admin-page__count">{admins.length}</span> : null}</h2>
          <p>Admins open every company, add, rename and delete companies, and change server settings. Sudo admins also add and remove admins.</p>
        </div>
        {canChange && !adding && <button type="button" className="primary-button" onClick={() => setAdding(true)}><ShieldCheck size={16} aria-hidden="true" /> Add admin</button>}
      </header>
      {adding && (
        <form className="admin-add" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form); void setRole({ email: String(fields.get("email")) }, fields.get("serverRole") as "admin" | "sudo").then((ok) => { if (ok) { form.reset(); setAdding(false); } }); }}>
          <h3>Add an admin</h3>
          <p className="field-hint">They need an Open Dialer account already, in any company. They keep their place and role there.</p>
          <div className="settings-form team-add">
            <label>Email<input name="email" type="email" autoComplete="off" required autoFocus /></label>
            <label>Role<select name="serverRole" defaultValue="admin"><option value="admin">Admin</option><option value="sudo">Sudo admin</option></select></label>
          </div>
          <div className="admin-add__actions">
            <button className="primary-button" type="submit">Make admin</button>
            <button className="quiet-button" type="button" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}
      {!canChange && <p className="field-hint">Only a sudo admin or the Owner can add or remove admins.</p>}
      {!companies ? <p className="field-hint">Loading admins…</p> : (
        <div className="admin-table" role="table" aria-label="Admins">
          <div className="admin-table__row admin-table__head admin-table__row--admins" role="row">
            <span role="columnheader">Person</span><span role="columnheader">Company</span><span role="columnheader">Role</span><span role="columnheader"><span className="sr-only">Actions</span></span>
          </div>
          {admins.map((person) => {
            const locked = person.id === me.id || !canChange || person.serverRole === "owner";
            return (
              <div key={person.id} className="admin-table__row admin-table__row--admins" role="row">
                <div role="cell" className="admin-table__person">
                  <span className="account-summary__avatar"><img src={faceUrl(person)} alt="" /></span>
                  <span className="admin-table__main"><b>{person.name}{person.id === me.id && <span className="status status--quiet">You</span>}</b><small>{person.email}{person.pending ? " · invite not accepted yet" : ""}</small></span>
                </div>
                <div role="cell" className="admin-table__muted">{person.company}</div>
                <div role="cell">
                  {locked ? <span className={`status status--${person.serverRole === "owner" ? "good" : "quiet"}`}>{serverRoleLabels[person.serverRole!]}</span> : (
                    <select value={person.serverRole} aria-label={`${person.name}'s admin role`} onChange={(event) => void setRole(person, event.target.value as "admin" | "sudo")}>
                      <option value="admin">Admin</option>
                      <option value="sudo">Sudo admin</option>
                    </select>
                  )}
                </div>
                <div role="cell" className="admin-table__end">
                  {!locked && (
                    <RowMenu label={`Actions for ${person.name}`}>
                      {(close) => <button type="button" role="menuitem" className="is-danger" onClick={() => { close(); if (window.confirm(`Take away ${person.name}'s admin role? They stay in ${person.company} as they are.`)) void setRole(person, null); }}><Trash2 size={15} aria-hidden="true" /> Remove admin role</button>}
                    </RowMenu>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {me.serverRole === "owner" && (
        <form className="admin-handover" onSubmit={transfer}>
          <div>
            <h3>Hand over ownership</h3>
            <p>The new Owner must have signed in at least once. You become a sudo admin, and only they can hand it back.</p>
          </div>
          <div className="admin-handover__row">
            <select name="id" defaultValue="" required aria-label="New Owner"><option value="" disabled>Pick a person</option>{people.filter((person) => person.id !== me.id && !person.pending).map((person) => <option key={person.id} value={person.id}>{person.name} · {person.company}</option>)}</select>
            <button className="quiet-button" type="submit">Make Owner</button>
          </div>
        </form>
      )}
    </section>
  );
}

// Settings that belong to the whole server, not one company: the address people reach it at, and the Google app
// every company uses to connect Gmail. Saved here; values in .env are only the fallback.
type ServerInfo = { publicUrl: string; publicUrlEnv: string; gmail: { clientId: string; saved: boolean; secretHint: string; env: boolean }; redirect: string };
function ServerSettings({ onNotice }: { onNotice: (message: string) => void }) {
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [address, setAddress] = useState("");
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const load = () => api<ServerInfo>("/api/admin/server").then((next) => { setInfo(next); setAddress(next.publicUrl); setClientId(next.gmail.clientId); setSecret(""); setReplacing(false); }).catch((error) => onNotice(errorNotice(error, "Couldn't load the server settings.")));
  useEffect(() => { void load(); }, []);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await work(); await load(); onNotice(done); } catch (error) { onNotice(errorNotice(error, "That didn't work.")); } finally { setBusy(false); }
  };
  if (!info) return <section className="settings-panel admin-page"><p className="field-hint">Loading server settings…</p></section>;
  const askSecret = !info.gmail.saved || replacing;
  return (
    <section className="settings-panel admin-page">
      <span className="panel-kicker">Admin</span>
      <header className="admin-page__head">
        <div>
          <h2>Server</h2>
          <p>Settings for this whole Open Dialer, shared by every company. Changes apply right away, no restart.</p>
        </div>
      </header>

      <form className="admin-add server-block" onSubmit={(event) => { event.preventDefault(); void run(() => api("/api/admin/server/url", { method: "PUT", body: JSON.stringify({ publicUrl: address }) }), address.trim() ? "Public address saved. Twilio's incoming addresses update within a minute." : "Public address cleared."); }}>
        <h3>Public address</h3>
        <p className="field-hint">The web address people and Twilio use to reach this server. Sign-in links, incoming calls and Gmail all use it.</p>
        <div className="server-block__row">
          <input type="url" value={address} onChange={(event) => setAddress(event.target.value)} placeholder={info.publicUrlEnv || "https://dialer.example.com"} aria-label="Public address" spellCheck={false} />
          <button className="primary-button" type="submit" disabled={busy || address.trim().replace(/\/+$/, "") === info.publicUrl}>Save</button>
        </div>
        {!info.publicUrl && <p className="field-hint">{info.publicUrlEnv ? <>Using <code>{info.publicUrlEnv}</code> from the server's .env file until you save one here.</> : "Not set. Links use the address in your browser, which only works on this computer."}</p>}
      </form>

      <form className="admin-add server-block" onSubmit={(event) => { event.preventDefault(); void run(() => api("/api/admin/server/gmail", { method: "PUT", body: JSON.stringify({ clientId, secret }) }), "Google app saved. Companies can connect Gmail now."); }}>
        <div className="server-block__title">
          <h3>Gmail app</h3>
          <span className={`status status--${info.gmail.saved || info.gmail.env ? "good" : "quiet"}`}>{info.gmail.saved ? "Saved" : info.gmail.env ? "From .env" : "Not set up"}</span>
        </div>
        <p className="field-hint">One Google app for the whole server. Each company then presses Connect Gmail in Settings → Email to link its own inbox.</p>
        <label className="server-block__field">Redirect address<span className="field-hint">Paste this into Google Cloud under Authorized redirect URIs.</span>
          <span className="server-block__row">
            <input value={info.redirect} readOnly aria-label="Redirect address" />
            <button type="button" className="quiet-button" onClick={() => void navigator.clipboard.writeText(info.redirect).then(() => setCopied(true))}>{copied ? "Copied" : "Copy"}</button>
          </span>
        </label>
        <label className="server-block__field">Client ID<input value={clientId} onChange={(event) => setClientId(event.target.value)} placeholder="1234567890-abc.apps.googleusercontent.com" autoComplete="off" spellCheck={false} required /></label>
        {askSecret ? (
          <label className="server-block__field">Client secret<input type="password" value={secret} onChange={(event) => setSecret(event.target.value)} placeholder="GOCSPX-…" autoComplete="off" required={!info.gmail.saved} /></label>
        ) : (
          <div className="server-block__field"><span>Client secret</span><span className="server-block__saved">Saved, ends in {info.gmail.secretHint}<button type="button" className="text-link" onClick={() => setReplacing(true)}>Replace</button></span></div>
        )}
        <div className="admin-add__actions">
          <button className="primary-button" type="submit" disabled={busy || !clientId.trim() || (askSecret && !secret.trim() && !info.gmail.saved) || (clientId.trim() === info.gmail.clientId && !secret.trim())}>Save Google app</button>
          {info.gmail.saved && <button type="button" className="quiet-button" disabled={busy} onClick={() => { if (window.confirm(`Remove the saved Google app?${info.gmail.env ? " The one in .env takes over." : " Companies can't connect Gmail until a new one is added, and connected inboxes stop working."}`)) void run(() => api("/api/admin/server/gmail", { method: "DELETE" }), "Google app removed."); }}>Remove</button>}
          {replacing && <button type="button" className="text-link" onClick={() => { setReplacing(false); setSecret(""); }}>Keep the saved secret</button>}
        </div>
        <GmailSetupGuide configured={info.gmail.saved || info.gmail.env} callback={info.redirect} />
      </form>

      <div className="admin-add server-block is-locked" aria-disabled="true">
        <div className="server-block__title"><h3>Outlook app</h3><span className="status status--quiet">Soon</span></div>
        <p className="field-hint">Connecting Outlook and Microsoft 365 inboxes is planned. It will be set up here, the same way as Gmail.</p>
      </div>
    </section>
  );
}

// Your own name and password, and signing out.
// Random seeds, so the choices say nothing about the person; "Show more" deals a fresh set.
const faceChoices = () => Array.from({ length: 12 }, () => Math.random().toString(36).slice(2, 10));
function ProfileSettings({ me, onRefresh, onNotice, onSignOut }: { me: Member; onRefresh: () => Promise<unknown>; onNotice: (message: string) => void; onSignOut: () => void }) {
  const [name, setName] = useState(me.name);
  const [faces, setFaces] = useState(faceChoices);
  const save = async (body: Record<string, unknown>, done: string, form?: HTMLFormElement) => {
    try {
      await api("/api/account", { method: "PATCH", body: JSON.stringify(body) });
      await onRefresh();
      form?.reset();
      onNotice(done);
    } catch (error) {
      onNotice(errorNotice(error, "Couldn't save that."));
    }
  };
  return (
    <section className="settings-panel">
      <span className="panel-kicker">Account</span>
      <h2>Profile</h2>
      <p>Signed in as <b>{me.email}</b>, {me.role === "owner" ? "manager" : "caller"}{me.serverRole ? `, and ${serverRoleLabels[me.serverRole]} of this Open Dialer` : ""}.</p>
      <form className="settings-form" onSubmit={(event) => { event.preventDefault(); void save({ name }, "Name saved."); }}>
        <label>Your name<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required /></label>
        <button className="primary-button" type="submit" disabled={name.trim() === me.name}>Save name</button>
      </form>
      <h3>Profile picture</h3>
      <div className="face-picker">
        <span className="face-picker__current"><img src={faceUrl(me)} alt="Your profile picture" /></span>
        <div className="face-picker__choices" role="group" aria-label="Pick a profile picture">
          {faces.map((seed) => <button key={seed} type="button" aria-label="Use this picture" onClick={() => void save({ avatar: seed }, "Profile picture changed.")}><img src={faceUrl({ id: seed })} alt="" loading="lazy" /></button>)}
        </div>
        <div className="face-picker__actions">
          <button type="button" className="quiet-button" onClick={() => setFaces(faceChoices())}><RotateCcw size={16} aria-hidden="true" /> Show more</button>
          {me.avatar && <button type="button" className="quiet-button" onClick={() => void save({ avatar: "" }, "Back to your original picture.")}>Back to the original</button>}
        </div>
      </div>
      <h3>Change password</h3>
      <form className="settings-form" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const fields = Object.fromEntries(new FormData(form)); void save(fields, "Password changed. Other browsers are signed out.", form); }}>
        <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required /></label>
        <label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={10} required /><small className="field-hint">At least 10 characters.</small></label>
        <button className="primary-button" type="submit">Change password</button>
      </form>
      <button type="button" className="quiet-button profile-sign-out" onClick={onSignOut}><LogOut size={16} aria-hidden="true" /> Sign out</button>
    </section>
  );
}

function LeadForm({
  lead,
  campaigns = [],
  defaultCampaign = "",
  onClose,
  onSaved,
  onDeleted,
  onImport,
  fields = [],
}: {
  fields?: string[];
  lead?: Lead;
  campaigns?: string[];
  defaultCampaign?: string;
  onClose: () => void;
  onImport?: () => void;
  onSaved: () => Promise<void>;
  onDeleted?: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editing = Boolean(lead);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      await api(editing ? `/api/leads/${lead!.id}` : "/api/leads", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify((() => {
          const body: Record<string, unknown> = Object.fromEntries(form);
          // Editing takes a comma-separated list of campaigns; adding takes one.
          if (typeof body.campaigns === "string") body.campaigns = body.campaigns.split(",").map((name) => name.trim()).filter(Boolean);
          if (body.value === "") delete body.value;
          // Custom fields arrive as "field:Territory" inputs and are saved in the lead's details.
          const details: Record<string, unknown> = {};
          for (const key of Object.keys(body)) if (key.startsWith("field:")) { details[key.slice(6)] = body[key]; delete body[key]; }
          if (Object.keys(details).length) body.details = details;
          return body;
        })()),
      });
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this lead.");
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!lead || !window.confirm(`Delete ${leadLabel(lead)}? This cannot be undone.`)) return;
    setSaving(true);
    try {
      await api(`/api/leads/${lead.id}`, { method: "DELETE" });
      await onDeleted?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete this lead.");
      setSaving(false);
    }
  };
  const blank = (value: string | undefined, placeholder: string) => (value === placeholder ? "" : value || "");
  return (
    <div className="modal-backdrop">
      <form className="lead-form lead-editor" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="add-lead-title">
        <button type="button" className="close-button" onClick={onClose} aria-label="Close">
          <X />
        </button>
        <h2 id="add-lead-title">{editing ? "Edit lead" : "Add a lead"}</h2>
        <p>{editing ? "Fix anything that is wrong. Only the phone number is required." : "Only the phone number is required."}</p>
        {!editing && onImport && (
          <button type="button" className="lead-form__import" onClick={onImport}>
            <FileUp size={16} aria-hidden="true" /> Adding a lot? Import a CSV instead
          </button>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <label>
          Phone
          <input name="phone" type="tel" required placeholder="+1 555 0100" defaultValue={lead?.phone} />
        </label>
        <label>
          Extension (optional)
          <input name="extension" inputMode="numeric" placeholder="e.g. 10257" defaultValue={lead?.extension} />
        </label>
        <label>
          Contact name (optional)
          <input name="name" placeholder="Leave blank for a front desk or main line" defaultValue={lead?.name} />
        </label>
        <label>
          Organization
          <input name="company" defaultValue={blank(lead?.company, "Unassigned")} />
        </label>
        <label>
          Role
          <input name="role" placeholder="e.g. Receptionist, Superintendent" defaultValue={blank(lead?.role, "Contact")} />
        </label>
        {editing ? (
          <>
            <label>
              Campaigns (separate with commas)
              <input name="campaigns" defaultValue={(lead?.campaigns || []).join(", ")} placeholder="NC school districts" />
            </label>
            <label>
              Deal value (optional)
              <input name="value" type="number" min="0" step="1" inputMode="numeric" defaultValue={lead?.value ?? ""} placeholder="0" />
            </label>
          </>
        ) : (
          <label>
            Campaign (optional)
            <input name="campaign" defaultValue={defaultCampaign} placeholder="NC school districts" list="lead-campaign-options" autoComplete="off" />
            <datalist id="lead-campaign-options">{campaigns.map((name) => <option key={name} value={name} />)}</datalist>
          </label>
        )}
        <label>
          Time zone
          <input name="timezone" placeholder="America/New_York" defaultValue={blank(lead?.timezone, "Unknown")} list="timezone-options" />
          <datalist id="timezone-options">
            {["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"].map((zone) => <option key={zone} value={zone} />)}
          </datalist>
        </label>
        {fields.map((field) => (
          <label key={field}>
            {field}
            <input name={`field:${field}`} defaultValue={lead?.details?.[field] || ""} autoComplete="off" />
          </label>
        ))}
        {editing && (
          <label>
            Note
            <textarea name="note" defaultValue={lead?.note} />
          </label>
        )}
        <div className="lead-editor__actions">
          {editing && <button type="button" className="quiet-button danger-button" onClick={remove} disabled={saving}>Delete lead</button>}
          <button className="primary-button" disabled={saving}>
            {saving ? "Saving…" : editing ? <><Check size={17} /> Save changes</> : <><UserPlus size={17} /> Add to route</>}
          </button>
        </div>
      </form>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);

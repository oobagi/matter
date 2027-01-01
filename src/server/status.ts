/** `matter status`: what is running, in words. */
import { homedir } from "node:os";
import path from "node:path";
import type { HubInfo, HubState, ProjectState, RunRecord } from "../shared/hub.ts";
import { boardsDirOf } from "./store.ts";
import { boardsIn } from "./boards.ts";
import { findHub } from "./hub-client.ts";
import { memoryOf } from "./memory.ts";
import { readRecords } from "./records.ts";
import { realFolder, Registry } from "./registry.ts";

/** What `matter status --json` prints: what the hub says of itself, or the same made without one, where `hub` is null. */
export interface Status extends Omit<HubState, "hub"> {
  hub: HubInfo | null;
}

/** What is running. It works with no hub: then it goes by what each server wrote down and by the list of projects. */
export async function readStatus(): Promise<Status> {
  const found = await findHub();
  if (found) return found.state;
  const records = readRecords();
  const memory = await memoryOf(records.map((record) => record.pid));
  const projects = await Promise.all(
    new Registry().list().map(async ({ dir, ...project }): Promise<ProjectState> => ({ ...project, exists: realFolder(project.root) !== undefined, boards: await boardsIn(boardsDirOf(project.root, dir)), state: "asleep" })),
  );
  return { hub: null, projects, others: records.map((record) => ({ ...record, ...(memory.has(record.pid) ? { memory: memory.get(record.pid) as number } : {}) })) };
}

/** A length of time in words, to the nearest of its largest unit that reads well. */
export function span(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ${minutes % 60} min` : `${Math.floor(hours / 24)} days`;
}

const megabytes = (bytes: number | undefined) => (bytes === undefined ? "?" : `${Math.round(bytes / 1024 / 1024)} MB`);

function folder(root: string): string {
  const home = homedir();
  return root === home || root.startsWith(home + path.sep) ? `~${root.slice(home.length)}` : root;
}

/** Rows under headings, each column as wide as what is in it. */
function table(rows: readonly (readonly string[])[]): string[] {
  const widths = (rows[0] ?? []).map((_, column) => Math.max(...rows.map((row) => (row[column] ?? "").length)));
  return rows.map((row) => `  ${row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join("   ")}`.trimEnd());
}

const KINDS: Readonly<Record<RunRecord["kind"], string>> = { hub: "another hub", child: "part of another hub", standalone: "started by hand" };

export function statusText(status: Status, options: { now?: number; address: string; installed?: boolean }): string {
  const now = options.now ?? Date.now();
  const { hub, projects, others } = status;
  const since = (time: string | undefined) => span(now - Date.parse(time ?? ""));
  const lines: string[] = [""];
  const address = hub ? `http://127.0.0.1:${hub.port}/` : options.address;
  if (hub) lines.push(`Hub: ${address}  running for ${since(hub.startedAt)}, ${megabytes(hub.memory)}, process ${hub.pid}${hub.onDemand ? ", stops by itself when nothing is open" : ""}`);
  else lines.push(options.installed ? `Hub: not running. It starts on the first visit to ${address}` : "Hub: not running. Start it with: matter hub");

  const awake = projects.filter((project) => project.state === "awake");
  if (awake.length > 0) {
    const rows = awake.map((project) => [project.name, `${address}${project.id}/`, megabytes(project.memory), since(project.wokeAt), String(project.windows ?? 0), project.sleepsAt ? `in ${span(Date.parse(project.sleepsAt) - now)}` : "not while open", folder(project.root)]);
    lines.push("", "Awake", ...table([["Project", "Address", "Memory", "For", "Windows", "Sleeps", "Folder"], ...rows]));
  }
  const waking = projects.filter((project) => project.state === "waking");
  if (waking.length > 0) lines.push("", "Starting", ...table([["Project", "Address", "Folder"], ...waking.map((project) => [project.name, `${address}${project.id}/`, folder(project.root)])]));
  const failed = projects.filter((project) => project.state === "failed");
  if (failed.length > 0) lines.push("", "Could not start", ...table([["Project", "Folder", "Why"], ...failed.map((project) => [project.name, folder(project.root), (project.error ?? "").split("\n")[0] ?? ""])]));
  const asleep = projects.filter((project) => project.state === "asleep");
  if (asleep.length > 0) lines.push("", "Asleep", ...table([["Project", "Address", "Folder"], ...asleep.map((project) => [project.name, `${address}${project.id}/`, project.exists ? folder(project.root) : `${folder(project.root)} (missing)`])]));
  if (others.length > 0) {
    const rows = others.map((other) => [other.project || "hub", other.url, megabytes(other.memory), since(other.startedAt), String(other.pid), KINDS[other.kind], folder(other.root)]);
    lines.push("", "Other Matter servers", ...table([["Project", "Address", "Memory", "For", "Process", "What", "Folder"], ...rows]));
  }
  if (projects.length === 0) lines.push("", "No projects yet. Add one with: matter <folder>");
  return `${lines.join("\n")}\n\n`;
}

/**
 * What is running, written down by what runs. Each Matter server keeps one small file in `<home>/run/` while it is
 * up, so a hub and `matter status` can name every server there is, and one started by hand is not forgotten.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, uptime } from "node:os";
import path from "node:path";
import type { RunRecord } from "../shared/hub.ts";

/** The folder Matter keeps its own things in. `MATTER_HOME` puts it somewhere else. */
export function matterHome(): string {
  return process.env.MATTER_HOME || path.join(homedir(), ".matter");
}

const runDir = () => path.join(matterHome(), "run");

/** Write down that this process serves something. The file goes when the process ends. */
export function keepRecord(record: Omit<RunRecord, "pid" | "startedAt">): RunRecord {
  const full: RunRecord = { pid: process.pid, ...record, startedAt: new Date().toISOString() };
  const file = path.join(runDir(), `${process.pid}.json`);
  try {
    mkdirSync(runDir(), { recursive: true });
    writeFileSync(file, `${JSON.stringify(full, null, 2)}\n`);
    process.on("exit", () => rmSync(file, { force: true }));
  } catch {
    // A home that cannot be written to only means this server is not listed.
  }
  return full;
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // It is there, and someone else's.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function isRecord(value: unknown): value is RunRecord {
  const record = value as Partial<RunRecord> | null;
  return typeof record === "object" && record !== null && Number.isInteger(record.pid) && (record.pid as number) > 0 && typeof record.port === "number" && typeof record.url === "string" && typeof record.startedAt === "string" && ["hub", "child", "standalone"].includes(record.kind ?? "");
}

/** The servers that are up. A record left by one that was cut off is cleared away here. */
export function readRecords(): RunRecord[] {
  let names: string[];
  try {
    names = readdirSync(runDir());
  } catch {
    return [];
  }
  // A process number is given out again after a restart of the machine, so what is older than that is not running.
  const booted = Date.now() - uptime() * 1000;
  const records: RunRecord[] = [];
  for (const name of names.filter((entry) => entry.endsWith(".json"))) {
    const file = path.join(runDir(), name);
    try {
      const record = JSON.parse(readFileSync(file, "utf8")) as unknown;
      if (isRecord(record) && isAlive(record.pid) && Date.parse(record.startedAt) > booted - 60_000) records.push({ ...record, root: record.root ?? "", project: record.project ?? "" });
      else rmSync(file, { force: true });
    } catch {
      // Half written, or gone since. It is read the next time.
    }
  }
  return records.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt));
}

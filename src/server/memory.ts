import { execFile } from "node:child_process";

/** How much memory each process holds, in bytes, as the system says. One it does not know, or a system without `ps`, is left out. */
export function memoryOf(pids: readonly number[]): Promise<Map<number, number>> {
  return new Promise((resolve) => {
    if (pids.length === 0 || process.platform === "win32") return resolve(new Map());
    execFile("ps", ["-o", "pid=,rss=", "-p", pids.join(",")], { timeout: 2_000 }, (_error, stdout) => {
      const rows = String(stdout).split("\n").map((line) => line.trim().split(/\s+/).map(Number));
      resolve(new Map(rows.filter(([pid, kilobytes]) => Boolean(pid) && Boolean(kilobytes)).map(([pid, kilobytes]) => [pid as number, (kilobytes as number) * 1024])));
    });
  });
}

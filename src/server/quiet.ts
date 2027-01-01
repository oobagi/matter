import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import { matterHome } from "./records.ts";

/** A log larger than this is set aside when the hub starts, and the one set aside before it is let go. */
const MAX_LOG = 1024 * 1024;

/**
 * Send everything this process would print to `<home>/hub.log`. Started on a visit, its output is the socket it
 * listens on, so nothing may be written there. Node makes its output streams the first time they are asked for, and
 * that alone would take hold of the socket, so they are put in place of its own before anything asks.
 */
export function printToLog(): (text: string) => void {
  const file = path.join(matterHome(), "hub.log");
  const log = (text: string) => {
    try {
      appendFileSync(file, text);
    } catch {
      // There is nowhere else to say it.
    }
  };
  try {
    mkdirSync(matterHome(), { recursive: true });
    if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG) renameSync(file, `${file}.old`);
  } catch {
    // It is written to as it is.
  }
  for (const name of ["stdout", "stderr"]) {
    const stream = new Writable({
      decodeStrings: false,
      write(chunk: string | Buffer, _encoding, done) {
        log(chunk.toString());
        done();
      },
    });
    Object.defineProperty(process, name, { configurable: true, enumerable: true, value: stream });
  }
  return log;
}

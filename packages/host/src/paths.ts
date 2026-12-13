import path from "node:path";

/** Folder inside a project that holds everything Matter adds. */
export const MATTER_DIR = "matter";
export const FRAMES_DIR = `${MATTER_DIR}/frames`;
export const CANVAS_FILE = `${MATTER_DIR}/canvas.json`;

/** Optional file imported by every frame, the place for global CSS and providers. */
export const SETUP_FILE_CANDIDATES = ["setup.ts", "setup.tsx", "setup.js", "setup.jsx"].map(
  (name) => `${MATTER_DIR}/${name}`,
);

const FRAMES_FILE_PATTERN = /\.frames\.(?:tsx|jsx)$/;

/** Project-relative paths always use forward slashes, on every platform. */
export function toPosix(relativePath: string): string {
  return relativePath.split(path.sep).join("/");
}

/**
 * True for a project-relative path that names a frames file inside the frames
 * folder. This is the only kind of file the frame server will load by name, so
 * it also rejects absolute paths and anything that climbs out with `..`.
 */
export function isFramesFile(relativePath: string): boolean {
  if (!relativePath.startsWith(`${FRAMES_DIR}/`)) return false;
  if (!FRAMES_FILE_PATTERN.test(relativePath)) return false;
  const segments = relativePath.split("/");
  return segments.every((segment) => segment !== "" && segment !== "." && segment !== "..") && !relativePath.includes("\\");
}

/** `matter/frames/auth/sign-in.frames.tsx` becomes `auth/sign-in`. */
export function framesFileKey(relativePath: string): string {
  return relativePath.slice(FRAMES_DIR.length + 1).replace(FRAMES_FILE_PATTERN, "");
}

/**
 * A page as a file of the project's own code. Nothing is written into the
 * project: the file is copied, or downloaded, and the person puts it where
 * it belongs.
 */
import { isPage } from "../../shared/board.ts";
import { pageCode, type PageCode } from "../../shared/page-code.ts";
import { pageNodes, shownIn } from "../../shared/tree.ts";
import { api } from "./api.ts";
import { getRuntime } from "./runtime.ts";
import { get, toast } from "./store.ts";

/** One of the project's modules, as the page already has it. One that cannot be loaded has nothing to import from. */
async function load(url: string): Promise<Record<string, unknown>> {
  try {
    return (await import(/* @vite-ignore */ url)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** The file for the page `id`: what its components drew, written as the code that draws it. */
export async function pageFile(id: string): Promise<PageCode | undefined> {
  const { items } = get();
  const frame = items.find((item) => item.id === id);
  const runtime = getRuntime();
  if (!isPage(frame) || !runtime) return undefined;
  const sources = await api.sources();
  const modules = await Promise.all(sources.modules.map((module) => load(module.url)));
  // What is hidden in the page is left out of its code.
  const drawn = runtime.capture(pageNodes(shownIn(get().items, id), id), modules);
  return pageCode({ title: frame.title, nodes: drawn.nodes, sources: sources.modules, folder: sources.folder, problems: drawn.problems });
}

function failed(error: unknown): void {
  toast(`The screen could not be exported: ${error instanceof Error ? error.message : String(error)}`);
}

export async function copyPage(id: string): Promise<void> {
  try {
    const file = await pageFile(id);
    if (!file) return;
    await navigator.clipboard.writeText(file.code);
    toast(`Copied ${file.name}.tsx`);
  } catch (error) {
    failed(error);
  }
}

export async function downloadPage(id: string): Promise<void> {
  try {
    const file = await pageFile(id);
    if (!file) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([file.code], { type: "text/plain" }));
    link.download = `${file.name}.tsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch (error) {
    failed(error);
  }
}

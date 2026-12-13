import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { RecentProject } from "../shared/api.ts";

const MAX_RECENTS = 8;

const recentsFile = z.array(z.object({ root: z.string().min(1), name: z.string().min(1) }));

/** The short list of projects opened lately, kept in the app's own data folder. */
export class Recents {
  readonly #file: string;
  #items: RecentProject[] = [];

  constructor(userDataDir: string) {
    this.#file = path.join(userDataDir, "recent-projects.json");
  }

  get items(): RecentProject[] {
    return this.#items;
  }

  has(root: string): boolean {
    return this.#items.some((item) => item.root === root);
  }

  async load(): Promise<void> {
    try {
      const parsed = recentsFile.safeParse(JSON.parse(await readFile(this.#file, "utf8")));
      this.#items = parsed.success ? parsed.data.slice(0, MAX_RECENTS) : [];
    } catch {
      this.#items = [];
    }
  }

  async add(project: RecentProject): Promise<void> {
    this.#items = [project, ...this.#items.filter((item) => item.root !== project.root)].slice(0, MAX_RECENTS);
    await this.#save();
  }

  async remove(root: string): Promise<void> {
    this.#items = this.#items.filter((item) => item.root !== root);
    await this.#save();
  }

  async #save(): Promise<void> {
    try {
      await mkdir(path.dirname(this.#file), { recursive: true });
      await writeFile(this.#file, `${JSON.stringify(this.#items, null, 2)}\n`, "utf8");
    } catch (error) {
      // Losing the recents list is an annoyance, not a reason to fail an open.
      console.error("[matter] could not save recent projects", error);
    }
  }
}

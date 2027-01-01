/** The projects the hub knows, kept in `<home>/projects.json`. */
import { mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { slugify } from "../shared/board.ts";
import type { KnownProject } from "../shared/hub.ts";
import { projectName, withoutScope } from "./project-name.ts";
import { matterHome } from "./records.ts";

/** An id is the first part of an address, so it is letters, digits and dashes. What starts with `__` is the hub's own. */
const ID = /^[a-z0-9][a-z0-9-]*$/;

function isKnown(value: unknown): value is KnownProject {
  const project = value as Partial<KnownProject> | null;
  return typeof project === "object" && project !== null && typeof project.id === "string" && ID.test(project.id) && typeof project.root === "string" && path.isAbsolute(project.root);
}

/** The folder itself, however it was named, or nothing when there is no such folder. */
export function realFolder(root: string): string | undefined {
  try {
    const real = realpathSync(root);
    return statSync(real).isDirectory() ? real : undefined;
  } catch {
    return undefined;
  }
}

/** Whether a folder is no longer there. One that cannot be read for another reason, such as a drive that has not been allowed, is not gone. */
export function isGone(root: string): boolean {
  try {
    return !statSync(root).isDirectory();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT" || code === "ENOTDIR";
  }
}

export class Registry {
  readonly file: string;
  private readonly reserved: (id: string) => boolean;
  private read: { stamp: string; projects: KnownProject[] } | undefined;

  /** `reserved` says which ids are taken by something else the hub serves. */
  constructor(reserved: (id: string) => boolean = () => false, home: string = matterHome()) {
    this.file = path.join(home, "projects.json");
    this.reserved = reserved;
  }

  /** The list as the file has it now. It is read again only when the file has changed. */
  list(): readonly KnownProject[] {
    let stamp: string;
    try {
      const { mtimeMs, size } = statSync(this.file);
      stamp = `${mtimeMs}:${size}`;
    } catch {
      return [];
    }
    if (this.read?.stamp === stamp) return this.read.projects;
    let projects: KnownProject[] = [];
    try {
      const value = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
      const seen = new Set<string>();
      for (const entry of Array.isArray(value) ? value : []) {
        if (!isKnown(entry) || seen.has(entry.id)) continue;
        seen.add(entry.id);
        projects.push({ ...entry, name: entry.name || entry.id, addedAt: entry.addedAt ?? "", lastOpenedAt: entry.lastOpenedAt ?? "" });
      }
    } catch {
      // Not JSON. It is kept beside the new one, so a slip in a hand edit does not lose the list.
      renameSync(this.file, `${this.file}.broken`);
      projects = [];
    }
    this.read = { stamp, projects };
    return projects;
  }

  find(id: string): KnownProject | undefined {
    return this.list().find((project) => project.id === id);
  }

  /** Add the project in a folder, or find it when it is already there. */
  add(folder: string): KnownProject {
    const root = realFolder(folder);
    if (root === undefined) throw new Error(`There is no folder at ${folder}.`);
    // First, so the id of a project that is gone is free to take.
    this.prune();
    const projects = this.list();
    const known = projects.find((project) => project.root === root);
    if (known) return known;
    const name = withoutScope(projectName(root)) || "project";
    const project: KnownProject = { id: this.freeId(name), name, root, addedAt: new Date().toISOString(), lastOpenedAt: "" };
    this.write([...projects, project]);
    return project;
  }

  update(id: string, patch: Partial<Omit<KnownProject, "id">>): void {
    const projects = this.list();
    const project = projects.find((other) => other.id === id);
    if (!project || Object.entries(patch).every(([key, value]) => project[key as keyof KnownProject] === value)) return;
    this.write(projects.map((other) => (other === project ? { ...other, ...patch } : other)));
  }

  /** Forget every project whose folder is gone: nothing of it is left to show. */
  prune(): void {
    const projects = this.list();
    const kept = projects.filter((project) => !isGone(project.root));
    if (kept.length < projects.length) this.write(kept);
  }

  /** Forget a project. Nothing in its folder is touched. */
  remove(id: string): void {
    this.write(this.list().filter((project) => project.id !== id));
  }

  private freeId(name: string): string {
    const slug = slugify(name);
    const taken = (id: string) => this.reserved(id) || this.find(id) !== undefined;
    let id = slug;
    for (let count = 2; taken(id); count += 1) id = `${slug}-${count}`;
    return id;
  }

  /** Written through a temporary file, so a reader never sees half of it. */
  private write(projects: readonly KnownProject[]): void {
    mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(projects, null, 2)}\n`);
    renameSync(temporary, this.file);
    this.read = undefined;
  }
}

import { cp, mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Launches the built app against a copy of the sample project and checks the
 * whole path: window, host process, frame server, and frames on the canvas.
 * Run `pnpm test:e2e` from the repo root. It builds first.
 */
const desktopDir = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(desktopDir, "../..");
const sampleApp = path.join(repoRoot, "examples/sample-app");
const screenshotDir = path.join(repoRoot, "test-results");

let workDir: string;
let projectDir: string;
let app: ElectronApplication;
let page: Page;

beforeAll(async () => {
  workDir = await mkdtemp(path.join(os.tmpdir(), "matter-e2e-"));
  projectDir = path.join(workDir, "sample-app");
  await cp(sampleApp, projectDir, {
    recursive: true,
    filter: (source) => !source.includes(`${path.sep}node_modules`),
  });
  await symlink(path.join(sampleApp, "node_modules"), path.join(projectDir, "node_modules"), "dir");
  await mkdir(screenshotDir, { recursive: true });

  app = await electron.launch({
    cwd: desktopDir,
    args: ["."],
    env: {
      ...(process.env as Record<string, string>),
      MATTER_OPEN_PROJECT: projectDir,
      MATTER_USER_DATA_DIR: path.join(workDir, "user-data"),
    },
  });
  page = await app.firstWindow();
});

afterAll(async () => {
  await app?.close();
  await rm(workDir, { recursive: true, force: true });
});

describe("desktop app", () => {
  it("opens a project and shows its frames on the canvas", async () => {
    await page.getByTestId("canvas").waitFor();
    await expect.poll(() => page.locator(".frame").count()).toBe(8);
    expect(await page.getByRole("navigation", { name: "Frames" }).getByRole("button").count()).toBe(8);
  });

  it("renders real project code inside the frames", async () => {
    const signIn = page.frameLocator('iframe[title="Sign in / Desktop"]');
    await signIn.getByRole("heading", { name: "Welcome back" }).waitFor();
    const button = page.frameLocator('iframe[title="Button / Primary"]');
    await button.getByRole("button", { name: "Save changes" }).waitFor();

    // Tailwind from the project's own CSS reached the frame.
    const background = await button
      .getByRole("button", { name: "Save changes" })
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(background).not.toBe("rgba(0, 0, 0, 0)");

  });

  it("paints every frame", async () => {
    for (const title of await page.locator("iframe").evaluateAll((frames) => frames.map((frame) => frame.getAttribute("title") ?? ""))) {
      await page.frameLocator(`iframe[title="${title}"]`).locator("#root > *").first().waitFor();
    }
    // Give the compositor a moment so the screenshot shows what a person sees.
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(screenshotDir, "canvas.png") });
  });

  it("keeps the editor's privileged API away from frames", async () => {
    const frame = page.frames().find((item) => item.url().includes("/__matter/frame"));
    expect(frame).toBeDefined();
    expect(await frame?.evaluate(() => "matter" in window)).toBe(false);
    expect(await page.evaluate(() => "matter" in window)).toBe(true);
    expect(await page.evaluate(() => "require" in window || "process" in window)).toBe(false);
  });

  it("selects a frame from the sidebar and zooms with the menu", async () => {
    await page.getByRole("navigation", { name: "Frames" }).getByRole("button", { name: /All done/ }).click();
    await expect.poll(() => page.locator('.frame[data-selected="true"]').count()).toBe(1);

    const zoom = page.getByRole("button", { name: "Zoom" });
    const before = await zoom.textContent();
    await zoom.click();
    await page.getByRole("menuitem", { name: /Zoom to 100%/ }).click();
    await expect.poll(() => zoom.textContent()).toBe("100%");
    expect(before).not.toBe("100%");

    await zoom.click();
    await page.getByRole("menuitem", { name: /Zoom to fit/ }).click();
    await expect.poll(() => zoom.textContent()).toBe(before);
  });

  it("draws a dot grid behind the frames", async () => {
    const paintedPixels = () =>
      page.locator('[data-testid="canvas"] > canvas').evaluate((element) => {
        const canvas = element as HTMLCanvasElement;
        const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
        let painted = 0;
        for (let index = 3; index < (pixels?.length ?? 0); index += 4) if (pixels?.[index]) painted++;
        return painted;
      });
    expect(await paintedPixels()).toBeGreaterThan(500);

    // Still there after the camera moves.
    await page.keyboard.press("Shift+Digit0");
    await expect.poll(() => page.getByRole("button", { name: "Zoom" }).textContent()).toBe("100%");
    expect(await paintedPixels()).toBeGreaterThan(500);
    await page.keyboard.press("Shift+Digit1");
    await expect.poll(() => page.getByRole("button", { name: "Zoom" }).textContent()).not.toBe("100%");
  });

  it("pans with the hand tool and leaves frames where they are", async () => {
    const tools = page.getByRole("toolbar", { name: "Tools" });
    const move = tools.getByRole("button", { name: "Move" });
    const hand = tools.getByRole("button", { name: "Hand" });
    expect(await move.getAttribute("aria-pressed")).toBe("true");

    await hand.click();
    expect(await hand.getAttribute("aria-pressed")).toBe("true");

    const frame = page.locator('.frame[data-frame-id="button#Primary"]');
    const before = await frame.boundingBox();
    if (!before) throw new Error("Frame is not on screen.");
    const startX = before.x + before.width / 2;
    const startY = before.y + before.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 40, startY + 30, { steps: 5 });
    await page.mouse.up();

    // The whole canvas moved with the pointer, and the press did not select the frame.
    await expect.poll(async () => Math.round(((await frame.boundingBox())?.x ?? 0) - before.x)).toBe(40);
    expect(Math.round(((await frame.boundingBox())?.y ?? 0) - before.y)).toBe(30);
    expect(await frame.getAttribute("data-selected")).toBe("false");
    expect(await readFile(path.join(projectDir, "matter/canvas.json"), "utf8").catch(() => "")).toBe("");

    await page.keyboard.press("h");
    await page.keyboard.press("v");
    expect(await move.getAttribute("aria-pressed")).toBe("true");

    // Put the view back, and wait for it, so the next test presses where frames really are.
    await page.keyboard.press("Shift+Digit1");
    await expect.poll(async () => Math.round(((await frame.boundingBox())?.x ?? 0) - before.x)).toBe(0);
  });

  it("moves a frame by dragging and saves the layout to the project", async () => {
    const frame = page.locator('.frame[data-frame-id="button#Primary"]');
    const box = await frame.boundingBox();
    if (!box) throw new Error("Frame is not on screen.");
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX - 30, startY - 40, { steps: 5 });
    await page.mouse.up();

    const canvasFile = path.join(projectDir, "matter/canvas.json");
    const readSaved = async () => {
      const text = await readFile(canvasFile, "utf8").catch(() => "");
      return text ? (JSON.parse(text) as { frames: Record<string, { x: number; y: number }> }) : undefined;
    };
    await expect.poll(async () => (await readSaved())?.frames["button#Primary"]?.x ?? 0).toBeLessThan(0);

    const saved = await readSaved();
    expect(Object.keys(saved?.frames ?? {})).toHaveLength(8);
    expect(saved?.frames["button#Primary"]?.y).toBeLessThan(0);

    // A click that does not move the frame must not rewrite the file.
    const before = await readFile(canvasFile, "utf8");
    const moved = await frame.boundingBox();
    if (!moved) throw new Error("Frame is not on screen.");
    await page.mouse.click(moved.x + moved.width / 2, moved.y + moved.height / 2);
    await page.waitForTimeout(300);
    expect(await readFile(canvasFile, "utf8")).toBe(before);

    await page.screenshot({ path: path.join(screenshotDir, "canvas-after-move.png") });
  });

  it("snaps a dragged frame into line and shows guides", async () => {
    const canvasFile = path.join(projectDir, "matter/canvas.json");
    const savedY = async () => {
      const saved = JSON.parse(await readFile(canvasFile, "utf8")) as { frames: Record<string, { x: number; y: number }> };
      return saved.frames["sign-in#Desktop"];
    };
    const original = await savedY();
    if (!original) throw new Error("Frame has no saved position.");

    // Sign in / Desktop shares a top edge with the frame beside it. Dragging it
    // sideways and a little down should pull it back onto that line.
    const frame = page.locator('.frame[data-frame-id="sign-in#Desktop"]');
    const box = await frame.boundingBox();
    if (!box) throw new Error("Frame is not on screen.");
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX - 12, startY + 3, { steps: 5 });

    await expect.poll(() => page.locator('.guide[data-axis="y"]').count()).toBeGreaterThan(0);
    await page.screenshot({ path: path.join(screenshotDir, "canvas-guides.png") });
    await page.mouse.up();

    expect(await page.locator(".guide").count()).toBe(0);
    await expect.poll(async () => (await savedY())?.x).toBeLessThan(original.x);
    expect((await savedY())?.y).toBe(original.y);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HIDDEN_MS, listenWhileShown } from "../src/client/app/stream.ts";

class FakeSource {
  static readonly OPEN = 1;
  static all: FakeSource[] = [];
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  readonly address: string;
  constructor(address: string) {
    this.address = address;
    FakeSource.all.push(this);
  }
  close() {
    this.readyState = 2;
  }
}

describe("the page's stream of changes", () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const show = (shown: boolean) => {
    page.hidden = !shown;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  const open = () => FakeSource.all.filter((source) => source.readyState !== 2);
  const heard: string[] = [];
  const opened = vi.fn();
  let stop: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("document", page);
    vi.stubGlobal("EventSource", FakeSource);
    FakeSource.all = [];
    page.hidden = false;
    stop = listenWhileShown("/shop/events", (data) => heard.push(data), opened);
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("closes once the page has been out of sight for ten minutes, and opens again when it is shown", () => {
    show(false);
    vi.advanceTimersByTime(HIDDEN_MS - 1);
    expect(open()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(open()).toHaveLength(0);
    show(true);
    expect(open()).toHaveLength(1);
    FakeSource.all.at(-1)?.onopen?.();
    FakeSource.all.at(-1)?.onmessage?.({ data: "news" });
    expect(opened).toHaveBeenCalledOnce();
    expect(heard).toEqual(["news"]);
  });

  it("keeps the one it has through a short look away", () => {
    show(false);
    vi.advanceTimersByTime(HIDDEN_MS / 2);
    show(true);
    vi.advanceTimersByTime(HIDDEN_MS * 2);
    expect(FakeSource.all).toHaveLength(1);
    expect(open()).toHaveLength(1);
  });

  it("does not wait to try again when the page is shown after the server let it go", () => {
    (FakeSource.all[0] as FakeSource).readyState = 0;
    show(true);
    expect(FakeSource.all).toHaveLength(2);
    expect(open()).toHaveLength(1);
  });

  it("leaves nothing open once it is stopped", () => {
    stop();
    show(true);
    expect(open()).toHaveLength(0);
  });
});

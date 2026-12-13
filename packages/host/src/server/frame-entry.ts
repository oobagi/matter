/**
 * Source of the small module that runs inside every frame.
 *
 * It imports the project's setup file and one frames file, then renders the
 * export named in the page URL. It runs in the frame's own page, served by the
 * project's Vite, so it can only use what the project itself has installed.
 *
 * It is generated as text because it must be compiled by the project's
 * toolchain, not Matter's. When the frame runtime grows (selection, hit
 * testing), it should move into its own package with a real build.
 */
export interface FrameEntryOptions {
  /** Root-relative URL of the frames file, such as `/matter/frames/button.frames.tsx`. */
  framesUrl: string;
  /** Root-relative URL of the setup file, when the project has one. */
  setupUrl?: string;
}

export function frameEntrySource({ framesUrl, setupUrl }: FrameEntryOptions): string {
  const frames = JSON.stringify(framesUrl);
  return `import { Component, StrictMode, createElement } from "react";
import { createRoot } from "react-dom/client";
${setupUrl ? `import ${JSON.stringify(setupUrl)};` : ""}
import * as initialModule from ${frames};

const exportName = new URLSearchParams(location.search).get("export") ?? "";
const root = createRoot(document.getElementById("root"));

function Notice({ title, detail }) {
  return createElement(
    "pre",
    {
      style: {
        margin: 0,
        padding: 16,
        minHeight: "100vh",
        boxSizing: "border-box",
        font: "12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace",
        whiteSpace: "pre-wrap",
        color: "#b42318",
        background: "#fff5f5",
      },
    },
    title + "\\n\\n" + detail,
  );
}

class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(previous) {
    // A new version of the code arrived. Give it a fresh chance to render.
    if (previous.version !== this.props.version && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      const error = this.state.error;
      return createElement(Notice, {
        title: "This frame threw an error while rendering.",
        detail: String((error && error.stack) || error),
      });
    }
    return this.props.children;
  }
}

function pickFrame(module) {
  const value = module[exportName];
  if (typeof value === "function") return value;
  if (value && typeof value === "object" && typeof value.render === "function") return value.render;
  return null;
}

let version = 0;

function render(module) {
  version += 1;
  const Frame = pickFrame(module);
  const content = Frame
    ? createElement(Frame)
    : createElement(Notice, {
        title: 'No frame named "' + exportName + '" in this file.',
        detail: "Export a component, or an object with a render function.",
      });
  root.render(createElement(StrictMode, null, createElement(ErrorBoundary, { version }, content)));
}

render(initialModule);

if (import.meta.hot) {
  import.meta.hot.accept(${frames}, (nextModule) => {
    if (nextModule) render(nextModule);
  });
}
`;
}

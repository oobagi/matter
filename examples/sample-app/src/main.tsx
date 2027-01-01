import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <main className="mx-auto flex max-w-md flex-col gap-4 p-10">
      <Card title="Sample app" body="A few components for Matter to show.">
        <Button>Get started</Button>
      </Card>
    </main>
  </StrictMode>,
);

// A draft: a screen that is not in the app yet. It is a file like any other,
// built from the app's own components, and Matter shows it live on a board.
// When it is right, move it into the app.
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Composer } from "@/ui/Composer";
import { JobList } from "@/ui/JobList";
import { Stack } from "@/ui/Stack";
import { Text } from "@/ui/Text";
import { TopBar } from "@/ui/TopBar";

export default function QuoteReply() {
  return (
    <Stack gap="none" surface="page" fill>
      <TopBar title="Sample app" />
      <Stack direction="row" gap="large" padding="large" grow>
        <Stack width="list">
          <JobList title="Inbox" grow />
        </Stack>
        <Stack grow>
          <Text variant="title">Maple removal</Text>
          <Card title="Quote sent Tuesday" body="No reply yet. A short nudge usually gets an answer.">
            <Button kind="secondary">See the quote</Button>
          </Card>
          <Composer placeholder="Write a reply" />
        </Stack>
      </Stack>
    </Stack>
  );
}

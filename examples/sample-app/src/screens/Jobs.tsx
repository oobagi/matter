// One of the app's own screens. Matter lists every component a file in this
// folder exports, and shows it live on a board: the config names the folder.
import { JobList } from "@/ui/JobList";
import { Stack } from "@/ui/Stack";
import { TopBar } from "@/ui/TopBar";

export default function Jobs() {
  return (
    <Stack gap="none" surface="page" fill>
      <TopBar title="Sample app" />
      <Stack padding="large" grow>
        <JobList title="Jobs" grow />
      </Stack>
    </Stack>
  );
}

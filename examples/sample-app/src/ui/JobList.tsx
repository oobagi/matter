import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Select } from "@/ui/Select";
import { Text } from "@/ui/Text";
import { Tooltip } from "@/ui/Tooltip";

export const JOB_SORTS = ["Newest first", "Oldest first", "By job"] as const;
export const JOB_FILTERS = ["All", "Unpaid", "Booked"] as const;

export type JobSort = (typeof JOB_SORTS)[number];
export type JobFilter = (typeof JOB_FILTERS)[number];

interface Job {
  id: number;
  title: string;
  note: string;
  booked: boolean;
}

// Made-up jobs, enough of them that the list scrolls.
const WORK = ["Maple removal", "Stump grinding", "Hedge trim", "Oak pruning", "Fence line", "Storm cleanup", "Gutter clearing", "Leaf haul"];
const NOTES = ["Quote sent Tuesday. No reply yet.", "Booked for Friday at nine.", "Waiting on two photos.", "Asked for a weekend.", "Wants it done before May."];
const JOBS: readonly Job[] = Array.from({ length: 40 }, (_, index) => {
  const round = Math.floor(index / WORK.length);
  return { id: index + 1, title: round === 0 ? (WORK[index] as string) : `${WORK[index % WORK.length]} ${round + 1}`, note: NOTES[index % NOTES.length] as string, booked: index % NOTES.length === 1 || index % 7 === 4 };
});

function listed(sort: JobSort, filter: JobFilter): Job[] {
  const jobs = JOBS.filter((job) => filter === "All" || (filter === "Booked") === job.booked);
  if (sort === "Oldest first") return jobs.toReversed();
  if (sort === "By job") return jobs.toSorted((a, b) => a.title.localeCompare(b.title));
  return jobs;
}

interface JobListProps {
  title: string;
  sort?: JobSort;
  filter?: JobFilter;
  onSort?: (sort: JobSort) => void;
  onFilter?: (filter: JobFilter) => void;
  /** Take the room that is left in the stack it is in, and scroll inside it. */
  grow?: boolean;
}

/** The jobs that need an answer: a heading, a way to sort and to narrow them, and a card for each. Built from this app's other components. */
export function JobList({ title, sort = "Newest first", filter = "All", onSort, onFilter, grow = false }: JobListProps) {
  return (
    <section className={`flex w-full flex-col gap-3 ${grow ? "min-h-0 min-w-0 flex-1" : ""}`}>
      <div className="flex items-end justify-between gap-3">
        <Text variant="title">{title}</Text>
        <Select label="Sort" options={JOB_SORTS} value={sort} onChange={(next) => onSort?.(next as JobSort)} />
      </div>
      <div className="flex items-center gap-1">
        {JOB_FILTERS.map((name) => (
          <Button key={name} kind={name === filter ? "secondary" : "quiet"} onClick={() => onFilter?.(name)}>
            {name}
          </Button>
        ))}
      </div>
      {/* The list scrolls: in the room it is given when it grows, and at a height of its own when it does not. */}
      <div className={`flex flex-col gap-3 overflow-y-auto p-px ${grow ? "min-h-0 flex-1" : "max-h-[30rem]"}`}>
        {listed(sort, filter).map((job) => (
          <Card key={job.id} title={job.title} body={job.note}>
            <div className="flex items-center justify-between gap-3">
              <Badge tone={job.booked ? "good" : "neutral"}>{job.booked ? "Booked" : "New"}</Badge>
              <Tooltip text="Sends a reminder by text">
                <Button kind="secondary">Follow up</Button>
              </Tooltip>
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}

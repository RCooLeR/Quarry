import { jobProgressLabel } from "../state/jobState";
import type { ActiveJobState } from "../state/jobState";

interface Props {
  job: ActiveJobState;
  onCancel: (jobId: string) => void;
}

export default function JobBar({ job, onCancel }: Props) {
  return (
    <div className="q-job" role="status" aria-live="polite">
      <span className="q-job-spin" />
      <span className="q-job-title">{job.title}…</span>
      <span className="q-job-count">{jobProgressLabel(job)}{job.note ? ` · ${job.note}` : ""}</span>
      <span className="q-spacer" />
      <button className="q-btn" onClick={() => onCancel(job.id)}>Cancel</button>
    </div>
  );
}

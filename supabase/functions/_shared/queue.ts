import type { AdminClient } from "./supabase.ts";

export type PipelineJob = {
  id: string;
  run_id: string;
  job_type: string;
  idempotency_key: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
};

export async function claimOne(
  supabase: AdminClient,
  worker: string,
  jobTypes: string[],
): Promise<PipelineJob | null> {
  const { data, error } = await supabase.rpc("claim_pipeline_jobs", {
    p_worker: worker,
    p_job_types: jobTypes,
    p_limit: 1,
  });
  if (error) throw new Error(`claim_pipeline_jobs: ${error.message}`);
  return (data?.[0] as PipelineJob | undefined) || null;
}

export async function completeJob(
  supabase: AdminClient,
  worker: string,
  jobId: string,
  result: Record<string, unknown>,
) {
  const { data, error } = await supabase.rpc("complete_pipeline_job", {
    p_job_id: jobId,
    p_worker: worker,
    p_result: result,
  });
  if (error) throw new Error(`complete_pipeline_job: ${error.message}`);
  if (!data) throw new Error("The pipeline job was no longer owned by this worker");
}

export async function retryJob(
  supabase: AdminClient,
  worker: string,
  jobId: string,
  errorMessage: string,
  retryable = true,
) {
  const { data, error } = await supabase.rpc("retry_pipeline_job", {
    p_job_id: jobId,
    p_worker: worker,
    p_error: errorMessage,
    p_retryable: retryable,
  });
  if (error) throw new Error(`retry_pipeline_job: ${error.message}`);
  return data as string;
}

export async function finishRunIfIdle(supabase: AdminClient, runId: string) {
  const { count, error } = await supabase
    .from("pipeline_jobs")
    .select("id", { count: "exact", head: true })
    .eq("run_id", runId)
    .in("state", ["pending", "claimed", "processing", "retry_wait"]);
  if (error) throw new Error(`pipeline run state: ${error.message}`);
  if ((count || 0) > 0) return false;

  const { count: failed } = await supabase
    .from("pipeline_jobs")
    .select("id", { count: "exact", head: true })
    .eq("run_id", runId)
    .eq("state", "failed");
  await supabase
    .from("pipeline_runs")
    .update({
      status: failed ? "partial" : "completed",
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", runId);
  return true;
}

import type { AdminClient } from "./supabase.ts";

export type DeliveryItem = {
  id: string;
  run_id: string | null;
  channel: "telegram" | "email";
  idempotency_key: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
};

export async function claimDelivery(
  supabase: AdminClient,
  worker: string,
  channels: Array<"telegram" | "email">,
): Promise<DeliveryItem | null> {
  const { data, error } = await supabase.rpc("claim_delivery_outbox", {
    p_worker: worker,
    p_channels: channels,
    p_limit: 1,
  });
  if (error) throw new Error(`claim_delivery_outbox: ${error.message}`);
  return (data?.[0] as DeliveryItem | undefined) || null;
}

export async function completeDelivery(
  supabase: AdminClient,
  worker: string,
  id: string,
  status: "sent" | "simulated" | "cancelled",
  result: Record<string, unknown>,
) {
  const { data, error } = await supabase.rpc("complete_delivery_outbox", {
    p_id: id,
    p_worker: worker,
    p_status: status,
    p_result: result,
  });
  if (error) throw new Error(`complete_delivery_outbox: ${error.message}`);
  if (!data) throw new Error("The delivery item was no longer owned by this worker");
}

export async function retryDelivery(
  supabase: AdminClient,
  worker: string,
  id: string,
  message: string,
  retryable = true,
) {
  const { data, error } = await supabase.rpc("retry_delivery_outbox", {
    p_id: id,
    p_worker: worker,
    p_error: message,
    p_retryable: retryable,
  });
  if (error) throw new Error(`retry_delivery_outbox: ${error.message}`);
  return data as string;
}

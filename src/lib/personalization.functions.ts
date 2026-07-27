import { adminAction } from "@/lib/admin-api";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const getMyPersonalization = () => adminAction<Record<string, any>>("personalization-get");

export const saveMyNewsletterPreferences = ({ data }: { data: Record<string, unknown> }) =>
  adminAction<{ ok: true }>("personalization-save", data);

export const addAlertKeyword = ({
  data,
}: {
  data: { keyword: string; channels: Array<"telegram" | "email"> };
}) => adminAction<{ ok: true }>("keyword-add", data);

export const removeAlertKeyword = ({ data }: { data: { id: string } }) =>
  adminAction<{ ok: true }>("keyword-remove", data);

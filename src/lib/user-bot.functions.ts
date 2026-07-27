import { adminAction } from "@/lib/admin-api";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const getMyBot = () => adminAction<Record<string, any>>("bot-get");

export const saveMyBot = ({ data }: { data: { botToken: string; chatId: string } }) =>
  adminAction<{ ok: true }>("bot-save", data);

export const deleteMyBot = () => adminAction<{ ok: true }>("bot-delete");

export const validateMyBot = () =>
  adminAction<{ ok: boolean; error?: string; simulated?: boolean }>("bot-validate");

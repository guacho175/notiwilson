import { adminAction } from "@/lib/admin-api";

export type ReportRun = {
  id: string;
  started_at: string;
  finished_at: string | null;
  items_fetched?: number;
  items_new?: number;
  items_sent: number;
  status: string;
  error?: string | null;
};

export type DashboardData = {
  serverDay: string;
  items: Array<Record<string, unknown>>;
  dayMeta: Array<{ date_key: string; item_count: number }>;
  runs: ReportRun[];
  digests: Array<Record<string, unknown>>;
  totalCount: number;
};

export const getDashboardData = () => adminAction<DashboardData>("dashboard");

export const getRecentReportRuns = ({ data }: { data: { limit: number } }) =>
  adminAction<ReportRun[]>("report-runs", data);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const triggerReport = () => adminAction<Record<string, any>>("trigger-report");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const triggerTopicNewsReport = () => adminAction<Record<string, any>>("trigger-topic");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const triggerTopicNewsImages = () => adminAction<Record<string, any>>("trigger-images");

export const triggerTechNewsEditorial = () =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adminAction<Record<string, any>>("trigger-tech-editorial");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const triggerReportFlow = () => adminAction<Record<string, any>>("trigger-report-flow");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const triggerTechFlow = () => adminAction<Record<string, any>>("trigger-tech-flow");

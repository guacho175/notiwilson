type ReportItem = {
  title: string;
  url: string;
  summary: string;
  category: string;
};

const TELEGRAM_LIMIT = 4_000;

export function escapeTelegramHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function buildReportMessages(items: ReportItem[]): string[] {
  if (items.length === 0) return [];
  const order = ["IA", "Cloud", "Eventos", "Otros"];
  const groups = new Map<string, ReportItem[]>();
  for (const item of items) {
    const category = order.includes(item.category) ? item.category : "Otros";
    groups.set(category, [...(groups.get(category) || []), item]);
  }

  const blocks: string[] = [];
  for (const category of order) {
    const list = groups.get(category);
    if (!list?.length) continue;
    blocks.push(`<b>${escapeTelegramHtml(category)}</b>`);
    for (const item of list) {
      blocks.push(
        `• <b>${escapeTelegramHtml(item.title)}</b>\n` +
          `${escapeTelegramHtml(item.summary)}\n` +
          escapeTelegramHtml(item.url),
      );
    }
  }

  const header = "<b>[Reporte Tecnología]</b>";
  const messages: string[] = [];
  let current = header;
  for (const block of blocks) {
    const next = `${current}\n\n${block}`;
    if (next.length <= TELEGRAM_LIMIT) {
      current = next;
      continue;
    }
    messages.push(current);
    current = `${header}\n\n${block}`;
    while (current.length > TELEGRAM_LIMIT) {
      messages.push(current.slice(0, TELEGRAM_LIMIT));
      current = current.slice(TELEGRAM_LIMIT);
    }
  }
  if (current.trim()) messages.push(current);
  return messages;
}

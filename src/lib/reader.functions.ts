import { publicApiUrl, readPublicJson } from "@/lib/public-news";

export type ReaderArticle = {
  title: string;
  byline: string | null;
  excerpt: string | null;
  content_html: string | null;
  content_text: string | null;
  image_url: string | null;
  status: string;
  error: string | null;
  url: string;
  translated: boolean | null;
};

type PublicReaderResponse = {
  ok: boolean;
  data: { article: ReaderArticle };
  error?: string;
};

export async function getReaderArticle({ data }: { data: { itemId: string } }) {
  const url = publicApiUrl(`/reader/${encodeURIComponent(data.itemId)}`);
  const payload = await readPublicJson<PublicReaderResponse>(url);
  return payload.data;
}

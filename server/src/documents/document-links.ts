import { BadRequestException } from '@nestjs/common';

/** How many external links one document may carry. */
export const MAX_DOCUMENT_LINKS = 10;

export interface DocumentLink {
  url: string;
  label: string;
}

/**
 * Turns the teacher's link list into the stored shape. Blank rows are dropped.
 * A link without a name is labelled with its host. Only http(s) URLs are kept.
 */
export function normalizeDocumentLinks(
  raw: { url?: string; label?: string }[] | undefined | null,
  ownerLabel = 'tài liệu',
): DocumentLink[] {
  if (!raw || raw.length === 0) return [];
  if (raw.length > MAX_DOCUMENT_LINKS) {
    throw new BadRequestException(`Mỗi ${ownerLabel} tối đa ${MAX_DOCUMENT_LINKS} link.`);
  }

  const links: DocumentLink[] = [];
  for (const item of raw) {
    const url = (item?.url ?? '').trim();
    const label = (item?.label ?? '').trim();
    if (!url && !label) continue;
    if (!url) throw new BadRequestException(`Nhập đường dẫn cho mỗi link ${ownerLabel}.`);
    if (url.length > 2000) {
      throw new BadRequestException(`Đường dẫn link ${ownerLabel} tối đa 2000 ký tự.`);
    }

    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new BadRequestException(`Link ${ownerLabel} phải là đường dẫn http hoặc https.`);
    }
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      throw new BadRequestException(`Link ${ownerLabel} phải là đường dẫn http hoặc https.`);
    }
    links.push({ url, label: (label || parsed.hostname).slice(0, 120) });
  }
  return links;
}

/** Links a viewer may see. Locked documents expose none of the URLs. */
export function documentLinksForViewer(stored: unknown, canSee: boolean): DocumentLink[] {
  if (!canSee || !Array.isArray(stored)) return [];
  return stored.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const url = (item as { url?: unknown }).url;
    const label = (item as { label?: unknown }).label;
    if (typeof url !== 'string' || !url || typeof label !== 'string' || !label) return [];
    return [{ url, label }];
  });
}

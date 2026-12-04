export interface PageSelectionResult {
  pages: number[];
  error?: string;
}

export function parsePageSelection(input: string, totalPages: number): PageSelectionResult {
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    return { pages: [], error: 'Document has no pages to select.' };
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return { pages: [], error: 'Enter one or more page numbers or ranges (for example: 1-3, 5).' };
  }

  const tokens = trimmed.split(',').map((t) => t.trim());
  if (tokens.some((t) => t.length === 0)) {
    return {
      pages: [],
      error: 'Remove extra commas in the page selection (for example: 2-5, 8, 10-12).',
    };
  }

  const selectedSet = new Set<number>();

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const page = Number(token);
      if (page < 1 || page > totalPages) {
        return {
          pages: [],
          error: `Page ${page} is out of range. Enter values between 1 and ${totalPages}.`,
        };
      }
      selectedSet.add(page);
      continue;
    }

    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);

      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        return {
          pages: [],
          error: `Range "${token}" is out of bounds. Valid pages are 1 to ${totalPages}.`,
        };
      }

      if (start > end) {
        return {
          pages: [],
          error: `Invalid range "${token}". Start page must be less than or equal to end page.`,
        };
      }

      for (let p = start; p <= end; p++) {
        selectedSet.add(p);
      }
      continue;
    }

    return {
      pages: [],
      error: `Invalid page token "${token}". Use numbers and ranges like 2-5, 8, 10-12.`,
    };
  }

  return {
    pages: Array.from(selectedSet).sort((a, b) => a - b),
  };
}

export function formatPageNumbersSummary(pages: number[], totalPages: number): string {
  if (pages.length === 0) return 'none';
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  if (totalPages > 0 && sorted.length === totalPages && sorted[0] === 1 && sorted[sorted.length - 1] === totalPages) {
    return 'all';
  }

  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = curr;
      prev = curr;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);

  return ranges.join(', ').slice(0, 100);
}


import type { ReactNode } from 'react';

/**
 * Safely renders plain text, simple markdown (**bold**, `code`, lists),
 * and interactive [Page X] citation buttons without using dangerouslySetInnerHTML.
 */
interface RichTextProps {
  text: string;
  onOpenPage?: (pageNumber: number) => void;
  highlightQuery?: string;
}

function renderInline(
  line: string,
  onOpenPage?: (pageNumber: number) => void,
  highlightQuery?: string
): ReactNode[] {
  // Split on [Page X], **bold**, and `code` tokens
  const tokenRegex = /(\[Page\s+\d+\]|\*\*[^*]+\*\*|`[^`]+`)/gi;
  const parts = line.split(tokenRegex);

  return parts.map((part, idx) => {
    const pageMatch = part.match(/^\[Page\s+(\d+)\]$/i);
    if (pageMatch) {
      const pageNum = Number.parseInt(pageMatch[1], 10);
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onOpenPage?.(pageNum)}
          className="inline-flex items-center mx-0.5 px-1.5 py-0.5 rounded bg-brand-100 text-brand-700 hover:bg-brand-200 font-mono text-[12px] font-medium transition-colors tabular-nums"
          title={`Open original PDF at page ${pageNum}`}
        >
          Page {pageNum}
        </button>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {highlightText(part.slice(2, -2), highlightQuery)}
        </strong>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-black/5 font-mono text-[13px] text-ink"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <span key={idx}>{highlightText(part, highlightQuery)}</span>;
  });
}

function highlightText(text: string, rawQuery?: string): ReactNode {
  const query = rawQuery?.trim();
  if (!query || query.length < 2) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const segments = text.split(regex);
  if (segments.length === 1) return text;

  return segments.map((seg, idx) =>
    seg.toLowerCase() === query.toLowerCase() ? (
      <mark key={idx} className="bg-[#FFE0B2] text-ink rounded-sm px-0.5">
        {seg}
      </mark>
    ) : (
      <span key={idx}>{seg}</span>
    )
  );
}

export function RichText({ text, onOpenPage, highlightQuery }: RichTextProps) {
  const lines = text.split('\n');
  const elements: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul key={`${keyPrefix}-ul`} className="my-2.5 space-y-1.5 pl-5 list-disc marker:text-brand-600">
        {listItems.map((item, i) => (
          <li key={i} className="text-[15px] leading-relaxed text-ink">
            {renderInline(item, onOpenPage, highlightQuery)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushList(`empty-${index}`);
      return;
    }

    const pageMarker = trimmed.match(/^---\s*Page\s+(\d+)\s*---$/i);
    if (pageMarker) {
      flushList(`pm-${index}`);
      const pageNum = Number.parseInt(pageMarker[1], 10);
      elements.push(
        <div
          key={`pm-${index}`}
          className="mt-6 mb-3 pb-1.5 border-b border-line flex items-center justify-between gap-4 first:mt-0"
        >
          <span className="font-mono text-xs font-medium text-muted tabular-nums">
            Original PDF · Page {pageNum}
          </span>
          {onOpenPage && (
            <button
              type="button"
              onClick={() => onOpenPage(pageNum)}
              className="text-xs font-medium text-brand-700 hover:underline whitespace-nowrap shrink-0"
            >
              View PDF page {pageNum}
            </button>
          )}
        </div>
      );
      return;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      return;
    }

    flushList(`line-${index}`);

    const headingMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      elements.push(
        <h4 key={`h-${index}`} className="mt-5 mb-2 text-base font-semibold text-ink">
          {renderInline(headingMatch[1], onOpenPage, highlightQuery)}
        </h4>
      );
      return;
    }

    elements.push(
      <p key={`p-${index}`} className="my-2 text-[15px] leading-[1.7] text-ink">
        {renderInline(trimmed, onOpenPage, highlightQuery)}
      </p>
    );
  });

  flushList('end');

  return <div className="max-w-[75ch]">{elements}</div>;
}

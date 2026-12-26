import { Download, X } from 'lucide-react';

interface PdfViewerModalProps {
  isOpen: boolean;
  pageNumber: number;
  fileName: string;
  onClose: () => void;
}

export function PdfViewerModal({
  isOpen,
  pageNumber,
  fileName,
  onClose,
}: PdfViewerModalProps) {
  if (!isOpen) return null;

  const pdfSrc = `/api/pdf/file#page=${Math.max(1, pageNumber)}`;
  const downloadHref = '/api/pdf/file?download=1';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Original PDF Viewer"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[88vh] bg-surface rounded-2xl shadow-xl flex flex-col overflow-hidden border border-line"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-line flex items-center justify-between gap-4 bg-surface">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink truncate">
              {fileName}
            </h2>
            <p className="text-xs text-muted font-mono tabular-nums">
              Showing original PDF · Page {Math.max(1, pageNumber)}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadHref}
              download={fileName}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-brand-700 bg-brand-100 hover:bg-brand-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download PDF
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-muted hover:text-ink hover:bg-black/5 transition-colors"
              aria-label="Close PDF viewer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="flex-1 bg-[#F2F0ED]">
          <iframe
            key={pdfSrc}
            src={pdfSrc}
            title={`Original PDF at page ${pageNumber}`}
            className="w-full h-full border-0"
          />
        </div>
      </div>
    </div>
  );
}

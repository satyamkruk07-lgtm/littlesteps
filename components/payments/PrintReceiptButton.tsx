"use client";

export function PrintReceiptButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center justify-center rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-surface print:hidden"
    >
      Print Demo Receipt
    </button>
  );
}

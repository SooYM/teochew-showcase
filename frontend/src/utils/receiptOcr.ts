import { createWorker } from 'tesseract.js';

export interface ReceiptOcrResult {
  amountRm: number | null;
  rawText: string;
  engine: 'tesseract-wasm' | 'pdf-skipped';
}

/**
 * Parses Malaysian bank-in slip text to extract the primary RM transaction amount.
 */
export function parseRmAmountFromOcrText(text: string): number | null {
  const cleaned = text.replace(/\r/g, '\n');

  // Prioritized patterns: explicit RM / MYR / Amount / Total lines
  const priorityPatterns = [
    /(?:RM|MYR)\s*[:.]?\s*([\d,]+(?:\.\d{2}))/gi,
    /(?:TOTAL|AMOUNT|TRANSFER|PAYMENT|PAID|DEPOSIT|SUM)[^\d\n]{0,20}([\d,]+\.\d{2})/gi,
  ];

  const candidates: number[] = [];
  for (const re of priorityPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(cleaned)) !== null) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0 && val <= 1000000) {
        candidates.push(val);
      }
    }
  }

  if (candidates.length > 0) {
    // Bank slips often list fee (RM 0.00 / RM 0.50) and transfer amount; take max plausible amount
    return Math.max(...candidates);
  }

  // Fallback: any decimal money figure like 1,194.00 or 597.00
  const fallbackRe = /\b(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})\b/g;
  let fm: RegExpExecArray | null;
  while ((fm = fallbackRe.exec(cleaned)) !== null) {
    const val = Number(fm[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val >= 10 && val <= 1000000) {
      candidates.push(val);
    }
  }
  return candidates.length > 0 ? Math.max(...candidates) : null;
}

/**
 * Runs client-side Tesseract WASM OCR on an uploaded bank-in slip image (JPG/PNG/WebP).
 */
export async function scanBankSlipAmount(file: File): Promise<ReceiptOcrResult> {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    return { amountRm: null, rawText: '', engine: 'pdf-skipped' };
  }

  const worker = await createWorker('eng');
  try {
    const { data } = await worker.recognize(file);
    const rawText = (data.text || '').trim();
    const amountRm = parseRmAmountFromOcrText(rawText);
    return {
      amountRm,
      rawText: rawText.slice(0, 1000),
      engine: 'tesseract-wasm',
    };
  } finally {
    await worker.terminate();
  }
}

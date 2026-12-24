/**
 * Server-side binary signature (magic-byte), PDF active-content, image EXIF/metadata
 * stripping, and pluggable malware-scanning interface for private `provider-documents`.
 *
 * Security note:
 * - Magic-byte verification and metadata stripping do NOT prove a file is malware-free.
 * - Actual malware scanning remains explicitly `scan_blocked_unconfigured` until an
 *   external scanning service (e.g. ClamAV daemon / cloud AV webhook) is configured.
 */

export type SupportedDocumentMime =
  | "application/pdf"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

export type MalwareScanStatus =
  | "clean"
  | "infected"
  | "quarantined"
  | "scan_blocked_unconfigured"
  | "error";

export interface MalwareScanResult {
  status: MalwareScanStatus;
  scanner: string;
  quarantined: boolean;
  detail: string;
}

export interface BinaryInspectionResult {
  ok: boolean;
  detectedMime: SupportedDocumentMime | null;
  error?: string;
  cleanBytes: Uint8Array;
  metadataStripped: boolean;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWithBytes(buf: Uint8Array, prefix: number[]): boolean {
  if (buf.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (buf[i] !== prefix[i]) return false;
  }
  return true;
}

function asciiSlice(buf: Uint8Array, start: number, end: number): string {
  const slice = buf.subarray(start, Math.min(end, buf.length));
  return new TextDecoder("latin1").decode(slice);
}

export function detectMagicMime(bytes: Uint8Array): SupportedDocumentMime | null {
  if (bytes.length < 3) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PDF: %PDF-
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (bytes.length >= 8 && startsWithBytes(bytes, PNG_SIGNATURE)) {
    return "image/png";
  }

  // WebP: "RIFF" <4 bytes> "WEBP"
  if (
    bytes.length >= 12 &&
    asciiSlice(bytes, 0, 4) === "RIFF" &&
    asciiSlice(bytes, 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

const UNSAFE_PDF_PATTERNS = [
  /\/JavaScript\b/i,
  /\/JS\b/,
  /\/Launch\b/i,
  /\/OpenAction\b/i,
  /\/RichMedia\b/i,
  /\/EmbeddedFile\b/i,
  /\/SubmitForm\b/i,
  /\/ImportData\b/i,
];

export function inspectPdfStructure(bytes: Uint8Array): string | null {
  if (detectMagicMime(bytes) !== "application/pdf") {
    return "File binary header is not a valid PDF document.";
  }

  const head = asciiSlice(bytes, 0, 32);
  if (!/^%PDF-1\.[0-7]|^%PDF-2\.0/.test(head)) {
    return "Unsupported or malformed PDF header version.";
  }

  const tailWindow = asciiSlice(bytes, Math.max(0, bytes.length - 2048), bytes.length);
  if (!tailWindow.includes("%%EOF")) {
    return "Malformed PDF structure (missing %%EOF marker).";
  }

  // Scan latin1 view for active script/action dictionaries
  const latin1 = new TextDecoder("latin1").decode(bytes);
  for (const pattern of UNSAFE_PDF_PATTERNS) {
    if (pattern.test(latin1)) {
      return "PDF files containing embedded JavaScript, launch actions, or embedded files are rejected for security.";
    }
  }

  return null;
}

/**
 * Strips JPEG APP1-APP15 metadata segments (including EXIF GPS/device headers)
 * and COM (0xFFFE) comment segments while preserving JFIF (APP0) and image scan data.
 */
export function stripJpegMetadata(bytes: Uint8Array): {
  cleanBytes: Uint8Array;
  stripped: boolean;
} {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { cleanBytes: bytes, stripped: false };
  }

  const chunks: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  let pos = 2;
  let stripped = false;

  while (pos + 1 < bytes.length) {
    if (bytes[pos] !== 0xff) {
      // Unexpected stream alignment; return original safely untouched.
      return { cleanBytes: bytes, stripped: false };
    }

    // Skip padding 0xFF bytes
    while (pos + 1 < bytes.length && bytes[pos + 1] === 0xff) {
      pos += 1;
    }
    if (pos + 1 >= bytes.length) break;

    const marker = bytes[pos + 1];

    // Start of Scan (0xDA) or EOI (0xD9): keep remainder verbatim
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(bytes.subarray(pos));
      break;
    }

    // Standalone markers without length (RST0-RST7, TEM)
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(bytes.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }

    if (pos + 3 >= bytes.length) {
      return { cleanBytes: bytes, stripped: false };
    }

    const segLength = (bytes[pos + 2] << 8) | bytes[pos + 3];
    if (segLength < 2 || pos + 2 + segLength > bytes.length) {
      return { cleanBytes: bytes, stripped: false };
    }

    const segEnd = pos + 2 + segLength;
    // Strip APP1..APP15 (EXIF/XMP/IPTC/ICC) and COM (0xFE) segments; retain APP0 (JFIF)
    const shouldStrip = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (shouldStrip) {
      stripped = true;
    } else {
      chunks.push(bytes.subarray(pos, segEnd));
    }
    pos = segEnd;
  }

  if (!stripped) {
    return { cleanBytes: bytes, stripped: false };
  }

  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return { cleanBytes: out, stripped: true };
}

/**
 * Strips PNG `eXIf`, `tEXt`, `zTXt`, `iTXt`, and `tIME` metadata chunks
 * while preserving image rendering chunks (`IHDR`, `PLTE`, `IDAT`, `IEND`, `tRNS`, etc.).
 */
export function stripPngMetadata(bytes: Uint8Array): {
  cleanBytes: Uint8Array;
  stripped: boolean;
} {
  if (!startsWithBytes(bytes, PNG_SIGNATURE)) {
    return { cleanBytes: bytes, stripped: false };
  }

  const STRIP_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let pos = 8;
  let stripped = false;

  while (pos + 12 <= bytes.length) {
    const chunkLen =
      ((bytes[pos] << 24) >>> 0) +
      (bytes[pos + 1] << 16) +
      (bytes[pos + 2] << 8) +
      bytes[pos + 3];
    const chunkType = asciiSlice(bytes, pos + 4, pos + 8);
    const totalChunkLen = 12 + chunkLen;
    if (pos + totalChunkLen > bytes.length) {
      return { cleanBytes: bytes, stripped: false };
    }

    if (STRIP_CHUNKS.has(chunkType)) {
      stripped = true;
    } else {
      kept.push(bytes.subarray(pos, pos + totalChunkLen));
    }

    pos += totalChunkLen;
    if (chunkType === "IEND") break;
  }

  if (!stripped) {
    return { cleanBytes: bytes, stripped: false };
  }

  const totalLen = kept.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of kept) {
    out.set(c, offset);
    offset += c.length;
  }
  return { cleanBytes: out, stripped: true };
}

/**
 * Validates magic bytes against the claimed MIME type, checks PDF structure,
 * and strips EXIF/text metadata from supported JPEG/PNG files.
 */
export function inspectDocumentBinary(
  bytes: Uint8Array,
  claimedMime: string,
): BinaryInspectionResult {
  if (bytes.length <= 0 || bytes.length > 10 * 1024 * 1024) {
    return {
      ok: false,
      detectedMime: null,
      error: "Uploaded binary must be between 1 byte and 10 MB.",
      cleanBytes: bytes,
      metadataStripped: false,
    };
  }

  const detectedMime = detectMagicMime(bytes);
  if (!detectedMime || detectedMime !== claimedMime) {
    return {
      ok: false,
      detectedMime,
      error:
        "File signature does not match the declared document format. Spoofed or corrupted files are rejected.",
      cleanBytes: bytes,
      metadataStripped: false,
    };
  }

  if (detectedMime === "application/pdf") {
    const pdfErr = inspectPdfStructure(bytes);
    if (pdfErr) {
      return {
        ok: false,
        detectedMime,
        error: pdfErr,
        cleanBytes: bytes,
        metadataStripped: false,
      };
    }
    return {
      ok: true,
      detectedMime,
      cleanBytes: bytes,
      metadataStripped: false,
    };
  }

  if (detectedMime === "image/jpeg") {
    const { cleanBytes, stripped } = stripJpegMetadata(bytes);
    return {
      ok: true,
      detectedMime,
      cleanBytes,
      metadataStripped: stripped,
    };
  }

  if (detectedMime === "image/png") {
    const { cleanBytes, stripped } = stripPngMetadata(bytes);
    return {
      ok: true,
      detectedMime,
      cleanBytes,
      metadataStripped: stripped,
    };
  }

  return {
    ok: true,
    detectedMime,
    cleanBytes: bytes,
    metadataStripped: false,
  };
}

export interface MalwareScannerAdapter {
  scan(bytes: Uint8Array, mimeType: SupportedDocumentMime): Promise<MalwareScanResult>;
}

/**
 * Pluggable malware-scan hook. Never claims a file is malware-free when no
 * external scanner endpoint is configured; marks status clearly as `scan_blocked_unconfigured`.
 */
export async function scanDocumentForMalware(
  bytes: Uint8Array,
  mimeType: SupportedDocumentMime,
  customAdapter?: MalwareScannerAdapter | null,
): Promise<MalwareScanResult> {
  if (customAdapter) {
    return await customAdapter.scan(bytes, mimeType);
  }

  const webhookUrl = process.env.MALWARE_SCANNER_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    return {
      status: "scan_blocked_unconfigured",
      scanner: "none",
      quarantined: true,
      detail:
        "External malware scanning is not provisioned; document remains gated behind Admin review.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const bodyCopy = new Uint8Array(bytes.byteLength);
    bodyCopy.set(bytes);
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": mimeType,
        ...(process.env.MALWARE_SCANNER_API_TOKEN?.trim()
          ? {
              Authorization: `Bearer ${process.env.MALWARE_SCANNER_API_TOKEN.trim()}`,
            }
          : {}),
      },
      body: new Blob([bodyCopy], { type: mimeType }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        status: "error",
        scanner: "webhook",
        quarantined: true,
        detail: `Malware scanner returned HTTP ${res.status}.`,
      };
    }

    const payload = (await res.json()) as { clean?: boolean; verdict?: string };
    if (payload.clean === false || payload.verdict === "infected") {
      return {
        status: "infected",
        scanner: "webhook",
        quarantined: true,
        detail: "Malware signature detected by scanner.",
      };
    }

    return {
      status: "clean",
      scanner: "webhook",
      quarantined: false,
      detail: "External malware scan passed.",
    };
  } catch {
    return {
      status: "error",
      scanner: "webhook",
      quarantined: true,
      detail: "Malware scan request timed out or failed.",
    };
  } finally {
    clearTimeout(timer);
  }
}

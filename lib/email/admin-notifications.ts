import "server-only";
import { getRequestOrigin } from "@/lib/auth/origin";
import { DOCUMENT_TYPE_LABELS } from "@/lib/provider/format";
import type { VerificationStatus } from "@/types/auth";
import type { DocumentType } from "@/types/provider";

const DEFAULT_ADMIN_EMAIL = "satyamkruk07@gmail.com";
const RESEND_API_ENDPOINT = "https://api.resend.com/emails";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FETCH_TIMEOUT_MS = 8_000;

export type AdminReviewEmailEventType =
  | "provider_application_submitted"
  | "provider_reverification_required"
  | "daycare_submitted"
  | "daycare_resubmitted"
  | "caregiver_verification_requested"
  | "document_submitted"
  | "document_resubmitted";

interface BaseAdminEventPayload {
  providerId: string;
  providerName: string;
  organizationName: string;
  submittedAt: string;
  status: VerificationStatus | "pending_bg_check" | "draft";
  /** Stable identifier used to build a deterministic Resend Idempotency-Key. */
  eventKey: string;
}

export type AdminReviewEmailEvent =
  | (BaseAdminEventPayload & {
      type: "provider_application_submitted" | "provider_reverification_required";
      licenseNumber?: string | null;
    })
  | (BaseAdminEventPayload & {
      type: "daycare_submitted" | "daycare_resubmitted";
      centerId: string;
      centerName: string;
      city: string;
      state: string;
      totalCapacity: number;
      isPublished: boolean;
    })
  | (BaseAdminEventPayload & {
      type: "caregiver_verification_requested";
      caregiverId: string;
      caregiverName: string;
      caregiverTitle: string;
      centerId: string;
      centerName: string;
    })
  | (BaseAdminEventPayload & {
      type: "document_submitted" | "document_resubmitted";
      documentId: string;
      documentType: DocumentType;
      originalFilename: string;
      centerName?: string | null;
      caregiverName?: string | null;
    });

export interface AdminEmailConfigStatus {
  provider: "resend";
  apiKeyConfigured: boolean;
  emailFromConfigured: boolean;
  recipientEmail: string;
  baseUrlMode: "APP_BASE_URL" | "NEXT_PUBLIC_APP_URL" | "VERCEL_ENV" | "REQUEST_ORIGIN";
  readyToSend: boolean;
}

export interface AdminEmailDispatchResult {
  status: "sent" | "skipped_unconfigured" | "failed";
  idempotencyKey: string;
  messageId?: string;
  adminUrl?: string;
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeBaseUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  const withProto =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function isLocalhostUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function resolveAdminRecipient(): string {
  const configured = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
  if (configured && EMAIL_PATTERN.test(configured)) {
    return configured;
  }
  return DEFAULT_ADMIN_EMAIL;
}

export function getAdminEmailConfigStatus(): AdminEmailConfigStatus {
  const apiKeyConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
  const emailFromConfigured = Boolean(process.env.EMAIL_FROM?.trim());
  const baseUrlMode: AdminEmailConfigStatus["baseUrlMode"] = normalizeBaseUrl(
    process.env.APP_BASE_URL,
  )
    ? "APP_BASE_URL"
    : normalizeBaseUrl(process.env.NEXT_PUBLIC_APP_URL)
      ? "NEXT_PUBLIC_APP_URL"
      : normalizeBaseUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
          normalizeBaseUrl(process.env.VERCEL_URL)
        ? "VERCEL_ENV"
        : "REQUEST_ORIGIN";

  return {
    provider: "resend",
    apiKeyConfigured,
    emailFromConfigured,
    recipientEmail: resolveAdminRecipient(),
    baseUrlMode,
    readyToSend: apiKeyConfigured && emailFromConfigured,
  };
}

async function resolvePublicBaseUrl(): Promise<{
  url: string | null;
  error?: string;
}> {
  const explicitAppUrl = normalizeBaseUrl(process.env.APP_BASE_URL);
  if (explicitAppUrl) {
    return { url: explicitAppUrl };
  }

  const publicAppUrl = normalizeBaseUrl(process.env.NEXT_PUBLIC_APP_URL);
  if (publicAppUrl) {
    return { url: publicAppUrl };
  }

  const vercelProdUrl = normalizeBaseUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  if (vercelProdUrl) {
    return { url: vercelProdUrl };
  }

  const vercelUrl = normalizeBaseUrl(process.env.VERCEL_URL);
  if (vercelUrl) {
    return { url: vercelUrl };
  }

  try {
    const reqOrigin = await getRequestOrigin();
    if (process.env.VERCEL_ENV === "production" && isLocalhostUrl(reqOrigin)) {
      return {
        url: null,
        error:
          "Refusing to generate localhost Admin link in production; set APP_BASE_URL.",
      };
    }
    return { url: reqOrigin.replace(/\/+$/, "") };
  } catch {
    return {
      url: null,
      error: "Unable to resolve application base URL; set APP_BASE_URL.",
    };
  }
}

function formatUtcTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(parsed)} UTC`;
}

function sanitizeIdempotencyKey(rawKey: string): string {
  const cleaned = rawKey.trim().replace(/[^a-zA-Z0-9:._-]/g, "-");
  return cleaned.slice(0, 200);
}

interface EmailTemplateContent {
  subject: string;
  category: string;
  headline: string;
  intro: string;
  ctaLabel: string;
  adminPath: string;
  secondaryPath?: string;
  secondaryLabel?: string;
  details: Array<{ label: string; value: string }>;
  safetyNote: string;
}

function buildEmailContent(event: AdminReviewEmailEvent): EmailTemplateContent {
  const submittedLabel = formatUtcTimestamp(event.submittedAt);

  switch (event.type) {
    case "provider_application_submitted":
      return {
        subject: "[Little Steps] New Provider Application Submitted",
        category: "Provider Verification",
        headline: "New Provider Application",
        intro:
          "A new childcare provider organization has completed onboarding and is awaiting administrative verification on Little Steps.",
        ctaLabel: "Review Request",
        adminPath: `/admin/providers/${event.providerId}`,
        secondaryPath: "/admin/verification",
        secondaryLabel: "Open Verification Queue",
        details: [
          { label: "Organization", value: event.organizationName },
          { label: "Provider", value: event.providerName },
          {
            label: "License Number",
            value: event.licenseNumber?.trim() || "Not provided yet",
          },
          { label: "Current Status", value: String(event.status) },
          { label: "Submitted", value: submittedLabel },
        ],
        safetyNote:
          "Approving a provider enables them to publish daycare centres. Private uploaded credentials remain strictly inside the Admin Document Vault.",
      };

    case "provider_reverification_required":
      return {
        subject: "[Little Steps] Provider Re-Verification Required",
        category: "Provider Re-Verification",
        headline: "Provider Identity Updated",
        intro:
          "A provider updated legal organization or license details. Review the updated record and confirm whether verification should be renewed or adjusted.",
        ctaLabel: "Review Request",
        adminPath: `/admin/providers/${event.providerId}`,
        secondaryPath: "/admin/verification",
        secondaryLabel: "Open Verification Queue",
        details: [
          { label: "Organization", value: event.organizationName },
          { label: "Provider", value: event.providerName },
          {
            label: "License Number",
            value: event.licenseNumber?.trim() || "Not provided",
          },
          { label: "Current Status", value: String(event.status) },
          { label: "Submitted", value: submittedLabel },
        ],
        safetyNote:
          "When identity or license details change after approval or active review, database triggers automatically reset status to pending and unpublish live centres.",
      };

    case "daycare_submitted":
      return {
        subject: "[Little Steps] New Daycare Approval Request",
        category: "Daycare Centre Review",
        headline: "New Daycare Centre Submitted",
        intro:
          "A new daycare centre has been submitted on Little Steps. Please review the centre details, capacity, and publication state.",
        ctaLabel: "Review Request",
        adminPath: `/admin/daycare-centres/${event.centerId}`,
        secondaryPath: `/admin/providers/${event.providerId}`,
        secondaryLabel: "Inspect Owning Provider",
        details: [
          { label: "Daycare Centre", value: event.centerName },
          { label: "Organization", value: event.organizationName },
          { label: "Provider", value: event.providerName },
          { label: "Location", value: `${event.city}, ${event.state}` },
          { label: "Capacity", value: `${event.totalCapacity} children` },
          {
            label: "Current Status",
            value: event.isPublished ? "Published (verified provider)" : "Draft / awaiting review",
          },
          { label: "Submitted", value: submittedLabel },
        ],
        safetyNote:
          "Centres stay hidden from Parent Discovery until both the owning provider is approved and is_published is enabled.",
      };

    case "daycare_resubmitted":
      return {
        subject: "[Little Steps] Daycare Centre Resubmitted for Review",
        category: "Daycare Resubmission",
        headline: "Daycare Corrections Resubmitted",
        intro:
          "A provider updated core daycare details and requested administrative re-review on Little Steps.",
        ctaLabel: "Review Request",
        adminPath: `/admin/daycare-centres/${event.centerId}`,
        secondaryPath: `/admin/providers/${event.providerId}`,
        secondaryLabel: "Inspect Owning Provider",
        details: [
          { label: "Daycare Centre", value: event.centerName },
          { label: "Organization", value: event.organizationName },
          { label: "Provider", value: event.providerName },
          { label: "Location", value: `${event.city}, ${event.state}` },
          { label: "Capacity", value: `${event.totalCapacity} children` },
          {
            label: "Current Status",
            value: event.isPublished ? "Published (review requested)" : "Draft / awaiting review",
          },
          { label: "Submitted", value: submittedLabel },
        ],
        safetyNote:
          "No private child information or internal documents are included in this email.",
      };

    case "caregiver_verification_requested":
      return {
        subject: "[Little Steps] New Caregiver Verification Request",
        category: "Caregiver Verification",
        headline: "New Caregiver Added for Review",
        intro:
          "A provider added a caregiver profile requiring background-check verification inside the Admin Console.",
        ctaLabel: "Review Request",
        adminPath: "/admin/caregivers?bg=unchecked",
        secondaryPath: `/admin/providers/${event.providerId}`,
        secondaryLabel: "Inspect Provider",
        details: [
          { label: "Caregiver", value: `${event.caregiverName} (${event.caregiverTitle})` },
          { label: "Daycare Centre", value: event.centerName },
          { label: "Organization", value: event.organizationName },
          { label: "Provider", value: event.providerName },
          { label: "Current Status", value: "Background check pending admin" },
          { label: "Submitted", value: submittedLabel },
        ],
        safetyNote:
          "Providers cannot self-assign background-check clearance. Only active administrators may toggle is_background_checked.",
      };

    case "document_submitted":
      return {
        subject: "[Little Steps] New Verification Document Uploaded",
        category: "Document Vault Review",
        headline: "New Verification Document",
        intro:
          "A provider uploaded a new verification document to the private Storage bucket. Open the Admin Document Vault to inspect it via a temporary signed URL.",
        ctaLabel: "Review Request",
        adminPath: "/admin/documents?status=pending",
        secondaryPath: `/admin/providers/${event.providerId}`,
        secondaryLabel: "Inspect Provider",
        details: [
          { label: "Document Type", value: DOCUMENT_TYPE_LABELS[event.documentType] },
          { label: "Filename", value: event.originalFilename },
          { label: "Organization", value: event.organizationName },
          { label: "Provider", value: event.providerName },
          ...(event.centerName ? [{ label: "Centre", value: event.centerName }] : []),
          ...(event.caregiverName ? [{ label: "Caregiver", value: event.caregiverName }] : []),
          { label: "Current Status", value: String(event.status) },
          { label: "Submitted", value: submittedLabel },
        ],
        safetyNote:
          "For child safety and privacy, no attachments or signed file URLs are included in email notifications. View files only inside the authenticated Admin Document Vault.",
      };

    case "document_resubmitted":
      return {
        subject: "[Little Steps] Rejected Verification Document Resubmitted",
        category: "Document Resubmission",
        headline: "Document Resubmitted After Rejection",
        intro:
          "A provider replaced a previously rejected verification document and queued it for fresh review in the private Document Vault.",
        ctaLabel: "Review Request",
        adminPath: "/admin/documents?status=pending",
        secondaryPath: `/admin/providers/${event.providerId}`,
        secondaryLabel: "Inspect Provider",
        details: [
          { label: "Document Type", value: DOCUMENT_TYPE_LABELS[event.documentType] },
          { label: "Filename", value: event.originalFilename },
          { label: "Organization", value: event.organizationName },
          { label: "Provider", value: event.providerName },
          ...(event.centerName ? [{ label: "Centre", value: event.centerName }] : []),
          ...(event.caregiverName ? [{ label: "Caregiver", value: event.caregiverName }] : []),
          { label: "Current Status", value: "pending (resubmitted)" },
          { label: "Submitted", value: submittedLabel },
        ],
        safetyNote:
          "For child safety and privacy, no attachments or signed file URLs are included in email notifications. View files only inside the authenticated Admin Document Vault.",
      };
  }
}

function renderHtmlEmail(
  content: EmailTemplateContent,
  reviewUrl: string,
  secondaryUrl: string | null,
): string {
  const detailRowsHtml = content.details
    .map(
      (row) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #EFE5D8;color:#50586C;font-size:13px;font-weight:600;width:36%;vertical-align:top;">
          ${escapeHtml(row.label)}
        </td>
        <td style="padding:10px 0 10px 12px;border-bottom:1px solid #EFE5D8;color:#1D2332;font-size:13px;font-weight:500;vertical-align:top;word-break:break-word;">
          ${escapeHtml(row.value)}
        </td>
      </tr>`,
    )
    .join("");

  const secondaryHtml = secondaryUrl
    ? `<p style="margin:14px 0 0;font-size:12px;color:#50586C;">
        Or <a href="${escapeHtml(secondaryUrl)}" style="color:#1D2332;font-weight:600;text-decoration:underline;">${escapeHtml(content.secondaryLabel ?? "open related view")}</a>.
      </p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(content.subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#FAF4EC;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1D2332;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#FAF4EC;padding:28px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#FFFDF9;border:1px solid #EAE0D3;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="background-color:#1D2332;padding:22px 28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="font-size:18px;font-weight:700;color:#FFFDF9;letter-spacing:-0.01em;">
                      Little Steps
                    </td>
                    <td align="right" style="font-family:monospace;font-size:11px;font-weight:600;color:#BFEAD8;text-transform:uppercase;letter-spacing:0.06em;">
                      Admin Alert
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <span style="display:inline-block;background-color:#FDE6DC;color:#8A3B24;font-family:monospace;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;padding:5px 12px;border-radius:999px;">
                  ${escapeHtml(content.category)}
                </span>
                <h1 style="margin:14px 0 8px;font-size:22px;line-height:1.25;color:#1D2332;font-weight:700;">
                  ${escapeHtml(content.headline)}
                </h1>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#50586C;">
                  ${escapeHtml(content.intro)}
                </p>

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #EFE5D8;margin-bottom:24px;">
                  ${detailRowsHtml}
                </table>

                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="border-radius:999px;background-color:#1D2332;">
                      <a href="${escapeHtml(reviewUrl)}" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:#FFFDF9;text-decoration:none;border-radius:999px;">
                        ${escapeHtml(content.ctaLabel)} &rarr;
                      </a>
                    </td>
                  </tr>
                </table>
                ${secondaryHtml}

                <div style="margin-top:24px;padding:14px 16px;background-color:#FFF6EC;border:1px solid #EFE1CE;border-radius:12px;font-size:12px;line-height:1.5;color:#50586C;">
                  ${escapeHtml(content.safetyNote)}
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;background-color:#F7EFE5;font-size:11px;line-height:1.5;color:#50586C;">
                You are receiving this message because you are the configured Little Steps administrator. Direct review link:
                <br />
                <a href="${escapeHtml(reviewUrl)}" style="color:#1D2332;word-break:break-all;">${escapeHtml(reviewUrl)}</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function renderTextEmail(
  content: EmailTemplateContent,
  reviewUrl: string,
  secondaryUrl: string | null,
): string {
  const lines = [
    `LITTLE STEPS — ${content.category.toUpperCase()}`,
    "",
    content.headline,
    "",
    content.intro,
    "",
    ...content.details.map((row) => `${row.label}: ${row.value}`),
    "",
    `${content.ctaLabel}: ${reviewUrl}`,
    ...(secondaryUrl
      ? [`${content.secondaryLabel ?? "Related View"}: ${secondaryUrl}`]
      : []),
    "",
    content.safetyNote,
  ];
  return lines.join("\n");
}

/**
 * Dispatches an automated email alert to the server-configured Admin address
 * via Resend's REST API using deterministic idempotency keys.
 *
 * Security invariants:
 * - Server-only module (`import "server-only"`).
 * - Never trusts client-provided recipient addresses.
 * - Never attaches private documents, signed URLs, or child personal data.
 * - Never throws on provider failure so committed database records remain intact.
 */
export async function sendAdminNotificationEmail(
  event: AdminReviewEmailEvent,
): Promise<AdminEmailDispatchResult> {
  const idempotencyKey = sanitizeIdempotencyKey(`ls:${event.type}:${event.eventKey}`);
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const to = resolveAdminRecipient();

  if (!apiKey || !from) {
    console.warn(
      `[LittleSteps:AdminEmail] Skipped (${event.type}, key=${idempotencyKey}): RESEND_API_KEY or EMAIL_FROM is not configured.`,
    );
    return {
      status: "skipped_unconfigured",
      idempotencyKey,
      error: "Transactional email credentials (RESEND_API_KEY / EMAIL_FROM) are not configured.",
    };
  }

  const baseResult = await resolvePublicBaseUrl();
  if (!baseResult.url) {
    console.error(
      `[LittleSteps:AdminEmail] Aborted (${event.type}, key=${idempotencyKey}): ${baseResult.error}`,
    );
    return {
      status: "failed",
      idempotencyKey,
      error: baseResult.error ?? "Unable to resolve public base URL.",
    };
  }

  const content = buildEmailContent(event);
  const adminUrl = `${baseResult.url}${content.adminPath}`;
  const secondaryUrl = content.secondaryPath
    ? `${baseResult.url}${content.secondaryPath}`
    : null;

  const html = renderHtmlEmail(content, adminUrl, secondaryUrl);
  const text = renderTextEmail(content, adminUrl, secondaryUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(RESEND_API_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: content.subject,
        html,
        text,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let providerReason = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { message?: string; name?: string };
        if (body?.message) {
          providerReason = `${providerReason}: ${body.message}`;
        }
      } catch {
        // Ignore unparseable error body; retain HTTP status code.
      }
      console.error(
        `[LittleSteps:AdminEmail] Delivery failed (${event.type}, key=${idempotencyKey}): ${providerReason}`,
      );
      return {
        status: "failed",
        idempotencyKey,
        adminUrl,
        error: providerReason,
      };
    }

    const data = (await response.json()) as { id?: string };
    console.info(
      `[LittleSteps:AdminEmail] Accepted by Resend (${event.type}, key=${idempotencyKey}, id=${data.id ?? "unknown"}).`,
    );
    return {
      status: "sent",
      idempotencyKey,
      messageId: data.id,
      adminUrl,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Network error while contacting email provider.";
    console.error(
      `[LittleSteps:AdminEmail] Request error (${event.type}, key=${idempotencyKey}): ${message}`,
    );
    return {
      status: "failed",
      idempotencyKey,
      adminUrl,
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

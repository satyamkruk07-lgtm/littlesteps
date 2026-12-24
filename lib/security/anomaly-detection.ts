import type { SecurityEventCategory } from "@/lib/security/audit-log";

export interface AnomalyRule {
  category: SecurityEventCategory;
  threshold: number;
  windowMinutes: number;
  severity: "medium" | "high" | "critical";
  description: string;
}

export const SECURITY_ANOMALY_RULES: readonly AnomalyRule[] = [
  {
    category: "auth_failed",
    threshold: 15,
    windowMinutes: 10,
    severity: "high",
    description: "Repeated login authentication failures indicating credential stuffing.",
  },
  {
    category: "rate_limit_blocked",
    threshold: 10,
    windowMinutes: 5,
    severity: "medium",
    description: "Sustained rate-limit blocks across auth, search, booking, or payment flows.",
  },
  {
    category: "payment_abuse_blocked",
    threshold: 5,
    windowMinutes: 15,
    severity: "high",
    description: "Repeated demo payment ceiling or idempotency target violations.",
  },
  {
    category: "signed_url_denied",
    threshold: 5,
    windowMinutes: 10,
    severity: "high",
    description: "Unauthorized attempts to generate signed URLs for verification documents.",
  },
  {
    category: "inactive_admin_blocked",
    threshold: 1,
    windowMinutes: 15,
    severity: "critical",
    description: "Access attempt by a deactivated administrator identity.",
  },
  {
    category: "host_validation_rejected",
    threshold: 3,
    windowMinutes: 15,
    severity: "high",
    description: "Suspicious Host / X-Forwarded-Host header spoofing attempts.",
  },
];

export interface AnomalySampleEvent {
  category: SecurityEventCategory;
  timestampMs: number;
}

export interface DetectedAnomaly {
  rule: AnomalyRule;
  observedCount: number;
}

/**
 * Pure threshold evaluator for offline tests and scheduled SIEM/cron log analysis.
 * Does not pretend real-time alerting is active without an external webhook/SIEM sink.
 */
export function evaluateSecurityAnomalies(
  events: readonly AnomalySampleEvent[],
  nowMs: number = Date.now(),
): DetectedAnomaly[] {
  const triggered: DetectedAnomaly[] = [];

  for (const rule of SECURITY_ANOMALY_RULES) {
    const cutoff = nowMs - rule.windowMinutes * 60 * 1000;
    const count = events.filter(
      (ev) => ev.category === rule.category && ev.timestampMs >= cutoff && ev.timestampMs <= nowMs,
    ).length;
    if (count >= rule.threshold) {
      triggered.push({ rule, observedCount: count });
    }
  }

  return triggered;
}

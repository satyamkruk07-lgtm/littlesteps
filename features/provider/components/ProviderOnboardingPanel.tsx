"use client";

import { useActionState, useId, useState } from "react";
import {
  saveProviderApplicationAction,
  type ProviderOnboardingActionState,
} from "@/features/provider/actions";
import {
  validateProviderApplicationInput,
  type FieldErrors,
} from "@/lib/auth/validation";
import type { ProviderProfileRecord, VerificationStatus } from "@/types/auth";

export interface ProviderOnboardingPanelProps {
  providerProfile: ProviderProfileRecord | null;
}

const INITIAL_STATE: ProviderOnboardingActionState = { status: "idle" };

const STATUS_BADGE: Record<
  VerificationStatus,
  { label: string; toneClass: string; helper: string }
> = {
  pending: {
    label: "Pending Admin Verification",
    toneClass: "border-[#E9C98E] bg-sun-soft text-[#6D4E10]",
    helper:
      "Your application has been recorded cleanly. Daycare centers remain private until a platform administrator approves verification.",
  },
  under_review: {
    label: "Under Administrative Review",
    toneClass: "border-[#AFCDE9] bg-sky-soft text-[#26547F]",
    helper:
      "An administrator is currently reviewing your provider credentials.",
  },
  approved: {
    label: "Verified Provider",
    toneClass: "border-[#9CD5BE] bg-mint-soft text-[#1E543E]",
    helper:
      "Verification approved. Changing legal organization name or license number triggers automatic re-verification.",
  },
  rejected: {
    label: "Updates Required",
    toneClass: "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]",
    helper:
      "Please update your organization or license details below before publishing centers.",
  },
  suspended: {
    label: "Suspended",
    toneClass: "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]",
    helper:
      "Provider publishing is paused pending administrative review.",
  },
};

export function ProviderOnboardingPanel({
  providerProfile,
}: ProviderOnboardingPanelProps) {
  const orgId = useId();
  const licenseId = useId();
  const bioId = useId();

  const [state, formAction, isPending] = useActionState(
    saveProviderApplicationAction,
    INITIAL_STATE,
  );
  const [clientErrors, setClientErrors] = useState<
    FieldErrors<"organizationName" | "licenseNumber" | "bio">
  >({});

  const errors = {
    organizationName:
      clientErrors.organizationName ?? state.fieldErrors?.organizationName,
    licenseNumber: clientErrors.licenseNumber ?? state.fieldErrors?.licenseNumber,
    bio: clientErrors.bio ?? state.fieldErrors?.bio,
  };

  const currentStatus: VerificationStatus =
    providerProfile?.verification_status ?? "pending";
  const statusInfo = STATUS_BADGE[currentStatus];

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const result = validateProviderApplicationInput({
      organizationName: data.get("organizationName"),
      licenseNumber: data.get("licenseNumber"),
      bio: data.get("bio"),
    });

    if (!result.ok) {
      event.preventDefault();
      setClientErrors(result.fieldErrors);
      return;
    }

    setClientErrors({});
  };

  return (
    <div className="space-y-6">
      {/* Verification Status Summary */}
      <div className="rounded-[1.5rem] border border-foreground/10 bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-xs font-semibold tracking-wider text-foreground-muted uppercase">
            Verification Workflow Status
          </p>
          <span
            className={`inline-flex items-center rounded-full border px-3.5 py-1 font-mono text-xs font-semibold ${statusInfo.toneClass}`}
          >
            {providerProfile ? statusInfo.label : "Onboarding Details Needed"}
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
          {providerProfile
            ? statusInfo.helper
            : "Submit your organization name and license details below to create your pending provider verification record."}
        </p>

        {providerProfile?.rejection_reason ? (
          <div className="mt-3 rounded-xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-2.5 text-xs text-[#8A2C1D]">
            <strong className="font-semibold">Reviewer note:</strong>{" "}
            {providerProfile.rejection_reason}
          </div>
        ) : null}
      </div>

      {/* Onboarding Form */}
      <form action={formAction} onSubmit={handleSubmit} noValidate className="space-y-4">
        {state.status === "saved" && state.message ? (
          <div
            role="status"
            className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-sm font-medium text-[#1E543E]"
          >
            {state.message}
          </div>
        ) : null}

        {state.status === "error" && state.message ? (
          <div
            role="alert"
            className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm font-medium text-[#8A2C1D]"
          >
            {state.message}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={orgId} className="block text-sm font-medium text-foreground">
              Organization name
            </label>
            <input
              id={orgId}
              name="organizationName"
              type="text"
              required
              defaultValue={providerProfile?.organization_name ?? ""}
              placeholder="e.g., Willow Creek Childcare"
              aria-invalid={Boolean(errors.organizationName)}
              className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
                errors.organizationName
                  ? "border-[#C94B38] focus:outline-[#C94B38]"
                  : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
              }`}
            />
            {errors.organizationName ? (
              <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
                {errors.organizationName}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor={licenseId} className="block text-sm font-medium text-foreground">
              State license number{" "}
              <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id={licenseId}
              name="licenseNumber"
              type="text"
              defaultValue={providerProfile?.license_number ?? ""}
              placeholder="License identifier"
              aria-invalid={Boolean(errors.licenseNumber)}
              className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
                errors.licenseNumber
                  ? "border-[#C94B38] focus:outline-[#C94B38]"
                  : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
              }`}
            />
            {errors.licenseNumber ? (
              <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
                {errors.licenseNumber}
              </p>
            ) : null}
          </div>
        </div>

        <div>
          <label htmlFor={bioId} className="block text-sm font-medium text-foreground">
            Center overview <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <textarea
            id={bioId}
            name="bio"
            rows={3}
            defaultValue={providerProfile?.bio ?? ""}
            placeholder="Describe your childcare philosophy, operating schedule, and age groups served."
            aria-invalid={Boolean(errors.bio)}
            className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
              errors.bio
                ? "border-[#C94B38] focus:outline-[#C94B38]"
                : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
            }`}
          />
          {errors.bio ? (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
              {errors.bio}
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center justify-center rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background shadow-2xs transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60"
        >
          {isPending
            ? "Saving…"
            : providerProfile
              ? "Update Onboarding Details"
              : "Submit Provider Application"}
        </button>
      </form>
    </div>
  );
}

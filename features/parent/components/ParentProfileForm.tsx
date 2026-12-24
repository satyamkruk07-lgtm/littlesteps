"use client";

import { useActionState, useId, useState } from "react";
import {
  updateParentProfileAction,
  type ParentProfileActionState,
} from "@/features/parent/actions";
import { validateParentProfileExtended } from "@/lib/parent/validation";
import { isAllowedAvatarUrl } from "@/lib/security/avatar-url";
import { getInitials } from "@/lib/parent/format";
import type { FieldErrors } from "@/lib/auth/validation";

export interface ParentProfileFormProps {
  initialFullName: string;
  initialPhone: string | null;
  initialCity: string | null;
  initialAvatarUrl?: string | null;
}

const INITIAL_STATE: ParentProfileActionState = { status: "idle" };

export function ParentProfileForm({
  initialFullName,
  initialPhone,
  initialCity,
  initialAvatarUrl = null,
}: ParentProfileFormProps) {
  const fullNameId = useId();
  const phoneId = useId();
  const cityId = useId();
  const avatarId = useId();

  const [state, formAction, isPending] = useActionState(
    updateParentProfileAction,
    INITIAL_STATE,
  );
  const [clientErrors, setClientErrors] = useState<
    FieldErrors<"fullName" | "phone" | "city" | "avatarUrl">
  >({});
  const [previewUrl, setPreviewUrl] = useState(initialAvatarUrl ?? "");
  const [previewFailed, setPreviewFailed] = useState(false);

  const errors = {
    fullName: clientErrors.fullName ?? state.fieldErrors?.fullName,
    phone: clientErrors.phone ?? state.fieldErrors?.phone,
    city: clientErrors.city ?? state.fieldErrors?.city,
    avatarUrl: clientErrors.avatarUrl ?? state.fieldErrors?.avatarUrl,
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const result = validateParentProfileExtended({
      fullName: data.get("fullName"),
      phone: data.get("phone"),
      city: data.get("city"),
      avatarUrl: data.get("avatarUrl"),
    });

    if (!result.ok) {
      event.preventDefault();
      setClientErrors(result.fieldErrors);
      return;
    }
    setClientErrors({});
  };

  const showImg = isAllowedAvatarUrl(previewUrl) && previewUrl.length > 0 && !previewFailed;

  return (
    <form action={formAction} onSubmit={handleSubmit} noValidate className="space-y-5">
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

      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-foreground/8 bg-surface/65 p-4">
        {showImg ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt="Avatar preview"
            onError={() => setPreviewFailed(true)}
            className="h-16 w-16 shrink-0 rounded-2xl object-cover border border-foreground/12 bg-background"
          />
        ) : (
          <div
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-mint-soft text-lg font-bold text-[#1E543E]"
            aria-hidden="true"
          >
            {getInitials(initialFullName, "PA")}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <label htmlFor={avatarId} className="block text-sm font-medium text-foreground">
            Avatar image URL{" "}
            <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <input
            id={avatarId}
            name="avatarUrl"
            type="text"
            defaultValue={initialAvatarUrl ?? ""}
            onChange={(e) => {
              setPreviewUrl(e.target.value.trim());
              setPreviewFailed(false);
            }}
            placeholder="/avatars/parent-sun.png (or leave blank)"
            aria-invalid={Boolean(errors.avatarUrl)}
            className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2 text-sm text-foreground shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
              errors.avatarUrl
                ? "border-[#C94B38] focus:outline-[#C94B38]"
                : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
            }`}
          />
          <p className="mt-1 text-[11px] text-foreground-muted">
            Trusted Little Steps Storage PNG/JPEG/WebP URL or `/avatars/...` preset only (third-party external hosts blocked).
          </p>
          {errors.avatarUrl ? (
            <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
              {errors.avatarUrl}
            </p>
          ) : null}
        </div>
      </div>

      <div>
        <label htmlFor={fullNameId} className="block text-sm font-medium text-foreground">
          Full name
        </label>
        <input
          id={fullNameId}
          name="fullName"
          type="text"
          defaultValue={initialFullName}
          required
          aria-invalid={Boolean(errors.fullName)}
          className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
            errors.fullName
              ? "border-[#C94B38] focus:outline-[#C94B38]"
              : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
          }`}
        />
        {errors.fullName ? (
          <p role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
            {errors.fullName}
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={phoneId} className="block text-sm font-medium text-foreground">
            Contact phone{" "}
            <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <input
            id={phoneId}
            name="phone"
            type="tel"
            defaultValue={initialPhone ?? ""}
            placeholder="+1 (555) 234-5678"
            aria-invalid={Boolean(errors.phone)}
            className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
              errors.phone
                ? "border-[#C94B38] focus:outline-[#C94B38]"
                : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
            }`}
          />
          <p className="mt-1 text-[11px] text-foreground-muted">
            Shared with a center only after a booking is accepted.
          </p>
          {errors.phone ? (
            <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
              {errors.phone}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor={cityId} className="block text-sm font-medium text-foreground">
            City <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <input
            id={cityId}
            name="city"
            type="text"
            defaultValue={initialCity ?? ""}
            placeholder="Your city"
            aria-invalid={Boolean(errors.city)}
            className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
              errors.city
                ? "border-[#C94B38] focus:outline-[#C94B38]"
                : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
            }`}
          />
          {errors.city ? (
            <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
              {errors.city}
            </p>
          ) : null}
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex items-center justify-center rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background shadow-2xs transition hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60"
      >
        {isPending ? "Saving…" : "Save Changes"}
      </button>
    </form>
  );
}

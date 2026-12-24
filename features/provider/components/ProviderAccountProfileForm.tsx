"use client";

import { useActionState, useId, useState } from "react";
import {
  updateProviderContactProfileAction,
  type ProviderActionState,
} from "@/features/provider/actions";
import { validateParentProfileExtended } from "@/lib/parent/validation";

export interface ProviderAccountProfileFormProps {
  initialFullName: string;
  initialPhone: string | null;
  initialCity: string | null;
  initialAvatarUrl: string | null;
}

const INITIAL_STATE: ProviderActionState = { status: "idle" };

export function ProviderAccountProfileForm({
  initialFullName,
  initialPhone,
  initialCity,
  initialAvatarUrl,
}: ProviderAccountProfileFormProps) {
  const nameId = useId();
  const phoneId = useId();
  const cityId = useId();
  const avatarId = useId();

  const [state, formAction, isPending] = useActionState(
    updateProviderContactProfileAction,
    INITIAL_STATE,
  );
  const [clientErrors, setClientErrors] = useState<
    Record<string, string | undefined>
  >({});

  const errors = { ...state.fieldErrors, ...clientErrors };

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        const fd = new FormData(e.currentTarget);
        const res = validateParentProfileExtended({
          fullName: fd.get("fullName"),
          phone: fd.get("phone"),
          city: fd.get("city"),
          avatarUrl: fd.get("avatarUrl"),
        });
        if (!res.ok) {
          e.preventDefault();
          setClientErrors(res.fieldErrors);
        } else {
          setClientErrors({});
        }
      }}
      noValidate
      className="space-y-4"
    >
      {state.status === "success" && state.message ? (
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
          <label htmlFor={nameId} className="block text-xs font-semibold text-foreground">
            Primary contact name
          </label>
          <input
            id={nameId}
            name="fullName"
            type="text"
            defaultValue={initialFullName}
            required
            className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.fullName ? (
            <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
              {errors.fullName}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor={phoneId} className="block text-xs font-semibold text-foreground">
            Contact phone <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <input
            id={phoneId}
            name="phone"
            type="tel"
            defaultValue={initialPhone ?? ""}
            placeholder="+1 (555) 234-5678"
            className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.phone ? (
            <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
              {errors.phone}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={cityId} className="block text-xs font-semibold text-foreground">
            City <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <input
            id={cityId}
            name="city"
            type="text"
            defaultValue={initialCity ?? ""}
            className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.city ? (
            <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
              {errors.city}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor={avatarId} className="block text-xs font-semibold text-foreground">
            Avatar path or trusted Storage URL <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <input
            id={avatarId}
            name="avatarUrl"
            type="text"
            defaultValue={initialAvatarUrl ?? ""}
            placeholder="/avatars/provider-care.png (or leave blank)"
            className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.avatarUrl ? (
            <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
              {errors.avatarUrl}
            </p>
          ) : null}
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-60"
      >
        {isPending ? "Saving…" : "Save Contact Profile"}
      </button>
    </form>
  );
}

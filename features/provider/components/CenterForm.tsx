"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { TrashIcon } from "@/components/parent/ParentIcons";
import {
  createDaycareCenterAction,
  deleteDaycareCenterAction,
  updateDaycareCenterAction,
  type ProviderActionState,
} from "@/features/provider/actions";
import { slugifyCenterName } from "@/lib/provider/format";
import { resolveLocationQuery } from "@/lib/location/geo";
import { validateDaycareCenterInput } from "@/lib/provider/validation";
import type { VerificationStatus } from "@/types/auth";
import type { DaycareCenterSummary } from "@/types/parent";

export interface CenterFormProps {
  mode: "create" | "edit";
  providerVerificationStatus: VerificationStatus;
  initialCenter?: DaycareCenterSummary;
}

const INITIAL_STATE: ProviderActionState = { status: "idle" };

export function CenterForm({
  mode,
  providerVerificationStatus,
  initialCenter,
}: CenterFormProps) {
  const router = useRouter();
  const isVerified = providerVerificationStatus === "approved";

  const [name, setName] = useState(initialCenter?.name ?? "");
  const [slug, setSlug] = useState(initialCenter?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [cityInput, setCityInput] = useState(initialCenter?.city ?? "");
  const [latitudeInput, setLatitudeInput] = useState(
    initialCenter?.latitude !== null && initialCenter?.latitude !== undefined
      ? String(initialCenter.latitude)
      : "",
  );
  const [longitudeInput, setLongitudeInput] = useState(
    initialCenter?.longitude !== null && initialCenter?.longitude !== undefined
      ? String(initialCenter.longitude)
      : "",
  );
  const [clientErrors, setClientErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteFeedback, setDeleteFeedback] = useState<string | null>(null);
  const [isDeleting, startDelete] = useTransition();

  const [state, formAction, isPending] = useActionState(
    mode === "create" ? createDaycareCenterAction : updateDaycareCenterAction,
    INITIAL_STATE,
  );

  const errors = { ...state.fieldErrors, ...clientErrors };

  const handleDelete = () => {
    if (!initialCenter) return;
    startDelete(async () => {
      const res = await deleteDaycareCenterAction(initialCenter.id);
      if (res.status === "success") {
        router.push("/provider/daycare-centres");
      } else {
        setDeleteFeedback(res.message ?? "Unable to delete daycare centre.");
        setConfirmDelete(false);
      }
    });
  };

  return (
    <div className="space-y-6">
      <form
        action={formAction}
        onSubmit={(e) => {
          const fd = new FormData(e.currentTarget);
          const res = validateDaycareCenterInput({
            name: fd.get("name"),
            slug: fd.get("slug"),
            description: fd.get("description"),
            addressLine1: fd.get("addressLine1"),
            addressLine2: fd.get("addressLine2"),
            city: fd.get("city"),
            state: fd.get("state"),
            postalCode: fd.get("postalCode"),
            country: fd.get("country"),
            latitude: fd.get("latitude"),
            longitude: fd.get("longitude"),
            contactPhone: fd.get("contactPhone"),
            contactEmail: fd.get("contactEmail"),
            is247: fd.get("is247"),
            offersDayCare: fd.get("offersDayCare") ?? "false",
            offersNightCare: fd.get("offersNightCare"),
            offersEmergencyCare: fd.get("offersEmergencyCare"),
            dayStartTime: fd.get("dayStartTime"),
            dayEndTime: fd.get("dayEndTime"),
            nightStartTime: fd.get("nightStartTime"),
            nightEndTime: fd.get("nightEndTime"),
            emergencyContactNote: fd.get("emergencyContactNote"),
            minAgeMonths: fd.get("minAgeMonths"),
            maxAgeMonths: fd.get("maxAgeMonths"),
            totalCapacity: fd.get("totalCapacity"),
            isPublished: fd.get("isPublished"),
          });
          if (!res.ok) {
            e.preventDefault();
            setClientErrors(res.fieldErrors);
          } else {
            setClientErrors({});
          }
        }}
        noValidate
        className="rounded-[1.75rem] border border-foreground/8 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.2)] sm:p-8 space-y-5"
      >
        {mode === "edit" && initialCenter ? (
          <input type="hidden" name="centerId" value={initialCenter.id} />
        ) : null}

        {state.status === "success" && state.message ? (
          <div
            role="status"
            className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-sm font-medium text-[#1E543E]"
          >
            <p>{state.message}</p>
            {mode === "create" && state.createdId ? (
              <Link
                href={`/provider/daycare-centres/${state.createdId}`}
                className="mt-1.5 inline-block text-xs font-bold underline underline-offset-2"
              >
                Open Centre Settings →
              </Link>
            ) : null}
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

        {deleteFeedback ? (
          <div
            role="alert"
            className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm font-medium text-[#8A2C1D]"
          >
            {deleteFeedback}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="center-name" className="block text-xs font-semibold text-foreground">
              Centre name <span className="text-[#B83B28]">*</span>
            </label>
            <input
              id="center-name"
              name="name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                const v = e.target.value;
                setName(v);
                if (!slugTouched) setSlug(slugifyCenterName(v));
              }}
              placeholder="e.g., Willow Creek Campus"
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.name ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.name}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="center-slug" className="block text-xs font-semibold text-foreground">
              URL slug <span className="text-[#B83B28]">*</span>
            </label>
            <input
              id="center-slug"
              name="slug"
              type="text"
              required
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value.toLowerCase());
              }}
              placeholder="willow-creek-campus"
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 font-mono text-sm text-foreground"
            />
            {errors.slug ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.slug}
              </p>
            ) : null}
          </div>
        </div>

        <div>
          <label htmlFor="center-desc" className="block text-xs font-semibold text-foreground">
            Description &amp; philosophy{" "}
            <span className="font-normal text-foreground-muted">(optional)</span>
          </label>
          <textarea
            id="center-desc"
            name="description"
            rows={3}
            maxLength={2000}
            defaultValue={initialCenter?.description ?? ""}
            placeholder="Describe daily routines, outdoor spaces, and facilities…"
            className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          <p className="mt-1 text-[11px] text-foreground-muted">
            Public descriptions require administrator approval before appearing to families.
            Editing a description keeps any previously approved public text unchanged until
            the update is approved. Never include personal phone numbers, emails, or child details.
          </p>
          {initialCenter?.description_moderation_status ? (
            <p className="mt-1 font-mono text-[11px] text-foreground-muted">
              Description moderation status:{" "}
              <strong className="text-foreground">
                {initialCenter.description_moderation_status}
              </strong>
              {initialCenter.description_rejection_reason
                ? ` — ${initialCenter.description_rejection_reason}`
                : ""}
            </p>
          ) : null}
          {errors.description ? (
            <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
              {errors.description}
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="center-addr1" className="block text-xs font-semibold text-foreground">
              Street address <span className="text-[#B83B28]">*</span>
            </label>
            <input
              id="center-addr1"
              name="addressLine1"
              type="text"
              required
              defaultValue={initialCenter?.address_line1 ?? ""}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.addressLine1 ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.addressLine1}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="center-addr2" className="block text-xs font-semibold text-foreground">
              Suite / Building{" "}
              <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id="center-addr2"
              name="addressLine2"
              type="text"
              defaultValue={initialCenter?.address_line2 ?? ""}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="center-city" className="block text-xs font-semibold text-foreground">
              City <span className="text-[#B83B28]">*</span>
            </label>
            <input
              id="center-city"
              name="city"
              type="text"
              required
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.city ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.city}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="center-state" className="block text-xs font-semibold text-foreground">
              State / Region <span className="text-[#B83B28]">*</span>
            </label>
            <input
              id="center-state"
              name="state"
              type="text"
              required
              defaultValue={initialCenter?.state ?? ""}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.state ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.state}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="center-postal" className="block text-xs font-semibold text-foreground">
              Postal code <span className="text-[#B83B28]">*</span>
            </label>
            <input
              id="center-postal"
              name="postalCode"
              type="text"
              required
              defaultValue={initialCenter?.postal_code ?? ""}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.postalCode ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.postalCode}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="center-country" className="block text-xs font-semibold text-foreground">
              Country
            </label>
            <input
              id="center-country"
              name="country"
              type="text"
              defaultValue={initialCenter?.country ?? "US"}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
          </div>
        </div>

        <div className="grid gap-4 rounded-2xl border border-foreground/8 bg-surface/55 p-4 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-4">
            <label htmlFor="center-lat" className="block text-xs font-semibold text-foreground">
              Latitude <span className="font-normal text-foreground-muted">(optional, protected)</span>
            </label>
            <input
              id="center-lat"
              name="latitude"
              type="text"
              inputMode="decimal"
              value={latitudeInput}
              onChange={(e) => setLatitudeInput(e.target.value)}
              placeholder="e.g. 12.9716"
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-sm text-foreground"
            />
            {errors.latitude ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.latitude}
              </p>
            ) : null}
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="center-lng" className="block text-xs font-semibold text-foreground">
              Longitude <span className="font-normal text-foreground-muted">(optional, protected)</span>
            </label>
            <input
              id="center-lng"
              name="longitude"
              type="text"
              inputMode="decimal"
              value={longitudeInput}
              onChange={(e) => setLongitudeInput(e.target.value)}
              placeholder="e.g. 77.5946"
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-sm text-foreground"
            />
            {errors.longitude ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.longitude}
              </p>
            ) : null}
          </div>

          <div className="sm:col-span-4">
            <button
              type="button"
              onClick={() => {
                const match = resolveLocationQuery(cityInput);
                if (match) {
                  setLatitudeInput(String(match.lat));
                  setLongitudeInput(String(match.lng));
                }
              }}
              className="w-full rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface"
            >
              Auto-Fill City Coordinates
            </button>
          </div>
          <p className="text-[11px] text-foreground-muted sm:col-span-12">
            Used strictly server-side for radius distance searches. Public maps display only a rounded neighborhood grid (~1.1 km).
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="center-phone" className="block text-xs font-semibold text-foreground">
              Centre phone <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id="center-phone"
              name="contactPhone"
              type="tel"
              defaultValue={initialCenter?.contact_phone ?? ""}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.contactPhone ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.contactPhone}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="center-email" className="block text-xs font-semibold text-foreground">
              Centre email <span className="font-normal text-foreground-muted">(optional)</span>
            </label>
            <input
              id="center-email"
              name="contactEmail"
              type="email"
              defaultValue={initialCenter?.contact_email ?? ""}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.contactEmail ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.contactEmail}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="center-min-age" className="block text-xs font-semibold text-foreground">
              Min age (months)
            </label>
            <input
              id="center-min-age"
              name="minAgeMonths"
              type="number"
              min={0}
              max={216}
              defaultValue={initialCenter?.min_age_months ?? 0}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.minAgeMonths ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.minAgeMonths}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="center-max-age" className="block text-xs font-semibold text-foreground">
              Max age (months)
            </label>
            <input
              id="center-max-age"
              name="maxAgeMonths"
              type="number"
              min={0}
              max={216}
              defaultValue={initialCenter?.max_age_months ?? 144}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.maxAgeMonths ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.maxAgeMonths}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="center-cap" className="block text-xs font-semibold text-foreground">
              Physical capacity <span className="text-[#B83B28]">*</span>
            </label>
            <input
              id="center-cap"
              name="totalCapacity"
              type="number"
              min={1}
              max={500}
              required
              defaultValue={initialCenter?.total_capacity ?? 20}
              className="mt-1.5 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.totalCapacity ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.totalCapacity}
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-foreground/10 bg-surface/65 p-4">
          <p className="text-xs font-bold tracking-wider text-foreground uppercase">
            Service Timing Modes &amp; Emergency Eligibility
          </p>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-foreground/10 bg-background px-3 py-2 text-xs font-semibold text-foreground">
              <input
                type="checkbox"
                name="offersDayCare"
                defaultChecked={initialCenter?.offers_day_care ?? true}
                className="h-4 w-4 rounded border-foreground/25 accent-foreground"
              />
              Day Care Service
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-foreground/10 bg-background px-3 py-2 text-xs font-semibold text-foreground">
              <input
                type="checkbox"
                name="offersNightCare"
                defaultChecked={initialCenter?.offers_night_care ?? false}
                className="h-4 w-4 rounded border-foreground/25 accent-foreground"
              />
              Night / Overnight Care
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-foreground/10 bg-background px-3 py-2 text-xs font-semibold text-foreground">
              <input
                type="checkbox"
                name="offersEmergencyCare"
                defaultChecked={initialCenter?.offers_emergency_care ?? false}
                className="h-4 w-4 rounded border-foreground/25 accent-foreground"
              />
              Emergency Care Enabled
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-[11px] font-semibold text-foreground-muted">
                Day start
              </label>
              <input
                type="time"
                name="dayStartTime"
                defaultValue={(initialCenter?.day_start_time ?? "07:00").slice(0, 5)}
                className="mt-1 w-full rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground-muted">
                Day end
              </label>
              <input
                type="time"
                name="dayEndTime"
                defaultValue={(initialCenter?.day_end_time ?? "19:00").slice(0, 5)}
                className="mt-1 w-full rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground-muted">
                Night start
              </label>
              <input
                type="time"
                name="nightStartTime"
                defaultValue={(initialCenter?.night_start_time ?? "19:00").slice(0, 5)}
                className="mt-1 w-full rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground-muted">
                Night end
              </label>
              <input
                type="time"
                name="nightEndTime"
                defaultValue={(initialCenter?.night_end_time ?? "07:00").slice(0, 5)}
                className="mt-1 w-full rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-foreground-muted">
              Emergency intake protocol / contact note{" "}
              <span className="font-normal">(required if Emergency Care enabled without phone)</span>
            </label>
            <input
              type="text"
              name="emergencyContactNote"
              maxLength={200}
              defaultValue={initialCenter?.emergency_contact_note ?? ""}
              placeholder="e.g., On-call nurse intake desk available within 30 mins notice"
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
            />
            {errors.offersEmergencyCare ? (
              <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
                {errors.offersEmergencyCare}
              </p>
            ) : null}
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              name="is247"
              defaultChecked={initialCenter?.is_24_7 ?? true}
              className="h-4 w-4 rounded border-foreground/25 accent-foreground"
            />
            Offers 24×7 extended care windows
          </label>

          <div className="border-t border-foreground/8 pt-3">
            <label
              className={`flex items-center gap-2.5 text-sm font-medium ${
                isVerified ? "cursor-pointer text-foreground" : "cursor-not-allowed text-foreground-muted"
              }`}
            >
              <input
                type="checkbox"
                name="isPublished"
                defaultChecked={isVerified ? (initialCenter?.is_published ?? false) : false}
                disabled={!isVerified}
                className="h-4 w-4 rounded border-foreground/25 accent-foreground disabled:opacity-50"
              />
              Publish centre to Parent Discovery
            </label>
            {!isVerified ? (
              <p className="mt-1 pl-6 text-xs text-[#6D4E10]">
                Blocked until administrator verification is approved. Centres created now are
                saved safely as private drafts.
              </p>
            ) : null}
          </div>

          {mode === "edit" ? (
            <div className="border-t border-foreground/8 pt-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
                <input
                  type="checkbox"
                  name="requestAdminReview"
                  className="h-4 w-4 rounded border-foreground/25 accent-foreground"
                />
                Request Admin re-review for these corrections
              </label>
              <p className="mt-1 pl-6 text-xs text-foreground-muted">
                Leave unchecked for routine edits. Check this box to notify the administrator
                that corrected daycare details are ready for review.
              </p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap gap-2.5">
            <button
              type="submit"
              disabled={isPending}
              className="rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-60"
            >
              {isPending
                ? "Saving…"
                : mode === "create"
                  ? "Create Daycare Centre"
                  : "Save Centre Changes"}
            </button>
            <Link
              href="/provider/daycare-centres"
              className="rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-surface"
            >
              Cancel
            </Link>
          </div>

          {mode === "edit" && initialCenter ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E8B2A7] px-4 py-2 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC]"
            >
              <TrashIcon className="h-3.5 w-3.5" />
              Delete Centre
            </button>
          ) : null}
        </div>
      </form>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${initialCenter?.name ?? "centre"}?`}
        description="This permanently removes the centre and unbooked schedules. Centres with pending or accepted bookings cannot be deleted."
        confirmLabel="Delete Centre"
        cancelLabel="Keep Centre"
        pending={isDeleting}
        onConfirm={handleDelete}
        onCancel={() => {
          if (!isDeleting) setConfirmDelete(false);
        }}
      />
    </div>
  );
}

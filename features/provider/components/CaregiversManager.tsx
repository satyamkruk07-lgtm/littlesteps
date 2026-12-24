"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import {
  CloseIcon,
  EditIcon,
  PlusIcon,
  ShieldCheckIcon,
  TrashIcon,
  UsersIcon,
} from "@/components/parent/ParentIcons";
import {
  createCaregiverAction,
  deleteCaregiverAction,
  updateCaregiverAction,
  type ProviderActionState,
} from "@/features/provider/actions";
import { getInitials } from "@/lib/parent/format";
import type { ProviderCaregiverRow } from "@/types/provider";

const INITIAL_STATE: ProviderActionState = { status: "idle" };

export function CaregiversManager({
  caregivers,
  centers,
}: {
  caregivers: ProviderCaregiverRow[];
  centers: Array<{ id: string; name: string; city: string }>;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<ProviderCaregiverRow | null>(null);
  const [deleting, setDeleting] = useState<ProviderCaregiverRow | null>(null);
  const [deleteFeedback, setDeleteFeedback] = useState<ProviderActionState>({
    status: "idle",
  });
  const [isDeleting, startDelete] = useTransition();

  const [createState, createAction, isCreating] = useActionState(
    createCaregiverAction,
    INITIAL_STATE,
  );
  const [updateState, updateAction, isUpdating] = useActionState(
    updateCaregiverAction,
    INITIAL_STATE,
  );

  if (centers.length === 0) {
    return (
      <EmptyState
        icon={<UsersIcon className="h-6 w-6" />}
        title="Add a daycare centre first"
        description="Caregivers are linked to one of your daycare centres. Create your first centre to start adding staff profiles."
        actionLabel="Create Daycare Centre"
        actionHref="/provider/daycare-centres/new"
      />
    );
  }

  const handleConfirmDelete = () => {
    if (!deleting) return;
    startDelete(async () => {
      const res = await deleteCaregiverAction(deleting.id);
      setDeleteFeedback(res);
      if (res.status === "success") setDeleting(null);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-foreground/8 bg-surface/75 px-5 py-3.5 text-xs text-foreground-muted">
        <p>
          Background-check flags are controlled exclusively by administrators. Never enter
          private home addresses, SSNs, or personal IDs in bios.
        </p>
        <button
          type="button"
          onClick={() => {
            setShowAdd((p) => !p);
            setEditing(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          {showAdd ? "Hide Form" : "Add Caregiver"}
        </button>
      </div>

      {deleteFeedback.message ? (
        <div
          role={deleteFeedback.status === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            deleteFeedback.status === "error"
              ? "border-[#E3A69A] bg-[#FFF1EE] text-[#8A2C1D]"
              : "border-[#9CD5BE] bg-mint-soft/75 text-[#1E543E]"
          }`}
        >
          {deleteFeedback.message}
        </div>
      ) : null}

      {showAdd ? (
        <form
          action={createAction}
          className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-foreground">Add Caregiver</h2>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              aria-label="Close form"
              className="rounded-full p-1.5 text-foreground-muted hover:bg-surface"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
          {createState.message ? (
            <p
              role={createState.status === "error" ? "alert" : "status"}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                createState.status === "error"
                  ? "bg-[#FFF1EE] text-[#8A2C1D]"
                  : "bg-mint-soft/75 text-[#1E543E]"
              }`}
            >
              {createState.message}
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-foreground">Centre</label>
              <select
                name="centerId"
                required
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm"
              >
                {centers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Display name</label>
              <input
                name="displayName"
                required
                maxLength={100}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Title / Role</label>
              <input
                name="title"
                defaultValue="Childcare Specialist"
                maxLength={100}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-foreground">Years experience</label>
              <input
                name="yearsExperience"
                type="number"
                min={0}
                max={60}
                defaultValue={2}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">
                Languages (comma separated)
              </label>
              <input
                name="languages"
                defaultValue="English"
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">
                Certifications (comma separated)
              </label>
              <input
                name="certifications"
                placeholder="CPR, First Aid"
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-foreground">Bio (optional)</label>
            <textarea
              name="bio"
              rows={2}
              maxLength={800}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-sm"
            />
            <p className="text-[11px] text-foreground-muted">
              Caregiver profiles and bios become publicly visible only after administrator
              background verification and bio approval. Never include phone numbers, emails, or home addresses.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
            <input type="checkbox" name="isActive" defaultChecked className="h-4 w-4 accent-foreground" />
            Active staff member
          </label>
          <div>
            <button
              type="submit"
              disabled={isCreating}
              className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
            >
              {isCreating ? "Adding…" : "Save Caregiver"}
            </button>
          </div>
        </form>
      ) : null}

      {editing ? (
        <form
          key={editing.id}
          action={updateAction}
          className="rounded-[1.75rem] border border-[#F1BEAC] bg-peach-soft/22 p-6 space-y-4"
        >
          <input type="hidden" name="caregiverId" value={editing.id} />
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-foreground">
              Edit {editing.display_name}
            </h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              aria-label="Close edit form"
              className="rounded-full p-1.5 text-foreground-muted hover:bg-background"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
          {updateState.message ? (
            <p
              role={updateState.status === "error" ? "alert" : "status"}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                updateState.status === "error"
                  ? "bg-[#FFF1EE] text-[#8A2C1D]"
                  : "bg-mint-soft/75 text-[#1E543E]"
              }`}
            >
              {updateState.message}
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-foreground">Display name</label>
              <input
                name="displayName"
                required
                defaultValue={editing.display_name}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Title / Role</label>
              <input
                name="title"
                required
                defaultValue={editing.title}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-foreground">Years experience</label>
              <input
                name="yearsExperience"
                type="number"
                min={0}
                max={60}
                defaultValue={editing.years_experience}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Languages</label>
              <input
                name="languages"
                defaultValue={editing.languages.join(", ")}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">Certifications</label>
              <input
                name="certifications"
                defaultValue={editing.certifications.join(", ")}
                className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
          <textarea
            name="bio"
            rows={2}
            maxLength={800}
            defaultValue={editing.bio ?? ""}
            aria-label="Caregiver bio"
            className="w-full rounded-xl border border-foreground/15 bg-background px-3.5 py-2 text-sm"
          />
          <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={editing.is_active}
              className="h-4 w-4 accent-foreground"
            />
            Active staff member
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isUpdating}
              className="rounded-full bg-foreground px-5 py-2 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
            >
              {isUpdating ? "Saving…" : "Update Caregiver"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-full border border-foreground/15 bg-background px-4 py-2 text-xs font-semibold text-foreground"
            >
              Done
            </button>
          </div>
        </form>
      ) : null}

      {caregivers.length === 0 ? (
        <EmptyState
          icon={<UsersIcon className="h-6 w-6" />}
          title="No caregivers added yet"
          description="Add the staff members caring for children at your centres so parents can meet your verified care team."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {caregivers.map((cg) => (
            <article
              key={cg.id}
              className="flex flex-col rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-24px_rgba(29,35,50,0.2)]"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lavender-soft text-sm font-bold text-[#4E3B87]">
                  {getInitials(cg.display_name, "CG")}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="truncate text-base font-bold text-foreground">
                      {cg.display_name}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        cg.is_active
                          ? "bg-mint-soft text-[#1E543E]"
                          : "bg-surface-muted text-foreground-muted"
                      }`}
                    >
                      {cg.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <p className="text-xs text-foreground-muted">{cg.title}</p>
                  <p className="mt-1 text-[11px] text-foreground-muted">
                    {cg.years_experience} yrs ·{" "}
                    <Link
                      href={`/provider/daycare-centres/${cg.center_id}`}
                      className="underline decoration-foreground/25 underline-offset-2 hover:text-foreground"
                    >
                      {cg.center?.name ?? "Centre"}
                    </Link>
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {cg.is_background_checked ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#9CD5BE] bg-mint-soft/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1E543E]">
                    <ShieldCheckIcon className="h-3 w-3" />
                    Admin BG Checked
                  </span>
                ) : (
                  <span className="rounded-full border border-foreground/10 bg-surface px-2 py-0.5 font-mono text-[10px] text-foreground-muted">
                    BG check pending admin
                  </span>
                )}
                {cg.bio_moderation_status ? (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      cg.bio_moderation_status === "approved"
                        ? "bg-mint-soft/60 text-[#1E543E]"
                        : cg.bio_moderation_status === "rejected"
                          ? "bg-[#FFF0EC] text-[#8A2C1D]"
                          : "bg-sun-soft text-[#6F5512]"
                    }`}
                  >
                    Bio: {cg.bio_moderation_status}
                  </span>
                ) : null}
              </div>
              {cg.bio_rejection_reason ? (
                <p className="mt-2 rounded-xl bg-[#FFF1EE] px-2.5 py-1.5 text-[11px] text-[#8A2C1D]">
                  <strong>Bio note:</strong> {cg.bio_rejection_reason}
                </p>
              ) : null}

              <div className="mt-auto pt-4">
                <div className="flex items-center gap-2 border-t border-foreground/8 pt-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(cg);
                    setShowAdd(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface"
                >
                  <EditIcon className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(cg)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#E8B2A7] px-3 py-1.5 text-xs font-semibold text-[#9E3121] hover:bg-[#FFF0EC]"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  Remove
                </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Remove ${deleting?.display_name ?? "caregiver"}?`}
        description="This removes the caregiver profile from your daycare centre."
        confirmLabel="Remove"
        cancelLabel="Keep"
        pending={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!isDeleting) setDeleting(null);
        }}
      />
    </div>
  );
}

"use client";

import { useActionState, useId, useState, useTransition } from "react";
import { ChildProfileCard } from "@/components/parent/ChildProfileCard";
import { ConfirmDialog } from "@/components/parent/ConfirmDialog";
import { EmptyState } from "@/components/parent/EmptyState";
import {
  ChildIcon,
  CloseIcon,
  EditIcon,
  PlusIcon,
  ShieldCheckIcon,
  TrashIcon,
} from "@/components/parent/ParentIcons";
import {
  createChildAction,
  deleteChildAction,
  updateChildAction,
  type SimpleActionState,
} from "@/features/parent/actions";
import { AGE_GROUP_META } from "@/lib/parent/format";
import { VALID_AGE_GROUPS, validateChildInput } from "@/lib/parent/validation";
import type { AgeGroup, ChildRecord } from "@/types/parent";

export interface ChildrenManagerProps {
  childrenList: ChildRecord[];
  defaultOpenAdd?: boolean;
}

const INITIAL_ACTION_STATE: SimpleActionState = { status: "idle" };

function ChildFormFields({
  initialName = "",
  initialAgeGroup = "toddler",
  fieldErrors,
}: {
  initialName?: string;
  initialAgeGroup?: AgeGroup;
  fieldErrors?: Record<string, string | undefined>;
}) {
  const nameId = useId();
  const ageId = useId();

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor={nameId} className="block text-sm font-medium text-foreground">
          First name <span className="text-[#B83B28]">*</span>
        </label>
        <input
          id={nameId}
          name="firstName"
          type="text"
          defaultValue={initialName}
          maxLength={60}
          required
          placeholder="e.g., Maya"
          aria-invalid={Boolean(fieldErrors?.firstName)}
          className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground transition focus:outline-2 focus:outline-offset-0 ${
            fieldErrors?.firstName
              ? "border-[#C94B38] focus:outline-[#C94B38]"
              : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
          }`}
        />
        {fieldErrors?.firstName ? (
          <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
            {fieldErrors.firstName}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor={ageId} className="block text-sm font-medium text-foreground">
          Age group <span className="text-[#B83B28]">*</span>
        </label>
        <select
          id={ageId}
          name="ageGroup"
          defaultValue={initialAgeGroup}
          required
          aria-invalid={Boolean(fieldErrors?.ageGroup)}
          className={`mt-1.5 w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground transition focus:outline-2 focus:outline-offset-0 ${
            fieldErrors?.ageGroup
              ? "border-[#C94B38] focus:outline-[#C94B38]"
              : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
          }`}
        >
          {VALID_AGE_GROUPS.map((group) => (
            <option key={group} value={group}>
              {AGE_GROUP_META[group].label} ({AGE_GROUP_META[group].range})
            </option>
          ))}
        </select>
        {fieldErrors?.ageGroup ? (
          <p role="alert" className="mt-1 text-xs font-medium text-[#B83B28]">
            {fieldErrors.ageGroup}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function ChildrenManager({
  childrenList,
  defaultOpenAdd = false,
}: ChildrenManagerProps) {
  const [showAdd, setShowAdd] = useState(defaultOpenAdd);
  const [editingChild, setEditingChild] = useState<ChildRecord | null>(null);
  const [deletingChild, setDeletingChild] = useState<ChildRecord | null>(null);
  const [deleteFeedback, setDeleteFeedback] = useState<SimpleActionState>({
    status: "idle",
  });
  const [isDeleting, startDelete] = useTransition();

  const [createState, createAction, isCreating] = useActionState(
    createChildAction,
    INITIAL_ACTION_STATE,
  );
  const [updateState, updateAction, isUpdating] = useActionState(
    updateChildAction,
    INITIAL_ACTION_STATE,
  );
  const [createClientErrors, setCreateClientErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [updateClientErrors, setUpdateClientErrors] = useState<
    Record<string, string | undefined>
  >({});

  const handleConfirmDelete = () => {
    if (!deletingChild) return;
    startDelete(async () => {
      const res = await deleteChildAction(deletingChild.id);
      setDeleteFeedback(res);
      if (res.status === "success") {
        setDeletingChild(null);
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-foreground/8 bg-mint-soft/45 px-5 py-3.5 text-xs text-[#1E543E]">
        <p className="inline-flex items-center gap-2 font-medium">
          <ShieldCheckIcon className="h-4 w-4 shrink-0" />
          Privacy-first child profiles store only first name and age group—never medical records,
          exact birth dates, IDs, or photos.
        </p>
        <button
          type="button"
          onClick={() => {
            setShowAdd((prev) => !prev);
            setEditingChild(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background transition hover:bg-foreground/90"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          {showAdd ? "Hide Form" : "Add Child"}
        </button>
      </div>

      {deleteFeedback.status === "error" && deleteFeedback.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm font-medium text-[#8A2C1D]"
        >
          {deleteFeedback.message}
        </div>
      ) : null}

      {deleteFeedback.status === "success" && deleteFeedback.message ? (
        <div
          role="status"
          className="rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-sm font-medium text-[#1E543E]"
        >
          {deleteFeedback.message}
        </div>
      ) : null}

      {showAdd ? (
        <section className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.22)]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-foreground">Register a Child Profile</h2>
              <p className="text-xs text-foreground-muted">
                Required fields are marked with <span className="text-[#B83B28]">*</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              aria-label="Close add child form"
              className="rounded-full p-1.5 text-foreground-muted hover:bg-surface hover:text-foreground"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          {createState.status === "success" && createState.message ? (
            <div
              role="status"
              className="mb-4 rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-sm font-medium text-[#1E543E]"
            >
              {createState.message}
            </div>
          ) : null}

          {createState.status === "error" && createState.message ? (
            <div
              role="alert"
              className="mb-4 rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm font-medium text-[#8A2C1D]"
            >
              {createState.message}
            </div>
          ) : null}

          <form
            action={createAction}
            onSubmit={(e) => {
              const fd = new FormData(e.currentTarget);
              const res = validateChildInput({
                firstName: fd.get("firstName"),
                ageGroup: fd.get("ageGroup"),
              });
              if (!res.ok) {
                e.preventDefault();
                setCreateClientErrors(res.fieldErrors);
              } else {
                setCreateClientErrors({});
              }
            }}
            noValidate
            className="space-y-4"
          >
            <ChildFormFields
              fieldErrors={{ ...createState.fieldErrors, ...createClientErrors }}
            />
            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={isCreating}
                className="inline-flex items-center rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-60"
              >
                {isCreating ? "Adding…" : "Save Child Profile"}
              </button>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {editingChild ? (
        <section className="rounded-[1.75rem] border border-[#F1BEAC] bg-peach-soft/22 p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-foreground">
              Edit {editingChild.first_name}&apos;s Profile
            </h2>
            <button
              type="button"
              onClick={() => setEditingChild(null)}
              aria-label="Close edit form"
              className="rounded-full p-1.5 text-foreground-muted hover:bg-background hover:text-foreground"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          {updateState.status === "success" && updateState.message ? (
            <div
              role="status"
              className="mb-4 rounded-2xl border border-[#9CD5BE] bg-mint-soft/75 px-4 py-3 text-sm font-medium text-[#1E543E]"
            >
              {updateState.message}
            </div>
          ) : null}

          {updateState.status === "error" && updateState.message ? (
            <div
              role="alert"
              className="mb-4 rounded-2xl border border-[#E3A69A] bg-[#FFF1EE] px-4 py-3 text-sm font-medium text-[#8A2C1D]"
            >
              {updateState.message}
            </div>
          ) : null}

          <form
            key={editingChild.id}
            action={updateAction}
            onSubmit={(e) => {
              const fd = new FormData(e.currentTarget);
              const res = validateChildInput({
                firstName: fd.get("firstName"),
                ageGroup: fd.get("ageGroup"),
              });
              if (!res.ok) {
                e.preventDefault();
                setUpdateClientErrors(res.fieldErrors);
              } else {
                setUpdateClientErrors({});
              }
            }}
            noValidate
            className="space-y-4"
          >
            <input type="hidden" name="childId" value={editingChild.id} />
            <ChildFormFields
              initialName={editingChild.first_name}
              initialAgeGroup={editingChild.age_group}
              fieldErrors={{ ...updateState.fieldErrors, ...updateClientErrors }}
            />
            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={isUpdating}
                className="inline-flex items-center rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90 disabled:opacity-60"
              >
                {isUpdating ? "Saving…" : "Update Child"}
              </button>
              <button
                type="button"
                onClick={() => setEditingChild(null)}
                className="rounded-full border border-foreground/15 bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface"
              >
                Done
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {childrenList.length === 0 ? (
        <EmptyState
          icon={<ChildIcon className="h-6 w-6" />}
          title="No children added yet"
          description="Add your child's profile to make daycare discovery, age-group matching, and booking requests effortless."
          secondaryAction={
            !showAdd ? (
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:bg-foreground/90"
              >
                <PlusIcon className="h-4 w-4" />
                Add Your First Child
              </button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {childrenList.map((child) => (
            <ChildProfileCard
              key={child.id}
              child={child}
              actions={
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingChild(child);
                      setShowAdd(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground transition hover:bg-surface"
                  >
                    <EditIcon className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingChild(child)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E8B2A7] bg-background px-3.5 py-1.5 text-xs font-semibold text-[#9E3121] transition hover:bg-[#FFF0EC]"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </>
              }
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingChild)}
        title={`Remove ${deletingChild?.first_name ?? "child"}?`}
        description="If this child has no booking or subscription history, the profile is deleted immediately. When historical bookings exist, the child's name is anonymized while preserving audit integrity. Cancel any active or pending bookings first."
        confirmLabel="Remove Profile"
        cancelLabel="Keep Profile"
        pending={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!isDeleting) setDeletingChild(null);
        }}
      />
    </div>
  );
}

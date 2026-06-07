# Plan 16 — Admin Leave Types Config (`/admin/leave-types`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/admin/leave-types` page where admins manage their company's leave type list — creating, editing, and deleting leave types. Editing a leave type does NOT retroactively update any existing leave balances.

**Architecture:** The existing `backend/src/routes/leave-types.ts` (created in plan 07) already has `GET /api/leave-types`. This plan adds `POST`, `PUT /:id`, and `DELETE /:id` endpoints, all behind `requireRole("admin")`. On the frontend, the existing `useLeaveTypes()` hook (plan 07) is expanded with three mutation hooks. A new `LeaveTypeModal` component handles create/edit in a `Modal`. A `Toggle` UI primitive renders boolean fields. A `LeaveTypesTable` component shows the list with edit/delete actions. The page component at `/admin/leave-types` composes them all.

**Tech Stack:** Vite + React 18 + TypeScript + TanStack Query v5 + React Router v6 + Express + Firestore

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `backend/src/routes/leave-types.ts` | Modify | Add `POST`, `PUT /:id`, `DELETE /:id` endpoints behind `requireRole("admin")` |
| `frontend/src/hooks/use-leave-types.ts` | Modify | Add `useCreateLeaveType`, `useUpdateLeaveType`, `useDeleteLeaveType` mutations |
| `frontend/src/components/admin/leave-type-modal.tsx` | Create | Modal form for create/edit |
| `frontend/src/components/ui/toggle.tsx` | Create | Accessible CSS toggle switch component |
| `frontend/src/components/admin/leave-types-table.tsx` | Create | Table with edit/delete actions |
| `frontend/src/pages/admin/admin-leave-types-page.tsx` | Create | Route page at `/admin/leave-types` |

---

## Tasks

---

### Task 1: `backend/src/routes/leave-types.ts`

**File:** `backend/src/routes/leave-types.ts`

Expand the existing router (which already has `GET /`) with three admin-only endpoints: `POST /` to create a leave type, `PUT /:id` to update one, and `DELETE /:id` to remove one if it has no leave requests. All new endpoints require `authenticate` + `requireRole("admin")`.

- [ ] **Step 1: Replace the file content with the expanded router**

  Open `backend/src/routes/leave-types.ts` and replace it entirely with the following:

  ```ts
  import { Router, Request, Response } from "express";
  import { authenticate } from "../middleware/authenticate";
  import { requireRole } from "../middleware/require-role";
  import { getLeaveTypesForCompany } from "../db/leave-types";
  import { db } from "../lib/firebase-admin";

  const router = Router();

  // GET /api/leave-types — all leave types for the authenticated user's company
  router.get("/", authenticate, async (req: Request, res: Response) => {
    const user = req.user!;

    try {
      const leaveTypes = await getLeaveTypesForCompany(user.companyId);
      return res.json(leaveTypes);
    } catch (err) {
      console.error("[GET /api/leave-types] error:", err);
      return res.status(500).json({ error: "Failed to fetch leave types." });
    }
  });

  // POST /api/leave-types — create a new leave type (admin only)
  router.post(
    "/",
    authenticate,
    requireRole("admin"),
    async (req: Request, res: Response) => {
      const user = req.user!;
      const {
        name,
        totalDays,
        carryForwardDays,
        isPaid,
        requiresDocument,
      } = req.body as {
        name: string;
        totalDays: number | null;
        carryForwardDays: number;
        isPaid: boolean;
        requiresDocument: boolean;
      };

      // Validation
      if (!name || typeof name !== "string" || name.trim() === "") {
        return res.status(400).json({ error: "name is required." });
      }
      if (typeof carryForwardDays !== "number" || carryForwardDays < 0) {
        return res
          .status(400)
          .json({ error: "carryForwardDays must be >= 0." });
      }
      if (totalDays !== null && totalDays !== undefined) {
        if (typeof totalDays !== "number" || totalDays <= 0) {
          return res
            .status(400)
            .json({ error: "totalDays must be > 0 when provided." });
        }
      }

      try {
        const docRef = await db
          .collection("leave_types")
          .add({
            companyId: user.companyId,
            name: name.trim(),
            totalDays: totalDays ?? null,
            carryForwardDays,
            isPaid: !!isPaid,
            requiresDocument: !!requiresDocument,
            createdAt: new Date().toISOString(),
          });

        return res.status(201).json({ id: docRef.id });
      } catch (err) {
        console.error("[POST /api/leave-types] error:", err);
        return res.status(500).json({ error: "Failed to create leave type." });
      }
    }
  );

  // PUT /api/leave-types/:id — update a leave type (admin only)
  // NOTE: does NOT update existing leave balances.
  router.put(
    "/:id",
    authenticate,
    requireRole("admin"),
    async (req: Request, res: Response) => {
      const user = req.user!;
      const { id } = req.params;
      const {
        name,
        totalDays,
        carryForwardDays,
        isPaid,
        requiresDocument,
      } = req.body as {
        name: string;
        totalDays: number | null;
        carryForwardDays: number;
        isPaid: boolean;
        requiresDocument: boolean;
      };

      // Validation
      if (!name || typeof name !== "string" || name.trim() === "") {
        return res.status(400).json({ error: "name is required." });
      }
      if (typeof carryForwardDays !== "number" || carryForwardDays < 0) {
        return res
          .status(400)
          .json({ error: "carryForwardDays must be >= 0." });
      }
      if (totalDays !== null && totalDays !== undefined) {
        if (typeof totalDays !== "number" || totalDays <= 0) {
          return res
            .status(400)
            .json({ error: "totalDays must be > 0 when provided." });
        }
      }

      try {
        const docRef = db.collection("leave_types").doc(id);
        const snap = await docRef.get();

        if (!snap.exists || snap.data()?.companyId !== user.companyId) {
          return res.status(404).json({ error: "Leave type not found." });
        }

        await docRef.update({
          name: name.trim(),
          totalDays: totalDays ?? null,
          carryForwardDays,
          isPaid: !!isPaid,
          requiresDocument: !!requiresDocument,
          updatedAt: new Date().toISOString(),
        });

        // Note: existing leave_balances are intentionally NOT updated.
        return res.json({ success: true });
      } catch (err) {
        console.error("[PUT /api/leave-types/:id] error:", err);
        return res.status(500).json({ error: "Failed to update leave type." });
      }
    }
  );

  // DELETE /api/leave-types/:id — delete a leave type (admin only)
  // Blocked if any leave_requests reference this type.
  router.delete(
    "/:id",
    authenticate,
    requireRole("admin"),
    async (req: Request, res: Response) => {
      const user = req.user!;
      const { id } = req.params;

      try {
        const docRef = db.collection("leave_types").doc(id);
        const snap = await docRef.get();

        if (!snap.exists || snap.data()?.companyId !== user.companyId) {
          return res.status(404).json({ error: "Leave type not found." });
        }

        // Check for existing leave requests that reference this leave type.
        const requestsSnap = await db
          .collection("leave_requests")
          .where("companyId", "==", user.companyId)
          .where("leaveTypeId", "==", id)
          .limit(1)
          .get();

        if (!requestsSnap.empty) {
          return res.status(400).json({
            error: "Cannot delete leave type with existing requests",
          });
        }

        await docRef.delete();
        return res.json({ success: true });
      } catch (err) {
        console.error("[DELETE /api/leave-types/:id] error:", err);
        return res.status(500).json({ error: "Failed to delete leave type." });
      }
    }
  );

  export default router;
  ```

---

### Task 2: `frontend/src/hooks/use-leave-types.ts`

**File:** `frontend/src/hooks/use-leave-types.ts`

Expand the existing hook file (which has `useLeaveTypes`) with three mutation hooks: `useCreateLeaveType`, `useUpdateLeaveType`, and `useDeleteLeaveType`. All three invalidate the `['leave-types']` query on success. `apiPost`, `apiPut`, and `apiDelete` are the project's standard authenticated fetch helpers from `../lib/api`.

- [ ] **Step 1: Replace the file content with the expanded version**

  Open `frontend/src/hooks/use-leave-types.ts` and replace it entirely:

  ```ts
  import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
  import { apiDelete, apiGet, apiPost, apiPut } from "../lib/api";
  import { useAuth } from "../contexts/auth-context";

  export interface LeaveType {
    id: string;
    name: string;
    totalDays: number | null;
    carryForwardDays: number;
    isPaid: boolean;
    requiresDocument: boolean;
  }

  export interface LeaveTypePayload {
    name: string;
    totalDays: number | null;
    carryForwardDays: number;
    isPaid: boolean;
    requiresDocument: boolean;
  }

  // ─── Query ────────────────────────────────────────────────────────────────

  export function useLeaveTypes() {
    const { user } = useAuth();
    const companyId = user?.companyId ?? null;

    return useQuery<LeaveType[]>({
      queryKey: ["leave-types", companyId],
      queryFn: () => apiGet<LeaveType[]>("/api/leave-types"),
      enabled: !!companyId,
    });
  }

  // ─── Mutations ────────────────────────────────────────────────────────────

  export function useCreateLeaveType() {
    const queryClient = useQueryClient();

    return useMutation<{ id: string }, Error, LeaveTypePayload>({
      mutationFn: (data) =>
        apiPost<{ id: string }>("/api/leave-types", data),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["leave-types"] });
      },
    });
  }

  export function useUpdateLeaveType() {
    const queryClient = useQueryClient();

    return useMutation<
      { success: true },
      Error,
      { id: string } & LeaveTypePayload
    >({
      mutationFn: ({ id, ...data }) =>
        apiPut<{ success: true }>(`/api/leave-types/${id}`, data),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["leave-types"] });
      },
    });
  }

  export function useDeleteLeaveType() {
    const queryClient = useQueryClient();

    return useMutation<{ success: true }, Error, string>({
      mutationFn: (id) =>
        apiDelete<{ success: true }>(`/api/leave-types/${id}`),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["leave-types"] });
      },
    });
  }
  ```

---

### Task 3: `frontend/src/components/admin/leave-type-modal.tsx`

**File:** `frontend/src/components/admin/leave-type-modal.tsx`

Modal form for creating or editing a leave type. When `leaveType` prop is `null` the form starts empty and calls `useCreateLeaveType()`; when a `LeaveType` is passed the form is pre-populated and calls `useUpdateLeaveType()`. Uses the project's `Modal` component at `size="md"`. Total days value of `0` or empty is treated as unlimited (`totalDays: null`). Displays any mutation error inline. Closes on successful submit.

- [ ] **Step 1: Create the file**

  ```bash
  mkdir -p frontend/src/components/admin
  ```

  Create `frontend/src/components/admin/leave-type-modal.tsx`:

  ```tsx
  import { useEffect, useState } from "react";
  import { Modal } from "../ui/modal";
  import { Toggle } from "../ui/toggle";
  import {
    LeaveType,
    useCreateLeaveType,
    useUpdateLeaveType,
  } from "../../hooks/use-leave-types";

  interface LeaveTypeModalProps {
    leaveType: LeaveType | null;
    open: boolean;
    onClose: () => void;
  }

  interface FormState {
    name: string;
    totalDays: string; // stored as string for input; empty = unlimited
    carryForwardDays: string;
    isPaid: boolean;
    requiresDocument: boolean;
  }

  function toFormState(leaveType: LeaveType | null): FormState {
    if (!leaveType) {
      return {
        name: "",
        totalDays: "",
        carryForwardDays: "0",
        isPaid: true,
        requiresDocument: false,
      };
    }
    return {
      name: leaveType.name,
      totalDays:
        leaveType.totalDays !== null ? String(leaveType.totalDays) : "",
      carryForwardDays: String(leaveType.carryForwardDays),
      isPaid: leaveType.isPaid,
      requiresDocument: leaveType.requiresDocument,
    };
  }

  export function LeaveTypeModal({
    leaveType,
    open,
    onClose,
  }: LeaveTypeModalProps) {
    const isEditing = leaveType !== null;
    const createMutation = useCreateLeaveType();
    const updateMutation = useUpdateLeaveType();
    const activeMutation = isEditing ? updateMutation : createMutation;

    const [form, setForm] = useState<FormState>(() => toFormState(leaveType));

    // Sync form when modal opens or leaveType changes
    useEffect(() => {
      setForm(toFormState(leaveType));
      createMutation.reset();
      updateMutation.reset();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, leaveType]);

    function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
      e.preventDefault();

      const totalDaysNum =
        form.totalDays.trim() === "" || Number(form.totalDays) === 0
          ? null
          : Number(form.totalDays);

      const payload = {
        name: form.name.trim(),
        totalDays: totalDaysNum,
        carryForwardDays: Number(form.carryForwardDays) || 0,
        isPaid: form.isPaid,
        requiresDocument: form.requiresDocument,
      };

      if (isEditing) {
        updateMutation.mutate(
          { id: leaveType.id, ...payload },
          { onSuccess: () => onClose() }
        );
      } else {
        createMutation.mutate(payload, { onSuccess: () => onClose() });
      }
    }

    const isPending = activeMutation.isPending;
    const error = activeMutation.error;

    return (
      <Modal
        open={open}
        onClose={onClose}
        size="md"
        title={isEditing ? "Edit Leave Type" : "New Leave Type"}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Name */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="lt-name"
              className="text-sm font-medium text-[var(--text-primary)]"
            >
              Name <span className="text-red-500">*</span>
            </label>
            <input
              id="lt-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Annual Leave"
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          {/* Total Days */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="lt-total-days"
              className="text-sm font-medium text-[var(--text-primary)]"
            >
              Leave quota (days)
            </label>
            <p className="text-xs text-[var(--text-secondary)]">
              Leave blank or enter 0 for unlimited
            </p>
            <input
              id="lt-total-days"
              type="number"
              min={0}
              value={form.totalDays}
              onChange={(e) =>
                setForm((f) => ({ ...f, totalDays: e.target.value }))
              }
              placeholder="Unlimited"
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          {/* Carry Forward Days */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="lt-carry-forward"
              className="text-sm font-medium text-[var(--text-primary)]"
            >
              Carry forward days
            </label>
            <input
              id="lt-carry-forward"
              type="number"
              min={0}
              value={form.carryForwardDays}
              onChange={(e) =>
                setForm((f) => ({ ...f, carryForwardDays: e.target.value }))
              }
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          {/* Paid Leave */}
          <Toggle
            checked={form.isPaid}
            onChange={(v) => setForm((f) => ({ ...f, isPaid: v }))}
            label="Paid leave"
          />

          {/* Requires Document */}
          <Toggle
            checked={form.requiresDocument}
            onChange={(v) => setForm((f) => ({ ...f, requiresDocument: v }))}
            label="Requires supporting document"
          />

          {/* Error */}
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              {error.message}
            </p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {isPending
                ? isEditing
                  ? "Saving…"
                  : "Creating…"
                : isEditing
                  ? "Save Changes"
                  : "Create"}
            </button>
          </div>
        </form>
      </Modal>
    );
  }
  ```

---

### Task 4: `frontend/src/components/ui/toggle.tsx`

**File:** `frontend/src/components/ui/toggle.tsx`

A simple, accessible CSS toggle switch. Uses a hidden `<input type="checkbox">` under the hood so it works with forms and screen readers. The visible pill slides a circular knob on check. Active state uses `var(--accent-primary)`, inactive state uses `gray-200`. The `label` prop renders a visible label to the right of the pill.

- [ ] **Step 1: Create the file**

  ```bash
  mkdir -p frontend/src/components/ui
  ```

  Create `frontend/src/components/ui/toggle.tsx`:

  ```tsx
  interface ToggleProps {
    checked: boolean;
    onChange: (value: boolean) => void;
    label?: string;
  }

  export function Toggle({ checked, onChange, label }: ToggleProps) {
    const id = label
      ? `toggle-${label.toLowerCase().replace(/\s+/g, "-")}`
      : undefined;

    return (
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center gap-3 select-none"
      >
        {/* Hidden checkbox for accessibility */}
        <input
          id={id}
          type="checkbox"
          className="sr-only"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />

        {/* Pill track */}
        <span
          aria-hidden="true"
          className={[
            "relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors duration-200 ease-in-out",
            checked ? "bg-[var(--accent-primary)]" : "bg-gray-200",
          ].join(" ")}
        >
          {/* Knob */}
          <span
            className={[
              "pointer-events-none absolute top-0.5 left-0.5 inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ease-in-out",
              checked ? "translate-x-5" : "translate-x-0",
            ].join(" ")}
          />
        </span>

        {label && (
          <span className="text-sm font-medium text-[var(--text-primary)]">
            {label}
          </span>
        )}
      </label>
    );
  }
  ```

---

### Task 5: `frontend/src/components/admin/leave-types-table.tsx`

**File:** `frontend/src/components/admin/leave-types-table.tsx`

Table that lists all leave types with columns: Name, Default Days, Carry Forward, Paid?, Requires Doc?, Actions. The "Default Days" cell shows a number or "Unlimited" when `totalDays` is `null`. "Paid?" and "Requires Doc?" cells show a green "Yes" or gray "No" badge. The Actions column has an Edit button (opens the modal) and a Delete button (prompts with `window.confirm` before calling `useDeleteLeaveType`). The delete button is disabled while the mutation is pending. If the delete mutation errors — including the "Cannot delete" case — a red error banner is shown at the top of the table.

- [ ] **Step 1: Create the file**

  Create `frontend/src/components/admin/leave-types-table.tsx`:

  ```tsx
  import { useState } from "react";
  import { LeaveType, useDeleteLeaveType } from "../../hooks/use-leave-types";
  import { LeaveTypeModal } from "./leave-type-modal";

  interface LeaveTypesTableProps {
    leaveTypes: LeaveType[];
    isLoading: boolean;
  }

  function YesNoBadge({ value }: { value: boolean }) {
    return (
      <span
        className={[
          "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
          value
            ? "bg-green-100 text-green-700"
            : "bg-gray-100 text-gray-500",
        ].join(" ")}
      >
        {value ? "Yes" : "No"}
      </span>
    );
  }

  export function LeaveTypesTable({
    leaveTypes,
    isLoading,
  }: LeaveTypesTableProps) {
    const [editingType, setEditingType] = useState<LeaveType | null>(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    const deleteMutation = useDeleteLeaveType();

    function handleEdit(leaveType: LeaveType) {
      setEditingType(leaveType);
      setModalOpen(true);
    }

    function handleModalClose() {
      setModalOpen(false);
      // keep editingType until next open so modal doesn't flash
    }

    function handleDelete(leaveType: LeaveType) {
      const confirmed = window.confirm(
        `Delete "${leaveType.name}"? This cannot be undone.`
      );
      if (!confirmed) return;

      setDeleteError(null);
      deleteMutation.mutate(leaveType.id, {
        onError: (err) => setDeleteError(err.message),
      });
    }

    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-12 text-sm text-[var(--text-secondary)]">
          Loading leave types…
        </div>
      );
    }

    return (
      <>
        {deleteError && (
          <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">
            {deleteError}
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="min-w-full divide-y divide-[var(--border)]">
            <thead className="bg-[var(--bg-secondary)]">
              <tr>
                {[
                  "Name",
                  "Default Days",
                  "Carry Forward",
                  "Paid?",
                  "Requires Doc?",
                  "Actions",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--bg-primary)]">
              {leaveTypes.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-[var(--text-secondary)]"
                  >
                    No leave types configured. Add one to get started.
                  </td>
                </tr>
              )}
              {leaveTypes.map((lt) => (
                <tr key={lt.id} className="hover:bg-[var(--bg-secondary)]">
                  <td className="px-4 py-3 text-sm font-medium text-[var(--text-primary)]">
                    {lt.name}
                  </td>
                  <td className="px-4 py-3 text-sm text-[var(--text-primary)]">
                    {lt.totalDays !== null ? lt.totalDays : (
                      <span className="text-[var(--text-secondary)] italic">
                        Unlimited
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-[var(--text-primary)]">
                    {lt.carryForwardDays}
                  </td>
                  <td className="px-4 py-3">
                    <YesNoBadge value={lt.isPaid} />
                  </td>
                  <td className="px-4 py-3">
                    <YesNoBadge value={lt.requiresDocument} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleEdit(lt)}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(lt)}
                        disabled={deleteMutation.isPending}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <LeaveTypeModal
          leaveType={editingType}
          open={modalOpen}
          onClose={handleModalClose}
        />
      </>
    );
  }
  ```

---

### Task 6: `frontend/src/pages/admin/admin-leave-types-page.tsx`

**File:** `frontend/src/pages/admin/admin-leave-types-page.tsx`

Route page component registered at `/admin/leave-types`. Fetches leave types via `useLeaveTypes()`. Lifts modal state for the "Add Leave Type" button (opens the modal in create mode with `leaveType={null}`). Composes the page header, `<LeaveTypesTable>`, and `<LeaveTypeModal>`.

- [ ] **Step 1: Create the file**

  ```bash
  mkdir -p frontend/src/pages/admin
  ```

  Create `frontend/src/pages/admin/admin-leave-types-page.tsx`:

  ```tsx
  import { useState } from "react";
  import { useLeaveTypes } from "../../hooks/use-leave-types";
  import { LeaveTypesTable } from "../../components/admin/leave-types-table";
  import { LeaveTypeModal } from "../../components/admin/leave-type-modal";

  export function AdminLeaveTypesPage() {
    const { data: leaveTypes = [], isLoading } = useLeaveTypes();
    const [modalOpen, setModalOpen] = useState(false);

    return (
      <div className="flex flex-col gap-6 p-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
              Leave Types
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Configure the leave types available to employees in your company.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            Add Leave Type
          </button>
        </div>

        {/* Table */}
        <LeaveTypesTable leaveTypes={leaveTypes} isLoading={isLoading} />

        {/* Create modal (edit modal is owned by the table) */}
        <LeaveTypeModal
          leaveType={null}
          open={modalOpen}
          onClose={() => setModalOpen(false)}
        />
      </div>
    );
  }
  ```

- [ ] **Step 2: Register the route in the router**

  In `frontend/src/main.tsx` (or wherever the React Router routes are defined), add the `/admin/leave-types` route inside the admin route group:

  ```tsx
  import { AdminLeaveTypesPage } from "./pages/admin/admin-leave-types-page";

  // Inside the admin route group:
  <Route path="leave-types" element={<AdminLeaveTypesPage />} />
  ```

import { useEffect, useState } from "react";
import { Loader2, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { getTrapDangerLevel } from "@/components/lgu/TrapReportDropdown";
import type { OvitrapDevice } from "@/types/device.types";
import { getLocalDateKey } from "@/utils/dateHelpers";
import { getErrorMessage } from "@/utils/errorHelpers";

export const REQUEST_TYPES = [
  "Send Monitoring Personnel",
  "Clean-up Drive",
  "Solution Misting",
] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;
export type PriorityType = (typeof PRIORITIES)[number];

export interface RequestActionPayload {
  deviceId: string;
  barangayId: string | null;
  description: string;
  notes: string;
  requestType: RequestType;
  priority: PriorityType;
  dueDate: string;
}

export interface RequestActionModalProps {
  open: boolean;
  device: OvitrapDevice | null;
  onClose: () => void;
  onSubmit: (payload: RequestActionPayload) => Promise<void>;
}

function getRequestDefaults(danger: ReturnType<typeof getTrapDangerLevel>): {
  requestType: RequestType;
  priority: PriorityType;
} {
  if (danger.level === "Critical") {
    return { requestType: "Solution Misting", priority: "Critical" };
  }
  if (danger.level === "High") {
    return { requestType: "Solution Misting", priority: "High" };
  }
  if (danger.level === "Moderate") {
    return { requestType: "Clean-up Drive", priority: "Medium" };
  }
  return { requestType: "Send Monitoring Personnel", priority: "Low" };
}

export function RequestActionModal({
  open,
  device,
  onClose,
  onSubmit,
}: RequestActionModalProps) {
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [requestType, setRequestType] = useState<RequestType | "">("");
  const [priority, setPriority] = useState<PriorityType | "">("");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && device) {
      setDescription(device.description || device.notes || "");
      setNotes("");
      setDueDate(getLocalDateKey());
      const danger = getTrapDangerLevel(
        device.today_mosquito_count ?? 0,
        device.consecutive_critical_days,
      );
      const defaults = getRequestDefaults(danger);
      setRequestType(defaults.requestType);
      setPriority(defaults.priority);
      setError(null);
    }
  }, [open, device]);

  if (!open || !device) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!requestType) {
      setError("Please select a Request Type.");
      return;
    }
    if (!priority) {
      setError("Please select a Priority.");
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        deviceId: device.id,
        barangayId: device.barangay_id,
        description: description.trim(),
        notes: notes.trim(),
        requestType,
        priority: priority as PriorityType,
        dueDate,
      });
      onClose();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, "Failed to submit request");
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open && !!device}
      onOpenChange={(isOpen) => {
        if (!isOpen && !saving) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-lg p-0 gap-0 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Post Request Action
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 mt-0.5">
              Submit a prescribed action for this active node
            </DialogDescription>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm px-3 py-2">
              {error}
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-600">
              Device ID <span className="text-rose-500">*</span>
            </Label>
            <Input
              value={device.device_code}
              readOnly
              className="h-9 text-sm bg-slate-50 text-slate-600 cursor-not-allowed"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-600">
              Request Type <span className="text-rose-500">*</span>
            </Label>
            <select
              value={requestType}
              onChange={(e) => setRequestType(e.target.value as RequestType | "")}
              className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              required
            >
              <option value="" disabled>
                Select request type…
              </option>
              {REQUEST_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-600">
              Priority <span className="text-rose-500">*</span>
            </Label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as PriorityType | "")}
              className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              required
            >
              <option value="" disabled>
                Select priority…
              </option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-600">
              Due Date <span className="text-rose-500">*</span>
            </Label>
            <Input
              type="date"
              value={dueDate}
              min={getLocalDateKey()}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-9 text-sm"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-600">
              Description
            </Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the situation or observation"
              className="h-9 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-600">
              Notes
            </Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Additional notes (optional)"
              className="h-9 text-sm"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
              className="h-9 px-4 text-sm"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving || !requestType || !priority || !dueDate}
              className="h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium gap-1.5"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Submitting…
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Submit Request
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

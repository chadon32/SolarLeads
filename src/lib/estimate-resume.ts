import type { InverterType } from "./solarPanels";
import { MAX_MONTHLY_BILL } from "./bill-average";
import { addressesMatch as sameRoof } from "./lead-validation";
export { sameRoof };

// Keep the original key so unexpired estimates saved by earlier releases still open.
export const RESUME_KEY = "solarProgress";
export const RESUME_TTL = 48 * 60 * 60 * 1000;
export type EstimateSetup = {
  address: string;
  monthlyBill?: number;
  panelCount?: number;
  addBattery?: boolean;
  batteryOption?: string;
  inverterType?: InverterType;
  latitude?: number;
  longitude?: number;
  selectedPanelId?: string;
};
export type SavedEstimate = EstimateSetup & { savedAt: string };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function decode(value: unknown, now: number): SavedEstimate | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.address !== "string" || !v.address.trim() || v.address.length > 512 || typeof v.savedAt !== "string") return null;
  const age = now - Date.parse(v.savedAt);
  if (!Number.isFinite(age) || age < 0 || age >= RESUME_TTL) return null;
  const number = (n: unknown, min: number, max: number) => typeof n === "number" && n >= min && n <= max ? n : undefined;
  const integer = (n: unknown, min: number, max: number) => Number.isInteger(n) ? number(n, min, max) : undefined;
  const id = (s: unknown) => typeof s === "string" && /^[\w.-]{1,100}$/.test(s) ? s : undefined;
  const lat = number(v.latitude, -90, 90), lng = number(v.longitude, -180, 180);
  return {
    address: v.address.trim(), savedAt: v.savedAt,
    monthlyBill: integer(v.monthlyBill, 1, MAX_MONTHLY_BILL), panelCount: integer(v.panelCount, 0, 500),
    addBattery: v.addBattery === true, batteryOption: id(v.batteryOption), selectedPanelId: id(v.selectedPanelId),
    inverterType: v.inverterType === "string" || v.inverterType === "microinverters" || v.inverterType === "optimizers" ? v.inverterType : undefined,
    ...(lat !== undefined && lng !== undefined ? { latitude: lat, longitude: lng } : {}),
  };
}

// Storage access can be denied, even when reading. Callers distinguish that from "no save".
export function readEstimate(store: Store, now = Date.now()): SavedEstimate | null {
  const raw = store.getItem(RESUME_KEY);
  if (raw === null) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { parsed = null; }
  const saved = decode(parsed, now);
  if (!saved) store.removeItem(RESUME_KEY);
  return saved;
}

export function saveEstimate(store: Store, setup: EstimateSetup, now = Date.now()) {
  const saved = decode({ ...setup, savedAt: new Date(now).toISOString() }, now);
  if (!saved) throw new Error("Invalid estimate");
  store.setItem(RESUME_KEY, JSON.stringify(saved));
  return saved;
}

export function forgetMatchingEstimate(store: Store, address: string) {
  const saved = readEstimate(store);
  if (saved && sameRoof(address, saved.address)) store.removeItem(RESUME_KEY);
}

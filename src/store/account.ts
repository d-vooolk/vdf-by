"use client";

import { create } from "zustand";

import { parseSellerMode, SELLER_MODE_COOKIE, type SellerMode } from "@/lib/seller-mode";

export interface AccountCustomer {
  name: string;
  phone: string;
  kind: "retail" | "wholesale";
  address: string;
  wholesaleStatus: "none" | "pending" | "approved" | "rejected";
  staff: boolean;
  sellerMode: SellerMode | null;
  cookieConsent: "yes" | "no" | null;
}

interface AccountState {
  status: "unknown" | "loading" | "guest" | "customer";
  customer: AccountCustomer | null;
  wholesale: Record<string, number> | null;
  stockVisible: boolean;
  load: (force?: boolean) => Promise<void>;
  reset: () => void;
  setSellerMode: (mode: SellerMode) => Promise<void>;
}

const GUEST_KEY = "vdf_guest";

function signedInHint(): boolean {
  return document.cookie.split("; ").includes("vdf_signed=1");
}

function browserSellerMode(): SellerMode {
  const prefix = `${SELLER_MODE_COOKIE}=`;
  const entry = document.cookie.split("; ").find((cookie) => cookie.startsWith(prefix));
  return parseSellerMode(entry?.slice(prefix.length));
}

function knownGuest(): boolean {
  try {
    return sessionStorage.getItem(GUEST_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberGuest(guest: boolean): void {
  try {
    if (guest) sessionStorage.setItem(GUEST_KEY, "1");
    else sessionStorage.removeItem(GUEST_KEY);
  } catch {}
}

export const useAccount = create<AccountState>()((set, get) => ({
  status: "unknown",
  customer: null,
  wholesale: null,
  stockVisible: false,
  load: async (force = false) => {
    const current = get().status;
    if (!force && (current === "loading" || current === "guest" || current === "customer")) return;
    if (!force && !signedInHint() && knownGuest()) {
      set({ status: "guest", customer: null, wholesale: null, stockVisible: false });
      return;
    }
    set({ status: "loading" });
    try {
      const response = await fetch("/api/account/", { cache: "no-store" });
      const data = (await response.json()) as {
        customer: AccountCustomer | null;
        wholesale?: Record<string, number> | null;
        stockVisible?: boolean;
      };
      rememberGuest(!data.customer);
      set({
        status: data.customer ? "customer" : "guest",
        customer: data.customer,
        wholesale: data.wholesale ?? null,
        stockVisible: data.stockVisible === true,
      });
    } catch {
      set({ status: "guest", customer: null, wholesale: null, stockVisible: false });
    }
  },
  reset: () => {
    rememberGuest(true);
    set({ status: "guest", customer: null, wholesale: null, stockVisible: false });
  },
  setSellerMode: async (mode) => {
    document.cookie = `${SELLER_MODE_COOKIE}=${mode}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    await get().load(true);
  },
}));

function syncSellerMode(): void {
  const { status, customer, load } = useAccount.getState();
  if (status !== "customer" || !customer?.sellerMode) return;
  if (customer.sellerMode !== browserSellerMode()) void load(true);
}

if (typeof window !== "undefined") {
  window.addEventListener("focus", syncSellerMode);
  window.addEventListener("pageshow", syncSellerMode);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncSellerMode();
  });
}

export function useWholesalePrice(key: string): number | null {
  return useAccount((state) => state.wholesale?.[key] ?? null);
}

export function useStaffPrices(): boolean {
  return useAccount((state) => state.customer?.staff === true);
}

export function useStockVisible(): boolean {
  return useAccount((state) => state.stockVisible);
}

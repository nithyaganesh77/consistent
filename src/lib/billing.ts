import { registerPlugin } from '@capacitor/core';
import { supabase } from '@/lib/supabase';
import { isNativeAndroid } from '@/lib/nativeAndroid';
import type { BillingCycle, PlanLimits, PlanTier, UserEntitlement } from '@/types/domain';

export const PLAY_SUBSCRIPTION_PRODUCT_ID = 'duo_pro_subscription';
export const PLAY_LIFETIME_PRODUCT_ID = 'duo_pro_lifetime';

export const FREE_PLAN_LIMITS: PlanLimits = {
  maxActiveHabits: 5,
  storageBudgetMb: 50,
};

export const PRO_PLAN_LIMITS: PlanLimits = {
  maxActiveHabits: 999,
  storageBudgetMb: 500,
};

export const DEFAULT_FREE_ENTITLEMENT: UserEntitlement = {
  planTier: 'free',
  billingCycle: 'none',
  status: 'free',
  isLifetime: false,
  productId: null,
  basePlanId: null,
  orderId: null,
  currentPeriodStart: null,
  currentPeriodEnd: null,
  autoRenewing: false,
  verifiedAt: null,
  limits: FREE_PLAN_LIMITS,
};

export interface DuoproPlanOption {
  cycle: Exclude<BillingCycle, 'none'>;
  name: string;
  priceInrLabel: string;
  periodLabel: string;
  badge?: string;
  productId: string;
  productType: 'subs' | 'inapp';
  basePlanId: string;
  description: string;
}

export const DUO_PRO_PLANS: DuoproPlanOption[] = [
  {
    cycle: 'monthly',
    name: 'DUO Pro Monthly',
    priceInrLabel: '₹99',
    periodLabel: '/ month',
    productId: PLAY_SUBSCRIPTION_PRODUCT_ID,
    productType: 'subs',
    basePlanId: 'monthly',
    description: 'Flexible monthly access. Cancel anytime in Google Play.',
  },
  {
    cycle: 'annual',
    name: 'DUO Pro Annual',
    priceInrLabel: '₹799',
    periodLabel: '/ year',
    badge: 'Best Value • Save 33%',
    productId: PLAY_SUBSCRIPTION_PRODUCT_ID,
    productType: 'subs',
    basePlanId: 'annual',
    description: 'Full year of DUO Pro (~₹66.5/mo). Renews yearly via Google Play.',
  },
  {
    cycle: 'lifetime',
    name: 'DUO Pro Lifetime',
    priceInrLabel: '₹1,499',
    periodLabel: 'one-time',
    badge: 'One-Time Pass',
    productId: PLAY_LIFETIME_PRODUCT_ID,
    productType: 'inapp',
    basePlanId: 'lifetime',
    description: 'Single one-time payment on Google Play — no recurring billing.',
  },
];

export interface PlayProductOffer {
  productId: string;
  productType: 'subs' | 'inapp';
  basePlanId: string;
  offerToken: string;
  title: string;
  formattedPrice: string;
  priceCurrencyCode: string;
}

export interface PlayPurchaseResult {
  purchaseToken: string;
  productId: string;
  productType: 'subs' | 'inapp';
  basePlanId?: string;
  orderId?: string;
  purchaseState: number;
  isAcknowledged: boolean;
}

interface PlayBillingPluginContract {
  queryProducts(): Promise<{ products: PlayProductOffer[] }>;
  launchPurchase(options: {
    productId: string;
    productType: 'subs' | 'inapp';
    basePlanId: string;
    offerToken?: string;
    obfuscatedAccountId?: string;
  }): Promise<PlayPurchaseResult>;
  queryActivePurchases(): Promise<{ purchases: PlayPurchaseResult[] }>;
  openManageSubscriptions(): Promise<{ opened: boolean }>;
}

const PlayBilling = registerPlugin<PlayBillingPluginContract>('PlayBilling');

/**
 * Authoritative client-side entitlement evaluator (fails closed to 'free').
 * Note: actual Pro features + RLS storage limits are also enforced server-side.
 */
export function getEffectiveTier(entitlement?: UserEntitlement | null, nowMs = Date.now()): PlanTier {
  if (!entitlement) return 'free';
  if (entitlement.isLifetime && entitlement.status === 'active') {
    return 'pro';
  }
  if (
    (entitlement.status === 'active' || entitlement.status === 'grace_period') &&
    entitlement.currentPeriodEnd
  ) {
    const endMs = new Date(entitlement.currentPeriodEnd).getTime();
    if (Number.isFinite(endMs) && endMs > nowMs) {
      return 'pro';
    }
  }
  return 'free';
}

export function normalizeEntitlement(raw?: Partial<UserEntitlement> | null): UserEntitlement {
  if (!raw) return { ...DEFAULT_FREE_ENTITLEMENT };
  const merged: UserEntitlement = {
    planTier: raw.planTier === 'pro' ? 'pro' : 'free',
    billingCycle:
      raw.billingCycle === 'monthly' || raw.billingCycle === 'annual' || raw.billingCycle === 'lifetime'
        ? raw.billingCycle
        : 'none',
    status: raw.status || 'free',
    isLifetime: Boolean(raw.isLifetime),
    productId: raw.productId ?? null,
    basePlanId: raw.basePlanId ?? null,
    orderId: raw.orderId ?? null,
    currentPeriodStart: raw.currentPeriodStart ?? null,
    currentPeriodEnd: raw.currentPeriodEnd ?? null,
    autoRenewing: Boolean(raw.autoRenewing),
    verifiedAt: raw.verifiedAt ?? null,
    limits: raw.limits || FREE_PLAN_LIMITS,
  };
  const tier = getEffectiveTier(merged);
  return {
    ...merged,
    planTier: tier,
    limits: tier === 'pro' ? PRO_PLAN_LIMITS : FREE_PLAN_LIMITS,
  };
}

export async function fetchServerEntitlement(): Promise<UserEntitlement> {
  if (!supabase) return { ...DEFAULT_FREE_ENTITLEMENT };
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) return { ...DEFAULT_FREE_ENTITLEMENT };

    const { data, error } = await supabase.rpc('get_my_effective_entitlement_tx');
    if (error || !data) return { ...DEFAULT_FREE_ENTITLEMENT };
    return normalizeEntitlement(data as Partial<UserEntitlement>);
  } catch {
    return { ...DEFAULT_FREE_ENTITLEMENT };
  }
}

export async function queryPlayStoreProducts(): Promise<PlayProductOffer[]> {
  if (!isNativeAndroid()) return [];
  try {
    const res = await PlayBilling.queryProducts();
    return Array.isArray(res.products) ? res.products : [];
  } catch {
    return [];
  }
}

export async function purchasePlanOnGooglePlay(
  plan: DuoproPlanOption,
  userId: string
): Promise<{ ok: boolean; entitlement?: UserEntitlement; message: string }> {
  if (!isNativeAndroid()) {
    return {
      ok: false,
      message: 'In-app purchases run inside the official DUO Android app via Google Play Billing.',
    };
  }
  if (!supabase) {
    return { ok: false, message: 'Cloud verification unavailable.' };
  }

  try {
    const offers = await queryPlayStoreProducts();
    const matched = offers.find(
      (o) => o.productId === plan.productId && o.basePlanId === plan.basePlanId
    );
    const purchase = await PlayBilling.launchPurchase({
      productId: plan.productId,
      productType: plan.productType,
      basePlanId: plan.basePlanId,
      offerToken: matched?.offerToken,
      obfuscatedAccountId: userId,
    });

    const { data, error } = await supabase.functions.invoke('verify-play-purchase', {
      body: {
        action: 'verify_purchase',
        purchaseToken: purchase.purchaseToken,
        productId: purchase.productId,
        productType: purchase.productType,
        basePlanId: purchase.basePlanId || plan.basePlanId,
        orderId: purchase.orderId || null,
      },
    });

    if (error || !data?.ok) {
      const msg =
        (data && typeof data.error === 'string' && data.error) ||
        error?.message ||
        'Server could not verify purchase with Google Play.';
      return { ok: false, message: msg };
    }

    const ent = normalizeEntitlement(data.entitlement as Partial<UserEntitlement>);
    return {
      ok: true,
      entitlement: ent,
      message: ent.planTier === 'pro' ? 'DUO Pro unlocked and verified!' : 'Purchase recorded (status pending).',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to complete Google Play purchase.',
    };
  }
}

export async function restorePurchasesFromGooglePlay(): Promise<{
  ok: boolean;
  entitlement?: UserEntitlement;
  message: string;
}> {
  if (!isNativeAndroid()) {
    const ent = await fetchServerEntitlement();
    return {
      ok: true,
      entitlement: ent,
      message:
        ent.planTier === 'pro'
          ? 'Your server-verified DUO Pro entitlement is active!'
          : 'No active DUO Pro subscription found on your account.',
    };
  }
  if (!supabase) {
    return { ok: false, message: 'Sign in online to restore Google Play purchases.' };
  }
  try {
    const { purchases } = await PlayBilling.queryActivePurchases();
    if (!purchases || purchases.length === 0) {
      const ent = await fetchServerEntitlement();
      return {
        ok: true,
        entitlement: ent,
        message: 'No active purchases found on this Google Play account.',
      };
    }

    const { data, error } = await supabase.functions.invoke('verify-play-purchase', {
      body: {
        action: 'restore_purchases',
        purchases,
      },
    });
    if (error || !data?.ok) {
      const msg =
        (data && typeof data.error === 'string' && data.error) ||
        error?.message ||
        'Restore verification failed.';
      return { ok: false, message: msg };
    }

    const ent = normalizeEntitlement(data.entitlement as Partial<UserEntitlement>);
    return {
      ok: true,
      entitlement: ent,
      message:
        ent.planTier === 'pro'
          ? `Restored DUO Pro (${data.restoredCount ?? 1} verified purchase).`
          : 'Purchases checked — no active Pro entitlement found.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to restore Google Play purchases.',
    };
  }
}

export async function openGooglePlaySubscriptionSettings(): Promise<void> {
  if (isNativeAndroid()) {
    await PlayBilling.openManageSubscriptions().catch(() => undefined);
  } else if (typeof window !== 'undefined') {
    window.open(
      'https://play.google.com/store/account/subscriptions?package=com.duo.risetogether',
      '_blank',
      'noopener,noreferrer'
    );
  }
}

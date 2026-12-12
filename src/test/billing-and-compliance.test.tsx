import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  DEFAULT_FREE_ENTITLEMENT,
  DUO_PRO_PLANS,
  FREE_PLAN_LIMITS,
  PRO_PLAN_LIMITS,
  getEffectiveTier,
  normalizeEntitlement,
} from '@/lib/billing';
import { UsageAccessDisclosureModal } from '@/components/modals/UsageAccessDisclosureModal';
import { PublicLegalPage, getPublicLegalRoute } from '@/pages/LegalPages';

vi.mock('@/store/AppContext', () => ({
  useApp: () => ({
    userId: null,
    workspace: null,
    deleteAccount: vi.fn(),
    exportUserData: vi.fn(),
  }),
}));

describe('DUO Pro Billing & Google Play Compliance', () => {
  it('evaluates entitlements fail-closed and blocks client-tampered Pro flags', () => {
    const now = new Date('2026-12-12T12:00:00Z').getTime();
    const futureIso = '2027-01-12T12:00:00Z';
    const pastIso = '2026-12-01T12:00:00Z';

    expect(getEffectiveTier(null, now)).toBe('free');
    expect(getEffectiveTier(DEFAULT_FREE_ENTITLEMENT, now)).toBe('free');

    // Valid active & grace_period subscriptions -> pro
    expect(
      getEffectiveTier(
        {
          ...DEFAULT_FREE_ENTITLEMENT,
          planTier: 'pro',
          billingCycle: 'monthly',
          status: 'active',
          currentPeriodEnd: futureIso,
        },
        now
      )
    ).toBe('pro');
    expect(
      getEffectiveTier(
        {
          ...DEFAULT_FREE_ENTITLEMENT,
          planTier: 'pro',
          billingCycle: 'annual',
          status: 'grace_period',
          currentPeriodEnd: futureIso,
        },
        now
      )
    ).toBe('pro');

    // Lifetime active -> pro without expiry
    expect(
      getEffectiveTier(
        {
          ...DEFAULT_FREE_ENTITLEMENT,
          planTier: 'pro',
          billingCycle: 'lifetime',
          status: 'active',
          isLifetime: true,
          currentPeriodEnd: null,
        },
        now
      )
    ).toBe('pro');

    // Expired, revoked, refunded, on_hold, paused, canceled -> free
    expect(
      getEffectiveTier(
        {
          ...DEFAULT_FREE_ENTITLEMENT,
          planTier: 'pro',
          status: 'active',
          currentPeriodEnd: pastIso,
        },
        now
      )
    ).toBe('free');

    for (const blockedStatus of ['revoked', 'refunded', 'on_hold', 'expired', 'free'] as const) {
      expect(
        getEffectiveTier(
          {
            ...DEFAULT_FREE_ENTITLEMENT,
            planTier: 'pro',
            isLifetime: blockedStatus === 'revoked' || blockedStatus === 'refunded',
            status: blockedStatus,
            currentPeriodEnd: futureIso,
          },
          now
        )
      ).toBe('free');
    }

    // Tampered local JSON claiming planTier='pro' while revoked normalizes down to free + free limits
    const normalized = normalizeEntitlement({
      planTier: 'pro',
      status: 'revoked',
      isLifetime: true,
      limits: PRO_PLAN_LIMITS,
    });
    expect(normalized.planTier).toBe('free');
    expect(normalized.limits).toEqual(FREE_PLAN_LIMITS);
  });

  it('configures proposed INR Pro pricing and Google Play SKUs accurately', () => {
    expect(DUO_PRO_PLANS).toHaveLength(3);
    expect(DUO_PRO_PLANS.find((p) => p.cycle === 'monthly')?.priceInrLabel).toBe('₹99');
    expect(DUO_PRO_PLANS.find((p) => p.cycle === 'annual')?.priceInrLabel).toBe('₹799');
    expect(DUO_PRO_PLANS.find((p) => p.cycle === 'lifetime')?.priceInrLabel).toBe('₹1,499');
    expect(DUO_PRO_PLANS.find((p) => p.cycle === 'lifetime')?.productType).toBe('inapp');
    expect(DUO_PRO_PLANS.find((p) => p.cycle === 'monthly')?.productType).toBe('subs');
  });

  it('shows Prominent Disclosure with explicit consent and decline controls before Usage Access', () => {
    const onConsent = vi.fn();
    const onDecline = vi.fn();

    render(<UsageAccessDisclosureModal open={true} onConsent={onConsent} onDecline={onDecline} />);

    expect(screen.getByText(/Prominent Disclosure: Android Usage Access/i)).toBeInTheDocument();
    expect(screen.getByText(/Zero Advertising & Zero Friend Sharing/i)).toBeInTheDocument();
    expect(screen.getByText(/UsageStatsManager/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /I Consent/i }));
    expect(onConsent).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Decline \(Stay Without Tracking\)/i }));
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it('maps and renders public Privacy Policy, Terms of Service, and Account Deletion routes without login', () => {
    expect(getPublicLegalRoute('/privacy')).toBe('privacy');
    expect(getPublicLegalRoute('/privacy-policy/')).toBe('privacy');
    expect(getPublicLegalRoute('/terms')).toBe('terms');
    expect(getPublicLegalRoute('/delete-account')).toBe('delete-account');
    expect(getPublicLegalRoute('/')).toBeNull();

    const { rerender } = render(<PublicLegalPage kind="privacy" />);
    expect(screen.getByRole('heading', { name: /Privacy Policy — DUO — Rise Together/i })).toBeInTheDocument();
    expect(screen.getByText(/Zero Advertising & No Data Selling/i)).toBeInTheDocument();
    expect(screen.getByText(/sells, rents, or shares personal habit/i)).toBeInTheDocument();

    rerender(<PublicLegalPage kind="terms" />);
    expect(screen.getByRole('heading', { name: /Terms of Service — DUO — Rise Together/i })).toBeInTheDocument();

    rerender(<PublicLegalPage kind="delete-account" />);
    expect(screen.getByRole('heading', { name: /Account & Data Deletion/i })).toBeInTheDocument();
  });
});

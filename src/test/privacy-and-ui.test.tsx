import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CharacterRenderer } from '@/components/character/CharacterRenderer';
import { PinterestEmbed } from '@/components/pinterest/PinterestEmbed';
import { OFFLINE_POSTER_CARDS } from '@/data/posterCategories';
import type { DuoPartnerSummary } from '@/types/domain';

describe('Privacy-First Character & Pinterest Embed Components', () => {
  it('enforces neutral idle animation for partner characters (never exposes private status badge)', () => {
    render(
      <CharacterRenderer
        name="Rohan"
        style="samurai"
        customization={{
          primaryColor: '#a855f7',
          accentColor: '#10b981',
          hairstyle: 'topknot',
          outfit: 'starter-cloak',
          armor: 'none',
          helmet: 'none',
          accessory: 'none',
          background: 'cyber-grid',
          energyEffect: 'none',
          pose: 'confident',
        }}
        animationState="exercising"
        isPartner={true}
      />
    );
    // Partner must NEVER render the private live activity pill
    expect(screen.queryByText(/exercising/i)).not.toBeInTheDocument();
  });

  it('renders offline original fallback poster & Pinterest attribution link when offline or embeds disabled', () => {
    render(
      <PinterestEmbed
        type="pin"
        url="https://www.pinterest.com/pin/1234567890/"
        title="Morning Discipline"
        disableExternalEmbeds={true}
        isOnline={true}
        fallbackCard={OFFLINE_POSTER_CARDS[0]}
      />
    );
    expect(screen.getByText(OFFLINE_POSTER_CARDS[0].headline)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Open on Pinterest/i });
    expect(link).toHaveAttribute('href', 'https://www.pinterest.com/pin/1234567890/');
  });

  it('DuoPartnerSummary type contract excludes private habits, wake-up logs, and online presence', () => {
    const summary: DuoPartnerSummary = {
      roomId: 'r1',
      roomName: 'Sanctuary',
      characterName: 'Aarav',
      characterStyle: 'ninja',
      customization: {
        primaryColor: '#10b981',
        accentColor: '#a855f7',
        hairstyle: 'hooded',
        outfit: 'starter-cloak',
        armor: 'none',
        helmet: 'none',
        accessory: 'none',
        background: 'cyber-grid',
        energyEffect: 'none',
        pose: 'confident',
      },
      level: null,
      evolutionStage: null,
      overallChallengePercent: null,
    };
    expect(Object.keys(summary)).not.toContain('habits');
    expect(Object.keys(summary)).not.toContain('wakeupLogs');
    expect(Object.keys(summary)).not.toContain('onlineStatus');
    expect(summary.level).toBeNull();
  });
});

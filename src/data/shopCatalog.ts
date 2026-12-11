import type { ShopItem } from '@/types/domain';

export const SHOP_CATALOG: ShopItem[] = [
  // Outfits
  { id: 'outfit-cyber-jacket', name: 'Neon Runner Jacket', category: 'outfit', description: 'Sleek tactical jacket with emerald circuit trim.', costCoins: 60, value: 'cyber-jacket', previewColor: '#10b981' },
  { id: 'outfit-ronin-robe', name: 'Midnight Ronin Haori', category: 'outfit', description: 'Flowing obsidian samurai coat for silent focus.', costCoins: 90, value: 'ronin-robe', previewColor: '#a855f7' },
  { id: 'outfit-orbital-suit', name: 'Orbital Vanguard Suit', category: 'outfit', description: 'Deep-space exploration suit built for endurance.', costCoins: 140, value: 'orbital-suit', previewColor: '#06b6d4' },

  // Armor
  { id: 'armor-emerald-plate', name: 'Emerald Aegis Plate', category: 'armor', description: 'Reinforced discipline chestplate with subtle glow.', costCoins: 110, value: 'emerald-plate', previewColor: '#10b981' },
  { id: 'armor-obsidian-guard', name: 'Obsidian Shoulder Guard', category: 'armor', description: 'Forged from comeback streaks and resilience.', costCoins: 150, value: 'obsidian-guard', previewColor: '#6366f1' },
  { id: 'armor-ascended-crest', name: 'Ascended Golden Crest', category: 'armor', description: 'Legendary chest emblem for elite champions.', costCoins: 260, minLevel: 10, value: 'ascended-crest', previewColor: '#f59e0b' },

  // Helmets / Headgear
  { id: 'helmet-cyber-visor', name: 'Pulse HUD Visor', category: 'helmet', description: 'Holographic focus visor that blocks distraction.', costCoins: 75, value: 'cyber-visor', previewColor: '#34d399' },
  { id: 'helmet-samurai-kabuto', name: 'Crescent Kabuto', category: 'helmet', description: 'Traditional warrior crest reimagined in neon.', costCoins: 160, value: 'samurai-kabuto', previewColor: '#f43f5e' },
  { id: 'helmet-star-crown', name: 'Astral Crown', category: 'helmet', description: 'Floating luminous halo for relentless consistency.', costCoins: 240, minLevel: 15, value: 'star-crown', previewColor: '#fbbf24' },

  // Accessories
  { id: 'acc-katana', name: 'Discipline Katana', category: 'accessory', description: 'Mounted energy blade symbolizing sharp focus.', costCoins: 85, value: 'energy-katana', previewColor: '#a855f7' },
  { id: 'acc-holo-book', name: 'Floating Holo-Tome', category: 'accessory', description: 'Orbiting study codex for deep work warriors.', costCoins: 70, value: 'holo-book', previewColor: '#38bdf8' },
  { id: 'acc-drone', name: 'Focus Companion Drone', category: 'accessory', description: 'Mini orb that hovers gently beside your avatar.', costCoins: 130, value: 'focus-drone', previewColor: '#10b981' },
  { id: 'acc-wings', name: 'Photon Wings', category: 'accessory', description: 'Lightweight translucent energy wings.', costCoins: 280, minLevel: 20, value: 'photon-wings', previewColor: '#c084fc' },

  // Energy Effects
  { id: 'fx-emerald-aura', name: 'Emerald Flame Aura', category: 'energyEffect', description: 'Calm emerald radiance pulsing behind your hero.', costCoins: 80, value: 'emerald-aura', previewColor: '#10b981' },
  { id: 'fx-purple-lightning', name: 'Electric Purple Surge', category: 'energyEffect', description: 'High-voltage purple sparks of focus.', costCoins: 120, value: 'purple-lightning', previewColor: '#a855f7' },
  { id: 'fx-solar-rings', name: 'Solar Ascension Rings', category: 'energyEffect', description: 'Orbiting golden geometric rings.', costCoins: 220, value: 'solar-rings', previewColor: '#f59e0b' },

  // Backgrounds
  { id: 'bg-neon-dojo', name: 'Neon Twilight Dojo', category: 'background', description: 'Minimalist mountain & lantern silhouette.', costCoins: 65, value: 'neon-dojo', previewColor: '#a855f7' },
  { id: 'bg-starfield', name: 'Deep Nebula Horizon', category: 'background', description: 'Quiet cosmos for uninterrupted ambition.', costCoins: 95, value: 'starfield', previewColor: '#6366f1' },
  { id: 'bg-sunrise-peak', name: 'Dawn Summit', category: 'background', description: 'Early-riser alpine sunrise glow.', costCoins: 110, value: 'sunrise-peak', previewColor: '#f59e0b' },

  // Poses
  { id: 'pose-victory', name: 'Champion Victory Stance', category: 'pose', description: 'Triumphant raised-guard pose.', costCoins: 55, value: 'victory', previewColor: '#10b981' },
  { id: 'pose-meditate', name: 'Floating Zen Stance', category: 'pose', description: 'Calm centered meditative levitation.', costCoins: 75, value: 'meditate', previewColor: '#8b5cf6' },

  // App Themes
  { id: 'theme-cyber-violet', name: 'Theme: Cyber Violet', category: 'theme', description: 'Electric violet & cyan highlights across DUO.', costCoins: 100, value: 'cyber-violet', previewColor: '#a855f7' },
  { id: 'theme-solar-gold', name: 'Theme: Solar Dawn', category: 'theme', description: 'Warm amber gold & emerald accents.', costCoins: 100, value: 'solar-gold', previewColor: '#f59e0b' },
  { id: 'theme-crimson-samurai', name: 'Theme: Crimson Samurai', category: 'theme', description: 'Bold rose-crimson & violet contrast.', costCoins: 120, value: 'crimson-samurai', previewColor: '#f43f5e' },
  { id: 'theme-arctic-cyan', name: 'Theme: Arctic Focus', category: 'theme', description: 'Crisp glacial cyan & emerald palette.', costCoins: 100, value: 'arctic-cyan', previewColor: '#06b6d4' },
];

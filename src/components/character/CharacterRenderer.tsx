import React from 'react';
import { motion } from 'framer-motion';
import type {
  CharacterAnimationState,
  CharacterCustomization,
  CharacterStyle,
  EvolutionStage,
} from '@/types/domain';
import { cn } from '@/lib/utils';

export const CHARACTER_STYLES: Array<{
  id: CharacterStyle;
  label: string;
  vibe: string;
}> = [
  { id: 'cyberpunk_hero', label: 'Cyberpunk Hero', vibe: 'Neon street discipline' },
  { id: 'samurai', label: 'Samurai', vibe: 'Silent honor & precision' },
  { id: 'ninja', label: 'Shadow Ninja', vibe: 'Stealth consistency' },
  { id: 'robot_warrior', label: 'Robot Warrior', vibe: 'Relentless precision core' },
  { id: 'futuristic_soldier', label: 'Futuristic Soldier', vibe: 'Tactical mission focus' },
  { id: 'space_explorer', label: 'Space Explorer', vibe: 'Boundless ambition' },
  { id: 'anime_adventurer', label: 'Anime Adventurer', vibe: 'Main-character growth' },
];

interface CharacterRendererProps {
  name: string;
  style: CharacterStyle;
  customization: CharacterCustomization;
  level?: number | null;
  evolutionStage?: EvolutionStage | null;
  animationState?: CharacterAnimationState;
  isPartner?: boolean; // Enforces neutral idle animation so partner activity is never revealed
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function CharacterRenderer({
  name,
  style,
  customization,
  level,
  evolutionStage,
  animationState = 'idle',
  isPartner = false,
  size = 'md',
  className,
}: CharacterRendererProps) {
  // Non-negotiable privacy enforcement: friend's character ALWAYS uses neutral idle animation
  const effectiveAnim: CharacterAnimationState = isPartner ? 'idle' : animationState;
  const primary = customization.primaryColor || '#10b981';
  const accent = customization.accentColor || '#a855f7';

  const dims = size === 'sm' ? 'w-28 h-32' : size === 'lg' ? 'w-52 h-60' : 'w-36 h-44';
  const tierRing = (level ?? 1) >= 21 ? 2 : (level ?? 1) >= 6 ? 1 : 0;

  const isRobot = style === 'robot_warrior';
  const isSamurai = style === 'samurai';
  const isNinja = style === 'ninja';
  const isSpace = style === 'space_explorer';
  const isSoldier = style === 'futuristic_soldier';

  const bodyMotionClass =
    effectiveAnim === 'celebrating' || effectiveAnim === 'level_up' || effectiveAnim === 'comeback'
      ? 'animate-char-celebrate'
      : 'animate-char-breathe';

  return (
    <div
      className={cn(
        'relative flex flex-col items-center justify-center rounded-2xl overflow-hidden select-none border border-white/10',
        dims,
        className
      )}
      aria-label={`${name} (${style.replace('_', ' ')}) character`}
    >
      {/* Background Scene */}
      <svg viewBox="0 0 200 230" className="w-full h-full">
        <defs>
          <radialGradient id={`aura-${name.replace(/\s+/g, '')}-${isPartner ? 'p' : 'u'}`} cx="50%" cy="48%" r="50%">
            <stop offset="0%" stopColor={primary} stopOpacity="0.45" />
            <stop offset="65%" stopColor={accent} stopOpacity="0.16" />
            <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`bg-${isPartner ? 'p' : 'u'}`} x1="0" y1="0" x2="1" y2="1">
            {customization.background === 'sunrise-peak' ? (
              <>
                <stop offset="0%" stopColor="#451a03" />
                <stop offset="55%" stopColor="#1e1b4b" />
                <stop offset="100%" stopColor="#09090b" />
              </>
            ) : customization.background === 'starfield' ? (
              <>
                <stop offset="0%" stopColor="#0f172a" />
                <stop offset="50%" stopColor="#1e1b4b" />
                <stop offset="100%" stopColor="#020617" />
              </>
            ) : customization.background === 'neon-dojo' ? (
              <>
                <stop offset="0%" stopColor="#2e1065" />
                <stop offset="60%" stopColor="#18181b" />
                <stop offset="100%" stopColor="#09090b" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#09090b" />
                <stop offset="60%" stopColor="#111827" />
                <stop offset="100%" stopColor="#09090b" />
              </>
            )}
          </linearGradient>
        </defs>

        <rect width="200" height="230" fill={`url(#bg-${isPartner ? 'p' : 'u'})`} />

        {/* Subtle geometric backdrop */}
        {customization.background === 'starfield' && (
          <g fill="#f4f4f5" opacity="0.55">
            <circle cx="28" cy="30" r="1.5" />
            <circle cx="165" cy="42" r="2" />
            <circle cx="148" cy="24" r="1" />
            <circle cx="42" cy="70" r="1.2" />
            <circle cx="176" cy="95" r="1.5" />
          </g>
        )}
        {customization.background === 'sunrise-peak' && (
          <g opacity="0.35">
            <circle cx="100" cy="148" r="46" fill="#f59e0b" />
            <polygon points="0,230 64,132 128,230" fill="#18181b" />
            <polygon points="86,230 148,144 200,230" fill="#09090b" />
          </g>
        )}
        {customization.background === 'cyber-grid' && (
          <g stroke={primary} strokeOpacity="0.14" strokeWidth="1">
            <line x1="0" y1="185" x2="200" y2="185" />
            <line x1="0" y1="205" x2="200" y2="205" />
            <line x1="40" y1="170" x2="10" y2="230" />
            <line x1="100" y1="170" x2="100" y2="230" />
            <line x1="160" y1="170" x2="190" y2="230" />
          </g>
        )}

        {/* Energy Effects / Aura */}
        {(customization.energyEffect !== 'none' || tierRing > 0 || effectiveAnim === 'level_up' || effectiveAnim === 'comeback') && (
          <g className="animate-char-aura">
            <circle
              cx="100"
              cy="115"
              r="76"
              fill={`url(#aura-${name.replace(/\s+/g, '')}-${isPartner ? 'p' : 'u'})`}
            />
            {(customization.energyEffect === 'solar-rings' || tierRing >= 2) && (
              <ellipse
                cx="100"
                cy="120"
                rx="64"
                ry="22"
                fill="none"
                stroke={customization.energyEffect === 'solar-rings' ? '#f59e0b' : primary}
                strokeWidth="2"
                strokeDasharray="8 6"
                opacity="0.7"
              />
            )}
            {customization.energyEffect === 'purple-lightning' && (
              <g stroke="#c084fc" strokeWidth="2.5" fill="none" opacity="0.85">
                <polyline points="35,90 48,108 40,122 54,142" />
                <polyline points="165,86 150,104 160,120 146,138" />
              </g>
            )}
          </g>
        )}

        {/* Ground shadow */}
        <ellipse cx="100" cy="204" rx="44" ry="9" fill="#000" opacity="0.45" />

        {/* Animated Character Rig */}
        <g className={bodyMotionClass}>
          {/* Photon Wings Accessory (behind body) */}
          {customization.accessory === 'photon-wings' && (
            <g opacity="0.78">
              <path d="M84 115 L22 72 L36 128 L78 134 Z" fill={accent} opacity="0.55" />
              <path d="M116 115 L178 72 L164 128 L122 134 Z" fill={accent} opacity="0.55" />
            </g>
          )}

          {/* Katana Accessory (behind shoulder) */}
          {(customization.accessory === 'energy-katana' || isSamurai) && (
            <g>
              <line x1="142" y1="68" x2="62" y2="164" stroke="#e4e4e7" strokeWidth="4" strokeLinecap="round" />
              <line x1="142" y1="68" x2="128" y2="85" stroke={accent} strokeWidth="6" strokeLinecap="round" />
            </g>
          )}

          {/* Legs */}
          <rect x="78" y="156" width="16" height="42" rx="8" fill="#18181b" stroke={primary} strokeWidth="1.5" />
          <rect x="106" y="156" width="16" height="42" rx="8" fill="#18181b" stroke={primary} strokeWidth="1.5" />
          {/* Boots */}
          <rect x="74" y="188" width="22" height="12" rx="5" fill={primary} />
          <rect x="104" y="188" width="22" height="12" rx="5" fill={primary} />

          {/* Torso & Outfit */}
          <path
            d="M68 106 Q100 94 132 106 L126 164 Q100 170 74 164 Z"
            fill={
              customization.outfit === 'ronin-robe'
                ? '#1e1b4b'
                : customization.outfit === 'orbital-suit'
                  ? '#1e293b'
                  : '#18181f'
            }
            stroke={primary}
            strokeWidth="2.2"
          />

          {/* Outfit Accent Collar / Trim */}
          <path d="M82 106 L100 132 L118 106" fill="none" stroke={accent} strokeWidth="3.5" strokeLinecap="round" />

          {/* Armor Chestplate */}
          {(customization.armor !== 'none' || isSoldier || isRobot) && (
            <g>
              <polygon
                points="74,112 100,122 126,112 120,144 100,152 80,144"
                fill={customization.armor === 'ascended-crest' ? '#f59e0b' : primary}
                opacity="0.32"
                stroke={customization.armor === 'ascended-crest' ? '#fbbf24' : primary}
                strokeWidth="2"
              />
              <circle cx="100" cy="130" r="6" fill={customization.armor === 'ascended-crest' ? '#fbbf24' : primary} />
            </g>
          )}

          {/* Arms (pose & activity aware for private user) */}
          {effectiveAnim === 'exercising' ? (
            <g>
              <path d="M70 112 L46 84" stroke="#27272a" strokeWidth="13" strokeLinecap="round" />
              <path d="M130 112 L154 84" stroke="#27272a" strokeWidth="13" strokeLinecap="round" />
              <rect x="34" y="76" width="24" height="8" rx="3" fill={primary} />
              <rect x="142" y="76" width="24" height="8" rx="3" fill={primary} />
            </g>
          ) : customization.pose === 'victory' || effectiveAnim === 'celebrating' || effectiveAnim === 'level_up' ? (
            <g>
              <path d="M70 112 L48 76" stroke="#27272a" strokeWidth="13" strokeLinecap="round" />
              <path d="M130 112 L152 76" stroke="#27272a" strokeWidth="13" strokeLinecap="round" />
              <circle cx="48" cy="74" r="7" fill={primary} />
              <circle cx="152" cy="74" r="7" fill={primary} />
            </g>
          ) : (
            <g>
              <path d="M70 112 L56 146" stroke="#27272a" strokeWidth="13" strokeLinecap="round" />
              <path d="M130 112 L144 146" stroke="#27272a" strokeWidth="13" strokeLinecap="round" />
              <circle cx="56" cy="148" r="6.5" fill={primary} />
              <circle cx="144" cy="148" r="6.5" fill={primary} />
            </g>
          )}

          {/* Neck & Head */}
          <rect x="92" y="88" width="16" height="14" rx="5" fill={isRobot ? '#3f3f46' : '#e5c1a1'} />

          {isRobot ? (
            <rect x="70" y="42" width="60" height="50" rx="14" fill="#27272a" stroke={primary} strokeWidth="2.5" />
          ) : isSpace ? (
            <g>
              <circle cx="100" cy="68" r="32" fill="#1e293b" stroke={primary} strokeWidth="2.5" />
              <ellipse cx="100" cy="70" rx="23" ry="18" fill="#0f172a" stroke={accent} strokeWidth="1.5" />
            </g>
          ) : (
            <circle cx="100" cy="68" r="28" fill="#f1d2b6" />
          )}

          {/* Ninja Mask */}
          {isNinja && (
            <path d="M72 68 Q100 62 128 68 L124 88 Q100 98 76 88 Z" fill="#18181b" stroke={primary} strokeWidth="1.5" />
          )}

          {/* Eyes (blinking) */}
          <g className="animate-char-blink">
            {isRobot || isSpace || customization.helmet === 'cyber-visor' ? (
              <rect x="79" y="61" width="42" height="11" rx="5.5" fill={primary} opacity="0.95" />
            ) : (
              <>
                <circle cx="89" cy="67" r="4" fill="#18181b" />
                <circle cx="111" cy="67" r="4" fill="#18181b" />
                <circle cx="90.5" cy="65.5" r="1.4" fill="#fff" />
                <circle cx="112.5" cy="65.5" r="1.4" fill="#fff" />
              </>
            )}
          </g>

          {/* Smile / Expression */}
          {!isRobot && !isNinja && !isSpace && (
            <path
              d={
                effectiveAnim === 'celebrating' || effectiveAnim === 'level_up'
                  ? 'M91 79 Q100 88 109 79'
                  : 'M93 80 Q100 85 107 80'
              }
              fill="none"
              stroke="#713f12"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          )}

          {/* Hair / Helmet */}
          {!isRobot && !isSpace && (
            <g>
              {customization.hairstyle === 'topknot' || isSamurai ? (
                <>
                  <path d="M72 60 Q100 30 128 60 Q116 48 100 48 Q84 48 72 60 Z" fill="#18181b" />
                  <circle cx="100" cy="36" r="9" fill="#18181b" stroke={accent} strokeWidth="2" />
                </>
              ) : customization.hairstyle === 'hooded' || isNinja ? (
                <path d="M68 74 Q66 34 100 32 Q134 34 132 74 Q120 48 100 48 Q80 48 68 74 Z" fill="#18181b" stroke={primary} strokeWidth="1.5" />
              ) : customization.hairstyle === 'flowing' ? (
                <path d="M68 76 Q68 34 100 34 Q132 34 132 76 L136 92 L122 86 Q116 50 100 50 Q84 50 78 86 L64 92 Z" fill="#1e1b4b" />
              ) : (
                /* Spiky / Sleek Hero Hair */
                <path
                  d="M70 62 L76 42 L88 48 L100 30 L112 46 L124 38 L130 62 Q115 50 100 50 Q85 50 70 62 Z"
                  fill="#18181b"
                  stroke={accent}
                  strokeWidth="1.2"
                />
              )}
            </g>
          )}

          {/* Special Helmets / Crowns */}
          {customization.helmet === 'samurai-kabuto' && (
            <g>
              <path d="M68 54 Q100 28 132 54 Z" fill="#27272a" stroke="#f43f5e" strokeWidth="2" />
              <path d="M100 44 L80 20 M100 44 L120 20" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" />
            </g>
          )}
          {customization.helmet === 'star-crown' && (
            <ellipse cx="100" cy="26" rx="22" ry="6" fill="none" stroke="#fbbf24" strokeWidth="3" />
          )}

          {/* Floating Companion Accessories */}
          {customization.accessory === 'focus-drone' && (
            <g>
              <circle cx="164" cy="54" r="10" fill="#18181b" stroke={primary} strokeWidth="2" />
              <circle cx="164" cy="54" r="4" fill={primary} />
            </g>
          )}
          {(customization.accessory === 'holo-book' || effectiveAnim === 'studying') && (
            <g>
              <rect x="26" y="114" width="24" height="18" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
              <line x1="38" y1="116" x2="38" y2="130" stroke="#38bdf8" strokeWidth="1.5" />
            </g>
          )}
          {effectiveAnim === 'waking_up' && (
            <g>
              <circle cx="162" cy="36" r="11" fill="#f59e0b" opacity="0.9" />
            </g>
          )}
        </g>
      </svg>

      {/* Subtle status badge for private user only */}
      {!isPartner && effectiveAnim !== 'idle' && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="absolute top-2 right-2 rounded-full bg-emerald-500/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-950"
        >
          {effectiveAnim.replace('_', ' ')}
        </motion.div>
      )}

      {/* Evolution stage chip (only if allowed/provided) */}
      {evolutionStage && (
        <div className="absolute bottom-1.5 inset-x-1.5 text-center">
          <span className="inline-block rounded-full bg-black/70 backdrop-blur-md border border-white/10 px-2 py-0.5 text-[10px] font-medium text-zinc-200 truncate max-w-full">
            {level ? `Lv.${level} • ` : ''}
            {evolutionStage}
          </span>
        </div>
      )}
    </div>
  );
}

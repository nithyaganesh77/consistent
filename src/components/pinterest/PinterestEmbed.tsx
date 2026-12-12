import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Heart, ShieldOff, Sparkles, WifiOff, X } from 'lucide-react';
import type { OfflinePosterCard } from '@/types/domain';
import { cn } from '@/lib/utils';

declare global {
  interface Window {
    doBuild?: (el?: HTMLElement) => void;
    __duoPinitLoading?: boolean;
  }
}

function ensurePinterestScriptInjected() {
  if (typeof window === 'undefined') return;
  if (typeof window.doBuild === 'function') return;

  const existing = document.querySelector<HTMLScriptElement>(
    'script[data-duo-pinit="true"], script[src*="assets.pinterest.com/js/pinit"]'
  );
  if (existing) return;

  const script = document.createElement('script');
  script.src = 'https://assets.pinterest.com/js/pinit.js';
  script.async = true;
  script.defer = true;
  script.setAttribute('data-pin-build', 'doBuild');
  script.setAttribute('data-duo-pinit', 'true');
  document.body.appendChild(script);
}

export function OfflinePosterVisual({
  card,
  contextReason,
  compact = false,
  className,
}: {
  card: OfflinePosterCard;
  contextReason?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br flex flex-col justify-between',
        card.gradient,
        compact ? 'p-5 min-h-[200px]' : 'p-6 sm:p-8 min-h-[280px] sm:min-h-[320px]',
        className
      )}
    >
      {/* Decorative subtle geometric light */}
      <div
        className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full blur-3xl opacity-25"
        style={{ backgroundColor: card.accent }}
      />
      <div className="pointer-events-none absolute -bottom-16 -left-16 h-40 w-40 rounded-full blur-3xl opacity-15 bg-purple-500" />

      <div className="relative z-10 flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-200"
        >
          <Sparkles className="h-3 w-3" style={{ color: card.accent }} />
          {card.categorySlug.replace(/-/g, ' ')}
        </span>
        {contextReason && (
          <span className="text-[11px] text-zinc-400 truncate max-w-[60%] text-right">
            {contextReason}
          </span>
        )}
      </div>

      <div className="relative z-10 my-5">
        <h3
          className={cn(
            'font-display font-bold tracking-tight text-white leading-[1.12]',
            compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl md:text-4xl'
          )}
        >
          {card.headline}
        </h3>
        <p className="mt-3 text-sm sm:text-base text-zinc-300 max-w-xl leading-relaxed">
          {card.subline}
        </p>
      </div>

      <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-3 text-[11px] text-zinc-400">
        <span>DUO Original Poster • Always Offline-Ready</span>
        {card.author && <span className="font-medium text-zinc-300">— {card.author}</span>}
      </div>
    </div>
  );
}

interface PinterestEmbedProps {
  type: 'pin' | 'board';
  url: string;
  title?: string;
  creatorAttribution?: string;
  refreshKey?: number;
  width?: 'small' | 'medium' | 'large';
  boardWidth?: number;
  boardHeight?: number;
  disableExternalEmbeds?: boolean;
  isOnline?: boolean;
  fallbackCard?: OfflinePosterCard;
  onUnavailable?: () => void;
  className?: string;
}

/**
 * Official Pinterest Pin & Board Widget component.
 * Uses only https://assets.pinterest.com/js/pinit.js with data-pin-build="doBuild".
 * Preserves Pinterest attribution and original links; gracefully falls back when offline or blocked.
 */
export function PinterestEmbed({
  type,
  url,
  title,
  creatorAttribution,
  refreshKey = 0,
  width = 'large',
  boardWidth = 420,
  boardHeight = 320,
  disableExternalEmbeds = false,
  isOnline = true,
  fallbackCard,
  onUnavailable,
  className,
}: PinterestEmbedProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onUnavailableRef = useRef(onUnavailable);
  const [timedOutKey, setTimedOutKey] = useState<string | null>(null);

  useEffect(() => {
    onUnavailableRef.current = onUnavailable;
  }, [onUnavailable]);

  const canLoadExternal = !disableExternalEmbeds && isOnline;
  const embedKey = `${type}:${url}:${width}:${boardWidth}:${boardHeight}:${refreshKey}`;
  const widgetTimedOut = timedOutKey === embedKey;

  useEffect(() => {
    if (!canLoadExternal) return;

    const el = containerRef.current;
    if (!el) return;

    // Responsive board width computed on mount/key change so official widget fits compact phones cleanly
    const responsiveBoardWidth =
      typeof window !== 'undefined'
        ? Math.max(220, Math.min(boardWidth, window.innerWidth - 64))
        : boardWidth;

    // Build clean official anchor tag inside a detached wrapper so pinit_main.js
    // never hits a null parentNode if React unmounts while JSONP is in flight.
    el.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'duo-pin-slot';
    const anchor = document.createElement('a');
    anchor.href = url;
    if (type === 'pin') {
      anchor.setAttribute('data-pin-do', 'embedPin');
      anchor.setAttribute('data-pin-width', width);
    } else {
      anchor.setAttribute('data-pin-do', 'embedBoard');
      anchor.setAttribute('data-pin-board-width', String(Math.max(130, responsiveBoardWidth)));
      anchor.setAttribute('data-pin-scale-height', String(Math.max(120, boardHeight)));
      anchor.setAttribute('data-pin-scale-width', '80');
    }
    anchor.textContent = title || 'View on Pinterest';
    wrapper.appendChild(anchor);
    el.appendChild(wrapper);

    let active = true;
    // pinit.js automatically builds all matching DOM anchors on its first initialization.
    // Only invoke window.doBuild(wrapper) if pinit_main.js was ALREADY initialized beforehand,
    // preventing duplicate JSONP builds that cause null parentNode.insertBefore errors.
    const alreadyInitialized = typeof window.doBuild === 'function';
    ensurePinterestScriptInjected();

    if (alreadyInitialized) {
      wrapper.dataset.pinBuilt = '1';
      try {
        window.doBuild?.(wrapper);
      } catch {
        window.setTimeout(() => {
          if (active) setTimedOutKey(embedKey);
        }, 0);
      }
    }

    // If widget fails to hydrate (blocked by adblocker, deleted pin, or private pin), show helpful fallback
    const timer = setTimeout(() => {
      if (!active || !containerRef.current) return;
      const hydrated = containerRef.current.querySelector('span[class*="PIN_"], iframe');
      if (!hydrated) {
        setTimedOutKey(embedKey);
        onUnavailableRef.current?.();
      }
    }, 6500);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [url, type, width, boardWidth, boardHeight, title, canLoadExternal, embedKey]);

  if (!canLoadExternal || widgetTimedOut) {
    return (
      <div className={cn('space-y-3', className)}>
        {fallbackCard ? (
          <OfflinePosterVisual card={fallbackCard} compact />
        ) : (
          <div className="rounded-2xl border border-white/10 bg-zinc-900/80 p-5 text-center space-y-2">
            {disableExternalEmbeds ? (
              <ShieldOff className="h-6 w-6 mx-auto text-purple-400" />
            ) : !isOnline ? (
              <WifiOff className="h-6 w-6 mx-auto text-amber-400" />
            ) : (
              <Sparkles className="h-6 w-6 mx-auto text-emerald-400" />
            )}
            <p className="text-sm font-medium text-zinc-200">
              {disableExternalEmbeds
                ? 'External Pinterest embeds paused by your privacy setting.'
                : !isOnline
                  ? 'Offline — showing fallback until connection returns.'
                  : 'This Pinterest Pin could not be loaded (private, deleted, or blocked).'}
            </p>
          </div>
        )}
        <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
          <span>Source: Pinterest ({type})</span>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium"
          >
            Open on Pinterest <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('space-y-2', className)}>
      <div
        ref={containerRef}
        className="flex justify-center overflow-x-auto rounded-2xl bg-zinc-950/60 p-2 border border-white/10 min-h-[180px]"
      />
      <div className="flex items-center justify-between text-xs text-zinc-400 px-1 gap-2 flex-wrap">
        <span className="truncate">
          Official Pinterest Widget • {title || (type === 'board' ? 'Public Board' : 'Saved Pin')}
          {creatorAttribution ? ` • ${creatorAttribution}` : ''}
        </span>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium"
        >
          Open on Pinterest <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}

export interface FullscreenPosterTarget {
  kind: 'pin' | 'board' | 'offline_card';
  id: string;
  title: string;
  categorySlug: string;
  url?: string;
  offlineCard?: OfflinePosterCard;
}

export function PosterFullscreenModal({
  item,
  isFavorite,
  onToggleFavorite,
  onPrev,
  onNext,
  onClose,
  disableExternalEmbeds,
  isOnline,
}: {
  item: FullscreenPosterTarget | null;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
  disableExternalEmbeds?: boolean;
  isOnline?: boolean;
}) {
  if (!item) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Fullscreen poster: ${item.title}`}
      className="fixed inset-0 z-[60] bg-[#050507]/96 backdrop-blur-2xl flex flex-col justify-between p-4 sm:p-6 overflow-y-auto"
    >
      <div className="max-w-4xl w-full mx-auto flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
            {item.categorySlug.replace(/-/g, ' ')} • Fullscreen Poster View
          </div>
          <h3 className="font-display font-bold text-base sm:text-lg text-white truncate">{item.title}</h3>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label="Favorite poster"
              className="h-10 w-10 rounded-xl bg-zinc-900 border border-white/15 flex items-center justify-center cursor-pointer hover:bg-zinc-800"
            >
              <Heart className={`h-4.5 w-4.5 ${isFavorite ? 'fill-rose-500 text-rose-500' : 'text-zinc-200'}`} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fullscreen poster"
            className="h-10 w-10 rounded-xl bg-zinc-900 border border-white/15 flex items-center justify-center cursor-pointer hover:bg-zinc-800 text-zinc-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="max-w-4xl w-full mx-auto my-auto py-4">
        {item.kind === 'offline_card' && item.offlineCard ? (
          <OfflinePosterVisual card={item.offlineCard} />
        ) : item.url ? (
          <PinterestEmbed
            type={item.kind === 'board' ? 'board' : 'pin'}
            url={item.url}
            title={item.title}
            width="large"
            boardWidth={820}
            boardHeight={480}
            disableExternalEmbeds={disableExternalEmbeds}
            isOnline={isOnline}
            fallbackCard={item.offlineCard}
          />
        ) : null}
      </div>

      <div className="max-w-4xl w-full mx-auto flex items-center justify-between pt-2">
        {onPrev ? (
          <button
            type="button"
            onClick={onPrev}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-bold cursor-pointer hover:bg-emerald-400"
        >
          Back to Missions
        </button>
        {onNext ? (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}

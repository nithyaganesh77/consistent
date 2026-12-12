import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  ExternalLink,
  Flame,
  Heart,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Mic,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Sparkles,
  Square,
  Trash2,
  Video,
  Zap,
} from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Badge, Button, Card, Input, Textarea } from '@/components/ui/Primitives';
import { OFFLINE_POSTER_CARDS, POSTER_CATEGORIES } from '@/data/posterCategories';
import {
  OfflinePosterVisual,
  PinterestEmbed,
  PosterFullscreenModal,
  type FullscreenPosterTarget,
} from '@/components/pinterest/PinterestEmbed';
import {
  buildPinterestSearchUrl,
  classifyPinterestUrl,
  validatePinterestPinUrl,
  validateYouTubeUrl,
} from '@/lib/urlValidation';
import { supabase } from '@/lib/supabase';
import { compressImageFile } from '@/lib/imageCompress';
import {
  dataUrlToBlob,
  fetchCloudStorageUsageBytes,
  uploadMediaWithFallback,
  validatePrivateMediaFile,
} from '@/lib/storage';
import { shiftDateString } from '@/lib/timezone';
import type { FutureSelfMessage, MotivationVaultItem } from '@/types/domain';

type MotSubTab = 'gallery' | 'vault' | 'vision' | 'future' | 'commitments';

const VISION_CATEGORIES = [
  'Dream Career',
  'Dream House',
  'Dream Vehicle',
  'Financial Independence',
  'Fitness Goals',
  'Education',
  'Family Goals',
  'Travel Goals',
  'Personal Transformation',
  'Skills to Master',
];

const FUTURE_PROMPTS = [
  { key: 'who', label: 'Who do I want to become?' },
  { key: 'one_year', label: 'Where do I want to be in one year?' },
  { key: 'ideal_day', label: 'What does my ideal day look like?' },
  { key: 'why_started', label: 'Why did I start?' },
  { key: 'if_consistent', label: 'What will happen if I stay consistent?' },
  { key: 'promises', label: 'What promises do I want to make to myself?' },
];

export function MotivationPage(props: {
  onOpenMotivateMe: () => void;
  onOpenRescue: () => void;
}) {
  const { workspace } = useApp();
  if (!workspace) return null;
  return <MotivationPageInner {...props} workspace={workspace} />;
}

function MotivationPageInner({
  workspace,
  onOpenMotivateMe,
  onOpenRescue,
}: {
  workspace: NonNullable<ReturnType<typeof useApp>['workspace']>;
  onOpenMotivateMe: () => void;
  onOpenRescue: () => void;
}) {
  const {
    todayDate,
    isOnline,
    addPinterestPin,
    removePinterestPin,
    markPinUnavailable,
    addPinterestBoard,
    removePinterestBoard,
    pinterestApiStatus,
    checkPinterestApiStatus,
    startPinterestApiConnect,
    syncPinterestBoardNow,
    toggleFavoritePoster,
    addVaultItem,
    toggleVaultFavorite,
    removeVaultItem,
    addVisionItem,
    updateVisionItem,
    reorderVisionItems,
    removeVisionItem,
    addFutureMessage,
    markFutureMessageRevisited,
    deleteFutureMessage,
    saveCommitment,
    pushToast,
  } = useApp();

  const [subTab, setSubTab] = useState<MotSubTab>('gallery');

  // Pinterest Gallery state
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [boardRefreshKey, setBoardRefreshKey] = useState(0);
  const [apiSyncing, setApiSyncing] = useState(false);
  const [showManualLinkForm, setShowManualLinkForm] = useState(false);
  const [smartLinkInput, setSmartLinkInput] = useState('');
  const [smartTitle, setSmartTitle] = useState('');
  const [pinCategory, setPinCategory] = useState('discipline');
  const [urlError, setUrlError] = useState('');
  const [shortLinkHint, setShortLinkHint] = useState<string | null>(null);
  const [resolvingShortLink, setResolvingShortLink] = useState(false);
  const [fullscreenItem, setFullscreenItem] = useState<FullscreenPosterTarget | null>(null);

  // Vault state
  const [vaultSearch, setVaultSearch] = useState('');
  const [vaultType, setVaultType] = useState<MotivationVaultItem['itemType']>('quote');
  const [vaultTitle, setVaultTitle] = useState('');
  const [vaultText, setVaultText] = useState('');
  const [vaultUrl, setVaultUrl] = useState('');
  const [vaultMedia, setVaultMedia] = useState<{ dataUrl: string; storagePath?: string; sizeBytes: number } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [cloudUsedBytes, setCloudUsedBytes] = useState<number | null>(null);
  const [vaultCat, setVaultCat] = useState('discipline');

  // Vision Board state
  const [visTitle, setVisTitle] = useState('');
  const [visCat, setVisCat] = useState(VISION_CATEGORIES[0]);
  const [visCaption, setVisCaption] = useState('');
  const [visTargetDate, setVisTargetDate] = useState('');
  const [visPinUrl, setVisPinUrl] = useState('');
  const [visMedia, setVisMedia] = useState<{ dataUrl: string; storagePath?: string } | undefined>(undefined);
  const [visFullscreen, setVisFullscreen] = useState(false);

  // Future Me state
  const [futPrompt, setFutPrompt] = useState(FUTURE_PROMPTS[0].key);
  const [futTitle, setFutTitle] = useState('');
  const [futBody, setFutBody] = useState('');
  const [futRevisitDays, setFutRevisitDays] = useState<FutureSelfMessage['revisitAfterDays']>(30);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceMedia, setVoiceMedia] = useState<{ dataUrl: string; storagePath?: string } | undefined>(undefined);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  React.useEffect(() => {
    void fetchCloudStorageUsageBytes().then((bytes) => {
      if (bytes !== null) setCloudUsedBytes(bytes);
    });
    void checkPinterestApiStatus();
  }, [
    workspace.motivationVault.length,
    workspace.visionBoardItems.length,
    workspace.futureSelfMessages.length,
    checkPinterestApiStatus,
  ]);

  // Commitment state
  const [commitStatement, setCommitStatement] = useState(
    'I commit to becoming better every day. I will not abandon my goals because of one difficult day.'
  );
  const [commitDays, setCommitDays] = useState(30);
  const [commitReward, setCommitReward] = useState('');

  const localUsedBytes = useMemo(
    () => workspace.motivationVault.reduce((s, item) => s + (item.fileSizeBytes || 0), 0),
    [workspace.motivationVault]
  );
  const usedBytes = cloudUsedBytes ?? localUsedBytes;
  const usedMb = (usedBytes / (1024 * 1024)).toFixed(2);
  const budgetMb = workspace.settings.storageBudgetMb || 500;

  const activeCategoryObj = POSTER_CATEGORIES.find((c) => c.slug === selectedCategory);

  const filteredBoards = workspace.pinterestBoards.filter((b) => {
    if (selectedCategory !== 'all' && b.categorySlug !== selectedCategory) return false;
    if (onlyFavorites && !workspace.favoritePosters.includes(`board:${b.id}`)) return false;
    return true;
  });

  const filteredPins = workspace.pinterestPins.filter((p) => {
    if (selectedCategory !== 'all' && p.categorySlug !== selectedCategory) return false;
    if (onlyFavorites && !workspace.favoritePosters.includes(`pin:${p.id}`)) return false;
    return true;
  });

  const filteredOfflineCards = OFFLINE_POSTER_CARDS.filter((c) => {
    if (selectedCategory !== 'all' && c.categorySlug !== selectedCategory) return false;
    if (onlyFavorites && !workspace.favoritePosters.includes(`offline_card:${c.id}`)) return false;
    return true;
  });

  const saveCanonicalPinterestUrl = async (rawUrl: string) => {
    setUrlError('');
    setShortLinkHint(null);
    const classified = classifyPinterestUrl(rawUrl);
    if (!classified.valid) {
      if (classified.isShortLink && classified.shortUrl) {
        setShortLinkHint(classified.shortUrl);
      }
      setUrlError(classified.error);
      return false;
    }

    if (classified.kind === 'pin') {
      await addPinterestPin({
        pinUrl: classified.canonicalUrl,
        pinId: classified.pinId,
        title: smartTitle.trim() || `${pinCategory.replace(/-/g, ' ')} poster`,
        categorySlug: pinCategory,
        collectionName: 'My Posters',
      });
    } else {
      await addPinterestBoard({
        boardUrl: classified.canonicalUrl,
        title: smartTitle.trim() || classified.suggestedTitle,
        categorySlug: pinCategory,
      });
    }
    setSmartLinkInput('');
    setSmartTitle('');
    return true;
  };

  const handleAddSmartPinterestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCanonicalPinterestUrl(smartLinkInput);
  };

  const handleResolveShortLink = async () => {
    if (!shortLinkHint) return;
    if (!supabase) {
      window.open(shortLinkHint, '_blank', 'noopener,noreferrer');
      return;
    }
    setResolvingShortLink(true);
    try {
      const { data, error } = await supabase.functions.invoke('resolve-pinterest-url', {
        body: { url: shortLinkHint },
      });
      if (error || !data?.canonicalUrl) {
        setUrlError('Could not auto-resolve via Edge Function yet. Open the link on Pinterest and paste the full pinterest.com URL.');
      } else {
        setSmartLinkInput(data.canonicalUrl);
        await saveCanonicalPinterestUrl(data.canonicalUrl);
      }
    } catch {
      setUrlError('Edge Function unavailable. Open the pin.it link once and paste the full pinterest.com URL.');
    } finally {
      setResolvingShortLink(false);
    }
  };

  const filteredVault = workspace.motivationVault.filter((v) => {
    const q = vaultSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      v.title.toLowerCase().includes(q) ||
      v.contentText.toLowerCase().includes(q) ||
      v.categorySlug.toLowerCase().includes(q)
    );
  });

  const sortedVision = useMemo(
    () => [...workspace.visionBoardItems].sort((a, b) => a.sortOrder - b.sortOrder),
    [workspace.visionBoardItems]
  );

  const handleAddVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultTitle.trim()) return;
    let cleanExternal = vaultUrl.trim() || undefined;
    if (vaultType === 'youtube') {
      const yt = validateYouTubeUrl(vaultUrl);
      if (!yt.valid || !yt.embedUrl) {
        pushToast('Invalid YouTube URL', yt.error || 'Paste a valid YouTube link.', 'rose');
        return;
      }
      cleanExternal = yt.embedUrl;
    } else if (vaultType === 'pinterest_pin') {
      const pin = validatePinterestPinUrl(vaultUrl);
      if (!pin.valid || !pin.canonicalUrl) {
        pushToast('Invalid Pin URL', pin.error || 'Paste a valid Pinterest Pin URL.', 'rose');
        return;
      }
      cleanExternal = pin.canonicalUrl;
    }
    await addVaultItem({
      itemType: vaultType,
      title: vaultTitle.trim(),
      contentText: vaultText.trim(),
      externalUrl: cleanExternal,
      mediaDataUrl: vaultMedia?.dataUrl,
      storagePath: vaultMedia?.storagePath,
      categorySlug: vaultCat,
      collectionName: 'Personal Vault',
      isFavorite: false,
      fileSizeBytes: vaultMedia?.sizeBytes ?? 0,
    });
    setVaultTitle('');
    setVaultText('');
    setVaultUrl('');
    setVaultMedia(null);
    setUploadProgress(null);
    setUploadError(null);
  };

  const toggleVoiceRecording = async () => {
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());
        try {
          const uploaded = await uploadMediaWithFallback(workspace.profile.id, 'future-me', blob, 'audio/webm');
          setVoiceMedia({ dataUrl: uploaded.previewUrl, storagePath: uploaded.storagePath });
        } catch (err) {
          pushToast('Voice upload failed', err instanceof Error ? err.message : 'Retry recording', 'rose');
        }
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
    } catch {
      pushToast('Microphone unavailable', 'Allow microphone access to record a private Future-Me voice note.', 'amber');
    }
  };

  const moveVision = (idx: number, dir: -1 | 1) => {
    const swap = idx + dir;
    if (swap < 0 || swap >= sortedVision.length) return;
    const ids = sortedVision.map((v) => v.id);
    [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
    void reorderVisionItems(ids);
  };

  const dueFutureMessages = workspace.futureSelfMessages.filter((m) => !m.revisitedAt && m.revisitDate <= todayDate);

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-display">Visual Motivation Hub</h1>
          <p className="text-xs text-zinc-400">
            Official Pinterest posters, private Motivation Vault, Vision Board & Future Me letters.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="purple" onClick={onOpenMotivateMe}>
            <Flame className="h-3.5 w-3.5" /> MOTIVATE ME
          </Button>
          <Button size="sm" variant="secondary" onClick={onOpenRescue}>
            <Zap className="h-3.5 w-3.5 text-amber-400" /> Rescue
          </Button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-5 gap-1.5 rounded-2xl bg-zinc-900/90 p-1.5 border border-white/10">
        {[
          { id: 'gallery', label: 'Posters', icon: Sparkles },
          { id: 'vault', label: 'Vault', icon: Bookmark },
          { id: 'vision', label: 'Vision', icon: Layers },
          { id: 'future', label: 'Future Me', icon: Mic },
          { id: 'commitments', label: 'Contract', icon: ScrollText },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as MotSubTab)}
              className={`h-10 rounded-xl text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                active ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: PINTEREST POSTER GALLERY ==================== */}
      {subTab === 'gallery' && (
        <div className="space-y-4">
          {/* Auto-Updating Official Pinterest Motivation Board & Optional API Sync */}
          <Card className="space-y-4 border-emerald-500/25">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="space-y-1">
                <h2 className="font-display font-bold text-base">
                  Auto-Updating Pinterest Motivation Board
                </h2>
                <p className="text-xs text-zinc-400">
                  Save any poster to your{' '}
                  <a
                    href="https://www.pinterest.com/nithyaganesh2352005/motivation/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-400 hover:underline font-medium"
                  >
                    Pinterest Motivation Board
                  </a>{' '}
                  — the official Board widget reflects new posters automatically without copying individual Pin links.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setBoardRefreshKey((k) => k + 1);
                    pushToast('Board Refreshed', 'Official Pinterest Board widget reloaded.');
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh Board
                </Button>
                <a
                  href={buildPinterestSearchUrl(
                    activeCategoryObj?.pinterestSearchQuery || 'discipline motivation quotes aesthetic poster'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                >
                  Save {activeCategoryObj ? activeCategoryObj.name : 'Discipline'} Posters on Pinterest
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {/* Optional Official Pinterest API v5 Auto-Sync Status */}
            <div className="rounded-xl bg-zinc-900/70 p-3.5 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-zinc-200">
                  {pinterestApiStatus.connected
                    ? 'Pinterest API v5 Auto-Sync Connected'
                    : pinterestApiStatus.apiConfigured
                      ? 'Optional Pinterest API v5 Daily Pin Sync Available'
                      : 'Live Board Widget + Daily Motivational Cards Active'}
                </div>
                <p className="text-zinc-400">
                  {pinterestApiStatus.connected
                    ? `Synced automatically via official API v5${
                        pinterestApiStatus.lastSyncedAt
                          ? ` • Last synced ${pinterestApiStatus.lastSyncedAt.slice(0, 10)}`
                          : ''
                      }. Zero duplicate pins.`
                    : pinterestApiStatus.apiConfigured
                      ? 'Authorize read-only board access (boards:read, pins:read) to sync individual pins for daily rotation.'
                      : 'Live Board embeds update from Pinterest automatically alongside 24 original offline-ready daily cards. No manual Pin copying or API billing required.'}
                </p>
              </div>

              {pinterestApiStatus.apiConfigured && (
                <div className="flex items-center gap-2 shrink-0">
                  {!pinterestApiStatus.connected ? (
                    <Button
                      size="sm"
                      variant="purple"
                      onClick={async () => {
                        const res = await startPinterestApiConnect();
                        if (!res.ok) pushToast('Pinterest API Sync', res.message, 'amber');
                      }}
                    >
                      Connect Pinterest API v5
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={apiSyncing}
                      onClick={async () => {
                        setApiSyncing(true);
                        try {
                          const res = await syncPinterestBoardNow();
                          if (!res.ok) pushToast('Sync Notice', res.message, 'amber');
                        } finally {
                          setApiSyncing(false);
                        }
                      }}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${apiSyncing ? 'animate-spin' : ''}`} />
                      {apiSyncing ? 'Syncing...' : 'Sync Board Pins'}
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Optional collapsible public Board / Pin link adder (never required) */}
            <div>
              <button
                type="button"
                onClick={() => setShowManualLinkForm((v) => !v)}
                className="text-xs text-zinc-400 hover:text-emerald-400 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {showManualLinkForm
                  ? 'Hide Optional Custom Link Form'
                  : 'Optional: Add Another Public Board or Pin URL'}
              </button>

              {showManualLinkForm && (
                <form
                  onSubmit={handleAddSmartPinterestLink}
                  className="mt-3 space-y-3 rounded-xl bg-zinc-900/70 p-4 border border-white/10"
                >
                  <div className="text-xs font-semibold text-emerald-300">
                    Add Extra Public Pinterest Board or Individual Pin URL
                  </div>
                  <Input
                    value={smartLinkInput}
                    onChange={(e) => {
                      setSmartLinkInput(e.target.value);
                      setUrlError('');
                      setShortLinkHint(null);
                    }}
                    placeholder="https://www.pinterest.com/username/board/ or https://www.pinterest.com/pin/1234567890/"
                    required
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input
                      value={smartTitle}
                      onChange={(e) => setSmartTitle(e.target.value)}
                      placeholder="Optional custom title"
                    />
                    <select
                      value={pinCategory}
                      onChange={(e) => setPinCategory(e.target.value)}
                      className="h-11 rounded-xl bg-zinc-950 border border-white/10 px-2.5 text-xs text-zinc-100"
                    >
                      {POSTER_CATEGORIES.map((c) => (
                        <option key={c.slug} value={c.slug}>{c.name}</option>
                      ))}
                    </select>
                    <Button type="submit" className="w-full">
                      <Plus className="h-4 w-4" /> Validate & Save
                    </Button>
                  </div>
                  {shortLinkHint && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="purple"
                        disabled={resolvingShortLink}
                        onClick={() => void handleResolveShortLink()}
                      >
                        {resolvingShortLink ? 'Resolving...' : 'Resolve pin.it Link'}
                      </Button>
                      <a
                        href={shortLinkHint}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-emerald-400 hover:underline inline-flex items-center gap-1"
                      >
                        Open on Pinterest <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                  {urlError && <p className="text-xs text-rose-400">{urlError}</p>}
                </form>
              )}
            </div>
          </Card>

          {/* 18 Category Filter Strip */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-300">18 Motivation Categories</span>
              <button
                type="button"
                onClick={() => setOnlyFavorites((v) => !v)}
                className={`text-xs inline-flex items-center gap-1 px-2.5 py-1 rounded-full border cursor-pointer ${
                  onlyFavorites ? 'bg-rose-500/20 border-rose-400 text-rose-200' : 'border-white/10 text-zinc-400'
                }`}
              >
                <Heart className="h-3 w-3" /> Favorites Only
              </button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs border cursor-pointer ${
                  selectedCategory === 'all' ? 'bg-emerald-500 text-zinc-950 border-emerald-400 font-semibold' : 'bg-zinc-900 border-white/10 text-zinc-400'
                }`}
              >
                All Categories
              </button>
              {POSTER_CATEGORIES.map((cat) => (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => setSelectedCategory(cat.slug)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs border cursor-pointer ${
                    selectedCategory === cat.slug
                      ? 'bg-emerald-500 text-zinc-950 border-emerald-400 font-semibold'
                      : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {/* Embedded Public Pinterest Boards */}
          {filteredBoards.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-display font-bold text-sm">Your Embedded Pinterest Boards ({filteredBoards.length})</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredBoards.map((b) => {
                  const fav = workspace.favoritePosters.includes(`board:${b.id}`);
                  return (
                    <Card key={b.id} className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-sm truncate">{b.title}</span>
                          <Badge tone="purple">{b.categorySlug.replace(/-/g, ' ')}</Badge>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void toggleFavoritePoster('board', b.id)}
                            aria-label="Favorite board"
                            className="cursor-pointer"
                          >
                            <Heart className={`h-4 w-4 ${fav ? 'fill-rose-500 text-rose-500' : 'text-zinc-400'}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFullscreenItem({
                                kind: 'board',
                                id: b.id,
                                title: b.title,
                                categorySlug: b.categorySlug,
                                url: b.boardUrl,
                                offlineCard: OFFLINE_POSTER_CARDS[0],
                              })
                            }
                            aria-label="Fullscreen board"
                            className="text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <Maximize2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void removePinterestBoard(b.id)}
                            className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                            aria-label="Remove board"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <PinterestEmbed
                        type="board"
                        url={b.boardUrl}
                        title={b.title}
                        refreshKey={boardRefreshKey}
                        boardWidth={460}
                        boardHeight={320}
                        disableExternalEmbeds={workspace.settings.disableExternalEmbeds}
                        isOnline={isOnline}
                        fallbackCard={OFFLINE_POSTER_CARDS[0]}
                      />
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* User-Saved Individual Pinterest Pins */}
          {filteredPins.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-display font-bold text-sm">Your Saved Pinterest Posters ({filteredPins.length})</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredPins.map((pin) => {
                  const fav = workspace.favoritePosters.includes(`pin:${pin.id}`);
                  return (
                    <Card key={pin.id} className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <Badge tone="emerald">{pin.categorySlug.replace(/-/g, ' ')}</Badge>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void toggleFavoritePoster('pin', pin.id)}
                            className="cursor-pointer"
                            aria-label="Toggle favorite"
                          >
                            <Heart className={`h-4 w-4 ${fav ? 'fill-rose-500 text-rose-500' : 'text-zinc-400'}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFullscreenItem({
                                kind: 'pin',
                                id: pin.id,
                                title: pin.title || 'Saved Pinterest Poster',
                                categorySlug: pin.categorySlug,
                                url: pin.pinUrl,
                                offlineCard:
                                  OFFLINE_POSTER_CARDS.find((c) => c.categorySlug === pin.categorySlug) ??
                                  OFFLINE_POSTER_CARDS[0],
                              })
                            }
                            aria-label="Fullscreen pin"
                            className="text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <Maximize2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void removePinterestPin(pin.id)}
                            className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                            aria-label="Remove pin"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <PinterestEmbed
                        type="pin"
                        url={pin.pinUrl}
                        title={pin.title}
                        creatorAttribution={pin.creatorAttribution}
                        width="medium"
                        disableExternalEmbeds={workspace.settings.disableExternalEmbeds}
                        isOnline={isOnline}
                        fallbackCard={
                          OFFLINE_POSTER_CARDS.find((c) => c.categorySlug === pin.categorySlug) ?? OFFLINE_POSTER_CARDS[0]
                        }
                        onUnavailable={() => void markPinUnavailable(pin.id)}
                      />
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* Offline-Ready Original Poster Masonry Grid */}
          <div className="space-y-3">
            <h3 className="font-display font-bold text-sm">
              Original Offline-Ready Posters ({filteredOfflineCards.length})
            </h3>
            <div className="columns-1 sm:columns-2 gap-4 space-y-4">
              {filteredOfflineCards.map((card) => {
                const fav = workspace.favoritePosters.includes(`offline_card:${card.id}`);
                return (
                  <div key={card.id} className="break-inside-avoid relative group">
                    <OfflinePosterVisual card={card} compact />
                    <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setFullscreenItem({
                            kind: 'offline_card',
                            id: card.id,
                            title: card.headline,
                            categorySlug: card.categorySlug,
                            offlineCard: card,
                          })
                        }
                        aria-label="Fullscreen poster"
                        className="h-8 w-8 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center cursor-pointer hover:scale-105 transition-transform text-zinc-200"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleFavoritePoster('offline_card', card.id)}
                        aria-label="Favorite poster"
                        className="h-8 w-8 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center cursor-pointer hover:scale-105 transition-transform"
                      >
                        <Heart className={`h-4 w-4 ${fav ? 'fill-rose-500 text-rose-500' : 'text-zinc-200'}`} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Poster History Shelf */}
          {workspace.posterHistory.length > 0 && (
            <Card className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm">Recently Shown Posters (History)</h3>
                <span className="text-[11px] text-zinc-400">{workspace.posterHistory.length} recorded</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {[...workspace.posterHistory].reverse().slice(0, 10).map((h, i) => (
                  <div
                    key={`${h.posterRefId}-${i}`}
                    className="shrink-0 rounded-xl border border-white/10 bg-zinc-900/70 px-3 py-2 text-[11px] space-y-0.5 max-w-[200px]"
                  >
                    <div className="font-semibold text-emerald-300 capitalize truncate">
                      {h.categorySlug.replace(/-/g, ' ')}
                    </div>
                    <div className="text-zinc-400 truncate">{h.contextReason}</div>
                    <div className="text-[10px] text-zinc-500">{h.displayedOn}</div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <PosterFullscreenModal
            item={fullscreenItem}
            isFavorite={
              fullscreenItem
                ? workspace.favoritePosters.includes(`${fullscreenItem.kind}:${fullscreenItem.id}`)
                : false
            }
            onToggleFavorite={
              fullscreenItem
                ? () => void toggleFavoritePoster(fullscreenItem.kind, fullscreenItem.id)
                : undefined
            }
            onClose={() => setFullscreenItem(null)}
            disableExternalEmbeds={workspace.settings.disableExternalEmbeds}
            isOnline={isOnline}
          />
        </div>
      )}

      {/* ==================== TAB 2: MOTIVATION VAULT ==================== */}
      {subTab === 'vault' && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="font-display font-bold text-base">Private Motivation Vault</h2>
                <p className="text-xs text-zinc-400">
                  Save personal photos, YouTube links, quotes, or Pinterest Pins. Prefer external video links to stay free-tier friendly.
                </p>
              </div>
              <Badge tone="default">Storage: {usedMb} MB / {budgetMb} MB</Badge>
            </div>

            <form onSubmit={handleAddVault} className="space-y-3 pt-2 border-t border-white/10">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={vaultType}
                  onChange={(e) => setVaultType(e.target.value as MotivationVaultItem['itemType'])}
                  className="h-11 rounded-xl bg-zinc-900 border border-white/10 px-3 text-xs text-zinc-100"
                >
                  <option value="quote">Personal Quote / Reason</option>
                  <option value="photo">Personal Photo Upload (Compressed)</option>
                  <option value="video_link">Personal Short Video Upload (≤ 25 MB)</option>
                  <option value="youtube">YouTube Inspirational Video (Recommended for long videos)</option>
                  <option value="pinterest_pin">Pinterest Pin URL</option>
                </select>
                <Input value={vaultTitle} onChange={(e) => setVaultTitle(e.target.value)} placeholder="Title" required />
                <select
                  value={vaultCat}
                  onChange={(e) => setVaultCat(e.target.value)}
                  className="h-11 rounded-xl bg-zinc-900 border border-white/10 px-3 text-xs text-zinc-100"
                >
                  {POSTER_CATEGORIES.map((c) => (
                    <option key={c.slug} value={c.slug}>{c.name}</option>
                  ))}
                </select>
              </div>

              {vaultType === 'quote' && (
                <Textarea rows={2} value={vaultText} onChange={(e) => setVaultText(e.target.value)} placeholder="Write your quote, reason, or family goal..." />
              )}

              {(vaultType === 'youtube' || vaultType === 'pinterest_pin') && (
                <Input
                  value={vaultUrl}
                  onChange={(e) => setVaultUrl(e.target.value)}
                  placeholder={vaultType === 'youtube' ? 'https://www.youtube.com/watch?v=...' : 'https://www.pinterest.com/pin/...'}
                  required
                />
              )}

              {vaultType === 'video_link' && (
                <div className="space-y-1.5">
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadError(null);
                      const check = validatePrivateMediaFile(file);
                      if (!check.valid) {
                        setUploadError(check.error || 'Invalid video file');
                        pushToast('Video rejected', check.error || 'Invalid video file', 'rose');
                        return;
                      }
                      try {
                        setUploadProgress(10);
                        const res = await uploadMediaWithFallback(
                          workspace.profile.id,
                          'motivation',
                          file,
                          file.type,
                          setUploadProgress
                        );
                        setVaultMedia({ dataUrl: res.previewUrl, storagePath: res.storagePath, sizeBytes: res.sizeBytes });
                        pushToast('Private video ready', `${(res.sizeBytes / (1024 * 1024)).toFixed(1)} MB uploaded privately.`);
                      } catch (err) {
                        setUploadProgress(null);
                        setUploadError(err instanceof Error ? err.message : 'Upload failed — select file again to retry.');
                      }
                    }}
                    className="text-xs text-zinc-400"
                  />
                  {uploadProgress !== null && uploadProgress < 100 && (
                    <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  )}
                  {uploadError && <p className="text-xs text-rose-400">{uploadError}</p>}
                  <p className="text-[11px] text-zinc-500">
                    Tip: For videos larger than 25 MB, choose &ldquo;YouTube Inspirational Video&rdquo; to protect your 500 MB free-tier storage budget.
                  </p>
                </div>
              )}

              {vaultType === 'photo' && (
                <div className="space-y-1.5">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadError(null);
                      try {
                        setUploadProgress(15);
                        const c = await compressImageFile(file);
                        const blob = dataUrlToBlob(c.dataUrl);
                        const res = await uploadMediaWithFallback(
                          workspace.profile.id,
                          'motivation',
                          blob,
                          c.mimeType,
                          setUploadProgress
                        );
                        setVaultMedia({ dataUrl: res.previewUrl, storagePath: res.storagePath, sizeBytes: res.sizeBytes });
                        pushToast('Image compressed & ready', `${(res.sizeBytes / 1024).toFixed(0)} KB stored privately.`);
                      } catch (err) {
                        setUploadProgress(null);
                        const msg = err instanceof Error ? err.message : 'Invalid file';
                        setUploadError(msg);
                        pushToast('Upload error', msg, 'rose');
                      }
                    }}
                    className="text-xs text-zinc-400"
                  />
                  {uploadProgress !== null && uploadProgress < 100 && (
                    <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  )}
                  {uploadError && <p className="text-xs text-rose-400">{uploadError}</p>}
                </div>
              )}

              <Button
                type="submit"
                size="sm"
                disabled={uploadProgress !== null && uploadProgress < 100}
              >
                {uploadProgress !== null && uploadProgress < 100 ? `Uploading (${uploadProgress}%)...` : 'Save to Private Vault'}
              </Button>
            </form>
          </Card>

          <div className="relative">
            <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-3.5" />
            <Input
              value={vaultSearch}
              onChange={(e) => setVaultSearch(e.target.value)}
              placeholder="Search your private vault..."
              className="pl-10"
            />
          </div>

          {filteredVault.length === 0 ? (
            <Card className="text-center py-8 text-xs text-zinc-400">
              Your private Motivation Vault is empty. Add quotes, personal photos, or inspirational YouTube links above.
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {filteredVault.map((item) => (
                <Card key={item.id} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {item.itemType === 'youtube' ? (
                        <Video className="h-4 w-4 text-rose-400 shrink-0" />
                      ) : item.itemType === 'photo' ? (
                        <ImageIcon className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <Sparkles className="h-4 w-4 text-purple-400 shrink-0" />
                      )}
                      <span className="font-semibold text-sm truncate">{item.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => void toggleVaultFavorite(item.id)} className="cursor-pointer">
                        <Heart className={`h-4 w-4 ${item.isFavorite ? 'fill-rose-500 text-rose-500' : 'text-zinc-500'}`} />
                      </button>
                      <button type="button" onClick={() => void removeVaultItem(item.id)} className="text-zinc-500 hover:text-rose-400 cursor-pointer">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {item.mediaDataUrl && item.itemType === 'photo' && (
                    <img src={item.mediaDataUrl} alt={item.title} className="w-full h-44 object-cover rounded-xl" />
                  )}
                  {item.mediaDataUrl && item.itemType === 'video_link' && (
                    <video controls src={item.mediaDataUrl} className="w-full max-h-56 rounded-xl bg-black" />
                  )}
                  {item.itemType === 'youtube' && item.externalUrl && !workspace.settings.disableExternalEmbeds && (
                    <iframe
                      src={item.externalUrl}
                      title={item.title}
                      className="w-full aspect-video rounded-xl border border-white/10"
                      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  )}
                  {item.itemType === 'pinterest_pin' && item.externalUrl && (
                    <PinterestEmbed
                      type="pin"
                      url={item.externalUrl}
                      title={item.title}
                      width="medium"
                      disableExternalEmbeds={workspace.settings.disableExternalEmbeds}
                      isOnline={isOnline}
                    />
                  )}
                  {item.contentText && <p className="text-xs text-zinc-300 leading-relaxed">{item.contentText}</p>}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: VISION BOARD ==================== */}
      {subTab === 'vision' && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-base">Personal Vision Board</h2>
                <p className="text-xs text-zinc-400">Private dream career, lifestyle, fitness & skill targets.</p>
              </div>
              {sortedVision.length > 0 && (
                <Button size="sm" variant="purple" onClick={() => setVisFullscreen(true)}>
                  <Maximize2 className="h-3.5 w-3.5" /> Present
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Input value={visTitle} onChange={(e) => setVisTitle(e.target.value)} placeholder="Vision goal title" />
              <select
                value={visCat}
                onChange={(e) => setVisCat(e.target.value)}
                className="h-11 rounded-xl bg-zinc-900 border border-white/10 px-3 text-xs text-zinc-100"
              >
                {VISION_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <Input type="date" value={visTargetDate} onChange={(e) => setVisTargetDate(e.target.value)} />
            </div>
            <Input value={visCaption} onChange={(e) => setVisCaption(e.target.value)} placeholder="Why this matters to you..." />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
              <Input
                value={visPinUrl}
                onChange={(e) => setVisPinUrl(e.target.value)}
                placeholder="Optional Pinterest Pin URL"
              />
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const c = await compressImageFile(f);
                    const res = await uploadMediaWithFallback(
                      workspace.profile.id,
                      'vision',
                      dataUrlToBlob(c.dataUrl),
                      c.mimeType
                    );
                    setVisMedia({ dataUrl: res.previewUrl, storagePath: res.storagePath });
                  } catch {
                    pushToast('Invalid image', 'Choose a JPEG, PNG or WebP image.', 'rose');
                  }
                }}
                className="text-xs text-zinc-400"
              />
            </div>
            <Button
              size="sm"
              onClick={async () => {
                if (!visTitle.trim()) return;
                let pinCanonical: string | undefined;
                if (visPinUrl.trim()) {
                  const res = validatePinterestPinUrl(visPinUrl);
                  if (!res.valid) {
                    pushToast('Invalid Pin URL', res.error, 'rose');
                    return;
                  }
                  pinCanonical = res.canonicalUrl;
                }
                await addVisionItem({
                  category: visCat,
                  itemType: visMedia ? 'upload' : pinCanonical ? 'pinterest_pin' : 'quote',
                  title: visTitle.trim(),
                  caption: visCaption.trim(),
                  externalUrl: pinCanonical,
                  mediaDataUrl: visMedia?.dataUrl,
                  storagePath: visMedia?.storagePath,
                  targetDate: visTargetDate || undefined,
                  milestones: [],
                  progressPercent: 10,
                  showInMorning: true,
                });
                setVisTitle('');
                setVisCaption('');
                setVisPinUrl('');
                setVisMedia(undefined);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Pin to Vision Board
            </Button>
          </Card>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {sortedVision.map((item, idx) => (
              <Card key={item.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Badge tone="purple">{item.category}</Badge>
                    <h3 className="font-display font-bold text-base mt-1">{item.title}</h3>
                    {item.targetDate && <div className="text-[11px] text-zinc-400">Target: {item.targetDate}</div>}
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => moveVision(idx, -1)} className="p-1 text-zinc-500 hover:text-white cursor-pointer">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => moveVision(idx, 1)} className="p-1 text-zinc-500 hover:text-white cursor-pointer">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => void removeVisionItem(item.id)} className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {item.mediaDataUrl && (
                  <img src={item.mediaDataUrl} alt={item.title} className="w-full h-44 object-cover rounded-xl" />
                )}
                {item.itemType === 'pinterest_pin' && item.externalUrl && (
                  <PinterestEmbed
                    type="pin"
                    url={item.externalUrl}
                    title={item.title}
                    width="medium"
                    disableExternalEmbeds={workspace.settings.disableExternalEmbeds}
                    isOnline={isOnline}
                  />
                )}
                {item.caption && <p className="text-xs text-zinc-300">{item.caption}</p>}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Goal Progress</span>
                    <span className="text-emerald-400 font-semibold">{item.progressPercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={item.progressPercent}
                    onChange={(e) => void updateVisionItem(item.id, { progressPercent: Number(e.target.value) })}
                    className="w-full accent-emerald-500"
                  />
                </div>
              </Card>
            ))}
          </div>

          {visFullscreen && (
            <div className="fixed inset-0 z-[60] bg-black/95 p-6 overflow-y-auto space-y-6">
              <div className="max-w-4xl mx-auto flex items-center justify-between">
                <h2 className="text-2xl font-bold font-display">Your Vision Board Presentation</h2>
                <Button variant="secondary" onClick={() => setVisFullscreen(false)}>Close</Button>
              </div>
              <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-5">
                {sortedVision.map((item) => (
                  <Card key={item.id} className="space-y-2 border-purple-500/35">
                    {item.mediaDataUrl && <img src={item.mediaDataUrl} alt={item.title} className="w-full h-56 object-cover rounded-xl" />}
                    <Badge tone="purple">{item.category}</Badge>
                    <h3 className="text-xl font-bold font-display">{item.title}</h3>
                    <p className="text-sm text-zinc-300">{item.caption}</p>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4: FUTURE ME ==================== */}
      {subTab === 'future' && (
        <div className="space-y-4">
          {dueFutureMessages.length > 0 && (
            <Card className="border-emerald-500/40 bg-emerald-950/20 space-y-2">
              <Badge tone="emerald">Time Capsule Unlocked!</Badge>
              {dueFutureMessages.map((m) => (
                <div key={m.id} className="space-y-1.5 pt-1">
                  <div className="font-bold text-sm">{m.title}</div>
                  <p className="text-xs text-zinc-200">{m.bodyText}</p>
                  {m.mediaDataUrl && <audio controls src={m.mediaDataUrl} className="w-full h-9" />}
                  <Button size="sm" onClick={() => void markFutureMessageRevisited(m.id)}>Mark Revisited</Button>
                </div>
              ))}
            </Card>
          )}

          <Card className="space-y-3">
            <h2 className="font-display font-bold text-base">Write or Record to Your Future Self</h2>
            <div className="flex flex-wrap gap-1.5">
              {FUTURE_PROMPTS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    setFutPrompt(p.key);
                    setFutTitle(p.label);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer ${
                    futPrompt === p.key ? 'bg-purple-500/20 border-purple-400 text-purple-200' : 'bg-zinc-900 border-white/10 text-zinc-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <Input value={futTitle} onChange={(e) => setFutTitle(e.target.value)} placeholder="Message Title" />
            <Textarea rows={4} value={futBody} onChange={(e) => setFutBody(e.target.value)} placeholder="Speak honestly to the person you’ll be after staying consistent..." />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button size="sm" variant={isRecording ? 'danger' : 'secondary'} onClick={() => void toggleVoiceRecording()}>
                  {isRecording ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  {isRecording ? 'Stop Recording' : 'Record Voice Note'}
                </Button>
                <select
                  value={futRevisitDays}
                  onChange={(e) => setFutRevisitDays(Number(e.target.value) as FutureSelfMessage['revisitAfterDays'])}
                  className="h-9 rounded-xl bg-zinc-900 border border-white/10 px-2.5 text-xs text-zinc-100"
                >
                  <option value={7}>Revisit in 7 days</option>
                  <option value={30}>Revisit in 30 days</option>
                  <option value={90}>Revisit in 90 days</option>
                  <option value={180}>Revisit in 180 days</option>
                  <option value={365}>Revisit in 365 days</option>
                </select>
              </div>
              <Button
                size="sm"
                onClick={async () => {
                  if (!futTitle.trim() && !futBody.trim() && !voiceMedia) return;
                  await addFutureMessage({
                    promptKey: futPrompt,
                    title: futTitle.trim() || 'Letter to Future Me',
                    bodyText: futBody.trim(),
                    mediaType: voiceMedia ? 'voice' : 'letter',
                    mediaDataUrl: voiceMedia?.dataUrl,
                    storagePath: voiceMedia?.storagePath,
                    revisitAfterDays: futRevisitDays,
                    revisitDate: shiftDateString(todayDate, futRevisitDays),
                  });
                  setFutTitle('');
                  setFutBody('');
                  setVoiceMedia(undefined);
                }}
              >
                Seal Private Message
              </Button>
            </div>
            {voiceMedia && <audio controls src={voiceMedia.dataUrl} className="w-full h-9" />}
          </Card>

          <div className="space-y-2.5">
            {workspace.futureSelfMessages.map((m) => (
              <Card key={m.id} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm">{m.title}</div>
                    <div className="text-[11px] text-zinc-400">
                      Written {m.createdAt.slice(0, 10)} • Revisit scheduled: <strong className="text-purple-300">{m.revisitDate}</strong>
                    </div>
                  </div>
                  <button type="button" onClick={() => void deleteFutureMessage(m.id)} className="text-zinc-500 hover:text-rose-400 cursor-pointer">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {m.bodyText && <p className="text-xs text-zinc-300 whitespace-pre-wrap">{m.bodyText}</p>}
                {m.mediaDataUrl && <audio controls src={m.mediaDataUrl} className="w-full h-9" />}
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: PERSONAL COMMITMENTS ==================== */}
      {subTab === 'commitments' && (
        <div className="space-y-4">
          <Card className="space-y-4 border-emerald-500/30">
            <div>
              <Badge tone="emerald">Personal Discipline Contract</Badge>
              <h2 className="font-display font-bold text-lg mt-1">Make a Calm, Honest Promise to Yourself</h2>
              <p className="text-xs text-zinc-400">
                No guilt or shame — just clarity on who you choose to show up as.
              </p>
            </div>

            <Textarea
              rows={3}
              value={commitStatement}
              onChange={(e) => setCommitStatement(e.target.value)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-zinc-400">Challenge Duration (Days)</label>
                <Input type="number" min={7} max={365} value={commitDays} onChange={(e) => setCommitDays(Number(e.target.value))} className="mt-1" />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Completion Reward (Real-life celebration)</label>
                <Input value={commitReward} onChange={(e) => setCommitReward(e.target.value)} placeholder="e.g. Favorite dinner or new book" className="mt-1" />
              </div>
            </div>
            <Button
              onClick={() =>
                void saveCommitment({
                  statement: commitStatement.trim(),
                  priorityHabits: workspace.habits.filter((h) => !h.archivedAt && h.isPriority).slice(0, 3).map((h) => h.name),
                  personalReasons: workspace.profile.disciplineWhy ? [workspace.profile.disciplineWhy] : [],
                  startDate: todayDate,
                  durationDays: commitDays,
                  completionReward: commitReward.trim(),
                  showInMorning: true,
                  isActive: true,
                })
              }
            >
              Sign My Private Commitment
            </Button>
          </Card>

          {workspace.commitments.map((c) => (
            <Card key={c.id} className={`space-y-2 ${c.isActive ? 'border-emerald-500/40' : 'opacity-70'}`}>
              <div className="flex items-center justify-between">
                <Badge tone={c.isActive ? 'emerald' : 'default'}>{c.isActive ? 'Active Contract' : 'Past Contract'}</Badge>
                <span className="text-xs text-zinc-400">{c.startDate} • {c.durationDays} days</span>
              </div>
              <p className="text-sm italic text-zinc-100">“{c.statement}”</p>
              {c.completionReward && (
                <div className="text-xs text-amber-300">Completion Reward: {c.completionReward}</div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

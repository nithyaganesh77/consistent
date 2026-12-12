import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Coins,
  Copy,
  Download,
  Gift,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sun,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { useApp } from '@/store/AppContext';
import { Badge, Button, Card, Input, Switch } from '@/components/ui/Primitives';
import { CharacterRenderer, CHARACTER_STYLES } from '@/components/character/CharacterRenderer';
import { SHOP_CATALOG } from '@/data/shopCatalog';
import { computeLevelProgress } from '@/lib/xp';
import { COMMON_TIMEZONES } from '@/lib/timezone';
import {
  getPushSupportStatus,
  sendServerTestPush,
  subscribeToWebPush,
  triggerLocalNotificationPreview,
} from '@/lib/pushNotifications';
import { isNativeAndroid, sendNativeTestNotification } from '@/lib/nativeAndroid';
import { openGooglePlaySubscriptionSettings } from '@/lib/billing';
import { UpgradeProModal } from '@/components/modals/UpgradeProModal';
import { navigateToPublicRoute } from '@/pages/LegalPages';
import type { CharacterCustomization } from '@/types/domain';

type ProfileSubTab = 'character' | 'shop' | 'duo' | 'settings';

const EVOLUTION_ROADMAP = [
  { range: 'Lv. 1–5', stage: 'Beginner' },
  { range: 'Lv. 6–10', stage: 'Rising Explorer' },
  { range: 'Lv. 11–20', stage: 'Warrior' },
  { range: 'Lv. 21–35', stage: 'Discipline Master' },
  { range: 'Lv. 36–50', stage: 'Elite Warrior' },
  { range: 'Lv. 51–75', stage: 'Legendary Hero' },
  { range: 'Lv. 76+', stage: 'Ascended Champion' },
];

const COLOR_SWATCHES = ['#10b981', '#a855f7', '#06b6d4', '#f59e0b', '#f43f5e', '#3b82f6'];

export function ProfilePage() {
  const {
    workspace,
    duoRoom,
    characterAnim,
    updateProfile,
    updateSettings,
    updateSharingPreferences,
    updateNotificationPrefs,
    updateCharacter,
    purchaseShopItem,
    equipShopItem,
    addPersonalReward,
    redeemPersonalReward,
    deletePersonalReward,
    createDuoRoom,
    joinDuoRoom,
    leaveDuoRoom,
    regenerateInviteCode,
    exportUserData,
    setRecoveryEmail,
    signOut,
    deleteAccount,
    addInAppNotification,
    syncNativeNotifications,
    isPro,
    entitlement,
    restoreProPurchases,
    pushToast,
  } = useApp();

  const [subTab, setSubTab] = useState<ProfileSubTab>('character');
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [shopFilter, setShopFilter] = useState<string>('all');
  const [newRewardTitle, setNewRewardTitle] = useState('');
  const [newRewardCoins, setNewRewardCoins] = useState(80);
  const [roomNameInput, setRoomNameInput] = useState('Rise Together Sanctuary');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [roomErr, setRoomErr] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoverySaving, setRecoverySaving] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void> } | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!workspace) return null;

  const { profile, settings, sharingPreferences, character, inventory, notificationPrefs } = workspace;
  const levelProg = computeLevelProgress(character.totalXp);
  const pushStatus = getPushSupportStatus();

  const filteredShop =
    shopFilter === 'all' ? SHOP_CATALOG : SHOP_CATALOG.filter((i) => i.category === shopFilter);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold font-display">Profile & Sanctuary</h1>
          <p className="text-xs text-zinc-400">
            {profile.displayName} (@{profile.username}) • {character.coins} Virtual Coins
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void signOut()}>
          <LogOut className="h-3.5 w-3.5" /> Secure Logout
        </Button>
      </div>

      {/* Sub-Tabs */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-zinc-900/90 p-1.5 border border-white/10">
        {[
          { id: 'character', label: 'Character', icon: User },
          { id: 'shop', label: 'Shop', icon: ShoppingBag },
          { id: 'duo', label: 'DUO Room', icon: Users },
          { id: 'settings', label: 'Settings', icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as ProfileSubTab)}
              className={`h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                active ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: CHARACTER STUDIO ==================== */}
      {subTab === 'character' && (
        <div className="space-y-4">
          <Card className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="flex flex-col items-center gap-3">
              <CharacterRenderer
                name={character.characterName}
                style={character.style}
                customization={character.customization}
                level={character.level}
                evolutionStage={character.evolutionStage}
                animationState={characterAnim}
                size="lg"
              />
              <div className="text-center space-y-1 w-full max-w-xs">
                <div className="font-display font-bold text-lg">{character.characterName}</div>
                <div className="text-xs text-emerald-400">
                  Lv.{character.level} • {character.evolutionStage} ({character.totalXp} Total XP)
                </div>
                <div className="h-2 rounded-full bg-zinc-800 overflow-hidden mt-1">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-purple-500"
                    style={{ width: `${levelProg.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="text-xs text-zinc-400">Character Name</label>
                <Input
                  value={character.characterName}
                  onChange={(e) => void updateCharacter({ characterName: e.target.value })}
                  className="mt-1"
                />
              </div>

              <div>
                <label className="text-xs text-zinc-400">Character Class / Style</label>
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  {CHARACTER_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => void updateCharacter({ style: st.id })}
                      className={`px-2.5 py-2 rounded-xl text-xs border text-left cursor-pointer ${
                        character.style === st.id
                          ? 'bg-emerald-500/20 border-emerald-400 text-white font-semibold'
                          : 'bg-zinc-900 border-white/10 text-zinc-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-400">Hairstyle</label>
                  <select
                    value={character.customization.hairstyle}
                    onChange={(e) =>
                      void updateCharacter({
                        customization: { hairstyle: e.target.value as CharacterCustomization['hairstyle'] },
                      })
                    }
                    className="mt-1 w-full h-10 rounded-xl bg-zinc-900 border border-white/10 px-2.5 text-xs text-zinc-100"
                  >
                    <option value="spiky">Spiky</option>
                    <option value="sleek">Sleek</option>
                    <option value="topknot">Samurai Topknot</option>
                    <option value="hooded">Shadow Hood</option>
                    <option value="flowing">Flowing</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Primary Energy Color</label>
                  <div className="flex gap-1.5 mt-2">
                    {COLOR_SWATCHES.map((col) => (
                      <button
                        key={col}
                        type="button"
                        aria-label={`Select color ${col}`}
                        onClick={() => void updateCharacter({ customization: { primaryColor: col } })}
                        className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                          character.customization.primaryColor === col ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: col }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* Character Evolution Stages */}
          <Card className="space-y-3">
            <h3 className="font-display font-bold text-sm">Character Evolution Roadmap</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {EVOLUTION_ROADMAP.map((ev) => {
                const isCurrent = ev.stage === character.evolutionStage;
                return (
                  <div
                    key={ev.stage}
                    className={`rounded-xl border p-2.5 text-center ${
                      isCurrent
                        ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/10 bg-zinc-900/60 text-zinc-400'
                    }`}
                  >
                    <div className="text-[10px] font-mono">{ev.range}</div>
                    <div className="text-xs font-semibold mt-0.5">{ev.stage}</div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* ==================== TAB 2: VIRTUAL REWARD SHOP ==================== */}
      {subTab === 'shop' && (
        <div className="space-y-4">
          <Card className="flex items-center justify-between flex-wrap gap-3 border-amber-500/30">
            <div>
              <h2 className="font-display font-bold text-lg flex items-center gap-2">
                <Coins className="h-5 w-5 text-amber-400" /> Virtual Discipline Shop
              </h2>
              <p className="text-xs text-zinc-400">
                100% earned via genuine habits & achievements. Zero real-money purchases, loot boxes, or paywalls.
              </p>
            </div>
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-2 text-right">
              <div className="text-[10px] uppercase tracking-wider text-amber-300">Balance</div>
              <div className="text-xl font-bold font-display text-amber-400">{character.coins} Coins</div>
            </div>
          </Card>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {['all', 'outfit', 'armor', 'helmet', 'accessory', 'energyEffect', 'background', 'pose', 'theme'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setShopFilter(cat)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs border capitalize cursor-pointer ${
                  shopFilter === cat ? 'bg-purple-600 text-white border-purple-400' : 'bg-zinc-900 border-white/10 text-zinc-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredShop.map((item) => {
              const owned = inventory.includes(item.id);
              const lockedByLevel = Boolean(item.minLevel && character.level < item.minLevel);
              const equipped =
                item.category === 'theme'
                  ? settings.activeShopTheme === item.value
                  : character.customization[item.category as keyof CharacterCustomization] === item.value;

              return (
                <Card key={item.id} className="flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={owned ? 'emerald' : 'default'}>{item.category}</Badge>
                      <span className="text-xs font-bold text-amber-400">{item.costCoins} coins</span>
                    </div>
                    <div className="font-semibold text-sm flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full inline-block shrink-0"
                        style={{ backgroundColor: item.previewColor || '#10b981' }}
                      />
                      {item.name}
                    </div>
                    <p className="text-xs text-zinc-400">{item.description}</p>
                    {item.minLevel && (
                      <div className="text-[11px] text-purple-300">Requires Level {item.minLevel}</div>
                    )}
                  </div>

                  {owned ? (
                    <Button
                      size="sm"
                      variant={equipped ? 'secondary' : 'primary'}
                      disabled={equipped}
                      onClick={() => void equipShopItem(item.id)}
                    >
                      {equipped ? 'Equipped ✓' : 'Equip'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="purple"
                      disabled={lockedByLevel || character.coins < item.costCoins}
                      onClick={async () => {
                        const res = await purchaseShopItem(item.id);
                        if (!res.ok) pushToast('Cannot unlock yet', res.message, 'amber');
                      }}
                    >
                      {lockedByLevel
                        ? `Unlocks at Lv.${item.minLevel}`
                        : `Unlock (${item.costCoins} coins)`}
                    </Button>
                  )}
                </Card>
              );
            })}
          </div>

          {/* Personal Real-Life Rewards */}
          <Card className="space-y-3 border-emerald-500/25">
            <div className="flex items-center gap-2">
              <Gift className="h-4.5 w-4.5 text-emerald-400" />
              <h3 className="font-display font-bold text-base">Personal Real-Life Rewards</h3>
            </div>
            <p className="text-xs text-zinc-400">
              Define healthy offline treats (watch a movie, buy a book, favorite meal) to celebrate earned coins manually.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input
                value={newRewardTitle}
                onChange={(e) => setNewRewardTitle(e.target.value)}
                placeholder="e.g. Watch a favorite movie"
              />
              <Input
                type="number"
                min={10}
                value={newRewardCoins}
                onChange={(e) => setNewRewardCoins(Number(e.target.value))}
                placeholder="Coin cost"
              />
              <Button
                onClick={async () => {
                  if (!newRewardTitle.trim()) return;
                  await addPersonalReward({
                    title: newRewardTitle.trim(),
                    description: 'Self-chosen real-life celebration',
                    costCoins: Math.max(10, newRewardCoins),
                    milestoneDescription: '',
                  });
                  setNewRewardTitle('');
                }}
              >
                Add Reward
              </Button>
            </div>
            {workspace.personalRewards.length > 0 && (
              <div className="space-y-2 pt-2">
                {workspace.personalRewards.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl bg-zinc-900/70 border border-white/10 p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold">{r.title}</div>
                      <div className="text-[11px] text-zinc-400">
                        {r.costCoins} coins • Claimed {r.redeemedCount}x
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={character.coins < r.costCoins}
                        onClick={() => void redeemPersonalReward(r.id)}
                      >
                        Claim
                      </Button>
                      <button
                        type="button"
                        onClick={() => void deletePersonalReward(r.id)}
                        className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ==================== TAB 3: DUO ROOM & PRIVACY ==================== */}
      {subTab === 'duo' && (
        <div className="space-y-4">
          <Card className="space-y-4 border-emerald-500/30">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <h2 className="font-display font-bold text-lg">Zero-Surveillance DUO Room</h2>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Your habits, task completions, wake-up times, journals, focus sessions, and analytics are{' '}
              <strong>never visible</strong> to your friend. By default, a DUO room shares only your chosen character name and appearance.
            </p>

            {duoRoom ? (
              <div className="space-y-3 rounded-2xl bg-zinc-900/80 border border-white/10 p-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <div className="font-display font-bold text-base">{duoRoom.name}</div>
                    <div className="text-xs text-zinc-400">
                      Members: {duoRoom.memberCount} / 2 (Strictly capped at 2)
                    </div>
                  </div>
                  <Button size="sm" variant="danger" onClick={() => void leaveDuoRoom()}>
                    Leave Room (Keep All Progress)
                  </Button>
                </div>

                {duoRoom.memberCount < 2 && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs">
                      <span className="text-zinc-400 block">Single-use 24h Invitation Code:</span>
                      <span className="text-lg font-mono font-bold tracking-widest text-emerald-300">
                        {duoRoom.inviteCode || 'Expired'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      {duoRoom.inviteCode && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            void navigator.clipboard?.writeText(duoRoom.inviteCode!);
                            pushToast('Invite code copied!', 'Send it privately to your friend.');
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" /> Copy
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => void regenerateInviteCode()}>
                        <RefreshCw className="h-3.5 w-3.5" /> New Code
                      </Button>
                    </div>
                  </div>
                )}

                {duoRoom.partner && (
                  <div className="rounded-xl bg-purple-500/10 border border-purple-500/30 p-3 text-xs text-purple-200 flex items-center gap-2">
                    <Check className="h-4 w-4 text-purple-400" />
                    Connected with partner character <strong>{duoRoom.partner.characterName}</strong>.
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-2.5">
                  <div className="font-semibold text-sm">Create a Private DUO Room</div>
                  <Input value={roomNameInput} onChange={(e) => setRoomNameInput(e.target.value)} placeholder="Room Name" />
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={async () => {
                      setRoomErr('');
                      try {
                        await createDuoRoom(roomNameInput);
                        pushToast('DUO Room Created', 'Share your expiring invite code with 1 friend.');
                      } catch (e) {
                        setRoomErr(e instanceof Error ? e.message : 'Error creating room');
                      }
                    }}
                  >
                    Create Room
                  </Button>
                </div>

                <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-2.5">
                  <div className="font-semibold text-sm">Join Friend’s DUO Room</div>
                  <Input
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="8-CHAR CODE"
                    className="font-mono uppercase tracking-widest"
                  />
                  <Button
                    size="sm"
                    variant="purple"
                    className="w-full"
                    onClick={async () => {
                      setRoomErr('');
                      try {
                        await joinDuoRoom(joinCodeInput);
                        setJoinCodeInput('');
                        pushToast('Joined DUO Room!', 'Your characters now stand side by side.');
                      } catch (e) {
                        setRoomErr(e instanceof Error ? e.message : 'Invalid invite code');
                      }
                    }}
                  >
                    Join Room
                  </Button>
                </div>
              </div>
            )}
            {roomErr && <p className="text-xs text-rose-400">{roomErr}</p>}
          </Card>

          {/* Optional Sharing Opt-Ins (OFF by default) */}
          <Card className="space-y-4">
            <h3 className="font-display font-bold text-base">Explicit Optional Sharing (OFF by default)</h3>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">Share Character Level & Rank</div>
                <div className="text-xs text-zinc-400">
                  Allow your DUO partner to see your character level & evolution stage.
                </div>
              </div>
              <Switch
                checked={sharingPreferences.shareCharacterLevel}
                onChange={(v) => void updateSharingPreferences({ shareCharacterLevel: v })}
                label="Share Character Level"
              />
            </div>
            <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
              <div>
                <div className="text-sm font-medium">Share Overall Challenge Progress %</div>
                <div className="text-xs text-zinc-400">
                  Shows only an aggregate percentage on active challenges — never individual habits or timestamps.
                </div>
              </div>
              <Switch
                checked={sharingPreferences.shareChallengeProgress}
                onChange={(v) => void updateSharingPreferences({ shareChallengeProgress: v })}
                label="Share Overall Challenge Progress"
              />
            </div>
          </Card>
        </div>
      )}

      {/* ==================== TAB 4: SETTINGS, NOTIFICATIONS & PWA ==================== */}
      {subTab === 'settings' && (
        <div className="space-y-4">
          {/* Appearance, Accessibility & Privacy Kill-Switch */}
          <Card className="space-y-4">
            <h3 className="font-display font-bold text-base">Appearance, Accessibility & Privacy</h3>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium flex items-center gap-1.5">
                  {settings.theme === 'dark' ? <Moon className="h-4 w-4 text-purple-400" /> : <Sun className="h-4 w-4 text-amber-400" />}
                  Theme Mode
                </div>
                <div className="text-xs text-zinc-400">Dark mode is default for low-glare morning & night focus.</div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
              >
                Switch to {settings.theme === 'dark' ? 'Light' : 'Dark'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
              <div>
                <div className="text-sm font-medium">Reduced Motion</div>
                <div className="text-xs text-zinc-400">Disables character & transition animations for comfort and battery life.</div>
              </div>
              <Switch
                checked={settings.reducedMotion}
                onChange={(v) => void updateSettings({ reducedMotion: v })}
                label="Reduced Motion"
              />
            </div>

            <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/10">
              <div>
                <div className="text-sm font-medium">Disable External Third-Party Embeds</div>
                <div className="text-xs text-zinc-400">
                  Blocks loading Pinterest & YouTube widgets for maximum privacy; uses offline original posters everywhere.
                </div>
              </div>
              <Switch
                checked={settings.disableExternalEmbeds}
                onChange={(v) => void updateSettings({ disableExternalEmbeds: v })}
                label="Disable External Embeds"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/10">
              <div>
                <label className="text-xs text-zinc-400">Display Name</label>
                <Input
                  value={profile.displayName}
                  onChange={(e) => void updateProfile({ displayName: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Timezone (Midnight & Schedule Accuracy)</label>
                <select
                  value={profile.timezone}
                  onChange={(e) => void updateProfile({ timezone: e.target.value })}
                  className="mt-1 w-full h-11 rounded-xl bg-zinc-900 border border-white/10 px-3 text-sm text-zinc-100"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Optional Verified Recovery Email */}
            <div className="pt-3 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-sm font-medium">Optional Account Recovery Email</div>
                  <div className="text-xs text-zinc-400">
                    {profile.recoveryEmail ? (
                      <>
                        Linked: <span className="text-zinc-200">{profile.recoveryEmail}</span>{' '}
                        ({profile.recoveryEmailVerified ? 'Verified' : 'Pending verification link'})
                      </>
                    ) : (
                      'Add & verify an optional email to enable self-service password reset for your @username.'
                    )}
                  </div>
                </div>
                <Badge tone={profile.recoveryEmailVerified ? 'emerald' : 'default'}>
                  {profile.recoveryEmailVerified ? 'Verified' : 'Optional'}
                </Badge>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!recoveryInput.trim()) return;
                  setRecoverySaving(true);
                  try {
                    const res = await setRecoveryEmail(recoveryInput);
                    pushToast(
                      res.ok ? 'Recovery Email Updated' : 'Invalid Email',
                      res.message,
                      res.ok ? 'emerald' : 'rose'
                    );
                    if (res.ok) setRecoveryInput('');
                  } finally {
                    setRecoverySaving(false);
                  }
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <Input
                  type="email"
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder="recovery@example.com"
                  className="flex-1"
                />
                <Button type="submit" size="sm" variant="secondary" disabled={recoverySaving}>
                  {recoverySaving ? 'Sending...' : profile.recoveryEmail ? 'Update & Verify' : 'Add Recovery Email'}
                </Button>
              </form>
            </div>
          </Card>

          {/* Smart Push Notifications */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Bell className="h-4.5 w-4.5 text-emerald-400" />
                <h3 className="font-display font-bold text-base">Smart Notifications (Web Push VAPID)</h3>
              </div>
              <Badge tone={pushStatus.permission === 'granted' ? 'emerald' : 'default'}>
                Permission: {pushStatus.permission}
              </Badge>
            </div>

            <div className="flex flex-wrap gap-2">
              {isNativeAndroid() ? (
                <Button
                  size="sm"
                  onClick={async () => {
                    const res = await syncNativeNotifications();
                    pushToast(res.ok ? 'Android Reminders Synced' : 'Android Notification Notice', res.message, res.ok ? 'emerald' : 'amber');
                  }}
                >
                  Sync Native Android Reminders
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={async () => {
                    const res = await subscribeToWebPush(profile.id);
                    pushToast(res.ok ? 'Notifications Updated' : 'Notification Notice', res.message, res.ok ? 'emerald' : 'amber');
                  }}
                >
                  Enable Push Notifications
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  const msg = 'Just five minutes. Your next mission is waiting.';
                  if (isNativeAndroid()) {
                    const nativeRes = await sendNativeTestNotification();
                    pushToast(nativeRes.ok ? 'Native Android Alert Sent!' : 'Notification Notice', nativeRes.message, nativeRes.ok ? 'emerald' : 'amber');
                    return;
                  }
                  const serverRes = await sendServerTestPush();
                  if (!serverRes.ok) {
                    triggerLocalNotificationPreview('DUO — Rise Together', msg);
                  }
                  void addInAppNotification({
                    category: 'habit_reminders',
                    title: 'Test Reminder',
                    body: serverRes.ok ? serverRes.message : msg,
                    targetTab: 'missions',
                  });
                  pushToast(serverRes.ok ? 'Real Web Push Sent!' : 'Local Test Reminder', serverRes.ok ? serverRes.message : msg);
                }}
              >
                Send Test Notification
              </Button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="text-zinc-400">Morning Motivation</label>
                <Input
                  type="time"
                  value={notificationPrefs.morningMotivationTime}
                  onChange={(e) => void updateNotificationPrefs({ morningMotivationTime: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-zinc-400">Evening Reflection</label>
                <Input
                  type="time"
                  value={notificationPrefs.eveningReflectionTime}
                  onChange={(e) => void updateNotificationPrefs({ eveningReflectionTime: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-zinc-400">Quiet Hours Start</label>
                <Input
                  type="time"
                  value={notificationPrefs.quietHoursStart}
                  onChange={(e) => void updateNotificationPrefs({ quietHoursStart: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-zinc-400">Quiet Hours End</label>
                <Input
                  type="time"
                  value={notificationPrefs.quietHoursEnd}
                  onChange={(e) => void updateNotificationPrefs({ quietHoursEnd: e.target.value })}
                  className="mt-1"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="text-xs font-semibold text-zinc-300">Notification Categories (Zero Friend Activity Alerts)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    ['morning_motivation', 'Morning Motivation'],
                    ['wakeup_checkin', 'Wake-Up Check-In'],
                    ['habit_reminders', 'Habit & Study / Exercise Reminders'],
                    ['comeback_reminders', 'Never Miss Twice Comeback Reminders'],
                    ['bedtime_reminders', 'Bedtime Reminders'],
                    ['evening_reflection', 'Evening Reflection'],
                    ['future_self', 'Future Me Time Capsules'],
                    ['challenge_milestones', 'Challenge Milestones'],
                    ['weekly_summary', 'Weekly Progress Summaries'],
                  ] as const
                ).map(([key, label]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-xl bg-zinc-900/60 border border-white/5 px-3 py-2 text-xs"
                  >
                    <span className="text-zinc-300">{label}</span>
                    <Switch
                      checked={notificationPrefs.categories[key]}
                      onChange={(val) =>
                        void updateNotificationPrefs({
                          categories: { ...notificationPrefs.categories, [key]: val },
                        })
                      }
                      label={label}
                    />
                  </div>
                ))}
              </div>
            </div>

            {workspace.notifications.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <div className="text-xs font-semibold text-zinc-300">Recent Notification History</div>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {workspace.notifications.slice(0, 8).map((n) => (
                    <div key={n.id} className="text-[11px] flex justify-between gap-2 text-zinc-400">
                      <span className="truncate">{n.title}: {n.body}</span>
                      <span className="shrink-0 text-zinc-500">{n.createdAt.slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-zinc-400">
              Web Push delivery is best-effort and never sends friend activity notifications. Always use your native phone alarm for guaranteed wake-up times.
            </p>
          </Card>

          {/* Mobile PWA Install Guide */}
          <Card className="space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="font-display font-bold text-sm flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-purple-400" /> Install DUO on Your Phone (PWA)
              </h3>
              {installPrompt && (
                <Button
                  size="sm"
                  onClick={async () => {
                    await installPrompt.prompt();
                    setInstallPrompt(null);
                  }}
                >
                  Install DUO App
                </Button>
              )}
            </div>
            <ul className="text-xs text-zinc-300 space-y-1.5 list-disc pl-5">
              <li><strong>Android (Chrome):</strong> Tap the browser menu (⋮) → <em>Install app</em> or <em>Add to Home screen</em>.</li>
              <li><strong>iPhone (Safari):</strong> Tap the Share button → <em>Add to Home Screen</em>. Note: iOS requires launching DUO from the Home Screen icon before Web Push notifications can be enabled.</li>
              <li><strong>Desktop (Chrome / Edge):</strong> Click the Install icon in the address bar for standalone app mode.</li>
            </ul>
          </Card>

          {/* DUO Free & Pro Subscription Card */}
          <Card className="space-y-3 border-purple-500/30 bg-gradient-to-br from-purple-950/20 to-zinc-900/90">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="font-display font-bold text-base">
                  Plan &amp; Entitlement: {isPro ? 'DUO Pro' : 'DUO Free'}
                </h3>
                <p className="text-xs text-zinc-400">
                  {isPro
                    ? `Active (${entitlement.billingCycle} • ${entitlement.status}). Server-verified via Google Play.`
                    : `Free forever (${entitlement.limits.maxActiveHabits} habits, 50 MB vault, Pinterest Board & AI basics).`}
                </p>
              </div>
              <Badge tone={isPro ? 'purple' : 'emerald'}>{isPro ? 'PRO ACTIVE' : 'FREE PLAN'}</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="purple" onClick={() => setUpgradeOpen(true)}>
                {isPro ? 'View Pro Details' : 'Upgrade to DUO Pro (₹99/mo)'}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  const res = await restoreProPurchases();
                  pushToast(res.ok ? 'Purchases Checked' : 'Restore Notice', res.message, res.ok ? 'emerald' : 'amber');
                }}
              >
                Restore Purchases
              </Button>
              {isPro && (
                <Button size="sm" variant="ghost" onClick={() => void openGooglePlaySubscriptionSettings()}>
                  Manage in Google Play
                </Button>
              )}
            </div>
          </Card>
          <UpgradeProModal open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />

          {/* Data Export, Legal Policies & Permanent Account Deletion */}
          <Card className="space-y-3 border-rose-500/20">
            <h3 className="font-display font-bold text-base">Data Ownership, Legal &amp; Account Management</h3>
            <div className="flex flex-wrap gap-3 text-xs text-zinc-400 pb-1">
              <button type="button" onClick={() => navigateToPublicRoute('/privacy')} className="hover:text-emerald-400 underline cursor-pointer">
                Privacy Policy
              </button>
              <button type="button" onClick={() => navigateToPublicRoute('/terms')} className="hover:text-emerald-400 underline cursor-pointer">
                Terms of Service
              </button>
              <button type="button" onClick={() => navigateToPublicRoute('/delete-account')} className="hover:text-rose-400 underline cursor-pointer">
                Public Account Deletion Portal
              </button>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Button size="sm" variant="secondary" onClick={exportUserData}>
                <Download className="h-4 w-4" /> Export All Personal Data (JSON)
              </Button>
              {!confirmDelete ? (
                <Button size="sm" variant="danger" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="h-4 w-4" /> Delete Account
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="danger" onClick={() => void deleteAccount()}>
                    Confirm Permanent Deletion
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

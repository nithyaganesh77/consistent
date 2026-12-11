import { openDB, type IDBPDatabase } from 'idb';
import type {
  DuoPartnerSummary,
  DuoRoomInfo,
  OfflineQueueItem,
  UserWorkspaceData,
} from '@/types/domain';
import { generateId } from '@/lib/utils';

const DB_NAME = 'duo-rise-together-db';
const DB_VERSION = 1;

export interface LocalAccountRecord {
  id: string;
  username: string;
  usernameNormalized: string;
  passwordSalt: string;
  passwordHash: string;
  displayName: string;
  recoveryEmail?: string;
  recoveryEmailVerified: boolean;
  createdAt: string;
}

interface LocalDuoRoomRecord {
  id: string;
  name: string;
  createdBy: string;
  memberIds: string[]; // strictly max 2
  inviteCode?: string;
  inviteExpiresAt?: string;
  createdAt: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('accounts')) {
          db.createObjectStore('accounts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('workspaces')) {
          db.createObjectStore('workspaces', { keyPath: 'userId' });
        }
        if (!db.objectStoreNames.contains('duo_rooms')) {
          db.createObjectStore('duo_rooms', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('offline_queue')) {
          db.createObjectStore('offline_queue', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export function generateSaltHex(bytesLen = 16): string {
  const bytes = new Uint8Array(bytesLen);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytesLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashSecret(input: string, salt = ''): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const enc = new TextEncoder();
    // Use PBKDF2 when a per-account salt is provided so local offline credentials are salted & stretched
    if (salt) {
      try {
        const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(input), 'PBKDF2', false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits(
          {
            name: 'PBKDF2',
            salt: enc.encode(salt),
            iterations: 100_000,
            hash: 'SHA-256',
          },
          keyMaterial,
          256
        );
        return Array.from(new Uint8Array(bits))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      } catch {
        // Fallback to salted SHA-256 if test runtime lacks PBKDF2
      }
    }
    const digest = await crypto.subtle.digest('SHA-256', enc.encode(`${salt}:${input}`));
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return btoa(`${salt}:${input}`);
}

// Local Offline-First Accounts (strictly per-user isolated in IndexedDB)
export async function listLocalAccounts(): Promise<LocalAccountRecord[]> {
  const db = await getDb();
  return db.getAll('accounts');
}

export async function saveLocalAccount(acc: LocalAccountRecord): Promise<void> {
  const db = await getDb();
  await db.put('accounts', acc);
}

export async function deleteLocalAccount(userId: string): Promise<void> {
  const db = await getDb();
  await db.delete('accounts', userId);
  await db.delete('workspaces', userId);
  // Also remove user from any DUO room
  const rooms: LocalDuoRoomRecord[] = await db.getAll('duo_rooms');
  for (const room of rooms) {
    if (room.memberIds.includes(userId)) {
      const nextMembers = room.memberIds.filter((id) => id !== userId);
      if (nextMembers.length === 0) {
        await db.delete('duo_rooms', room.id);
      } else {
        await db.put('duo_rooms', { ...room, memberIds: nextMembers });
      }
    }
  }
}

export async function loadUserWorkspace(userId: string): Promise<UserWorkspaceData | null> {
  const db = await getDb();
  const row = await db.get('workspaces', userId);
  return row ? (row.data as UserWorkspaceData) : null;
}

export async function saveUserWorkspace(userId: string, data: UserWorkspaceData): Promise<void> {
  const db = await getDb();
  await db.put('workspaces', { userId, data, updatedAt: new Date().toISOString() });
}

// Offline Queue for Syncing when reconnecting to Supabase
export async function enqueueOfflineAction(item: Omit<OfflineQueueItem, 'id' | 'createdAt'>): Promise<void> {
  const db = await getDb();
  const existing: OfflineQueueItem[] = await db.getAll('offline_queue');
  if (existing.some((x) => x.idempotencyKey === item.idempotencyKey)) return;
  await db.put('offline_queue', {
    ...item,
    id: generateId('q'),
    createdAt: new Date().toISOString(),
  });
}

export async function getOfflineQueue(): Promise<OfflineQueueItem[]> {
  const db = await getDb();
  return db.getAll('offline_queue');
}

export async function clearOfflineQueueItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('offline_queue', id);
}

export async function clearOfflineQueueByKey(idempotencyKey: string): Promise<void> {
  const db = await getDb();
  const items: OfflineQueueItem[] = await db.getAll('offline_queue');
  for (const item of items) {
    if (item.idempotencyKey === idempotencyKey) {
      await db.delete('offline_queue', item.id);
    }
  }
}

export async function purgeSessionCachesOnLogout(): Promise<void> {
  const db = await getDb();
  await db.clear('offline_queue');
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_SENSITIVE_CACHES' });
  }
}

// Privacy-enforced Local DUO Room operations (mirrors PostgreSQL RPC projection)
export async function createLocalDuoRoom(userId: string, roomName: string): Promise<DuoRoomInfo> {
  const db = await getDb();
  const existingRooms: LocalDuoRoomRecord[] = await db.getAll('duo_rooms');
  if (existingRooms.some((r) => r.memberIds.includes(userId))) {
    throw new Error('Leave your current DUO room before creating a new one.');
  }

  const code = Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, '7');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const room: LocalDuoRoomRecord = {
    id: generateId('room'),
    name: roomName.trim() || 'Our DUO Sanctuary',
    createdBy: userId,
    memberIds: [userId],
    inviteCode: code,
    inviteExpiresAt: expiresAt,
    createdAt: new Date().toISOString(),
  };
  await db.put('duo_rooms', room);
  return {
    id: room.id,
    name: room.name,
    role: 'owner',
    inviteCode: room.inviteCode,
    inviteExpiresAt: room.inviteExpiresAt,
    memberCount: 1,
    partner: null,
  };
}

export async function joinLocalDuoRoomByCode(userId: string, code: string): Promise<DuoRoomInfo> {
  const db = await getDb();
  const rooms: LocalDuoRoomRecord[] = await db.getAll('duo_rooms');
  if (rooms.some((r) => r.memberIds.includes(userId))) {
    throw new Error('You are already in a DUO room.');
  }

  const target = rooms.find(
    (r) =>
      r.inviteCode?.toUpperCase() === code.trim().toUpperCase() &&
      r.inviteExpiresAt &&
      new Date(r.inviteExpiresAt).getTime() > Date.now()
  );

  if (!target) {
    throw new Error('Invitation code is invalid or expired.');
  }

  if (target.memberIds.length >= 2) {
    throw new Error('DUO rooms are strictly limited to 2 members.');
  }

  const updated: LocalDuoRoomRecord = {
    ...target,
    memberIds: [...target.memberIds, userId],
    inviteCode: undefined, // single-use
    inviteExpiresAt: undefined,
  };
  await db.put('duo_rooms', updated);
  return (await getLocalDuoRoomForUser(userId))!;
}

export async function leaveLocalDuoRoom(userId: string): Promise<void> {
  const db = await getDb();
  const rooms: LocalDuoRoomRecord[] = await db.getAll('duo_rooms');
  const myRoom = rooms.find((r) => r.memberIds.includes(userId));
  if (!myRoom) return;

  const nextMembers = myRoom.memberIds.filter((id) => id !== userId);
  if (nextMembers.length === 0) {
    await db.delete('duo_rooms', myRoom.id);
  } else {
    await db.put('duo_rooms', { ...myRoom, memberIds: nextMembers });
  }
}

export async function regenerateLocalInviteCode(userId: string): Promise<{ code: string; expiresAt: string }> {
  const db = await getDb();
  const rooms: LocalDuoRoomRecord[] = await db.getAll('duo_rooms');
  const myRoom = rooms.find((r) => r.memberIds.includes(userId));
  if (!myRoom) throw new Error('You are not in a DUO room.');
  if (myRoom.memberIds.length >= 2) throw new Error('Room already has 2 members.');

  const code = Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, '9');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await db.put('duo_rooms', { ...myRoom, inviteCode: code, inviteExpiresAt: expiresAt });
  return { code, expiresAt };
}

/**
 * STRICT PRIVACY PROJECTION:
 * Mirrors PostgreSQL `get_duo_partner_summary()`.
 * ONLY returns partner's character name & appearance, plus level/challenge % ONLY if partner opted in.
 * NEVER returns habits, logs, wake-up times, reflections, or timestamps.
 */
export async function getLocalDuoRoomForUser(userId: string): Promise<DuoRoomInfo | null> {
  const db = await getDb();
  const rooms: LocalDuoRoomRecord[] = await db.getAll('duo_rooms');
  const myRoom = rooms.find((r) => r.memberIds.includes(userId));
  if (!myRoom) return null;

  const partnerId = myRoom.memberIds.find((id) => id !== userId);
  let partner: DuoPartnerSummary | null = null;

  if (partnerId) {
    const partnerWorkspace = await loadUserWorkspace(partnerId);
    if (partnerWorkspace) {
      const sp = partnerWorkspace.sharingPreferences;
      const activeChallenges = partnerWorkspace.challenges.filter((c) => c.status === 'active');
      const avgChallenge =
        activeChallenges.length > 0
          ? Math.round(
              activeChallenges.reduce(
                (acc, c) => acc + Math.min(100, (c.completedDates.length / Math.max(1, c.durationDays)) * 100),
                0
              ) / activeChallenges.length
            )
          : 0;

      partner = {
        roomId: myRoom.id,
        roomName: myRoom.name,
        characterName: partnerWorkspace.character.characterName,
        characterStyle: partnerWorkspace.character.style,
        customization: partnerWorkspace.character.customization,
        level: sp.shareCharacterLevel ? partnerWorkspace.character.level : null,
        evolutionStage: sp.shareCharacterLevel ? partnerWorkspace.character.evolutionStage : null,
        overallChallengePercent: sp.shareChallengeProgress ? avgChallenge : null,
      };
    }
  }

  return {
    id: myRoom.id,
    name: myRoom.name,
    role: myRoom.createdBy === userId ? 'owner' : 'member',
    inviteCode: myRoom.inviteCode,
    inviteExpiresAt: myRoom.inviteExpiresAt,
    memberCount: myRoom.memberIds.length,
    partner,
  };
}

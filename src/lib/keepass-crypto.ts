import * as kdbxweb from 'kdbxweb';

export interface KeePassEntry {
  uuid: string;
  title: string;
  username: string;
  passwordValue: string;
  url: string;
  notes: string;
  groupName: string;
  groupUuid: string;
  tags: string[];
  expiryTime?: Date;
  lastModified?: Date;
}

export interface KeePassGroup {
  uuid: string;
  name: string;
  parentUuid: string | null;
  icon?: number;
  isRecycleBin?: boolean;
}

interface KdbxEntryLike {
  uuid: unknown;
  fields: Map<string, unknown>;
  tags?: string[];
  times?: {
    expires?: boolean;
    expiryTime?: Date | string | number | null;
    lastModificationTime?: Date | string | number | null;
  };
}

interface KdbxGroupLike {
  uuid: unknown;
  name?: string | null;
  icon?: unknown;
  entries?: KdbxEntryLike[];
  groups?: KdbxGroupLike[];
}

/**
 * Initializes the Argon2 implementation for kdbxweb client-side.
 * This should be called once inside a React useEffect on client mount.
 */
export async function initArgon2ClientSide(): Promise<void> {
  if (typeof window === 'undefined') return;
  
  const argon2Module = await import('argon2-browser/dist/argon2-bundled.min.js');
  const argon2 = argon2Module.default || argon2Module;
  
  kdbxweb.CryptoEngine.setArgon2Impl(async (
    password,
    salt,
    memory,
    iterations,
    length,
    parallelism,
    type
  ) => {
    const result = await argon2.hash({
      pass: new Uint8Array(password),
      salt: new Uint8Array(salt),
      time: iterations,
      mem: memory,
      hashLen: length,
      parallelism: parallelism,
      type: type, // Matches 0=Argon2d, 1=Argon2i, 2=Argon2id
    });
    
    return result.hash.slice().buffer as ArrayBuffer;
  });
}

// Convert ArrayBuffer or Uint8Array UUID to standard hex string
export function getUuidString(uuid: unknown): string {
  if (!uuid) return Math.random().toString(36).substring(2, 11);
  if (typeof uuid === 'string') return uuid;
  
  let bytes: Uint8Array | null = null;
  if (uuid instanceof ArrayBuffer) {
    bytes = new Uint8Array(uuid);
  } else if (uuid instanceof Uint8Array) {
    bytes = uuid;
  } else if (uuid && typeof uuid === 'object') {
    const obj = uuid as Record<string, unknown>;
    if (obj.buffer instanceof ArrayBuffer || obj.buffer instanceof Uint8Array) {
      bytes = new Uint8Array(obj.buffer as ArrayBuffer | Uint8Array);
    } else if (obj.id instanceof Uint8Array) {
      bytes = obj.id;
    }
  }
  
  if (bytes) {
    return Array.from(bytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }
  
  if (uuid && typeof (uuid as { toString?: () => string }).toString === 'function') {
    return (uuid as { toString: () => string }).toString();
  }
  
  return String(uuid);
}

function getFieldValue(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'getText' in val && typeof (val as { getText: unknown }).getText === 'function') {
    return (val as { getText: () => string }).getText();
  }
  return String(val);
}

// Recursive group traversal
function traverseGroupAndCollect(
  group: KdbxGroupLike,
  parentUuid: string | null,
  flatGroups: KeePassGroup[],
  flatEntries: KeePassEntry[],
  recycleBinUuidStr?: string
): void {
  const groupUuid = getUuidString(group.uuid);
  const groupName = group.name || 'Root';

  flatGroups.push({
    uuid: groupUuid,
    name: groupName,
    parentUuid,
    icon: typeof group.icon === 'number' ? group.icon : 4,
    isRecycleBin: !!recycleBinUuidStr && groupUuid === recycleBinUuidStr,
  });

  if (group.entries && Array.isArray(group.entries)) {
    for (const entry of group.entries) {
      const title = getFieldValue(entry.fields.get('Title'));
      const username = getFieldValue(entry.fields.get('UserName'));
      const passwordVal = entry.fields.get('Password');
      const url = getFieldValue(entry.fields.get('URL'));
      const notes = getFieldValue(entry.fields.get('Notes'));
      const uuid = getUuidString(entry.uuid);
      
      let passwordValue = '';
      if (passwordVal) {
        if (passwordVal && typeof passwordVal === 'object' && 'getText' in passwordVal && typeof (passwordVal as { getText: unknown }).getText === 'function') {
          passwordValue = (passwordVal as { getText: () => string }).getText();
        } else {
          passwordValue = String(passwordVal);
        }
      }
      
      let lastModified: Date | undefined;
      if (entry.times && entry.times.lastModificationTime) {
        const modTime = entry.times.lastModificationTime;
        lastModified = modTime instanceof Date ? modTime : new Date(modTime);
      }

      let expiryTime: Date | undefined;
      if (entry.times && entry.times.expires && entry.times.expiryTime) {
        const expTime = entry.times.expiryTime;
        expiryTime = expTime instanceof Date ? expTime : new Date(expTime);
      }

      const tags = entry.tags || [];
      
      flatEntries.push({
        uuid,
        title: title || '(Untitled Entry)',
        username: username || '',
        passwordValue,
        url: url || '',
        notes: notes || '',
        groupName: groupName,
        groupUuid: groupUuid,
        tags,
        expiryTime,
        lastModified,
      });
    }
  }

  if (group.groups && Array.isArray(group.groups)) {
    for (const subGroup of group.groups) {
      traverseGroupAndCollect(subGroup, groupUuid, flatGroups, flatEntries, recycleBinUuidStr);
    }
  }
}

// Helpers to find group or entry inside kdbx instance
export function findGroupInKdbx(group: unknown, uuidStr: string): unknown {
  const g = group as KdbxGroupLike;
  if (!g) return null;
  if (getUuidString(g.uuid) === uuidStr) return g;
  if (g.groups && Array.isArray(g.groups)) {
    for (const subGroup of g.groups) {
      const found = findGroupInKdbx(subGroup, uuidStr);
      if (found) return found;
    }
  }
  return null;
}

export function findEntryInKdbx(group: unknown, uuidStr: string): unknown {
  const g = group as KdbxGroupLike;
  if (!g) return null;
  if (g.entries && Array.isArray(g.entries)) {
    for (const entry of g.entries) {
      if (getUuidString(entry.uuid) === uuidStr) return entry;
    }
  }
  if (g.groups && Array.isArray(g.groups)) {
    for (const subGroup of g.groups) {
      const found = findEntryInKdbx(subGroup, uuidStr);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Decrypts a KeePass database (.kdbx) using the provided master password.
 */
export async function decryptKdbx(
  fileBuffer: ArrayBuffer,
  password: string
): Promise<{ entries: KeePassEntry[]; groups: KeePassGroup[]; dbName: string; dbInstance: kdbxweb.Kdbx }> {
  const credentials = new kdbxweb.Credentials(
    kdbxweb.ProtectedValue.fromString(password)
  );
  
  const db = await kdbxweb.Kdbx.load(fileBuffer, credentials);
  const rootGroup = db.getDefaultGroup();
  const entries: KeePassEntry[] = [];
  const groups: KeePassGroup[] = [];
  const rbUuid = db.meta.recycleBinUuid;
  const rbUuidStr = rbUuid ? (typeof (rbUuid as { toString?: () => string }).toString === 'function' ? (rbUuid as { toString: () => string }).toString() : String(rbUuid)) : undefined;
  traverseGroupAndCollect(rootGroup as unknown as KdbxGroupLike, null, groups, entries, rbUuidStr);
  const dbName = rootGroup.name || 'KeePass Database';
  
  return {
    entries,
    groups,
    dbName,
    dbInstance: db,
  };
}

/**
 * Creates a brand new empty KeePass database in memory.
 */
export async function createNewKdbx(
  dbName: string,
  password: string
): Promise<{ entries: KeePassEntry[]; groups: KeePassGroup[]; dbName: string; fileBuffer: ArrayBuffer; dbInstance: kdbxweb.Kdbx }> {
  const credentials = new kdbxweb.Credentials(
    kdbxweb.ProtectedValue.fromString(password)
  );
  
  const db = kdbxweb.Kdbx.create(credentials, dbName);
  const fileBuffer = await db.save();
  const rootGroup = db.getDefaultGroup();
  const rootUuid = getUuidString(rootGroup.uuid);

  const groups: KeePassGroup[] = [
    {
      uuid: rootUuid,
      name: dbName,
      parentUuid: null,
      icon: 4,
    }
  ];

  return {
    entries: [],
    groups,
    dbName,
    fileBuffer,
    dbInstance: db,
  };
}

/**
 * Encrypts and saves a KeePass database instance back to an ArrayBuffer.
 */
export async function saveKdbx(dbInstance: kdbxweb.Kdbx): Promise<ArrayBuffer> {
  return await dbInstance.save();
}

/**
 * Exposes re-traversal functionality to collect groups and entries.
 */
export function collectAllDbData(dbInstance: kdbxweb.Kdbx): { entries: KeePassEntry[]; groups: KeePassGroup[] } {
  const rootGroup = dbInstance.getDefaultGroup();
  const entries: KeePassEntry[] = [];
  const groups: KeePassGroup[] = [];
  const rbUuid = dbInstance.meta.recycleBinUuid;
  const rbUuidStr = rbUuid ? (typeof (rbUuid as { toString?: () => string }).toString === 'function' ? (rbUuid as { toString: () => string }).toString() : String(rbUuid)) : undefined;
  traverseGroupAndCollect(rootGroup as unknown as KdbxGroupLike, null, groups, entries, rbUuidStr);
  return { entries, groups };
}

/**
 * Adds a new credential entry to a specified group in the KeePass database.
 */
export async function addEntryToDb(
  dbInstance: kdbxweb.Kdbx,
  groupUuid: string,
  entryData: { title: string; username: string; passwordValue: string; url: string; notes: string; tags: string[]; expiryTime?: Date }
): Promise<void> {
  const rootGroup = dbInstance.getDefaultGroup();
  const group = findGroupInKdbx(rootGroup, groupUuid) as kdbxweb.KdbxGroup;
  if (!group) throw new Error('Target group not found');

  const entry = dbInstance.createEntry(group);
  entry.fields.set('Title', entryData.title);
  entry.fields.set('UserName', entryData.username);
  entry.fields.set('Password', kdbxweb.ProtectedValue.fromString(entryData.passwordValue));
  entry.fields.set('URL', entryData.url);
  entry.fields.set('Notes', entryData.notes);
  
  entry.tags = entryData.tags;
  if (entryData.expiryTime) {
    entry.times.expires = true;
    entry.times.expiryTime = entryData.expiryTime;
  } else {
    entry.times.expires = false;
  }
}

/**
 * Updates an existing entry.
 */
export async function editEntryInDb(
  dbInstance: kdbxweb.Kdbx,
  entryUuid: string,
  entryData: { title?: string; username?: string; passwordValue?: string; url?: string; notes?: string; tags?: string[]; expiryTime?: Date | null }
): Promise<void> {
  const rootGroup = dbInstance.getDefaultGroup();
  const entry = findEntryInKdbx(rootGroup, entryUuid) as kdbxweb.KdbxEntry;
  if (!entry) throw new Error('Entry not found');

  if (entryData.title !== undefined) entry.fields.set('Title', entryData.title);
  if (entryData.username !== undefined) entry.fields.set('UserName', entryData.username);
  if (entryData.passwordValue !== undefined) {
    entry.fields.set('Password', kdbxweb.ProtectedValue.fromString(entryData.passwordValue));
  }
  if (entryData.url !== undefined) entry.fields.set('URL', entryData.url);
  if (entryData.notes !== undefined) entry.fields.set('Notes', entryData.notes);
  
  if (entryData.tags !== undefined) {
    entry.tags = entryData.tags;
  }

  if (entryData.expiryTime !== undefined) {
    if (entryData.expiryTime === null) {
      entry.times.expires = false;
    } else {
      entry.times.expires = true;
      entry.times.expiryTime = entryData.expiryTime;
    }
  }

  entry.times.update();
}

// Helper to check if a group is inside the Recycle Bin hierarchy
function isInsideRecycleBin(group: kdbxweb.KdbxGroup | undefined, recycleBinUuid: unknown): boolean {
  if (!group || !recycleBinUuid) return false;
  const binUuidStr = typeof (recycleBinUuid as { toString: () => string }).toString === 'function'
    ? (recycleBinUuid as { toString: () => string }).toString()
    : String(recycleBinUuid);

  let current: kdbxweb.KdbxGroup | undefined = group;
  while (current) {
    if (current.uuid) {
      const currentUuidStr = typeof current.uuid.toString === 'function'
        ? current.uuid.toString()
        : String(current.uuid);
      if (currentUuidStr === binUuidStr) {
        return true;
      }
    }
    current = current.parentGroup;
  }
  return false;
}

/**
 * Deletes an entry.
 */
export async function deleteEntryFromDb(
  dbInstance: kdbxweb.Kdbx,
  entryUuid: string
): Promise<void> {
  const rootGroup = dbInstance.getDefaultGroup();
  const entry = findEntryInKdbx(rootGroup, entryUuid) as kdbxweb.KdbxEntry;
  if (!entry) throw new Error('Entry not found');

  const recycleBinUuid = dbInstance.meta.recycleBinUuid;
  const isInRecycleBin = isInsideRecycleBin(entry.parentGroup, recycleBinUuid);

  if (isInRecycleBin && entry.parentGroup) {
    const idx = entry.parentGroup.entries.indexOf(entry);
    if (idx >= 0) {
      entry.parentGroup.entries.splice(idx, 1);
    }
  } else {
    dbInstance.remove(entry);
  }
}

/**
 * Creates a new folder/group.
 */
export async function createGroupInDb(
  dbInstance: kdbxweb.Kdbx,
  parentGroupUuid: string,
  groupName: string
): Promise<void> {
  const rootGroup = dbInstance.getDefaultGroup();
  const parentGroup = findGroupInKdbx(rootGroup, parentGroupUuid) as kdbxweb.KdbxGroup;
  if (!parentGroup) throw new Error('Parent group not found');

  dbInstance.createGroup(parentGroup, groupName);
}

/**
 * Deletes a folder/group.
 */
export async function deleteGroupFromDb(
  dbInstance: kdbxweb.Kdbx,
  groupUuid: string
): Promise<void> {
  const rootGroup = dbInstance.getDefaultGroup();
  const group = findGroupInKdbx(rootGroup, groupUuid) as kdbxweb.KdbxGroup;
  if (!group) throw new Error('Group not found');
  if (group === rootGroup) throw new Error('Cannot delete root group');

  const recycleBinUuid = dbInstance.meta.recycleBinUuid;
  const isInRecycleBin = isInsideRecycleBin(group.parentGroup, recycleBinUuid);

  if (isInRecycleBin && group.parentGroup) {
    const idx = group.parentGroup.groups.indexOf(group);
    if (idx >= 0) {
      group.parentGroup.groups.splice(idx, 1);
    }
  } else {
    dbInstance.remove(group);
  }
}

/**
 * Permanently empties the KeePass Recycle Bin group (removes all entries and subgroups).
 */
export async function emptyRecycleBinInDb(dbInstance: kdbxweb.Kdbx): Promise<void> {
  const rbUuid = dbInstance.meta.recycleBinUuid;
  if (!rbUuid) throw new Error('No Recycle Bin configured in this database.');
  const binUuidStr = typeof (rbUuid as { toString?: () => string }).toString === 'function'
    ? (rbUuid as { toString: () => string }).toString()
    : String(rbUuid);

  const rootGroup = dbInstance.getDefaultGroup();
  const recycleBin = findGroupInKdbx(rootGroup, binUuidStr) as kdbxweb.KdbxGroup;
  if (!recycleBin) throw new Error('Recycle Bin group not found.');

  // Permanently remove all entries
  recycleBin.entries.splice(0, recycleBin.entries.length);
  // Permanently remove all sub-groups
  recycleBin.groups.splice(0, recycleBin.groups.length);
}

/**
 * Renames a folder/group.
 */
export async function renameGroupInDb(
  dbInstance: kdbxweb.Kdbx,
  groupUuid: string,
  newName: string
): Promise<void> {
  const rootGroup = dbInstance.getDefaultGroup();
  const group = findGroupInKdbx(rootGroup, groupUuid) as kdbxweb.KdbxGroup;
  if (!group) throw new Error('Group not found');
  group.name = newName;
}

/**
 * Changes a folder/group icon.
 */
export async function setGroupIconInDb(
  dbInstance: kdbxweb.Kdbx,
  groupUuid: string,
  iconNumber: number
): Promise<void> {
  const rootGroup = dbInstance.getDefaultGroup();
  const group = findGroupInKdbx(rootGroup, groupUuid) as kdbxweb.KdbxGroup;
  if (!group) throw new Error('Group not found');
  group.icon = iconNumber;
}

/**
 * Exports selected folders/groups and their entries to a new KDBX database.
 */
export async function exportSelectedGroupsToKdbx(
  originalDb: kdbxweb.Kdbx,
  selectedGroupUuids: string[],
  passwordForNewDb: string
): Promise<ArrayBuffer> {
  const credentials = new kdbxweb.Credentials(
    kdbxweb.ProtectedValue.fromString(passwordForNewDb)
  );
  
  const originalRoot = originalDb.getDefaultGroup();
  const newDb = kdbxweb.Kdbx.create(credentials, originalRoot.name || 'Exported DB');
  const newRoot = newDb.getDefaultGroup();

  const hasSelectedDescendant = (group: kdbxweb.KdbxGroup, selectedUuids: string[]): boolean => {
    const uuid = getUuidString(group.uuid);
    if (selectedUuids.includes(uuid)) return true;
    if (group.groups && Array.isArray(group.groups)) {
      for (const sub of group.groups) {
        if (hasSelectedDescendant(sub as kdbxweb.KdbxGroup, selectedUuids)) return true;
      }
    }
    return false;
  };

  // Helper to copy selected groups and entries recursively
  const copyGroup = (srcGroup: kdbxweb.KdbxGroup, destGroup: kdbxweb.KdbxGroup) => {
    const srcUuid = getUuidString(srcGroup.uuid);
    const isSelected = selectedGroupUuids.includes(srcUuid);

    // If this group is selected, copy all its entries
    if (isSelected && srcGroup.entries && Array.isArray(srcGroup.entries)) {
      for (const srcEntry of srcGroup.entries) {
        const destEntry = newDb.createEntry(destGroup);
        // Copy fields
        for (const [key, val] of srcEntry.fields.entries()) {
          destEntry.fields.set(key, val);
        }
        if (srcEntry.tags) destEntry.tags = [...srcEntry.tags];
        if (srcEntry.times) {
          destEntry.times.expires = srcEntry.times.expires;
          destEntry.times.expiryTime = srcEntry.times.expiryTime;
        }
      }
    }

    // Recurse subgroups if they or their children are selected
    if (srcGroup.groups && Array.isArray(srcGroup.groups)) {
      for (const srcSubGroup of srcGroup.groups) {
        const srcSubUuid = getUuidString(srcSubGroup.uuid);
        const shouldCopySubgroup = selectedGroupUuids.includes(srcSubUuid) || hasSelectedDescendant(srcSubGroup as kdbxweb.KdbxGroup, selectedGroupUuids);
        
        if (shouldCopySubgroup) {
          const destSubGroup = newDb.createGroup(destGroup, srcSubGroup.name || 'Folder');
          destSubGroup.icon = srcSubGroup.icon;
          copyGroup(srcSubGroup as kdbxweb.KdbxGroup, destSubGroup);
        }
      }
    }
  };

  copyGroup(originalRoot as kdbxweb.KdbxGroup, newRoot);
  return await newDb.save();
}

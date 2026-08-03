import * as kdbxweb from 'kdbxweb';

export interface KeePassEntry {
  uuid: string;
  title: string;
  username: string;
  passwordValue: string;
  url: string;
  notes: string;
  groupName: string;
  lastModified?: Date;
}

interface KdbxEntryLike {
  uuid: unknown;
  fields: Map<string, unknown>;
  times?: {
    lastModificationTime?: Date | string | number | null;
  };
}

interface KdbxGroupLike {
  name?: string | null;
  entries?: KdbxEntryLike[];
  groups?: KdbxGroupLike[];
}

/**
 * Initializes the Argon2 implementation for kdbxweb client-side.
 * This should be called once inside a React useEffect on client mount.
 */
export async function initArgon2ClientSide(): Promise<void> {
  if (typeof window === 'undefined') return;
  
  // Dynamically import the bundled webassembly version of argon2-browser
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
    
    return result.hash.buffer as ArrayBuffer;
  });
}

// Convert ArrayBuffer or Uint8Array UUID to standard hex string
function getUuidString(uuid: unknown): string {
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

// Recursively traverse groups to collect entries
function traverseGroup(group: KdbxGroupLike): KeePassEntry[] {
  const entries: KeePassEntry[] = [];
  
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
      
      // Extract last modified time if available
      let lastModified: Date | undefined;
      if (entry.times && entry.times.lastModificationTime) {
        const modTime = entry.times.lastModificationTime;
        lastModified = modTime instanceof Date ? modTime : new Date(modTime);
      }
      
      entries.push({
        uuid,
        title: title || '(Untitled Entry)',
        username: username || '',
        passwordValue,
        url: url || '',
        notes: notes || '',
        groupName: group.name || 'Root',
        lastModified,
      });
    }
  }
  
  if (group.groups && Array.isArray(group.groups)) {
    for (const subGroup of group.groups) {
      entries.push(...traverseGroup(subGroup));
    }
  }
  
  return entries;
}

/**
 * Decrypts a KeePass database (.kdbx) using the provided master password.
 * Done entirely client-side.
 */
export async function decryptKdbx(
  fileBuffer: ArrayBuffer,
  password: string
): Promise<{ entries: KeePassEntry[]; dbName: string; dbInstance: kdbxweb.Kdbx }> {
  // Load credentials
  const credentials = new kdbxweb.Credentials(
    kdbxweb.ProtectedValue.fromString(password)
  );
  
  // Load database
  const db = await kdbxweb.Kdbx.load(fileBuffer, credentials);
  
  // Extract entry details
  const rootGroup = db.getDefaultGroup();
  const entries = traverseGroup(rootGroup as unknown as KdbxGroupLike);
  
  // Get database name or default
  const dbName = rootGroup.name || 'KeePass Database';
  
  return {
    entries,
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
): Promise<{ entries: KeePassEntry[]; dbName: string; fileBuffer: ArrayBuffer; dbInstance: kdbxweb.Kdbx }> {
  const credentials = new kdbxweb.Credentials(
    kdbxweb.ProtectedValue.fromString(password)
  );
  
  // Create database
  const db = kdbxweb.Kdbx.create(credentials, dbName);
  
  // Save it immediately to get the initial ArrayBuffer
  const fileBuffer = await db.save();
  
  return {
    entries: [],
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

'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  KeePassEntry,
  KeePassGroup,
  decryptKdbx,
  createNewKdbx,
  saveKdbx,
  initArgon2ClientSide,
  collectAllDbData,
  addEntryToDb,
  editEntryInDb,
  deleteEntryFromDb,
  createGroupInDb,
  deleteGroupFromDb,
  renameGroupInDb,
  setGroupIconInDb,
  emptyRecycleBinInDb
} from '@/lib/keepass-crypto';
import * as kdbxweb from 'kdbxweb';
import { App } from 'antd';

export interface ManagedDatabase {
  id: string; // unique generated ID
  name: string; // display name
  fileName: string; // filename
  file: File | null; // null if newly created in memory
  fileBuffer: ArrayBuffer;
  isLocked: boolean;
  entries: KeePassEntry[];
  groups: KeePassGroup[]; // KeePass folders
  decryptError: string | null;
  dbInstance?: kdbxweb.Kdbx; // Kdbx instance
  fileHandle?: FileSystemFileHandle | null; // Handle for direct saving
  hasUnsavedChanges?: boolean; // Flag to prompt export
}

interface KeePassContextType {
  databases: ManagedDatabase[];
  activeDatabaseId: string | null;
  selectedEntry: KeePassEntry | null;
  isDecrypting: boolean;
  
  // Computed values for active database to maintain compatibility
  file: File | null;
  dbName: string;
  entries: KeePassEntry[];
  groups: KeePassGroup[];
  isLocked: boolean;
  decryptError: string | null;
  
  // Methods
  addUploadedFiles: (files: File[]) => Promise<void>;
  addDatabaseWithHandle: (handle: FileSystemFileHandle) => Promise<void>;
  createNewDatabase: (name: string, password: string) => Promise<void>;
  decryptDatabase: (id: string, password: string) => Promise<boolean>;
  lockDatabase: (id: string) => void;
  lockAllDatabases: () => void;
  removeDatabase: (id: string) => void;
  selectDatabase: (id: string | null) => void;
  selectEntry: (entry: KeePassEntry | null) => void;
  downloadDatabase: (id: string) => Promise<void>;
  saveNewDatabase: (name: string, password: string) => Promise<boolean>;
  
  // Phase 2 modification methods
  addEntry: (
    dbId: string,
    groupUuid: string,
    entryData: { title: string; username: string; passwordValue: string; url: string; notes: string; tags: string[]; expiryTime?: Date }
  ) => Promise<void>;
  editEntry: (
    dbId: string,
    entryUuid: string,
    entryData: { title?: string; username?: string; passwordValue?: string; url?: string; notes?: string; tags?: string[]; expiryTime?: Date | null }
  ) => Promise<void>;
  deleteEntry: (dbId: string, entryUuid: string) => Promise<void>;
  createGroup: (dbId: string, parentGroupUuid: string, groupName: string) => Promise<void>;
  deleteGroup: (dbId: string, groupUuid: string) => Promise<void>;
  emptyRecycleBin: (dbId: string) => Promise<void>;
  
  // Right-click and Custom Icon options
  renameGroup: (dbId: string, groupUuid: string, newName: string) => Promise<void>;
  editGroupIcon: (dbId: string, groupUuid: string, iconNumber: number) => Promise<void>;
  exportDatabaseSubset: (
    dbId: string,
    selectedGroupUuids: string[],
    format: 'json' | 'csv',
    customFileName: string
  ) => Promise<void>;
  verifyPermission: (fileHandle: FileSystemFileHandle) => Promise<boolean>;
  linkDatabaseHandle: (dbId: string, handle: FileSystemFileHandle) => void;
  
  // Theme Mode
  themeMode: 'dark' | 'light';
  toggleTheme: () => void;
}

const KeePassContext = createContext<KeePassContextType | undefined>(undefined);

// Helper to check/request write permissions for file handles
const verifyPermission = async (fileHandle: FileSystemFileHandle): Promise<boolean> => {
  try {
    const handle = fileHandle as unknown as {
      queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
      requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
    };
    if (typeof handle.queryPermission === 'function' && typeof handle.requestPermission === 'function') {
      if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') {
        return true;
      }
      if ((await handle.requestPermission({ mode: 'readwrite' })) === 'granted') {
        return true;
      }
    }
  } catch (err) {
    console.error('Permission request failed', err);
  }
  return false;
};

// Helper to download files to local disk
const saveBufferLocally = async (buffer: ArrayBuffer, fileName: string) => {
  const blob = new Blob([buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

export const KeePassProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [databases, setDatabases] = useState<ManagedDatabase[]>([]);
  const [activeDatabaseId, setActiveDatabaseId] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<KeePassEntry | null>(null);
  const [isDecrypting, setIsDecrypting] = useState<boolean>(false);
  
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('themeMode') as 'dark' | 'light' | null;
      if (savedTheme === 'light') {
        document.body.classList.add('lightTheme');
        return 'light';
      }
    }
    return 'dark';
  });
  
  const { message } = App.useApp();

  const toggleTheme = () => {
    setThemeMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem('themeMode', next);
      
      // Update body class for CSS overrides
      if (next === 'light') {
        document.body.classList.add('lightTheme');
      } else {
        document.body.classList.remove('lightTheme');
      }
      return next;
    });
  };

  // Wipes all data from React state memory for security
  const lockAllDatabases = useCallback(() => {
    setDatabases((prev) => prev.map(db => ({
      ...db,
      isLocked: true,
      entries: [],
      groups: [],
      decryptError: null,
      dbInstance: undefined,
    })));
    setSelectedEntry(null);
    setIsDecrypting(false);
  }, []);

  // Initialize Argon2 client-side
  useEffect(() => {
    initArgon2ClientSide().catch((err) => {
      console.error('Failed to initialize Argon2 WASM', err);
    });
  }, []);

  // Auto-lock on tab close or page reload
  useEffect(() => {
    const handleBeforeUnload = () => {
      lockAllDatabases();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [lockAllDatabases]);

  // Load cached databases from IndexedDB on startup (Offline Support)
  useEffect(() => {
    const loadCached = async () => {
      try {
        const { getCachedDbs } = await import('@/lib/db-cache');
        const cached = await getCachedDbs();
        if (cached.length > 0) {
          setDatabases(cached.map(db => ({
            id: db.id,
            name: db.name,
            fileName: db.fileName,
            file: null, // cached offline
            fileBuffer: db.fileBuffer,
            isLocked: true,
            entries: [],
            groups: [],
            decryptError: null,
            fileHandle: db.fileHandle,
          })));
        }
      } catch (err) {
        console.error('Failed to load cached databases', err);
      }
    };
    loadCached();
  }, []);

  const addUploadedFiles = async (files: File[]) => {
    const newDbs: ManagedDatabase[] = [];
    const { cacheDb } = await import('@/lib/db-cache');
    
    for (const file of files) {
      if (databases.some((d) => d.fileName === file.name)) {
        message.warning(`Database "${file.name}" is already imported.`);
        continue;
      }

      try {
        const buffer = await file.arrayBuffer();
        const newDb = {
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          name: file.name.replace('.kdbx', ''),
          fileName: file.name,
          file,
          fileBuffer: buffer,
          isLocked: true,
          entries: [],
          groups: [],
          decryptError: null,
        };

        newDbs.push(newDb);
        // Cache DB buffer in IndexedDB
        await cacheDb({
          id: newDb.id,
          name: newDb.name,
          fileName: newDb.fileName,
          fileBuffer: buffer,
        });
      } catch (err) {
        console.error(err);
        message.error(`Failed to read "${file.name}"`);
      }
    }

    if (newDbs.length > 0) {
      setDatabases((prev) => [...prev, ...newDbs]);
      setActiveDatabaseId(newDbs[0].id);
    }
  };

  const addDatabaseWithHandle = async (handle: FileSystemFileHandle) => {
    const file = await handle.getFile();
    
    if (databases.some((d) => d.fileName === file.name)) {
      message.warning(`Database "${file.name}" is already imported.`);
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const newDb = {
        id: `${file.name}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: file.name.replace('.kdbx', ''),
        fileName: file.name,
        file,
        fileBuffer: buffer,
        isLocked: true,
        entries: [],
        groups: [],
        decryptError: null,
        fileHandle: handle,
      };

      setDatabases((prev) => [...prev, newDb]);
      setActiveDatabaseId(newDb.id);

      const { cacheDb } = await import('@/lib/db-cache');
      await cacheDb({
        id: newDb.id,
        name: newDb.name,
        fileName: newDb.fileName,
        fileBuffer: buffer,
        fileHandle: handle,
      });
    } catch (err) {
      console.error(err);
      message.error(`Failed to read "${file.name}"`);
    }
  };

  const createNewDatabase = async (name: string, password: string) => {
    setIsDecrypting(true);
    try {
      const result = await createNewKdbx(name, password);
      const cleanFileName = `${name.toLowerCase().replace(/\s+/g, '_')}.kdbx`;
      const { cacheDb } = await import('@/lib/db-cache');
      
      const newDb: ManagedDatabase = {
        id: `${cleanFileName}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: name,
        fileName: cleanFileName,
        file: null,
        fileBuffer: result.fileBuffer,
        isLocked: false,
        entries: result.entries,
        groups: result.groups,
        decryptError: null,
        dbInstance: result.dbInstance,
      };

      // Cache locally
      await cacheDb({
        id: newDb.id,
        name: newDb.name,
        fileName: newDb.fileName,
        fileBuffer: result.fileBuffer,
        fileHandle: null,
      });

      setDatabases((prev) => [...prev, newDb]);
      setActiveDatabaseId(newDb.id);
      message.success(`Created new database: "${name}"`);
    } catch (err) {
      console.error(err);
      message.error('Failed to create database.');
    } finally {
      setIsDecrypting(false);
    }
  };

  const saveNewDatabase = async (name: string, password: string): Promise<boolean> => {
    setIsDecrypting(true);
    try {
      const cleanFileName = `${name.toLowerCase().replace(/\s+/g, '_')}.kdbx`;
      let fileHandle: FileSystemFileHandle | null = null;
      const shouldUsePicker = typeof window !== 'undefined' && !navigator.webdriver && 'showSaveFilePicker' in window;
      const { cacheDb } = await import('@/lib/db-cache');

      if (shouldUsePicker) {
        try {
          const saveFilePicker = (window as unknown as { showSaveFilePicker: (options?: unknown) => Promise<unknown> }).showSaveFilePicker;
          fileHandle = (await saveFilePicker({
            suggestedName: cleanFileName,
            types: [
              {
                description: 'KeePass database',
                accept: {
                  'application/octet-stream': ['.kdbx'],
                },
              },
            ],
          })) as FileSystemFileHandle;
        } catch (err) {
          const pickerError = err as { name?: string };
          if (pickerError?.name !== 'AbortError') {
            throw err;
          }
        }
      }

      const result = await createNewKdbx(name, password);

      if (fileHandle) {
        const writable = await fileHandle.createWritable();
        await writable.write(new Uint8Array(result.fileBuffer));
        await writable.close();
      } else {
        await saveBufferLocally(result.fileBuffer, cleanFileName);
      }

      const newDb: ManagedDatabase = {
        id: `${cleanFileName}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name,
        fileName: cleanFileName,
        file: null,
        fileBuffer: result.fileBuffer,
        isLocked: false,
        entries: result.entries,
        groups: result.groups,
        decryptError: null,
        dbInstance: result.dbInstance,
        fileHandle, // Save handle if created
      };

      // Cache locally
      await cacheDb({
        id: newDb.id,
        name: newDb.name,
        fileName: newDb.fileName,
        fileBuffer: result.fileBuffer,
        fileHandle,
      });

      setDatabases((prev) => [...prev, newDb]);
      setActiveDatabaseId(newDb.id);
      message.success(`Saved new database locally: "${name}"`);
      return true;
    } catch (err) {
      console.error(err);
      message.error('Failed to save new database locally.');
      return false;
    } finally {
      setIsDecrypting(false);
    }
  };

  const decryptDatabase = async (id: string, password: string): Promise<boolean> => {
    setIsDecrypting(true);
    const dbIndex = databases.findIndex((d) => d.id === id);
    
    if (dbIndex === -1) {
      setIsDecrypting(false);
      return false;
    }

    const targetDb = databases[dbIndex];

    try {
      const result = await decryptKdbx(targetDb.fileBuffer, password);

      setDatabases((prev) => {
        const copy = [...prev];
        copy[dbIndex] = {
          ...targetDb,
          isLocked: false,
          entries: result.entries,
          groups: result.groups,
          decryptError: null,
          dbInstance: result.dbInstance,
        };
        return copy;
      });

      setIsDecrypting(false);
      return true;
    } catch (err) {
      console.error(err);
      const msg = err instanceof Error ? err.message : String(err);
      
      setDatabases((prev) => {
        const copy = [...prev];
        copy[dbIndex] = {
          ...targetDb,
          decryptError: msg || 'Invalid master password',
        };
        return copy;
      });
      setIsDecrypting(false);
      return false;
    }
  };

  const lockDatabase = useCallback((id: string) => {
    setDatabases((prev) =>
      prev.map((d) => {
        if (d.id === id) {
          return {
            ...d,
            isLocked: true,
            entries: [],
            groups: [],
            decryptError: null,
            dbInstance: undefined,
          };
        }
        return d;
      })
    );

    setSelectedEntry((prev) => {
      if (!prev) return null;
      const targetDb = databases.find((d) => d.id === id);
      if (targetDb && targetDb.entries.some((e) => e.uuid === prev.uuid)) {
        return null;
      }
      return prev;
    });
  }, [databases]);

  const removeDatabase = async (id: string) => {
    const { deleteCachedDb } = await import('@/lib/db-cache');
    setDatabases((prev) => prev.filter((d) => d.id !== id));
    
    if (activeDatabaseId === id) {
      const remaining = databases.filter((d) => d.id !== id);
      setActiveDatabaseId(remaining.length > 0 ? remaining[0].id : null);
    }

    // Delete from IndexedDB cache
    await deleteCachedDb(id);
    setSelectedEntry(null);
  };

  const selectDatabase = (id: string | null) => {
    setActiveDatabaseId(id);
    setSelectedEntry(null);
  };

  const selectEntry = (entry: KeePassEntry | null) => {
    setSelectedEntry(entry);
  };

  const downloadDatabase = async (id: string) => {
    const dbIndex = databases.findIndex((d) => d.id === id);
    if (dbIndex === -1) {
      message.error('Database not found.');
      return;
    }
    const targetDb = databases[dbIndex];
    if (!targetDb.dbInstance) {
      message.error('Database is locked or not found.');
      return;
    }

    try {
      const buffer = await saveKdbx(targetDb.dbInstance);
      await saveBufferLocally(buffer, targetDb.fileName);
      
      setDatabases((prev) => {
        const copy = [...prev];
        copy[dbIndex] = {
          ...targetDb,
          fileBuffer: buffer,
          hasUnsavedChanges: false, // Reset flag on successful manual export
        };
        return copy;
      });

      message.success(`Saved and downloaded "${targetDb.fileName}" successfully!`);
    } catch (err) {
      console.error(err);
      message.error('Failed to export KDBX file.');
    }
  };

  // Helper to run modification on the dbInstance, re-encrypt, and update React state
  const updateDbInstance = async (
    dbId: string,
    modifier: (dbInstance: kdbxweb.Kdbx) => Promise<void> | void
  ) => {
    const dbIndex = databases.findIndex((d) => d.id === dbId);
    if (dbIndex === -1) throw new Error('Database not found');
    const targetDb = databases[dbIndex];
    if (!targetDb.dbInstance) throw new Error('Database is locked');

    // Run modification
    await modifier(targetDb.dbInstance);

    // Save and re-encrypt
    const newBuffer = await saveKdbx(targetDb.dbInstance);
    const { entries: newEntries, groups: newGroups } = collectAllDbData(targetDb.dbInstance);

    let fileSavedDirectly = false;
    if (targetDb.fileHandle) {
      try {
        const hasWritePermission = await verifyPermission(targetDb.fileHandle);
        if (hasWritePermission) {
          const writable = await targetDb.fileHandle.createWritable();
          await writable.write(new Uint8Array(newBuffer));
          await writable.close();
          fileSavedDirectly = true;
          message.success('Changes saved directly to disk!');
        } else {
          message.warning('File write permission denied. Changes kept in memory.');
        }
      } catch (err) {
        console.error('Failed to auto-save to file handle', err);
      }
    }

    setDatabases((prev) => {
      const copy = [...prev];
      copy[dbIndex] = {
        ...targetDb,
        fileBuffer: newBuffer,
        entries: newEntries,
        groups: newGroups,
        hasUnsavedChanges: !fileSavedDirectly,
      };
      return copy;
    });

    // Update IndexedDB Cache
    const { cacheDb } = await import('@/lib/db-cache');
    await cacheDb({
      id: targetDb.id,
      name: targetDb.name,
      fileName: targetDb.fileName,
      fileBuffer: newBuffer,
      fileHandle: targetDb.fileHandle,
    });

    return { newEntries, newGroups };
  };

  // Phase 2 implementation methods
  const addEntry = async (
    dbId: string,
    groupUuid: string,
    entryData: { title: string; username: string; passwordValue: string; url: string; notes: string; tags: string[]; expiryTime?: Date }
  ) => {
    try {
      await updateDbInstance(dbId, async (db) => {
        await addEntryToDb(db, groupUuid, entryData);
      });
      message.success('Entry added successfully!');
    } catch (err) {
      console.error(err);
      message.error('Failed to add entry.');
    }
  };

  const editEntry = async (
    dbId: string,
    entryUuid: string,
    entryData: { title?: string; username?: string; passwordValue?: string; url?: string; notes?: string; tags?: string[]; expiryTime?: Date | null }
  ) => {
    try {
      const { newEntries } = await updateDbInstance(dbId, async (db) => {
        await editEntryInDb(db, entryUuid, entryData);
      });

      setSelectedEntry((prev) => {
        if (prev && prev.uuid === entryUuid) {
          const updated = newEntries.find((e) => e.uuid === entryUuid);
          return updated || null;
        }
        return prev;
      });
      message.success('Entry updated successfully!');
    } catch (err) {
      console.error(err);
      message.error('Failed to update entry.');
    }
  };

  const deleteEntry = async (dbId: string, entryUuid: string) => {
    try {
      await updateDbInstance(dbId, async (db) => {
        await deleteEntryFromDb(db, entryUuid);
      });

      setSelectedEntry((prev) => (prev?.uuid === entryUuid ? null : prev));
      message.success('Entry deleted successfully!');
    } catch (err) {
      console.error(err);
      message.error('Failed to delete entry.');
    }
  };

  const createGroup = async (dbId: string, parentGroupUuid: string, groupName: string) => {
    try {
      await updateDbInstance(dbId, async (db) => {
        await createGroupInDb(db, parentGroupUuid, groupName);
      });
      message.success('Folder created successfully!');
    } catch (err) {
      console.error(err);
      message.error('Failed to create folder.');
    }
  };

  const deleteGroup = async (dbId: string, groupUuid: string) => {
    try {
      await updateDbInstance(dbId, async (db) => {
        await deleteGroupFromDb(db, groupUuid);
      });
      message.success('Folder deleted successfully!');
    } catch (err) {
      console.error(err);
      message.error('Failed to delete folder.');
    }
  };

  const emptyRecycleBin = async (dbId: string) => {
    try {
      await updateDbInstance(dbId, async (db) => {
        await emptyRecycleBinInDb(db);
      });
      message.success('Recycle Bin emptied!');
    } catch (err) {
      console.error(err);
      message.error('Failed to empty Recycle Bin.');
    }
  };

  // Group modifications (Rename and Icons)
  const renameGroup = async (dbId: string, groupUuid: string, newName: string) => {
    try {
      await updateDbInstance(dbId, async (db) => {
        await renameGroupInDb(db, groupUuid, newName);
      });
      message.success('Folder renamed successfully!');
    } catch (err) {
      console.error(err);
      message.error('Failed to rename folder.');
    }
  };

  const editGroupIcon = async (dbId: string, groupUuid: string, iconNumber: number) => {
    try {
      await updateDbInstance(dbId, async (db) => {
        await setGroupIconInDb(db, groupUuid, iconNumber);
      });
      message.success('Folder icon updated successfully!');
    } catch (err) {
      console.error(err);
      message.error('Failed to update folder icon.');
    }
  };

  const exportDatabaseSubset = async (
    dbId: string,
    selectedGroupUuids: string[],
    format: 'json' | 'csv',
    customFileName: string
  ) => {
    const targetDb = databases.find((d) => d.id === dbId);
    if (!targetDb || !targetDb.dbInstance) {
      message.error('Database is locked or not found.');
      return;
    }

    try {
      // Collect entries from selected groups
      const exportData: { folder: string; title: string; username: string; passwordValue: string; url: string; notes: string }[] = [];
      
      const traverse = (group: KeePassGroup) => {
        if (selectedGroupUuids.includes(group.uuid)) {
          const groupEntries = targetDb.entries.filter(e => e.groupUuid === group.uuid);
          groupEntries.forEach(e => {
            exportData.push({
              folder: group.name,
              title: e.title,
              username: e.username,
              passwordValue: e.passwordValue,
              url: e.url,
              notes: e.notes
            });
          });
        }
      };

      targetDb.groups.forEach(traverse);

      if (exportData.length === 0) {
        message.warning('No passwords found in the selected folders.');
        return;
      }

      let content = '';
      let mimeType = 'application/json';
      let extension = 'json';

      if (format === 'json') {
        content = JSON.stringify(exportData, null, 2);
      } else {
        mimeType = 'text/csv';
        extension = 'csv';
        const headers = ['Folder', 'Title', 'Username', 'Password', 'URL', 'Notes'];
        const escape = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
        const rows = exportData.map(e => [
          escape(e.folder),
          escape(e.title),
          escape(e.username),
          escape(e.passwordValue),
          escape(e.url),
          escape(e.notes)
        ].join(','));
        content = [headers.join(','), ...rows].join('\n');
      }

      const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const cleanFileName = customFileName.replace(/\.(json|csv|kdbx)$/i, '');
      link.href = url;
      link.download = `${cleanFileName}.${extension}`;
      link.click();
      URL.revokeObjectURL(url);
      
      message.success(`Subset exported successfully as "${cleanFileName}.${extension}"`);
    } catch (err) {
      console.error(err);
      message.error('Failed to export selected folders.');
    }
  };

  const linkDatabaseHandle = (dbId: string, handle: FileSystemFileHandle) => {
    setDatabases((prev) => prev.map(d => d.id === dbId ? { ...d, fileHandle: handle } : d));
    // Immediately save cache with handle
    const targetDb = databases.find(d => d.id === dbId);
    if (targetDb) {
      import('@/lib/db-cache').then(({ cacheDb }) => {
        void cacheDb({
          id: targetDb.id,
          name: targetDb.name,
          fileName: targetDb.fileName,
          fileBuffer: targetDb.fileBuffer,
          fileHandle: handle,
        });
      });
    }
    message.success('Database file linked successfully! Auto-saving enabled.');
  };

  const activeDb = databases.find((d) => d.id === activeDatabaseId);

  const file = activeDb?.file || null;
  const dbName = activeDatabaseId === 'all'
    ? 'All Unlocked Databases'
    : activeDb?.name || '';
  
  const entries = activeDatabaseId === 'all'
    ? databases.filter((d) => !d.isLocked).flatMap((d) => d.entries)
    : activeDb?.entries || [];

  const groups = activeDatabaseId === 'all'
    ? databases.filter((d) => !d.isLocked).flatMap((d) => d.groups)
    : activeDb?.groups || [];

  const isLocked = activeDatabaseId === 'all'
    ? databases.every((d) => d.isLocked)
    : activeDb?.isLocked ?? true;

  const decryptError = activeDb?.decryptError || null;

  return (
    <KeePassContext.Provider
      value={{
        databases,
        activeDatabaseId,
        selectedEntry,
        isDecrypting,
        
        file,
        dbName,
        entries,
        groups,
        isLocked,
        decryptError,
        
        addUploadedFiles,
        addDatabaseWithHandle,
        createNewDatabase,
        decryptDatabase,
        lockDatabase,
        lockAllDatabases,
        removeDatabase,
        selectDatabase,
        selectEntry,
        downloadDatabase,
        saveNewDatabase,
        
        addEntry,
        editEntry,
        deleteEntry,
        createGroup,
        deleteGroup,
        emptyRecycleBin,
        renameGroup,
        editGroupIcon,
        exportDatabaseSubset,
        verifyPermission,
        linkDatabaseHandle,
        
        themeMode,
        toggleTheme,
      }}
    >
      {children}
    </KeePassContext.Provider>
  );
};

export const useKeePass = () => {
  const context = useContext(KeePassContext);
  if (!context) {
    throw new Error('useKeePass must be used within a KeePassProvider');
  }
  return context;
};

'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { KeePassEntry, decryptKdbx, createNewKdbx, saveKdbx, initArgon2ClientSide } from '@/lib/keepass-crypto';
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
  decryptError: string | null;
  dbInstance?: kdbxweb.Kdbx; // Kdbx instance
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
  isLocked: boolean;
  decryptError: string | null;
  
  // Methods
  addUploadedFiles: (files: File[]) => Promise<void>;
  createNewDatabase: (name: string, password: string) => Promise<void>;
  decryptDatabase: (id: string, password: string) => Promise<boolean>;
  lockDatabase: (id: string) => void;
  lockAllDatabases: () => void;
  removeDatabase: (id: string) => void;
  selectDatabase: (id: string | null) => void;
  selectEntry: (entry: KeePassEntry | null) => void;
  downloadDatabase: (id: string) => Promise<void>;
  saveNewDatabase: (name: string, password: string) => Promise<boolean>;
}

const KeePassContext = createContext<KeePassContextType | undefined>(undefined);

export const KeePassProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { message } = App.useApp();
  const [databases, setDatabases] = useState<ManagedDatabase[]>([]);
  const [activeDatabaseId, setActiveDatabaseId] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<KeePassEntry | null>(null);
  const [isDecrypting, setIsDecrypting] = useState<boolean>(false);

  const saveBufferLocally = async (buffer: ArrayBuffer, fileName: string) => {
    const fileBytes = new Uint8Array(buffer);

    const blob = new Blob([fileBytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Wipes all data from React state memory for security
  const lockAllDatabases = useCallback(() => {
    setDatabases([]);
    setActiveDatabaseId(null);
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

  const addUploadedFiles = async (files: File[]) => {
    const newDbs: ManagedDatabase[] = [];
    
    for (const file of files) {
      // Avoid duplicate uploads by filename
      if (databases.some((d) => d.fileName === file.name)) {
        message.warning(`Database "${file.name}" is already imported.`);
        continue;
      }

      try {
        const buffer = await file.arrayBuffer();
        newDbs.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          name: file.name.replace('.kdbx', ''),
          fileName: file.name,
          file,
          fileBuffer: buffer,
          isLocked: true,
          entries: [],
          decryptError: null,
        });
      } catch (err) {
        console.error(err);
        message.error(`Failed to read "${file.name}"`);
      }
    }

    if (newDbs.length > 0) {
      setDatabases((prev) => [...prev, ...newDbs]);
      // Focus on the first newly added database
      setActiveDatabaseId(newDbs[0].id);
    }
  };

  const createNewDatabase = async (name: string, password: string) => {
    setIsDecrypting(true);
    try {
      const result = await createNewKdbx(name, password);
      const cleanFileName = `${name.toLowerCase().replace(/\s+/g, '_')}.kdbx`;
      
      const newDb: ManagedDatabase = {
        id: `${cleanFileName}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: name,
        fileName: cleanFileName,
        file: null,
        fileBuffer: result.fileBuffer,
        isLocked: false,
        entries: result.entries,
        decryptError: null,
        dbInstance: result.dbInstance,
      };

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

      if (shouldUsePicker) {
        try {
          const saveFilePicker = window.showSaveFilePicker as (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
          fileHandle = await saveFilePicker({
            suggestedName: cleanFileName,
            types: [
              {
                description: 'KeePass database',
                accept: {
                  'application/octet-stream': ['.kdbx'],
                },
              },
            ],
          });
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
        decryptError: null,
        dbInstance: result.dbInstance,
      };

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
      prev.map((db) => {
        if (db.id === id) {
          return {
            ...db,
            isLocked: true,
            entries: [],
            decryptError: null,
            dbInstance: undefined,
          };
        }
        return db;
      })
    );

    // If active database got locked, clear selected entries belonging to it
    setSelectedEntry((prev) => {
      if (!prev) return null;
      const targetDb = databases.find((d) => d.id === id);
      if (targetDb && targetDb.entries.some((e) => e.uuid === prev.uuid)) {
        return null;
      }
      return prev;
    });
  }, [databases]);

  const removeDatabase = (id: string) => {
    setDatabases((prev) => prev.filter((d) => d.id !== id));
    
    // Adjust active selection
    if (activeDatabaseId === id) {
      const remaining = databases.filter((d) => d.id !== id);
      setActiveDatabaseId(remaining.length > 0 ? remaining[0].id : null);
    }

    // Clear selected entry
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
    const targetDb = databases.find((d) => d.id === id);
    if (!targetDb || !targetDb.dbInstance) {
      message.error('Database is locked or not found.');
      return;
    }

    try {
      const buffer = await saveKdbx(targetDb.dbInstance);
      await saveBufferLocally(buffer, targetDb.fileName);
      message.success(`Saved and downloaded "${targetDb.fileName}" successfully!`);
    } catch (err) {
      console.error(err);
      message.error('Failed to export KDBX file.');
    }
  };

  // Find the active database from the list
  const activeDb = databases.find((d) => d.id === activeDatabaseId);

  // Compute values for active database to maintain simple interfaces
  const file = activeDb?.file || null;
  const dbName = activeDatabaseId === 'all'
    ? 'All Unlocked Databases'
    : activeDb?.name || '';
  
  const entries = activeDatabaseId === 'all'
    ? databases.filter((d) => !d.isLocked).flatMap((d) => d.entries)
    : activeDb?.entries || [];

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
        isLocked,
        decryptError,
        
        addUploadedFiles,
        createNewDatabase,
        decryptDatabase,
        lockDatabase,
        lockAllDatabases,
        removeDatabase,
        selectDatabase,
        selectEntry,
        downloadDatabase,
        saveNewDatabase,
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

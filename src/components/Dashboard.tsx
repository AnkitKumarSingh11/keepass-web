'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useKeePass } from '@/context/KeePassContext';
import { KeePassEntry } from '@/lib/keepass-crypto';
import { Input, Button, Tag, Tooltip, Select, Typography, Tree, Drawer, Modal, Form, Popconfirm, App, Radio, Row, Col, Checkbox, Slider } from 'antd';
import type { FormInstance } from 'antd';
import {
  LockOutlined,
  SearchOutlined,
  CopyOutlined,
  CheckOutlined,
  EyeOutlined,
  EyeInvisibleOutlined,
  ArrowLeftOutlined,
  DatabaseOutlined,
  GlobalOutlined,
  FileTextOutlined,
  DownloadOutlined,
  FolderOutlined,
  MenuOutlined,
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  ClockCircleOutlined,
  TagOutlined,
  FolderAddOutlined,
  KeyOutlined,
  CreditCardOutlined,
  MailOutlined,
  BankOutlined,
  HeartOutlined,
  BookOutlined,
  SunOutlined,
  MoonOutlined,
  HomeOutlined,
} from '@ant-design/icons';
import styles from './Dashboard.module.css';

const { Title, Text } = Typography;

interface TreeDataNode {
  title: string;
  key: string;
  children: TreeDataNode[];
  icon: React.ReactNode;
}

// Map KeePass icon numbers to standard Ant Design icons
export const getFolderIcon = (iconNumber?: number) => {
  const style = { color: 'var(--primary)' };
  switch (iconNumber) {
    case 0: return <KeyOutlined style={style} />;
    case 1: return <GlobalOutlined style={style} />;
    case 6: return <LockOutlined style={style} />;
    case 7: return <CreditCardOutlined style={style} />;
    case 12: return <DatabaseOutlined style={style} />;
    case 19: return <MailOutlined style={style} />;
    case 22: return <BankOutlined style={style} />;
    case 25: return <HeartOutlined style={style} />;
    case 38: return <BookOutlined style={style} />;
    default: return <FolderOutlined style={style} />;
  }
};

export const Dashboard: React.FC = () => {
  const {
    databases,
    activeDatabaseId,
    entries,
    groups,
    selectedEntry,
    selectDatabase,
    selectEntry,
    lockDatabase,
    lockAllDatabases,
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
  } = useKeePass();

  const { message } = App.useApp();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedGroupUuid, setSelectedGroupUuid] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'username' | 'password' | 'url' | 'notes' | null>(null);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isMobileFoldersOpen, setIsMobileFoldersOpen] = useState<boolean>(false);

  // Phase 2 States
  const [isAddEntryOpen, setIsAddEntryOpen] = useState<boolean>(false);
  const [isAddFolderOpen, setIsAddFolderOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);

  // Folder Custom States (Right Click & Rename)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; visible: boolean; nodeKey: string } | null>(null);
  const [isRenameFolderOpen, setIsRenameFolderOpen] = useState<boolean>(false);
  const [isIconPickerOpen, setIsIconPickerOpen] = useState<boolean>(false);

  // Phase 3 States
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [paletteQuery, setPaletteQuery] = useState<string>('');
  const [recentlyUsed, setRecentlyUsed] = useState<KeePassEntry[]>([]);

  // Selective Export Dialog States
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [exportSelectedKeys, setExportSelectedKeys] = useState<string[]>([]);
  const [exportForm] = Form.useForm();

  const [addEntryForm] = Form.useForm();
  const [addFolderForm] = Form.useForm();
  const [renameFolderForm] = Form.useForm();
  const [editEntryForm] = Form.useForm();



  // Close context menu on general window click
  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  // 30-Second Clipboard Auto-Clear (Phase 3 Security)
  const handleCopy = useCallback(async (text: string, field: 'username' | 'password' | 'url' | 'notes') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      message.success(`Copied ${field} to clipboard!`);
      setTimeout(() => {
        setCopiedField(null);
      }, 1500);

      if (field === 'password') {
        setTimeout(async () => {
          try {
            const currentText = await navigator.clipboard.readText();
            if (currentText === text) {
              await navigator.clipboard.writeText('');
              message.info('Secure clipboard auto-cleared.');
            }
          } catch {
            // Write empty fallback directly
            await navigator.clipboard.writeText('');
            message.info('Secure clipboard auto-cleared.');
          }
        }, 30000); // 30 seconds
      }
    } catch (err) {
      console.error('Failed to copy to clipboard', err);
      message.error('Failed to copy text.');
    }
  }, [message]);

  // Inactivity Auto-Lock timer (Phase 3 Security - 5 minutes)
  useEffect(() => {
    if (databases.every(db => db.isLocked)) return;
    
    let timer: NodeJS.Timeout;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        lockAllDatabases();
        message.warning('Locked automatically due to inactivity.');
      }, 300000); // 5 minutes (300,000 ms)
    };

    const events = ['mousedown', 'keydown', 'mousemove', 'scroll', 'touchstart'];
    events.forEach(e => window.addEventListener(e, resetTimer));
    resetTimer();

    return () => {
      clearTimeout(timer);
      events.forEach(e => window.removeEventListener(e, resetTimer));
    };
  }, [databases, lockAllDatabases, message]);

  // Keyboard Shortcuts (Phase 3 UX)
  useEffect(() => {
    const handleShortcuts = (e: KeyboardEvent) => {
      // Focus search: Ctrl + F
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        const searchEl = document.getElementById('dashboard-search-input');
        if (searchEl) searchEl.focus();
      }
      
      // Lock: Ctrl + Shift + L
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        lockAllDatabases();
        message.info('All databases locked.');
      }

      // Open Command Palette: Ctrl + P
      if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
        e.preventDefault();
        setIsCommandPaletteOpen(true);
      }

      // Copy Username: Ctrl + Shift + U
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'u') {
        if (selectedEntry) {
          e.preventDefault();
          void handleCopy(selectedEntry.username, 'username');
        }
      }

      // Copy Password: Ctrl + Shift + C
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        if (selectedEntry) {
          e.preventDefault();
          void handleCopy(selectedEntry.passwordValue, 'password');
        }
      }
    };

    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  }, [selectedEntry, lockAllDatabases, handleCopy, message]);

  // Identify which database the selected entry belongs to (for multi-db search view support)
  const entryDbId = useMemo(() => {
    if (!selectedEntry) return null;
    if (activeDatabaseId !== 'all') return activeDatabaseId;
    const db = databases.find((d) => d.entries.some((e) => e.uuid === selectedEntry.uuid));
    return db ? db.id : null;
  }, [databases, activeDatabaseId, selectedEntry]);

  // Find the root group of the active database
  const rootGroupUuid = useMemo(() => {
    const root = groups.find((g) => g.parentUuid === null);
    return root ? root.uuid : '';
  }, [groups]);

  // Find the Recycle Bin group of the active database
  const recycleBinGroupUuid = useMemo(() => {
    const rb = groups.find((g) => g.isRecycleBin === true);
    return rb ? rb.uuid : null;
  }, [groups]);

  const isRootGroupSelected = selectedGroupUuid === rootGroupUuid || selectedGroupUuid === null;

  const handleSelectEntry = (entry: KeePassEntry) => {
    selectEntry(entry);
    setShowPassword(false);
    setIsEditModalOpen(false);

    // Track recently used (Phase 3)
    setRecentlyUsed((prev) => {
      const filtered = prev.filter((e) => e.uuid !== entry.uuid);
      return [entry, ...filtered].slice(0, 5); // store last 5
    });
  };

  const handleLockClick = () => {
    if (activeDatabaseId === 'all') {
      lockAllDatabases();
      message.info('All databases locked.');
    } else if (activeDatabaseId) {
      lockDatabase(activeDatabaseId);
      const db = databases.find((d) => d.id === activeDatabaseId);
      message.info(`Locked "${db?.name || 'database'}"`);
      const unlocked = databases.filter((d) => !d.isLocked && d.id !== activeDatabaseId);
      if (unlocked.length > 0) {
        selectDatabase(unlocked[0].id);
      } else {
        selectDatabase(null);
      }
    }
  };

  const handleDownloadClick = () => {
    if (!activeDatabaseId || activeDatabaseId === 'all') {
      message.warning('Please select a specific database to export.');
      return;
    }
    // Initialize checked list to all folders
    const allGroupUuids = groups.map(g => g.uuid);
    setExportSelectedKeys(allGroupUuids);
    exportForm.setFieldsValue({
      fileName: `${databases.find(d => d.id === activeDatabaseId)?.name || 'passwords'}_export`,
      format: 'json'
    });
    setIsExportModalOpen(true);
  };

  const handleDatabaseChange = (value: string) => {
    setSelectedGroupUuid(null);
    setSearchQuery('');
    selectEntry(null);
    setIsEditModalOpen(false);

    if (value === 'manage') {
      selectDatabase(null);
    } else {
      selectDatabase(value);
    }
  };

  const formatDate = (date?: Date) => {
    if (!date) return '';
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const hasValue = (val?: string) => !!val && val.trim() !== '';

  // Password Generator States & Logic
  const [generatorTargetForm, setGeneratorTargetForm] = useState<FormInstance | null>(null);
  const [isGeneratorOpen, setIsGeneratorOpen] = useState<boolean>(false);
  const [genLength, setGenLength] = useState<number>(16);
  const [genUpper, setGenUpper] = useState<boolean>(true);
  const [genLower, setGenLower] = useState<boolean>(true);
  const [genNumbers, setGenNumbers] = useState<boolean>(true);
  const [genMinus, setGenMinus] = useState<boolean>(false);
  const [genUnderline, setGenUnderline] = useState<boolean>(false);
  const [genSpace, setGenSpace] = useState<boolean>(false);
  const [genBrackets, setGenBrackets] = useState<boolean>(false);
  const [genSpecialChars, setGenSpecialChars] = useState<boolean>(true);
  const [genHighAnsi, setGenHighAnsi] = useState<boolean>(false);
  const [genCustomSet, setGenCustomSet] = useState<boolean>(false);
  const [genCustomVal, setGenCustomVal] = useState<string>('');
  const [generatedPasswordVal, setGeneratedPasswordVal] = useState<string>('');

  const doGeneratePassword = useCallback((
    length: number = genLength,
    upper: boolean = genUpper,
    lower: boolean = genLower,
    nums: boolean = genNumbers,
    minus: boolean = genMinus,
    underline: boolean = genUnderline,
    space: boolean = genSpace,
    brackets: boolean = genBrackets,
    special: boolean = genSpecialChars,
    ansi: boolean = genHighAnsi,
    custom: boolean = genCustomSet,
    customVal: string = genCustomVal
  ) => {
    let charset = '';
    if (lower) charset += 'abcdefghijklmnopqrstuvwxyz';
    if (upper) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (nums) charset += '0123456789';
    if (minus) charset += '-';
    if (underline) charset += '_';
    if (space) charset += ' ';
    if (brackets) charset += '[]{}()<>';
    if (special) charset += '!@#$%^&*+=/\\|:;.,?';
    if (ansi) charset += '¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ';
    if (custom) charset += customVal;

    if (!charset) {
      setGeneratedPasswordVal('');
      return;
    }

    let retVal = '';
    if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
      const array = new Uint32Array(length);
      window.crypto.getRandomValues(array);
      for (let i = 0; i < length; i++) {
        retVal += charset.charAt(array[i] % charset.length);
      }
    } else {
      for (let i = 0; i < length; i++) {
        retVal += charset.charAt(Math.floor(Math.random() * charset.length));
      }
    }
    setGeneratedPasswordVal(retVal);
  }, [genLength, genUpper, genLower, genNumbers, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal]);

  const handleOpenGenerator = (formInstance: FormInstance) => {
    setGeneratorTargetForm(formInstance);
    setIsGeneratorOpen(true);
    doGeneratePassword(genLength, genUpper, genLower, genNumbers, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal);
  };

  const handleUseGeneratedPassword = () => {
    if (generatorTargetForm) {
      generatorTargetForm.setFieldsValue({ passwordValue: generatedPasswordVal });
      message.success('Password applied successfully!');
    }
    setIsGeneratorOpen(false);
  };

  // Helper to link a local file to memory database (User gesture synchronous)
  const handleLinkFile = async () => {
    if (!activeDatabaseId || activeDatabaseId === 'all') return;
    try {
      const openFilePicker = (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker;
      if (typeof openFilePicker === 'function') {
        const [handle] = await openFilePicker({
          types: [
            {
              description: 'KeePass database',
              accept: { 'application/octet-stream': ['.kdbx'] }
            }
          ]
        });
        if (handle) {
          linkDatabaseHandle(activeDatabaseId, handle);
        }
      } else {
        message.error('File System Access API is not supported in this browser.');
      }
    } catch (err) {
      console.error('Failed to link file', err);
    }
  };

  // Phase 2 Submit actions
  const handleAddEntrySubmit = async (values: Record<string, string>) => {
    if (!activeDatabaseId || activeDatabaseId === 'all') {
      message.error('Please select a specific database first.');
      return;
    }
    const targetGroupUuid = selectedGroupUuid || rootGroupUuid;
    if (!targetGroupUuid) {
      message.error('Database folders not found.');
      return;
    }

    const db = databases.find(d => d.id === activeDatabaseId);
    if (db && db.fileHandle) {
      const granted = await verifyPermission(db.fileHandle);
      if (!granted) return;
    }

    const tags = values.tagsStr ? values.tagsStr.split(',').map((t: string) => t.trim()).filter((t: string) => t.length > 0) : [];
    const expiryTime = values.expiryStr ? new Date(values.expiryStr) : undefined;

    setIsAddEntryOpen(false);
    addEntryForm.resetFields();

    await addEntry(activeDatabaseId, targetGroupUuid, {
      title: values.title || 'Untitled Entry',
      username: values.username || '',
      passwordValue: values.passwordValue || '',
      url: values.url || '',
      notes: values.notes || '',
      tags,
      expiryTime,
    });
  };

  const handleEditEntrySubmit = async (values: Record<string, string>) => {
    if (!entryDbId || !selectedEntry) return;

    const db = databases.find(d => d.id === entryDbId);
    if (db && db.fileHandle) {
      const granted = await verifyPermission(db.fileHandle);
      if (!granted) return;
    }

    const tags = values.tagsStr ? values.tagsStr.split(',').map((t: string) => t.trim()).filter((t: string) => t.length > 0) : [];
    const expiryTime = values.expiryStr ? new Date(values.expiryStr) : null;

    setIsEditModalOpen(false);

    await editEntry(entryDbId, selectedEntry.uuid, {
      title: values.title,
      username: values.username,
      passwordValue: values.passwordValue,
      url: values.url,
      notes: values.notes,
      tags,
      expiryTime,
    });
  };

  const handleDeleteEntry = async () => {
    if (!entryDbId || !selectedEntry) return;

    const db = databases.find(d => d.id === entryDbId);
    if (db && db.fileHandle) {
      const granted = await verifyPermission(db.fileHandle);
      if (!granted) return;
    }

    await deleteEntry(entryDbId, selectedEntry.uuid);
  };

  const handleAddFolderSubmit = async (values: { name: string }) => {
    if (!activeDatabaseId || activeDatabaseId === 'all') {
      message.error('Please select a specific database first.');
      return;
    }

    const db = databases.find(d => d.id === activeDatabaseId);
    if (db && db.fileHandle) {
      const granted = await verifyPermission(db.fileHandle);
      if (!granted) return;
    }

    const parentUuid = selectedGroupUuid || rootGroupUuid;
    setIsAddFolderOpen(false);
    addFolderForm.resetFields();
    await createGroup(activeDatabaseId, parentUuid, values.name);
  };

  const handleRenameFolderSubmit = async (values: { name: string }) => {
    if (!activeDatabaseId || activeDatabaseId === 'all' || !selectedGroupUuid) return;

    const db = databases.find(d => d.id === activeDatabaseId);
    if (db && db.fileHandle) {
      const granted = await verifyPermission(db.fileHandle);
      if (!granted) return;
    }

    setIsRenameFolderOpen(false);
    renameFolderForm.resetFields();
    await renameGroup(activeDatabaseId, selectedGroupUuid, values.name);
  };

  const handleIconChange = async (iconId: number) => {
    if (!activeDatabaseId || activeDatabaseId === 'all' || !selectedGroupUuid) return;

    const db = databases.find(d => d.id === activeDatabaseId);
    if (db && db.fileHandle) {
      const granted = await verifyPermission(db.fileHandle);
      if (!granted) return;
    }

    setIsIconPickerOpen(false);
    await editGroupIcon(activeDatabaseId, selectedGroupUuid, iconId);
  };

  const handleDeleteFolder = async () => {
    if (!activeDatabaseId || activeDatabaseId === 'all' || !selectedGroupUuid) return;
    setContextMenu(null);

    const db = databases.find(d => d.id === activeDatabaseId);
    if (db && db.fileHandle) {
      const granted = await verifyPermission(db.fileHandle);
      if (!granted) return;
    }

    await deleteGroup(activeDatabaseId, selectedGroupUuid);
    setSelectedGroupUuid(null);
  };

  const handleExportSubsetSubmit = async (values: Record<string, string>) => {
    if (!activeDatabaseId || activeDatabaseId === 'all') return;
    if (exportSelectedKeys.length === 0) {
      message.error('Please select at least one folder to export.');
      return;
    }

    setIsExportModalOpen(false);
    await exportDatabaseSubset(
      activeDatabaseId, 
      exportSelectedKeys, 
      values.format as 'json' | 'csv', 
      values.fileName
    );
    exportForm.resetFields();
  };

  // Options for database selector dropdown
  const dbSelectorOptions = useMemo(() => {
    const options = [];
    const unlocked = databases.filter((d) => !d.isLocked);

    if (unlocked.length > 1) {
      options.push({ value: 'all', label: '📚 All Unlocked Databases' });
    }

    databases.forEach((db) => {
      options.push({
        value: db.id,
        label: db.isLocked ? `🔒 ${db.name} (Locked)` : `🔑 ${db.name}`
      });
    });

    options.push({ value: 'manage', label: '⚙️ Manage Databases...' });
    return options;
  }, [databases]);

  // Construct Ant Design tree data from flat groups list
  const treeData = useMemo(() => {
    const map = new Map<string, TreeDataNode>();
    const roots: TreeDataNode[] = [];

    groups.forEach((g) => {
      map.set(g.uuid, {
        title: g.name,
        key: g.uuid,
        children: [],
        icon: getFolderIcon(g.icon),
      });
    });

    groups.forEach((g) => {
      const node = map.get(g.uuid);
      if (node) {
        if (g.parentUuid && map.has(g.parentUuid)) {
          const parentNode = map.get(g.parentUuid);
          if (parentNode) {
            parentNode.children.push(node);
          }
        } else {
          roots.push(node);
        }
      }
    });

    return roots;
  }, [groups]);

  // Get active group name
  const activeGroupName = useMemo(() => {
    if (selectedGroupUuid === null) return 'All Entries';
    const found = groups.find((g) => g.uuid === selectedGroupUuid);
    return found ? found.name : 'Folder';
  }, [groups, selectedGroupUuid]);

  // Filter entries based on selected group AND search query
  const filteredEntries = useMemo(() => {
    let result = entries;

    if (selectedGroupUuid !== null) {
      result = result.filter((entry) => entry.groupUuid === selectedGroupUuid);
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (entry) =>
          entry.title.toLowerCase().includes(query) ||
          entry.username.toLowerCase().includes(query) ||
          entry.url.toLowerCase().includes(query) ||
          entry.notes.toLowerCase().includes(query)
      );
    }

    return result;
  }, [entries, selectedGroupUuid, searchQuery]);

  // Pre-fill Edit form when opening edit modal
  useEffect(() => {
    if (isEditModalOpen && selectedEntry) {
      editEntryForm.setFieldsValue({
        title: selectedEntry.title,
        username: selectedEntry.username,
        passwordValue: selectedEntry.passwordValue,
        url: selectedEntry.url,
        notes: selectedEntry.notes,
        tagsStr: selectedEntry.tags ? selectedEntry.tags.join(', ') : '',
        expiryStr: selectedEntry.expiryTime ? new Date(selectedEntry.expiryTime).toISOString().substring(0, 10) : '',
      });
    }
  }, [isEditModalOpen, selectedEntry, editEntryForm]);

  // Pre-fill Rename folder form when opening rename modal
  useEffect(() => {
    if (isRenameFolderOpen && selectedGroupUuid) {
      const folder = groups.find((g) => g.uuid === selectedGroupUuid);
      renameFolderForm.setFieldsValue({ name: folder?.name || '' });
    }
  }, [isRenameFolderOpen, selectedGroupUuid, groups, renameFolderForm]);

  // Command palette search results
  const paletteResults = useMemo(() => {
    if (!paletteQuery.trim()) return [];
    const query = paletteQuery.toLowerCase();
    return entries.filter(
      (e) =>
        e.title.toLowerCase().includes(query) ||
        e.username.toLowerCase().includes(query) ||
        e.url.toLowerCase().includes(query)
    ).slice(0, 8);
  }, [entries, paletteQuery]);

  const folderIconsList = [
    { id: 4, label: 'Folder', icon: <FolderOutlined /> },
    { id: 0, label: 'Key', icon: <KeyOutlined /> },
    { id: 1, label: 'Web', icon: <GlobalOutlined /> },
    { id: 6, label: 'Lock', icon: <LockOutlined /> },
    { id: 7, label: 'Card', icon: <CreditCardOutlined /> },
    { id: 12, label: 'Work', icon: <DatabaseOutlined /> },
    { id: 19, label: 'Mail', icon: <MailOutlined /> },
    { id: 22, label: 'Finance', icon: <BankOutlined /> },
    { id: 25, label: 'Heart', icon: <HeartOutlined /> },
    { id: 38, label: 'Book', icon: <BookOutlined /> },
  ];

  const renderFoldersNavigation = () => (
    <div className={styles.foldersWrapper}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingRight: '0.5rem' }}>
        <button
          className={`${styles.groupItem} ${selectedGroupUuid === null ? styles.groupItemActive : ''}`}
          onClick={() => {
            setSelectedGroupUuid(null);
            selectEntry(null);
            setIsMobileFoldersOpen(false);
          }}
          style={{ flex: 1 }}
        >
          <DatabaseOutlined className={styles.groupIcon} />
          <span>All Entries</span>
        </button>
        {activeDatabaseId !== 'all' && (
          <Tooltip title="Create Folder">
            <Button
              type="text"
              icon={<FolderAddOutlined />}
              onClick={() => setIsAddFolderOpen(true)}
              className={styles.addFolderBtn}
            />
          </Tooltip>
        )}
      </div>

      {groups.length > 0 ? (
        <Tree
          showIcon
          defaultExpandAll
          treeData={treeData}
          selectedKeys={selectedGroupUuid ? [selectedGroupUuid] : []}
          onSelect={(selectedKeys) => {
            if (selectedKeys.length > 0) {
              setSelectedGroupUuid(selectedKeys[0] as string);
            } else {
              setSelectedGroupUuid(null);
            }
            setIsMobileFoldersOpen(false);
          }}
          onRightClick={({ event, node }) => {
            event.preventDefault();
            if (activeDatabaseId === 'all') return;
            setSelectedGroupUuid(node.key as string);
            setContextMenu({
              x: event.clientX,
              y: event.clientY,
              visible: true,
              nodeKey: node.key as string,
            });
          }}
          className={styles.groupsTree}
        />
      ) : (
        <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
          No groups found.
        </div>
      )}
    </div>
  );

  const activeDb = databases.find((d) => d.id === activeDatabaseId);

  return (
    <div className={styles.container}>

      {/* Global App Header */}
      <header className={styles.appHeader}>
        <div className={styles.appHeaderLogo}>
          <div className={styles.appHeaderLogoIcon}>
            <KeyOutlined />
          </div>
          <span className={styles.appHeaderLogoText}>
            KeePass<span>Web</span>
          </span>
        </div>
      </header>

      {/* Three-column body */}
      <div className={styles.appBody}>

      {/* 1. Sidebar (Database Select + Groups Tree) */}
      <div className={styles.sidebar}>
        <div className={styles.sidebarHeader} style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.5rem' }}>
          {/* DB selector spans full width at top */}
          <div style={{ width: '100%' }}>
            <Select
              value={activeDatabaseId || 'manage'}
              options={dbSelectorOptions}
              onChange={handleDatabaseChange}
              style={{ width: '100%' }}
            />
          </div>
          {/* Action buttons spread across the full dropdown width */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              {/* Database Manager (Home) Button */}
              <Tooltip title="Database Manager (Home)">
                <Button
                  type="text"
                  icon={<HomeOutlined />}
                  onClick={() => selectDatabase(null)}
                  title="Go to Database Manager"
                />
              </Tooltip>

              {/* Manual Theme Toggle Button */}
              <Tooltip title="Toggle Light/Dark Theme">
                <Button
                  type="text"
                  icon={themeMode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
                  onClick={toggleTheme}
                />
              </Tooltip>

              {/* Export Folders Passwords Button */}
              {activeDatabaseId && activeDatabaseId !== 'all' ? (
                <Tooltip title="Export Folder Passwords (CSV/JSON)">
                  <Button
                    type="text"
                    icon={<DownloadOutlined />}
                    onClick={handleDownloadClick}
                  />
                </Tooltip>
              ) : (
                <span style={{ width: 32 }} />
              )}

              <Tooltip title={activeDatabaseId === 'all' ? 'Lock All Databases' : 'Lock Database'}>
                <Button
                  type="text"
                  icon={<LockOutlined />}
                  onClick={handleLockClick}
                  className={styles.lockBtn}
                />
              </Tooltip>
          </div>
        </div>
        <div className={styles.foldersContainer}>
          {renderFoldersNavigation()}
        </div>
      </div>

      {/* 2. Middle Column (Search + Password list) */}
      <div
        className={`${styles.middlePanel} ${
          selectedEntry ? styles.middlePanelHiddenMobile : ''
        }`}
      >
        <div className={styles.middleHeader}>
          <Button
            type="text"
            icon={<MenuOutlined />}
            onClick={() => setIsMobileFoldersOpen(true)}
            className={styles.menuMobileBtn}
          />
          <Input
            id="dashboard-search-input"
            placeholder="Search credentials..."
            prefix={<SearchOutlined style={{ color: 'var(--text-muted)' }} />}
            allowClear
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={styles.searchInput}
            style={{ flex: 1 }}
          />
          <Tooltip title="Command Palette (Ctrl + P)">
            <Button
              onClick={() => setIsCommandPaletteOpen(true)}
              icon={<TagOutlined />}
              style={{ marginLeft: '0.25rem' }}
            />
          </Tooltip>
          {activeDatabaseId !== 'all' && (
            <Tooltip title="Add Entry">
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => setIsAddEntryOpen(true)}
                className={styles.addEntryIconBtn}
                style={{ marginLeft: '0.25rem' }}
              />
            </Tooltip>
          )}
        </div>

        {/* Read-only Memory Link Alert Banner */}
        {activeDb && activeDatabaseId !== 'all' && !activeDb.fileHandle && (
          <div style={{
            background: 'rgba(250, 173, 20, 0.15)',
            borderBottom: '1px solid rgba(250, 173, 20, 0.3)',
            padding: '8px 16px',
            fontSize: '0.85rem',
            color: '#faad14',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <span>⚠️ Running in memory. Edits won&apos;t be saved back to disk.</span>
            <Button type="primary" size="small" onClick={() => void handleLinkFile()} style={{ background: '#faad14', borderColor: '#faad14', color: '#000', fontWeight: 'bold' }}>
              Link Local File
            </Button>
          </div>
        )}

        {/* Phase 3 Recently Used Section */}
        {recentlyUsed.length > 0 && searchQuery.trim() === '' && (
          <div className={styles.recentSection}>
            <div className={styles.recentTitle}>⚡ Recently Used</div>
            <div className={styles.recentList}>
              {recentlyUsed.map((entry) => (
                <Tag
                  key={entry.uuid}
                  onClick={() => handleSelectEntry(entry)}
                  style={{ cursor: 'pointer', background: 'var(--bg-hover)', border: 'none', padding: '4px 8px' }}
                >
                  🔑 {entry.title}
                </Tag>
              ))}
            </div>
          </div>
        )}

        <div className={styles.groupHeader}>
          <span className={styles.groupTitle}>{activeGroupName}</span>
          <span className={styles.groupCount}>({filteredEntries.length})</span>
          {!isRootGroupSelected && activeDatabaseId !== 'all' && (
            <Popconfirm
              title="Delete Folder"
              description="Are you sure you want to delete this folder and all its contents?"
              onConfirm={() => void handleDeleteFolder()}
              okText="Delete"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
              placement="bottomRight"
            >
              <Button
                type="text"
                danger
                icon={<DeleteOutlined />}
                size="small"
                style={{ marginLeft: 'auto' }}
              />
            </Popconfirm>
          )}
        </div>

        <div className={styles.entryList}>
          {filteredEntries.length === 0 ? (
            <div className={styles.emptyList}>No entries found</div>
          ) : (
            filteredEntries.map((entry) => (
              <button
                key={entry.uuid}
                className={`${styles.entryItem} ${
                  selectedEntry?.uuid === entry.uuid ? styles.entryItemActive : ''
                }`}
                onClick={() => handleSelectEntry(entry)}
                onDoubleClick={() => {
                  handleSelectEntry(entry);
                  setIsEditModalOpen(true);
                }}
              >
                <span className={styles.entryTitle}>{entry.title}</span>
                <div className={styles.entryMeta}>
                  <span className={styles.entryUsername}>{entry.username || '(No Username)'}</span>
                  <Tag className={styles.entryGroupName} bordered={false}>
                    {entry.groupName}
                  </Tag>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* 3. Details Pane */}
      <div
        className={`${styles.details} ${
          selectedEntry ? styles.detailsActiveMobile : ''
        }`}
      >
        {!selectedEntry ? (
          <div className={styles.emptyDetails}>
            <DatabaseOutlined className={styles.emptyIcon} style={{ fontSize: '64px' }} />
            <Title level={3} style={{ color: 'var(--text-muted)', margin: 0 }}>No Entry Selected</Title>
            <Text type="secondary">Choose an item from the folders to view decrypted credentials.</Text>
          </div>
        ) : (
          /* Read-only details view */
          <>
            <div className={styles.detailsHeader}>
              <Button
                type="default"
                icon={<ArrowLeftOutlined />}
                onClick={() => selectEntry(null)}
                className={styles.backBtn}
                aria-label="Back to entries"
              />
              <div className={styles.headerTitleWrapper} style={{ flex: 1 }}>
                <Title level={2} className={styles.headerTitle}>{selectedEntry.title}</Title>
                <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.25rem', flexWrap: 'wrap' }}>
                  <Tag color="blue" bordered={false}>{selectedEntry.groupName}</Tag>
                  {entryDbId && (
                    <Tag color="purple" bordered={false}>
                      💾 {databases.find((d) => d.id === entryDbId)?.name || 'DB'}
                    </Tag>
                  )}
                  {selectedEntry.tags && selectedEntry.tags.map((tag) => (
                    <Tag key={tag} bordered={false}>🏷️ {tag}</Tag>
                  ))}
                </div>
              </div>
              
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <Tooltip title="Edit Entry">
                  <Button
                    icon={<EditOutlined />}
                    onClick={() => setIsEditModalOpen(true)}
                  >
                    Edit
                  </Button>
                </Tooltip>

                <Popconfirm
                  title="Delete Entry"
                  description="Are you sure you want to delete this credential?"
                  onConfirm={() => void handleDeleteEntry()}
                  okText="Delete"
                  okButtonProps={{ danger: true }}
                  cancelText="Cancel"
                  placement="bottomRight"
                >
                  <Button
                    danger
                    icon={<DeleteOutlined />}
                  />
                </Popconfirm>
              </div>
            </div>

            <div className={styles.detailsBody}>
              {/* Username Field */}
              <div className={styles.fieldCard}>
                <span className={styles.fieldLabel}>Username</span>
                <div className={styles.fieldRow}>
                  <span className={`${styles.fieldValue} ${styles.fieldValueMono}`}>
                    {hasValue(selectedEntry.username) ? selectedEntry.username : <span style={{ fontStyle: 'italic', opacity: 0.5 }}>(None)</span>}
                  </span>
                  {hasValue(selectedEntry.username) && (
                    <div className={styles.fieldActions}>
                      <Tooltip title={copiedField === 'username' ? 'Copied!' : 'Copy Username'}>
                        <Button
                          icon={copiedField === 'username' ? <CheckOutlined /> : <CopyOutlined />}
                          onClick={() => void handleCopy(selectedEntry.username, 'username')}
                          className={`${styles.actionBtn} ${copiedField === 'username' ? styles.actionBtnSuccess : ''}`}
                        >
                          {copiedField === 'username' ? 'Copied' : 'Copy'}
                        </Button>
                      </Tooltip>
                    </div>
                  )}
                </div>
              </div>

              {/* Password Field */}
              <div className={styles.fieldCard}>
                <span className={styles.fieldLabel}>Password</span>
                <div className={styles.fieldRow}>
                  <span className={`${styles.fieldValue} ${styles.fieldValueMono}`}>
                    {hasValue(selectedEntry.passwordValue) ? (
                      showPassword ? (
                        selectedEntry.passwordValue
                      ) : (
                        '••••••••••••'
                      )
                    ) : (
                      <span style={{ fontStyle: 'italic', opacity: 0.5 }}>(None)</span>
                    )}
                  </span>
                  {hasValue(selectedEntry.passwordValue) && (
                    <div className={styles.fieldActions}>
                      <Button
                        icon={showPassword ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                        onClick={() => setShowPassword(!showPassword)}
                        className={styles.actionBtn}
                      >
                        {showPassword ? 'Hide' : 'Show'}
                      </Button>

                      <Tooltip title={copiedField === 'password' ? 'Copied!' : 'Copy Password'}>
                        <Button
                          icon={copiedField === 'password' ? <CheckOutlined /> : <CopyOutlined />}
                          onClick={() => void handleCopy(selectedEntry.passwordValue, 'password')}
                          className={`${styles.actionBtn} ${copiedField === 'password' ? styles.actionBtnSuccess : ''}`}
                        >
                          {copiedField === 'password' ? 'Copied' : 'Copy'}
                        </Button>
                      </Tooltip>
                    </div>
                  )}
                </div>
              </div>

              {/* URL Field */}
              <div className={styles.fieldCard}>
                <span className={styles.fieldLabel}>URL</span>
                <div className={styles.fieldRow}>
                  <span className={`${styles.fieldValue} ${styles.fieldValueMono}`}>
                    {hasValue(selectedEntry.url) ? (
                      <a
                        href={
                          selectedEntry.url.startsWith('http://') || selectedEntry.url.startsWith('https://')
                            ? selectedEntry.url
                            : `https://${selectedEntry.url}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: 'var(--primary)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                      >
                        <GlobalOutlined />
                        {selectedEntry.url}
                      </a>
                    ) : (
                      <span style={{ fontStyle: 'italic', opacity: 0.5 }}>(None)</span>
                    )}
                  </span>
                  {hasValue(selectedEntry.url) && (
                    <div className={styles.fieldActions}>
                      <Tooltip title={copiedField === 'url' ? 'Copied!' : 'Copy URL'}>
                        <Button
                          icon={copiedField === 'url' ? <CheckOutlined /> : <CopyOutlined />}
                          onClick={() => void handleCopy(selectedEntry.url, 'url')}
                          className={`${styles.actionBtn} ${copiedField === 'url' ? styles.actionBtnSuccess : ''}`}
                        >
                          {copiedField === 'url' ? 'Copied' : 'Copy'}
                        </Button>
                      </Tooltip>
                    </div>
                  )}
                </div>
              </div>

              {/* Expiry Date Field */}
              {selectedEntry.expiryTime && (
                <div className={styles.fieldCard}>
                  <span className={styles.fieldLabel}>Expiry Date</span>
                  <div className={styles.fieldRow}>
                    <span className={styles.fieldValue} style={{ color: new Date() > new Date(selectedEntry.expiryTime) ? 'var(--danger)' : 'var(--text-main)' }}>
                      {formatDate(selectedEntry.expiryTime)}
                      {new Date() > new Date(selectedEntry.expiryTime) && (
                        <Tag color="error" bordered={false} style={{ marginLeft: '0.5rem' }}>
                          Expired
                        </Tag>
                      )}
                    </span>
                  </div>
                </div>
              )}

              {/* Notes Field */}
              {hasValue(selectedEntry.notes) && (
                <div className={styles.notesCard}>
                  <div className={styles.notesHeaderRow}>
                    <span className={styles.fieldLabel} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                      <FileTextOutlined />
                      Notes
                    </span>
                    <Tooltip title={copiedField === 'notes' ? 'Copied!' : 'Copy Notes'}>
                      <Button
                        size="small"
                        icon={copiedField === 'notes' ? <CheckOutlined /> : <CopyOutlined />}
                        onClick={() => void handleCopy(selectedEntry.notes, 'notes')}
                        className={`${styles.actionBtn} ${copiedField === 'notes' ? styles.actionBtnSuccess : ''}`}
                      >
                        {copiedField === 'notes' ? 'Copied' : 'Copy'}
                      </Button>
                    </Tooltip>
                  </div>
                  <div className={styles.notesContent}>{selectedEntry.notes}</div>
                </div>
              )}

              {/* Metadata */}
              {selectedEntry.lastModified && (
                <div className={styles.modifiedTime}>
                  Last modified: {formatDate(selectedEntry.lastModified)}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* 4. Mobile Folders Navigation Drawer */}
      <Drawer
        title="Folders Navigation"
        placement="left"
        onClose={() => setIsMobileFoldersOpen(false)}
        open={isMobileFoldersOpen}
        styles={{ body: { padding: '1rem', background: 'var(--bg-card)' } }}
        width={280}
      >
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <div style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Select
              value={activeDatabaseId || 'manage'}
              options={dbSelectorOptions}
              onChange={(value) => {
                handleDatabaseChange(value);
                setIsMobileFoldersOpen(false);
              }}
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {renderFoldersNavigation()}
          </div>
        </div>
      </Drawer>

      {/* 5. Add Entry Modal Dialog */}
      <Modal
        title="Add KeePass Entry"
        open={isAddEntryOpen}
        onCancel={() => setIsAddEntryOpen(false)}
        footer={null}
        destroyOnHidden
        centered
        width={700}
      >
        <Form
          form={addEntryForm}
          layout="vertical"
          onFinish={(values) => void handleAddEntrySubmit(values)}
          initialValues={{ title: 'New Credential' }}
          style={{ marginTop: '1.25rem' }}
        >
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Please input entry title!' }]}>
                <Input size="large" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="username" label="Username">
                <Input size="large" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item label="Password" required>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <Form.Item name="passwordValue" noStyle rules={[{ required: true, message: 'Please set password!' }]}>
                    <Input.Password size="large" style={{ flex: 1 }} />
                  </Form.Item>
                  <Button onClick={() => handleOpenGenerator(addEntryForm)} size="large">Gen</Button>
                </div>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="url" label="URL">
                <Input size="large" placeholder="https://example.com" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="tagsStr" label="Tags" help="Comma-separated values, e.g. Social, Personal">
                <Input size="large" prefix={<TagOutlined />} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="expiryStr" label="Expiry Date">
                <Input type="date" size="large" prefix={<ClockCircleOutlined />} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={3} />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0, marginTop: '2rem', textAlign: 'right' }}>
            <Button onClick={() => setIsAddEntryOpen(false)} style={{ marginRight: '0.75rem' }}>
              Cancel
            </Button>
            <Button type="primary" htmlType="submit">
              Save Entry
            </Button>
          </Form.Item>
        </Form>
      </Modal>

      {/* 6. Create Folder/Group Modal Dialog */}
      <Modal
        title="Create Database Folder"
        open={isAddFolderOpen}
        onCancel={() => setIsAddFolderOpen(false)}
        footer={null}
        destroyOnHidden
      >
        <Form
          form={addFolderForm}
          layout="vertical"
          onFinish={(values) => void handleAddFolderSubmit(values)}
          initialValues={{ name: 'New Folder' }}
          style={{ marginTop: '1.25rem' }}
        >
          <Form.Item name="name" label="Folder Name" rules={[{ required: true, message: 'Please input folder name!' }]}>
            <Input size="large" />
          </Form.Item>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginBottom: '1.5rem' }}>
            Folder will be created under: <strong>{activeGroupName}</strong>
          </div>
          <Form.Item style={{ marginBottom: 0, marginTop: '2rem', textAlign: 'right' }}>
            <Button onClick={() => setIsAddFolderOpen(false)} style={{ marginRight: '0.75rem' }}>
              Cancel
            </Button>
            <Button type="primary" htmlType="submit">
              Create Folder
            </Button>
          </Form.Item>
        </Form>
      </Modal>

      {/* 7. Rename Folder Modal Dialog */}
      <Modal
        title="Rename Folder"
        open={isRenameFolderOpen}
        onCancel={() => setIsRenameFolderOpen(false)}
        footer={null}
        destroyOnHidden
      >
        <Form
          form={renameFolderForm}
          layout="vertical"
          onFinish={(values) => void handleRenameFolderSubmit(values)}
          style={{ marginTop: '1.25rem' }}
        >
          <Form.Item name="name" label="Folder Name" rules={[{ required: true, message: 'Please input folder name!' }]}>
            <Input size="large" />
          </Form.Item>
          <Form.Item style={{ marginBottom: 0, marginTop: '2rem', textAlign: 'right' }}>
            <Button onClick={() => setIsRenameFolderOpen(false)} style={{ marginRight: '0.75rem' }}>
              Cancel
            </Button>
            <Button type="primary" htmlType="submit">
              Rename Folder
            </Button>
          </Form.Item>
        </Form>
      </Modal>

      {/* 8. Custom Icon Picker Modal */}
      <Modal
        title="Change Folder Icon"
        open={isIconPickerOpen}
        onCancel={() => setIsIconPickerOpen(false)}
        footer={null}
      >
        <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1rem' }}>
          Select an icon for your folder. This links natively with KeePass icon registries.
        </div>
        <div className={styles.iconGrid}>
          {folderIconsList.map((item) => (
            <div
              key={item.id}
              className={styles.iconItem}
              onClick={() => void handleIconChange(item.id)}
            >
              <div className={styles.iconItemVal}>{item.icon}</div>
              <div className={styles.iconItemLabel}>{item.label}</div>
            </div>
          ))}
        </div>
      </Modal>

      {/* 9. Command Palette Modal (Spotlight UX - Phase 3) */}
      <Modal
        title="Command Palette"
        open={isCommandPaletteOpen}
        onCancel={() => {
          setIsCommandPaletteOpen(false);
          setPaletteQuery('');
        }}
        footer={null}
        destroyOnHidden
        className={styles.paletteModal}
      >
        <Input
          id="palette-search-input"
          placeholder="Type an entry title, URL, or action..."
          prefix={<SearchOutlined />}
          value={paletteQuery}
          onChange={(e) => setPaletteQuery(e.target.value)}
          autoFocus
          size="large"
          allowClear
        />
        <div className={styles.paletteList}>
          {paletteResults.length > 0 ? (
            paletteResults.map((entry) => (
              <button
                key={entry.uuid}
                className={styles.paletteItem}
                onClick={() => {
                  handleSelectEntry(entry);
                  setIsCommandPaletteOpen(false);
                }}
              >
                <div className={styles.paletteItemTitle}>🔑 {entry.title}</div>
                <div className={styles.paletteItemSub}>
                  {entry.username || '(No Username)'} • {entry.groupName}
                </div>
              </button>
            ))
          ) : paletteQuery.trim() ? (
            <div className={styles.paletteEmpty}>No matching credentials found.</div>
          ) : (
            <div className={styles.paletteQuickActions}>
              <div className={styles.paletteHeader}>Quick Actions</div>
              <button
                className={styles.paletteItem}
                onClick={() => {
                  lockAllDatabases();
                  setIsCommandPaletteOpen(false);
                  message.info('All databases locked.');
                }}
              >
                🔒 Lock All Databases
              </button>
              {activeDatabaseId !== 'all' && (
                <>
                  <button
                    className={styles.paletteItem}
                    onClick={() => {
                      setIsAddEntryOpen(true);
                      setIsCommandPaletteOpen(false);
                    }}
                  >
                    ➕ Add New Credential Entry
                  </button>
                  <button
                    className={styles.paletteItem}
                    onClick={() => {
                      setIsAddFolderOpen(true);
                      setIsCommandPaletteOpen(false);
                    }}
                  >
                    📁 Create New Folder/Group
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* 10. Folder Right-Click Context Menu overlay */}
      {contextMenu && contextMenu.visible && (
        <div
          className={styles.contextMenu}
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={styles.contextMenuHeader}>
            {contextMenu.nodeKey === recycleBinGroupUuid ? 'Recycle Bin' : 'Folder Options'}
          </div>

          {/* Show standard folder options only if NOT recycle bin */}
          {contextMenu.nodeKey !== recycleBinGroupUuid && (
            <>
              <button
                onClick={() => {
                  setIsAddEntryOpen(true);
                  setContextMenu(null);
                }}
              >
                <PlusOutlined /> Add New Password
              </button>
              <button
                onClick={() => {
                  setIsAddFolderOpen(true);
                  setContextMenu(null);
                }}
              >
                <FolderAddOutlined /> Add Subfolder
              </button>
              <button
                onClick={() => {
                  setIsRenameFolderOpen(true);
                  setContextMenu(null);
                }}
              >
                <EditOutlined /> Rename Folder
              </button>
              <button
                onClick={() => {
                  setIsIconPickerOpen(true);
                  setContextMenu(null);
                }}
              >
                <TagOutlined /> Change Icon
              </button>
            </>
          )}

          {/* Empty Recycle Bin — only for recycle bin node */}
          {contextMenu.nodeKey === recycleBinGroupUuid && activeDatabaseId && activeDatabaseId !== 'all' && (
            <Popconfirm
              title="Empty Recycle Bin"
              description="Permanently delete all items in the Recycle Bin? This cannot be undone."
              onConfirm={async () => {
                await emptyRecycleBin(activeDatabaseId);
                setContextMenu(null);
              }}
              onCancel={() => setContextMenu(null)}
              okText="Empty"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
              placement="bottom"
            >
              <button className={styles.contextMenuDelete}>
                <DeleteOutlined /> Empty Recycle Bin
              </button>
            </Popconfirm>
          )}

          {/* Delete option — hidden for root and recycle bin */}
          {contextMenu.nodeKey !== rootGroupUuid && contextMenu.nodeKey !== recycleBinGroupUuid && (
            <Popconfirm
              title="Delete Folder"
              description="Are you sure you want to delete this folder?"
              onConfirm={() => void handleDeleteFolder()}
              onCancel={() => setContextMenu(null)}
              okText="Delete"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
              placement="bottom"
            >
              <button className={styles.contextMenuDelete}>
                <DeleteOutlined /> Delete Folder
              </button>
            </Popconfirm>
          )}
        </div>
      )}

      {/* 11. Edit Entry Modal Dialog (Replaces inline page edit for better UX) */}
      <Modal
        title="Edit KeePass Entry"
        open={isEditModalOpen}
        onCancel={() => setIsEditModalOpen(false)}
        footer={null}
        destroyOnHidden
        centered
        width={700}
      >
        <Form
          form={editEntryForm}
          layout="vertical"
          onFinish={(values) => void handleEditEntrySubmit(values)}
          style={{ marginTop: '1.25rem' }}
        >
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Please input entry title!' }]}>
                <Input size="large" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="username" label="Username">
                <Input size="large" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item label="Password" required>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <Form.Item name="passwordValue" noStyle rules={[{ required: true, message: 'Please set password!' }]}>
                    <Input.Password size="large" style={{ flex: 1 }} />
                  </Form.Item>
                  <Button onClick={() => handleOpenGenerator(editEntryForm)} size="large">Gen</Button>
                </div>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="url" label="URL">
                <Input size="large" placeholder="https://example.com" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="tagsStr" label="Tags" help="Comma-separated values, e.g. Social, Personal">
                <Input size="large" prefix={<TagOutlined />} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="expiryStr" label="Expiry Date">
                <Input type="date" size="large" prefix={<ClockCircleOutlined />} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={3} />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0, marginTop: '2rem', textAlign: 'right' }}>
            <Button onClick={() => setIsEditModalOpen(false)} style={{ marginRight: '0.75rem' }}>
              Cancel
            </Button>
            <Button type="primary" htmlType="submit">
              Save Changes
            </Button>
          </Form.Item>
        </Form>
      </Modal>

      {/* 12. Selective Folder Export Modal Dialog */}
      <Modal
        title="Export Passwords (CSV/JSON)"
        open={isExportModalOpen}
        onCancel={() => setIsExportModalOpen(false)}
        footer={null}
        destroyOnHidden
      >
        <Form
          form={exportForm}
          layout="vertical"
          onFinish={(values) => void handleExportSubsetSubmit(values)}
          style={{ marginTop: '1.25rem' }}
        >
          <Form.Item name="fileName" label="Export File Name" rules={[{ required: true, message: 'Please specify export filename!' }]}>
            <Input size="large" placeholder="e.g. subset_export" />
          </Form.Item>
          
          <Form.Item name="format" label="Export Format" rules={[{ required: true }]}>
            <Radio.Group size="large">
              <Radio.Button value="json">JSON Format</Radio.Button>
              <Radio.Button value="csv">CSV Format</Radio.Button>
            </Radio.Group>
          </Form.Item>

          <div style={{ marginBottom: '1rem' }}>
            <div className={styles.paletteHeader} style={{ padding: '0 0 0.5rem 0' }}>Select Folders to Export</div>
            {groups.length > 0 ? (
              <div style={{ maxHeight: '180px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '0.5rem' }}>
                <Tree
                  checkable
                  defaultExpandAll
                  treeData={treeData}
                  checkedKeys={exportSelectedKeys}
                  onCheck={(checkedKeys) => {
                    const keys = Array.isArray(checkedKeys)
                      ? checkedKeys
                      : (checkedKeys as { checked: unknown[] }).checked || [];
                    setExportSelectedKeys(keys as string[]);
                  }}
                  className={styles.groupsTree}
                />
              </div>
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No folders available.</div>
            )}
          </div>

          <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', lineHeight: 1.5, marginBottom: '1.5rem' }}>
            This will export the decrypted credentials from the checked folders into a plaintext JSON or CSV download file.
          </div>

          <Form.Item style={{ marginBottom: 0, marginTop: '2rem', textAlign: 'right' }}>
            <Button onClick={() => setIsExportModalOpen(false)} style={{ marginRight: '0.75rem' }}>
              Cancel
            </Button>
            <Button type="primary" htmlType="submit">
              Export Selection
            </Button>
          </Form.Item>
        </Form>
      </Modal>

      {/* 13. Password Generator Modal Dialog */}
      <Modal
        title="Generate Password"
        open={isGeneratorOpen}
        onCancel={() => setIsGeneratorOpen(false)}
        footer={null}
        destroyOnHidden
        centered
        width={480}
      >
        <div style={{ marginTop: '1rem' }}>
          <Form layout="vertical">
            <Form.Item label="Generated Password">
              <Input
                value={generatedPasswordVal}
                readOnly
                size="large"
                style={{ fontFamily: 'monospace', textAlign: 'center', fontSize: '1.25rem', letterSpacing: '1px' }}
                suffix={
                  <Tooltip title="Copy to clipboard">
                    <Button
                      type="text"
                      icon={<CopyOutlined />}
                      onClick={() => {
                        void navigator.clipboard.writeText(generatedPasswordVal);
                        message.success('Copied generated password!');
                      }}
                    />
                  </Tooltip>
                }
              />
            </Form.Item>

            <Form.Item label={`Password Length: ${genLength}`}>
              <Slider
                min={8}
                max={64}
                value={genLength}
                onChange={(val) => {
                  setGenLength(val);
                  doGeneratePassword(val, genUpper, genLower, genNumbers, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal);
                }}
                tooltip={{ formatter: (v) => `${v} characters` }}
              />
            </Form.Item>

            <div style={{ marginBottom: '0.5rem', fontWeight: 600, fontSize: '0.85rem' }}>Character Sets</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '1rem' }}>
              <Checkbox checked={genLower} onChange={(e) => {
                setGenLower(e.target.checked);
                doGeneratePassword(genLength, genUpper, e.target.checked, genNumbers, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal);
              }}>
                Lowercase (a-z)
              </Checkbox>
              <Checkbox checked={genUpper} onChange={(e) => {
                setGenUpper(e.target.checked);
                doGeneratePassword(genLength, e.target.checked, genLower, genNumbers, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal);
              }}>
                Uppercase (A-Z)
              </Checkbox>
              <Checkbox checked={genNumbers} onChange={(e) => {
                setGenNumbers(e.target.checked);
                doGeneratePassword(genLength, genUpper, genLower, e.target.checked, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal);
              }}>
                Numbers (0-9)
              </Checkbox>
            </div>

            <div style={{ marginBottom: '0.5rem', fontWeight: 600, fontSize: '0.85rem' }}>KeePass Symbol Options</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '1rem' }}>
              <Checkbox checked={genMinus} onChange={(e) => {
                setGenMinus(e.target.checked);
                doGeneratePassword(genLength, genUpper, genLower, genNumbers, e.target.checked, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal);
              }}>
                Minus (-)
              </Checkbox>
              <Checkbox checked={genUnderline} onChange={(e) => {
                setGenUnderline(e.target.checked);
                doGeneratePassword(genLength, genUpper, genLower, genNumbers, genMinus, e.target.checked, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal);
              }}>
                Underline (_)
              </Checkbox>
              <Checkbox checked={genSpace} onChange={(e) => {
                setGenSpace(e.target.checked);
                doGeneratePassword(genLength, genUpper, genLower, genNumbers, genMinus, genUnderline, e.target.checked, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal);
              }}>
                Space ( )
              </Checkbox>
              <Checkbox checked={genBrackets} onChange={(e) => {
                setGenBrackets(e.target.checked);
                doGeneratePassword(genLength, genUpper, genLower, genNumbers, genMinus, genUnderline, genSpace, e.target.checked, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal);
              }}>
                Brackets ( []{}()&lt;&gt; )
              </Checkbox>
              <Checkbox checked={genSpecialChars} onChange={(e) => {
                setGenSpecialChars(e.target.checked);
                doGeneratePassword(genLength, genUpper, genLower, genNumbers, genMinus, genUnderline, genSpace, genBrackets, e.target.checked, genHighAnsi, genCustomSet, genCustomVal);
              }}>
                Special symbols (!@#$...)
              </Checkbox>
              <Checkbox checked={genHighAnsi} onChange={(e) => {
                setGenHighAnsi(e.target.checked);
                doGeneratePassword(genLength, genUpper, genLower, genNumbers, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, e.target.checked, genCustomSet, genCustomVal);
              }}>
                High ANSI characters
              </Checkbox>
              <Checkbox checked={genCustomSet} onChange={(e) => {
                setGenCustomSet(e.target.checked);
                doGeneratePassword(genLength, genUpper, genLower, genNumbers, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, e.target.checked, genCustomVal);
              }}>
                Custom character set
              </Checkbox>
            </div>

            {genCustomSet && (
              <Form.Item label="Custom Characters" style={{ marginTop: '0.75rem' }}>
                <Input
                  value={genCustomVal}
                  onChange={(e) => {
                    setGenCustomVal(e.target.value);
                    doGeneratePassword(genLength, genUpper, genLower, genNumbers, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, e.target.value);
                  }}
                  placeholder="Enter custom characters to include"
                />
              </Form.Item>
            )}

            <div style={{ textAlign: 'right', marginTop: '2rem' }}>
              <Button onClick={() => doGeneratePassword(genLength, genUpper, genLower, genNumbers, genMinus, genUnderline, genSpace, genBrackets, genSpecialChars, genHighAnsi, genCustomSet, genCustomVal)} style={{ marginRight: '0.75rem' }} icon={<ClockCircleOutlined />}>
                Regenerate
              </Button>
              <Button type="primary" onClick={handleUseGeneratedPassword}>
                Use Password
              </Button>
            </div>
          </Form>
        </div>
      </Modal>
      </div>{/* end appBody */}
    </div>
  );
};

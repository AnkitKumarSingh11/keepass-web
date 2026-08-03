'use client';

import React, { useState, useMemo } from 'react';
import { useKeePass } from '@/context/KeePassContext';
import { KeePassEntry } from '@/lib/keepass-crypto';
import { App, Input, Button, Tag, Tooltip, Select, Typography } from 'antd';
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
} from '@ant-design/icons';
import styles from './Dashboard.module.css';

const { Title, Text } = Typography;

export const Dashboard: React.FC = () => {
  const {
    databases,
    activeDatabaseId,
    entries,
    selectedEntry,
    selectDatabase,
    selectEntry,
    lockDatabase,
    lockAllDatabases,
    downloadDatabase,
  } = useKeePass();
  const { message } = App.useApp();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedField, setCopiedField] = useState<'username' | 'password' | 'url' | 'notes' | null>(null);
  const [showPassword, setShowPassword] = useState<boolean>(false);

  // Filter entries based on search query
  const filteredEntries = useMemo(() => {
    if (!searchQuery.trim()) return entries;
    const query = searchQuery.toLowerCase();
    return entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(query) ||
        entry.username.toLowerCase().includes(query) ||
        entry.url.toLowerCase().includes(query) ||
        entry.groupName.toLowerCase().includes(query) ||
        entry.notes.toLowerCase().includes(query)
    );
  }, [entries, searchQuery]);

  const handleCopy = async (text: string, field: 'username' | 'password' | 'url' | 'notes') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      message.success(`Copied ${field} to clipboard!`);
      setTimeout(() => {
        setCopiedField(null);
      }, 1500);
    } catch (err) {
      console.error('Failed to copy to clipboard', err);
      message.error('Failed to copy text.');
    }
  };

  const handleSelectEntry = (entry: KeePassEntry) => {
    selectEntry(entry);
    setShowPassword(false); // Reset password visibility when switching entries
  };

  const handleLockClick = () => {
    if (activeDatabaseId === 'all') {
      lockAllDatabases();
      message.info('All databases locked.');
    } else if (activeDatabaseId) {
      lockDatabase(activeDatabaseId);
      const db = databases.find((d) => d.id === activeDatabaseId);
      message.info(`Locked "${db?.name || 'database'}"`);
      // Select another unlocked database if available
      const unlocked = databases.filter((d) => !d.isLocked && d.id !== activeDatabaseId);
      if (unlocked.length > 0) {
        selectDatabase(unlocked[0].id);
      } else {
        selectDatabase(null);
      }
    }
  };

  const handleDownloadClick = async () => {
    if (!activeDatabaseId || activeDatabaseId === 'all') {
      message.warning('Please select a specific database to download.');
      return;
    }
    await downloadDatabase(activeDatabaseId);
  };

  const handleDatabaseChange = (value: string) => {
    if (value === 'manage') {
      selectDatabase(null); // Go to manager screen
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

  // Options for database selector dropdown
  const dbSelectorOptions = useMemo(() => {
    const unlocked = databases.filter((d) => !d.isLocked);
    const options = [];

    if (unlocked.length > 1) {
      options.push({ value: 'all', label: '📚 All Unlocked Databases' });
    }

    unlocked.forEach((db) => {
      options.push({ value: db.id, label: `🔑 ${db.name}` });
    });

    options.push({ value: 'manage', label: '⚙️ Manage Databases...' });
    return options;
  }, [databases]);

  return (
    <div className={styles.container}>
      {/* Sidebar */}
      <div
        className={`${styles.sidebar} ${
          selectedEntry ? styles.sidebarHiddenMobile : ''
        }`}
      >
        <div className={styles.sidebarHeader}>
          <div className={styles.dbNameContainer} style={{ flex: 1 }}>
            <Select
              value={activeDatabaseId || 'manage'}
              options={dbSelectorOptions}
              onChange={handleDatabaseChange}
              style={{ width: '100%' }}
              dropdownStyle={{ background: 'var(--bg-card)' }}
            />
          </div>
          <Button
            type="text"
            icon={<LockOutlined />}
            onClick={handleLockClick}
            className={styles.lockBtn}
            title={activeDatabaseId === 'all' ? 'Lock All Databases' : 'Lock Database'}
            style={{ marginLeft: '0.5rem' }}
          />
        </div>

        <div className={styles.searchContainer}>
          <Input
            placeholder="Search entries..."
            prefix={<SearchOutlined style={{ color: 'var(--text-muted)' }} />}
            allowClear
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={styles.searchInput}
            size="large"
          />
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

      {/* Details Pane */}
      <div
        className={`${styles.details} ${
          selectedEntry ? styles.detailsActiveMobile : ''
        }`}
      >
        {!selectedEntry ? (
          <div className={styles.emptyDetails}>
            <DatabaseOutlined className={styles.emptyIcon} style={{ fontSize: '64px' }} />
            <Title level={3} style={{ color: 'var(--text-muted)', margin: 0 }}>No Entry Selected</Title>
            <Text type="secondary">Choose an item from the sidebar to view decrypted credentials.</Text>
          </div>
        ) : (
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
                <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.25rem' }}>
                  <Tag color="blue" bordered={false}>{selectedEntry.groupName}</Tag>
                  {activeDatabaseId === 'all' && (
                    <Tag color="purple" bordered={false}>All Databases</Tag>
                  )}
                </div>
              </div>
              
              {activeDatabaseId !== 'all' && (
                <Tooltip title="Download KeePass File">
                  <Button
                    type="default"
                    icon={<DownloadOutlined />}
                    onClick={handleDownloadClick}
                    style={{ marginLeft: 'auto' }}
                  >
                    Save / Export
                  </Button>
                </Tooltip>
              )}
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
                          onClick={() => handleCopy(selectedEntry.username, 'username')}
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
                          onClick={() => handleCopy(selectedEntry.passwordValue, 'password')}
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
                          onClick={() => handleCopy(selectedEntry.url, 'url')}
                          className={`${styles.actionBtn} ${copiedField === 'url' ? styles.actionBtnSuccess : ''}`}
                        >
                          {copiedField === 'url' ? 'Copied' : 'Copy'}
                        </Button>
                      </Tooltip>
                    </div>
                  )}
                </div>
              </div>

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
                        onClick={() => handleCopy(selectedEntry.notes, 'notes')}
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
    </div>
  );
};

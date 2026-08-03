'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useKeePass } from '@/context/KeePassContext';
import { App, Card, Input, Button, Spin, Typography } from 'antd';
import type { InputRef } from 'antd';
import { KeyOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import styles from './PasswordScreen.module.css';

const { Title, Text } = Typography;

export const PasswordScreen: React.FC = () => {
  const {
    databases,
    activeDatabaseId,
    isDecrypting,
    decryptDatabase,
    selectDatabase,
  } = useKeePass();
  const { message } = App.useApp();

  const [password, setPassword] = useState<string>('');
  const passwordInputRef = useRef<InputRef>(null);

  // Retrieve the specific database we are trying to unlock
  const dbToUnlock = databases.find((d) => d.id === activeDatabaseId);

  useEffect(() => {
    if (!isDecrypting) {
      passwordInputRef.current?.focus();
    }
  }, [isDecrypting]);

  if (!dbToUnlock) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || isDecrypting || !activeDatabaseId) return;

    const success = await decryptDatabase(activeDatabaseId, password);
    if (success) {
      message.success(`Unlocked "${dbToUnlock.name}" successfully!`);
    }
  };

  const handleBack = () => {
    selectDatabase(null); // Returns to the UploadScreen manager
  };

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        {isDecrypting ? (
          <div className={styles.loaderContainer}>
            <Spin size="large" />
            <div className={styles.loaderText}>{`Decrypting "${dbToUnlock.name}"...`}</div>
            <div className={styles.loaderSubtext}>
              Deriving cryptographic keys using Argon2/AES. This happens entirely in your browser and may take a few seconds.
            </div>
          </div>
        ) : (
          <>
            <div className={styles.header}>
              <div className={styles.logoContainer}>
                <KeyOutlined style={{ fontSize: '48px', color: 'var(--primary)' }} />
              </div>
              <Title level={2} className={styles.title}>Unlock Database</Title>
              <span className={styles.fileName}>{dbToUnlock.fileName}</span>
            </div>

            <form onSubmit={handleSubmit} className={styles.form}>
              <div className={styles.inputGroup}>
                <Text strong className={styles.label}>
                  {`Master Password for "${dbToUnlock.name}"`}
                </Text>
                <Input.Password
                  ref={passwordInputRef}
                  size="large"
                  placeholder="Enter master password"
                  className={styles.passwordInput}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isDecrypting}
                  required
                />
              </div>

              {dbToUnlock.decryptError && (
                <div className={styles.error}>{dbToUnlock.decryptError}</div>
              )}

              <div className={styles.buttons}>
                <Button
                  type="primary"
                  htmlType="submit"
                  size="large"
                  loading={isDecrypting}
                  className={styles.btnPrimary}
                  disabled={!password}
                >
                  Unlock Database
                </Button>
                <Button
                  size="large"
                  icon={<ArrowLeftOutlined />}
                  onClick={handleBack}
                  disabled={isDecrypting}
                  className={styles.btnSecondary}
                >
                  Back to Manager
                </Button>
              </div>
            </form>
          </>
        )}
      </Card>
    </div>
  );
};

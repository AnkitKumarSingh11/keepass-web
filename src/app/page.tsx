'use client';

import './polyfill';
import React from 'react';
import { App, ConfigProvider, theme } from 'antd';
import { KeePassProvider, useKeePass } from '@/context/KeePassContext';
import { UploadScreen } from '@/components/UploadScreen';
import { PasswordScreen } from '@/components/PasswordScreen';
import { Dashboard } from '@/components/Dashboard';

function KeePassAppContent() {
  const { databases, activeDatabaseId, isLocked } = useKeePass();

  if (databases.length === 0 || activeDatabaseId === null) {
    return <UploadScreen />;
  }

  if (isLocked) {
    return <PasswordScreen />;
  }

  return <Dashboard />;
}

function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const { themeMode } = useKeePass();
  const isDark = themeMode === 'dark';

  React.useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('Service Worker registration failed', err);
      });
    }
  }, []);

  return (
    <ConfigProvider
      theme={{
        algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#818cf8',       // Indigo primary
          colorBgBase: isDark ? '#070a13' : '#f8fafc',
          colorBgContainer: isDark ? '#111926' : '#ffffff',
          colorBorder: isDark ? 'rgba(148, 163, 184, 0.12)' : '#e2e8f0',
          colorTextBase: isDark ? '#f8fafc' : '#0f172a',
          borderRadius: 8,
        },
      }}
    >
      {children}
    </ConfigProvider>
  );
}

export default function Home() {
  return (
    <App>
      <KeePassProvider>
        <AppThemeProvider>
          <main style={{ width: '100vw', height: '100vh', overflow: 'hidden' }}>
            <KeePassAppContent />
          </main>
        </AppThemeProvider>
      </KeePassProvider>
    </App>
  );
}

'use client';

import './polyfill';
import React from 'react';
import { App, ConfigProvider, theme } from 'antd';
import { KeePassProvider, useKeePass } from '@/context/KeePassContext';
import { UploadScreen } from '@/components/UploadScreen';
import { PasswordScreen } from '@/components/PasswordScreen';
import { Dashboard } from '@/components/Dashboard';

function KeePassAppContent() {
  const { file, isLocked } = useKeePass();

  if (!file) {
    return <UploadScreen />;
  }

  if (isLocked) {
    return <PasswordScreen />;
  }

  return <Dashboard />;
}

export default function Home() {
  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: '#818cf8',       // Indigo primary
          colorBgBase: '#070a13',         // Midnight deep dark background
          colorBgContainer: '#111926',    // Slate dark card background
          colorBorder: 'rgba(148, 163, 184, 0.12)', // Border color matching globals.css
          colorTextBase: '#f8fafc',       // Slate light text color
          borderRadius: 8,
        },
      }}
    >
      <App>
        <KeePassProvider>
          <main style={{ width: '100vw', height: '100vh', overflow: 'hidden' }}>
            <KeePassAppContent />
          </main>
        </KeePassProvider>
      </App>
    </ConfigProvider>
  );
}

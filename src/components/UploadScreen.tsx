'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useKeePass } from '@/context/KeePassContext';
import { App, Card, Button, Modal, Form, Input, Typography } from 'antd';
import {
  InboxOutlined,
  LockOutlined,
  UnlockOutlined,
  DeleteOutlined,
  PlusOutlined,
  DatabaseOutlined,
  CloudUploadOutlined,
  SafetyCertificateOutlined,
  KeyOutlined,
} from '@ant-design/icons';
import styles from './UploadScreen.module.css';

const { Paragraph } = Typography;

// ─── Particle Canvas ───────────────────────────────────────────────
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
}

const ParticleCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    const particles: Particle[] = [];
    const PARTICLE_COUNT = 90;
    const CONNECTION_DIST = 130;
    const PRIMARY = '129, 140, 248';

    const resize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        radius: Math.random() * 1.8 + 0.6,
        alpha: Math.random() * 0.5 + 0.2,
      });
    }

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = canvas.width;
        if (p.x > canvas.width) p.x = 0;
        if (p.y < 0) p.y = canvas.height;
        if (p.y > canvas.height) p.y = 0;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${PRIMARY}, ${p.alpha})`;
        ctx.fill();

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < CONNECTION_DIST) {
            const lineAlpha = (1 - dist / CONNECTION_DIST) * 0.15;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(${PRIMARY}, ${lineAlpha})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }

      animId = requestAnimationFrame(draw);
    };

    draw();
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className={styles.particleCanvas} />;
};

// ─── Main UploadScreen ─────────────────────────────────────────────
export const UploadScreen: React.FC = () => {
  const { databases, addUploadedFiles, addDatabaseWithHandle, saveNewDatabase, selectDatabase, removeDatabase } = useKeePass();
  const { message } = App.useApp();
  const [isDragActive, setIsDragActive] = useState<boolean>(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [form] = Form.useForm();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setIsDragActive(true);
    } else if (e.type === 'dragleave') {
      setIsDragActive(false);
    }
  };

  const processFiles = async (files: FileList) => {
    const validFiles: File[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.name.endsWith('.kdbx')) {
        validFiles.push(file);
      } else {
        message.error(`"${file.name}" is not a valid KeePass database (.kdbx file).`);
      }
    }
    if (validFiles.length > 0) {
      await addUploadedFiles(validFiles);
      message.success(`Imported ${validFiles.length} database(s).`);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    if (e.dataTransfer.items) {
      const handles: FileSystemFileHandle[] = [];
      const normalFiles: File[] = [];

      for (let i = 0; i < e.dataTransfer.items.length; i++) {
        const item = e.dataTransfer.items[i];
        if (item.kind === 'file') {
          const getAsFileSystemHandle = (item as unknown as { getAsFileSystemHandle?: () => Promise<FileSystemFileHandle | null> }).getAsFileSystemHandle;
          if (typeof getAsFileSystemHandle === 'function') {
            try {
              const handle = await getAsFileSystemHandle();
              if (handle && handle.kind === 'file') {
                handles.push(handle);
                continue;
              }
            } catch (err) {
              console.warn('Error reading drop handle, falling back', err);
            }
          }
          const file = item.getAsFile();
          if (file && file.name.endsWith('.kdbx')) {
            normalFiles.push(file);
          }
        }
      }

      if (handles.length > 0) {
        for (const handle of handles) {
          await addDatabaseWithHandle(handle);
        }
        message.success(`Imported ${handles.length} database(s) with write handles.`);
      } else if (normalFiles.length > 0) {
        await addUploadedFiles(normalFiles);
        message.success(`Imported ${normalFiles.length} database(s).`);
      }
    } else if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processFiles(e.dataTransfer.files);
    }
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processFiles(e.target.files);
    }
  };

  const handleDropzoneClick = async () => {
    const shouldUsePicker = typeof window !== 'undefined' && !navigator.webdriver && 'showOpenFilePicker' in window;

    if (shouldUsePicker) {
      try {
        const openFilePicker = (window as unknown as { showOpenFilePicker: (options?: unknown) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker;
        const [handle] = await openFilePicker({
          types: [{ description: 'KeePass database', accept: { 'application/octet-stream': ['.kdbx'] } }],
        });
        if (handle) {
          await addDatabaseWithHandle(handle);
          message.success('Imported database successfully with write handle.');
        }
      } catch (err) {
        const pickerError = err as { name?: string };
        if (pickerError?.name !== 'AbortError') {
          console.error('File System Access picker error, falling back', err);
          fileInputRef.current?.click();
        }
      }
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleCreateClick = async () => {
    const { name, password, confirmPassword } = form.getFieldsValue();
    if (!name || !password || !confirmPassword) {
      message.error('Please fill in all database fields.');
      return;
    }
    if (password !== confirmPassword) {
      message.error('Passwords do not match.');
      return;
    }
    const saved = await saveNewDatabase(name, password);
    if (saved) {
      setIsCreateModalOpen(false);
      form.resetFields();
    }
  };

  return (
    <div className={styles.container}>
      {/* Animated particle background */}
      <ParticleCanvas />

      {/* Big hero header */}
      <div className={styles.hero}>
        <div className={styles.heroLogoWrap}>
          <div className={styles.heroLogoIcon}><KeyOutlined /></div>
          <span className={styles.heroAppName}>KeePass<span>Web</span></span>
        </div>
        <p className={styles.heroTagline}>
          Secure, client-side KeePass manager — your passwords never leave your browser.
        </p>
      </div>

      <div className={styles.workspace}>
        {/* Left Side: Upload Zone & Loaded DBs */}
        <div className={styles.panelLeft}>
          <Card className={styles.card}>
            <div className={styles.header}>
              <div className={styles.cardTitle}>Open a Database</div>
              <Paragraph className={styles.subtitle}>
                Drop or browse for a <code>.kdbx</code> file to get started.
              </Paragraph>
            </div>

            {/* Drag & Drop Zone */}
            <div
              className={`${styles.dropzone} ${isDragActive ? styles.dropzoneActive : ''}`}
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => void handleDropzoneClick()}
              style={{ cursor: 'pointer' }}
            >
              <InboxOutlined className={styles.dropzoneIcon} />
              <span className={styles.dropzoneText}>Drag &amp; drop database files here</span>
              <span className={styles.dropzoneSubtext}>or click to browse (.kdbx)</span>
            </div>

            <div className={styles.divider} />

            {/* List of Managed Databases */}
            {databases.length > 0 && (
              <div className={styles.dbListContainer}>
                <div className={styles.dbListHeader}>Manage Loaded Databases</div>
                {databases.map((db) => (
                  <div key={db.id} className={styles.dbItem}>
                    <div className={styles.dbInfo}>
                      <DatabaseOutlined className={styles.dbIcon} />
                      <div className={styles.dbNameWrapper}>
                        <span className={styles.dbItemName}>{db.name}</span>
                        <span className={styles.dbItemSub}>
                          {db.fileName} • {db.isLocked ? 'Locked' : `${db.entries.length} Entries`}
                          {db.fileHandle && ' • Auto-Save Enabled'}
                        </span>
                      </div>
                    </div>
                    <div className={styles.dbActions}>
                      <Button
                        type={db.isLocked ? 'primary' : 'default'}
                        icon={db.isLocked ? <LockOutlined /> : <UnlockOutlined />}
                        onClick={() => selectDatabase(db.id)}
                        className={db.isLocked ? styles.unlockBtn : ''}
                        size="small"
                      >
                        {db.isLocked ? 'Unlock' : 'Open'}
                      </Button>
                      <Button
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() => void removeDatabase(db.id)}
                        className={styles.removeBtn}
                        size="small"
                      />
                    </div>
                  </div>
                ))}
                <div className={styles.divider} />
              </div>
            )}

            {/* Create New DB Button */}
            <Button
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() => setIsCreateModalOpen(true)}
              className={styles.btnCreate}
            >
              Create New Database File
            </Button>
          </Card>
        </div>

        {/* Right Side: Security info panel */}
        <div className={styles.panelRight}>
          <div className={styles.securityHeader}>Why KeePass Web?</div>
          <div className={styles.featuresList}>
            <div className={styles.featureItem}>
              <SafetyCertificateOutlined className={styles.featureIcon} />
              <div>
                <div className={styles.featureTitle}>100% Client-Side</div>
                <div className={styles.featureDesc}>
                  Your master password and database never leave your browser. All cryptographic operations run locally in WebAssembly.
                </div>
              </div>
            </div>
            <div className={styles.featureItem}>
              <CloudUploadOutlined className={styles.featureIcon} />
              <div>
                <div className={styles.featureTitle}>Multiple Database Sync</div>
                <div className={styles.featureDesc}>
                  Load and search across multiple databases simultaneously — personal and work credentials in one clean dashboard.
                </div>
              </div>
            </div>
            <div className={styles.featureItem}>
              <KeyOutlined className={styles.featureIcon} />
              <div>
                <div className={styles.featureTitle}>Direct File Saving</div>
                <div className={styles.featureDesc}>
                  Changes are written back directly to your local <code>.kdbx</code> file via the File System Access API — no export needed.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Hidden File Input */}
      <input
        id="keepass-file-input"
        ref={fileInputRef}
        type="file"
        className={styles.fileInput}
        accept=".kdbx"
        multiple
        onChange={handleFileInput}
      />

      {/* Create Database Dialog Modal */}
      <Modal
        title="Create New KeePass Database"
        open={isCreateModalOpen}
        onCancel={() => setIsCreateModalOpen(false)}
        footer={null}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ name: 'Passwords' }}
          style={{ marginTop: '1.25rem' }}
        >
          <Form.Item name="name" label="Database Name" rules={[{ required: true, message: 'Please input database name!' }]}>
            <Input placeholder="e.g. Passwords, Personal" size="large" />
          </Form.Item>
          <Form.Item name="password" label="Master Password" rules={[{ required: true, message: 'Please set a master password!' }]}>
            <Input.Password placeholder="Set master password" size="large" />
          </Form.Item>
          <Form.Item name="confirmPassword" label="Confirm Master Password" rules={[{ required: true, message: 'Please confirm your password!' }]}>
            <Input.Password placeholder="Confirm master password" size="large" />
          </Form.Item>
          <div style={{ marginBottom: '1rem', color: 'var(--text-muted)', fontSize: '0.85rem', lineHeight: 1.5 }}>
            The database is created and saved locally on your machine. Chrome will prompt you to choose where to save it.
          </div>
          <Form.Item style={{ marginBottom: 0, marginTop: '2rem', textAlign: 'right' }}>
            <Button onClick={() => setIsCreateModalOpen(false)} style={{ marginRight: '0.75rem' }}>Cancel</Button>
            <Button type="primary" htmlType="button" onClick={() => void handleCreateClick()}>Create &amp; Open</Button>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

# KeePass Web (keepass-web)

A secure, modern, and offline-first web-based KeePass (.kdbx) database manager built using Next.js, React, and TypeScript. 

## 🚀 Features & Roadmap

### 📦 Phase 1: Core Functionality (Read-Only)
* **Upload KeePass Database**: Local-only file upload of `.kdbx` databases.
* **Master Password Prompt**: Secure password input field for decryption.
* **Decrypt Database**: Client-side decryption of KeePass database.
* **List Entries**: Browse through all credentials in the decrypted database.
* **Search Passwords**: Instant search/filter functionality across title, username, and URL.
* **Copy Username & Password**: Quick copy buttons with visual feedback.
* **View Notes**: View detailed fields and notes for each credential entry.

### 🛠️ Phase 2: Write Capabilities & Advanced Fields
* **Write Support**: Add, edit, and delete database entries.
* **Groups & Folders**: Browse, create, and organize entries using the native KeePass folder structure.
* **Attachments**: View and manage file attachments stored within entries.
* **Tags**: Tag entries for better organization and quick filtering.
* **Expiry Dates**: Display and set expiry dates for credentials.
* **Download updated KDBX**: Re-encrypt and download the updated `.kdbx` file locally.

### 🎨 Phase 3: Browser UX & Security Improvements
* **Dark Mode**: Sleek dark theme alongside standard light mode.
* **Keyboard Shortcuts**: Power-user hotkeys for navigation, copying, and locking.
* **Command Palette**: Quick launcher for navigating entries and trigger actions.
* **Recently Used Entries**: Track and suggest recently accessed credentials.
* **Auto-Lock after Inactivity**: Automatically locks/discards the decrypted database memory after inactivity.
* **Clipboard Auto-Clear**: Automatically clear copied password/username from clipboard after a preset time.

### 📱 Phase 4: PWA & Offline Support
* **Progressive Web App (PWA)**: Installable as a native desktop/mobile application.
* **Offline Support**: Run fully offline without any network dependency.
* **Local Encrypted Cache**: Encrypt and cache database state in IndexedDB (optional, opt-in).

---

## 🛠️ Tech Stack
* **Framework**: [Next.js](https://nextjs.org/) (App Router)
* **Language**: TypeScript
* **Styling**: Vanilla CSS (CSS Modules)
* **Logic**: Client-side cryptography (KeePass decryption will happen entirely in-browser)

---

## ⚙️ Getting Started

### Installation
Install the project dependencies:
```bash
npm install
```

### Run the Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

### Build for Production
```bash
npm run build
```

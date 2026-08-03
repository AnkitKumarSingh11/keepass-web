import { Buffer as BrowserBuffer } from 'buffer';

// Polyfill Buffer globally in the browser before any other modules execute
if (typeof window !== 'undefined') {
  (window as unknown as { Buffer: typeof BrowserBuffer }).Buffer = BrowserBuffer;
  (globalThis as unknown as { Buffer: typeof BrowserBuffer }).Buffer = BrowserBuffer;
}

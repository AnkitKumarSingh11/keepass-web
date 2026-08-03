declare module 'argon2-browser/dist/argon2-bundled.min.js' {
  export interface Argon2HashOptions {
    pass: Uint8Array;
    salt: Uint8Array;
    time?: number;
    mem?: number;
    hashLen?: number;
    parallelism?: number;
    type?: number;
  }

  export interface Argon2HashResult {
    hash: Uint8Array;
    hashHex: string;
    encoded: string;
  }

  export function hash(options: Argon2HashOptions): Promise<Argon2HashResult>;
  
  const defaultExport: {
    hash: (options: Argon2HashOptions) => Promise<Argon2HashResult>;
  };
  
  export default defaultExport;
}

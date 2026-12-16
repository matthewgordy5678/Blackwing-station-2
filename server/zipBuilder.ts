import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export interface ZipInputFile {
  archivePath: string;
  content: Buffer;
}

// Precomputed standard IEEE 802.3 CRC32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

export function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZipArchive(files: ZipInputFile[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 14;

  for (const file of files) {
    const cleanName = file.archivePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const uncompressed = file.content;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });
    const checksum = crc32(uncompressed);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // deflate compression
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    localChunks.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralChunks);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0); // EOCD signature
  endRecord.writeUInt16LE(0, 4); // disk number
  endRecord.writeUInt16LE(0, 6); // start disk
  endRecord.writeUInt16LE(files.length, 8);
  endRecord.writeUInt16LE(files.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localChunks, centralDirectory, endRecord]);
}

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  'dev-dist',
  '.git',
  '.playwright-cli',
  '.aistudio',
  '__pycache__',
]);

const EXCLUDED_FILE_PATTERNS = [
  /^\.env($|\.(?!example$))/i, // Exclude .env, .env.local, .env.production — keep .env.example
  /\.log$/i,
  /\.zip$/i,
  /\.key$/i,
  /\.pem$/i,
];

const ROOT_ALLOWLIST_DIRS = [
  'src',
  'public',
  'server',
  'compiler_tools',
  'blocker_doctor',
  'gemini_agent',
  'config',
  'docs',
  'scripts',
  'legacy_station1',
  '.vscode',
];
const ROOT_ALLOWLIST_FILES = [
  'package.json',
  'package-lock.json',
  'bun.lock',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'metadata.json',
  'firebase-applet-config.json',
  'firebase-blueprint.json',
  'firestore.rules',
  'server.ts',
  '.env.example',
  '.gitignore',
  'README.md',
  'blackwing-blocker-command-center.code-workspace',
];

export function collectIntegrationPackageFiles(
  projectRoot: string,
  archivePrefix = 'blackwing-blocker-command-center'
): ZipInputFile[] {
  const resolvedRoot = path.resolve(projectRoot);
  const collected: ZipInputFile[] = [];

  function isExcludedFile(name: string): boolean {
    return EXCLUDED_FILE_PATTERNS.some((re) => re.test(name));
  }

  function addSingleFile(fullPath: string, relPath: string) {
    const normalized = path.resolve(fullPath);
    if (!normalized.startsWith(resolvedRoot + path.sep)) {
      return;
    }
    const base = path.basename(normalized);
    if (isExcludedFile(base)) return;
    if (!fs.existsSync(normalized) || !fs.statSync(normalized).isFile()) return;
    collected.push({
      archivePath: `${archivePrefix}/${relPath.replace(/\\/g, '/')}`,
      content: fs.readFileSync(normalized),
    });
  }

  function walkDir(dirFull: string, dirRel: string) {
    if (!fs.existsSync(dirFull)) return;
    const entries = fs.readdirSync(dirFull, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const childFull = path.join(dirFull, entry.name);
      const childRel = path.posix.join(dirRel, entry.name);
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        walkDir(childFull, childRel);
      } else if (entry.isFile()) {
        addSingleFile(childFull, childRel);
      }
    }
  }

  for (const file of ROOT_ALLOWLIST_FILES) {
    addSingleFile(path.join(resolvedRoot, file), file);
  }
  for (const dir of ROOT_ALLOWLIST_DIRS) {
    walkDir(path.join(resolvedRoot, dir), dir);
  }

  return collected;
}

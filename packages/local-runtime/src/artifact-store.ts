import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { ArtifactStoragePort, ArtifactStoragePutInput } from '@agent-fabric/control-plane';

const DIGEST_PATTERN = /^sha256:[a-f0-9]{64}$/;
const STORAGE_KEY_PATTERN = /^sha256\/[a-f0-9]{2}\/[a-f0-9]{64}$/;

export class LocalArtifactStore implements ArtifactStoragePort {
  readonly #rootDir: string;

  constructor(rootDir: string) {
    this.#rootDir = resolve(rootDir);
  }

  async put(input: ArtifactStoragePutInput): Promise<string> {
    if (!DIGEST_PATTERN.test(input.digest)) {
      throw new Error(`Invalid artifact digest '${input.digest}'`);
    }

    const hex = input.digest.slice('sha256:'.length);
    const storageKey = `sha256/${hex.slice(0, 2)}/${hex}`;
    const target = this.#resolveStorageKey(storageKey);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, input.bytes);
    return storageKey;
  }

  async read(storageKey: string): Promise<Uint8Array | undefined> {
    if (!STORAGE_KEY_PATTERN.test(storageKey)) {
      return undefined;
    }

    try {
      return await readFile(this.#resolveStorageKey(storageKey));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return undefined;
      }
      throw error;
    }
  }

  #resolveStorageKey(storageKey: string): string {
    const segments = storageKey.split('/');
    return join(this.#rootDir, ...segments);
  }
}

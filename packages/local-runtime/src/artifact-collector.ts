import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import type {
  ArtifactCollectionInput,
  ArtifactCollectorPort,
  ArtifactStoragePort,
  CollectedArtifact,
} from '@agent-fabric/control-plane';
import {
  type ArtifactEntry,
  type ArtifactManifest,
  artifactManifestSchema,
} from '@agent-fabric/protocol';

const MAX_ARTIFACT_BYTES = 256 * 1024 * 1024;

async function walkFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.isSymbolicLink()) {
      continue;
    }
    const fullPath = join(root, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(fullPath)));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }

  return files;
}

function mediaTypeFor(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case '.md':
    case '.markdown':
      return 'text/markdown';
    case '.json':
      return 'application/json';
    case '.txt':
      return 'text/plain';
    case '.pdf':
      return 'application/pdf';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.csv':
      return 'text/csv';
    case '.patch':
    case '.diff':
      return 'text/x-diff';
    case '.zip':
      return 'application/zip';
    default:
      return 'application/octet-stream';
  }
}

function kindFor(filePath: string): ArtifactEntry['kind'] {
  const extension = extname(filePath).toLowerCase();
  if (extension === '.patch' || extension === '.diff') {
    return 'patch';
  }
  if (extension === '.csv' || extension === '.jsonl') {
    return 'dataset';
  }
  if (extension === '.md' || extension === '.pdf') {
    return 'report';
  }
  return 'deliverable';
}

export class LocalArtifactCollector implements ArtifactCollectorPort {
  readonly #store: ArtifactStoragePort;

  constructor(store: ArtifactStoragePort) {
    this.#store = store;
  }

  async collect(input: ArtifactCollectionInput): Promise<CollectedArtifact> {
    let files: string[] = [];
    try {
      files = await walkFiles(input.workspace.outputDir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }

    const sourceRevisions: Record<string, `sha256:${string}`> = {
      workspacePlan: input.plan.digest as `sha256:${string}`,
    };
    for (const mount of input.plan.mounts) {
      if (mount.effective.topRevision) {
        sourceRevisions[mount.target] = mount.effective.topRevision as `sha256:${string}`;
      }
    }

    const route = input.run.projectId
      ? ({ scope: 'project', projectId: input.run.projectId } as const)
      : ({ scope: 'employee', employeeId: input.run.employeeId } as const);

    const artifacts: ArtifactEntry[] = [];
    const storedFiles: CollectedArtifact['files'] = [];
    for (const file of files.sort()) {
      const bytes = await readFile(file);
      if (bytes.length > MAX_ARTIFACT_BYTES) {
        throw new Error(`Artifact '${file}' exceeds the local ${MAX_ARTIFACT_BYTES}-byte limit`);
      }
      const digest =
        `sha256:${createHash('sha256').update(bytes).digest('hex')}` as `sha256:${string}`;
      const relativePath = relative(input.workspace.outputDir, file).split(sep).join('/');
      const path = `/out/${relativePath}`;
      const mediaType = mediaTypeFor(file);
      const storageKey = await this.#store.put({ path, digest, bytes });

      artifacts.push({
        path,
        digest,
        size: bytes.length,
        mediaType,
        kind: kindFor(file),
        route,
        provenance: { sourceRevisions },
      });
      storedFiles.push({
        path,
        digest,
        storageKey,
        size: bytes.length,
        mediaType,
      });
    }

    const manifest: ArtifactManifest = {
      apiVersion: 'fabric.artifact/v1',
      runId: input.run.id,
      sessionId: input.run.sessionId,
      employeeId: input.run.employeeId,
      projectId: input.run.projectId,
      artifacts,
      external: [],
    };

    return {
      manifest: artifactManifestSchema.parse(manifest),
      files: storedFiles,
    };
  }
}

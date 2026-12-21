import {
  access,
  appendFile,
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type {
  MaterializedWorkspace,
  MaterializeWorkspaceInput,
  WorkspaceMaterializerPort,
} from '@agent-fabric/control-plane';

const RUN_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

function isInside(root: string, target: string): boolean {
  const normalizedRoot = resolve(root);
  const normalizedTarget = resolve(target);
  return normalizedTarget.startsWith(
    `${normalizedRoot}${process.platform === 'win32' ? '\\' : '/'}`,
  );
}

function assertSafeRunId(runId: string): void {
  if (!RUN_ID_PATTERN.test(runId)) {
    throw new Error(`Unsupported run id '${runId}' for local materialization`);
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function listFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.isSymbolicLink()) {
      throw new Error(`Symbolic links are not allowed in local workspace sources: ${entry.name}`);
    }
    const fullPath = join(root, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(fullPath)).map((file) => join(entry.name, file)));
    } else if (entry.isFile()) {
      files.push(entry.name);
    }
  }

  return files;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepMergeJson(base: unknown, overlay: unknown): unknown {
  if (!isPlainObject(base) || !isPlainObject(overlay)) {
    return overlay;
  }

  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    merged[key] = key in merged ? deepMergeJson(merged[key], value) : value;
  }
  return merged;
}

function resolveVirtualTarget(runRoot: string, virtualPath: string): string {
  const segments = virtualPath.split('/').filter(Boolean);
  const target = resolve(runRoot, ...segments);
  if (target === resolve(runRoot) || !isInside(runRoot, target)) {
    throw new Error(`Mount target '${virtualPath}' escapes the run root`);
  }
  return target;
}

async function resolveSourceLeaf(sourceRoot: string, targetRoot: string): Promise<string> {
  const info = await lstat(sourceRoot);
  if (info.isSymbolicLink()) {
    throw new Error('Symbolic links are not allowed in local workspace sources');
  }
  if (!info.isDirectory()) {
    return sourceRoot;
  }

  const candidate = join(sourceRoot, basename(targetRoot));
  try {
    const candidateInfo = await lstat(candidate);
    if (candidateInfo.isSymbolicLink()) {
      throw new Error('Symbolic links are not allowed in local workspace sources');
    }
    if (candidateInfo.isFile()) {
      return candidate;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
  return sourceRoot;
}

async function copySourceTree(sourceRoot: string, targetRoot: string): Promise<void> {
  sourceRoot = await resolveSourceLeaf(sourceRoot, targetRoot);
  const info = await lstat(sourceRoot);
  if (info.isSymbolicLink()) {
    throw new Error('Symbolic links are not allowed in local workspace sources');
  }

  if (info.isFile()) {
    const target =
      (await pathExists(targetRoot)) && (await stat(targetRoot)).isDirectory()
        ? join(targetRoot, 'content')
        : targetRoot;
    await mkdir(dirname(target), { recursive: true });
    await copyFile(sourceRoot, target);
    return;
  }

  if (!info.isDirectory()) {
    throw new Error(`Unsupported local workspace source type: ${sourceRoot}`);
  }

  await mkdir(targetRoot, { recursive: true });
  const files = await listFiles(sourceRoot);
  for (const file of files) {
    const destination = join(targetRoot, file);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(sourceRoot, file), destination);
  }
}

async function appendSourceTree(sourceRoot: string, targetRoot: string): Promise<void> {
  sourceRoot = await resolveSourceLeaf(sourceRoot, targetRoot);
  const info = await lstat(sourceRoot);
  if (info.isSymbolicLink()) {
    throw new Error('Symbolic links are not allowed in local workspace sources');
  }
  if (info.isFile()) {
    await mkdir(dirname(targetRoot), { recursive: true });
    if (await pathExists(targetRoot)) {
      await appendFile(targetRoot, await readFile(sourceRoot));
    } else {
      await copyFile(sourceRoot, targetRoot);
    }
    return;
  }

  await mkdir(targetRoot, { recursive: true });
  for (const file of await listFiles(sourceRoot)) {
    const destination = join(targetRoot, file);
    await mkdir(dirname(destination), { recursive: true });
    if (await pathExists(destination)) {
      await appendFile(destination, await readFile(join(sourceRoot, file)));
    } else {
      await copyFile(join(sourceRoot, file), destination);
    }
  }
}

async function mergeJsonSourceTree(sourceRoot: string, targetRoot: string): Promise<void> {
  sourceRoot = await resolveSourceLeaf(sourceRoot, targetRoot);
  const info = await lstat(sourceRoot);
  if (info.isSymbolicLink()) {
    throw new Error('Symbolic links are not allowed in local workspace sources');
  }
  const files: Array<{ source: string; relativePath: string }> = [];

  if (info.isFile()) {
    files.push({ source: sourceRoot, relativePath: '' });
  } else if (info.isDirectory()) {
    for (const file of await listFiles(sourceRoot)) {
      files.push({ source: join(sourceRoot, file), relativePath: file });
    }
  } else {
    throw new Error(`Unsupported local workspace source type: ${sourceRoot}`);
  }

  for (const file of files) {
    const destination = file.relativePath ? join(targetRoot, file.relativePath) : targetRoot;
    await mkdir(dirname(destination), { recursive: true });

    if (file.source.toLowerCase().endsWith('.json') && (await pathExists(destination))) {
      let base: unknown;
      let overlay: unknown;
      try {
        base = JSON.parse(await readFile(destination, 'utf8'));
        overlay = JSON.parse(await readFile(file.source, 'utf8'));
      } catch {
        throw new Error(`Invalid JSON while merging '${file.source}' into '${destination}'`);
      }
      await writeFile(destination, `${JSON.stringify(deepMergeJson(base, overlay), null, 2)}\n`);
    } else {
      await copyFile(file.source, destination);
    }
  }
}

export class LocalWorkspaceMaterializer implements WorkspaceMaterializerPort {
  readonly #createdRoots = new Set<string>();

  async materialize(input: MaterializeWorkspaceInput): Promise<MaterializedWorkspace> {
    if (!input.plan.valid) {
      throw new Error('Cannot materialize an invalid workspace plan');
    }
    assertSafeRunId(input.runId);

    const baseDir = resolve(input.baseDir);
    const runRoot = resolve(baseDir, input.runId);
    if (!isInside(baseDir, runRoot)) {
      throw new Error(`Run root '${runRoot}' escapes base directory`);
    }

    await rm(runRoot, { recursive: true, force: true });
    const workspaceDir = join(runRoot, 'workspace');
    const homeDir = join(runRoot, 'home', 'agent');
    const outputDir = join(runRoot, 'out');

    try {
      await mkdir(workspaceDir, { recursive: true });
      await mkdir(homeDir, { recursive: true });
      await mkdir(outputDir, { recursive: true });

      for (const mount of input.plan.mounts) {
        if (mount.target === '/out') {
          continue;
        }

        const target = resolveVirtualTarget(runRoot, mount.target);
        const sources = mount.sources;

        if (
          mount.strategy === 'replace' ||
          mount.strategy === 'isolate' ||
          mount.strategy === 'error'
        ) {
          await rm(target, { recursive: true, force: true });
          const top = sources[sources.length - 1];
          if (top) {
            await copySourceTree(this.#requireSourceRoot(input, top.source), target);
          }
          continue;
        }

        for (const source of sources) {
          const sourceRoot = this.#requireSourceRoot(input, source.source);
          if (mount.strategy === 'append') {
            await appendSourceTree(sourceRoot, target);
          } else if (mount.strategy === 'json_merge') {
            await mergeJsonSourceTree(sourceRoot, target);
          } else {
            await copySourceTree(sourceRoot, target);
          }
        }
      }
    } catch (error) {
      await rm(runRoot, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }

    this.#createdRoots.add(runRoot);
    return { runRoot, workspaceDir, homeDir, outputDir };
  }

  async dispose(workspace: MaterializedWorkspace): Promise<void> {
    if (!this.#createdRoots.has(workspace.runRoot)) {
      return;
    }
    await rm(workspace.runRoot, { recursive: true, force: true });
    this.#createdRoots.delete(workspace.runRoot);
  }

  #requireSourceRoot(input: MaterializeWorkspaceInput, source: string): string {
    const root = input.contentRoots[source];
    if (!root) {
      throw new Error(`Missing local content root for source '${source}'`);
    }
    return root;
  }
}

export { listFiles, relative };

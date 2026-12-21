import type {
  ArtifactManifest,
  HarnessCapabilities,
  NormalizedEventType,
  RunSpec,
} from '@agent-fabric/protocol';

export interface AdapterDescriptor {
  readonly id: string;
  readonly version: string;
  readonly protocols: readonly string[];
  readonly capabilities: HarnessCapabilities;
}

export interface AdapterPrepareContext {
  readonly runSpec: RunSpec;
  readonly workspaceRoot: string;
  readonly homeDir: string;
  readonly outputDir: string;
}

export interface PreparedMount {
  readonly source: string;
  readonly target: string;
  readonly mode: 'ro' | 'rw';
}

export interface PreparedConfigFile {
  readonly target: string;
  readonly content: string;
  readonly mode: 'ro' | 'rw';
}

export interface PreparedRun {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly mounts: readonly PreparedMount[];
  readonly configFiles: readonly PreparedConfigFile[];
  readonly metadata?: Readonly<Record<string, string>>;
}

export interface RunHandle {
  readonly id: string;
  readonly instanceId: string;
}

export interface UserInput {
  readonly text: string;
  readonly attachments?: readonly {
    readonly type: 'image' | 'file' | 'text';
    readonly mediaType?: string;
    readonly data?: string;
  }[];
}

export interface AdapterEvent {
  readonly type: NormalizedEventType;
  readonly payload?: unknown;
  readonly rawRef?: string;
}

export interface CheckpointRef {
  readonly id: string;
  readonly uri: string;
  readonly createdAt?: string;
}

export interface HarnessAdapter {
  readonly descriptor: AdapterDescriptor;

  prepare(context: AdapterPrepareContext): Promise<PreparedRun>;
  start(runSpec: RunSpec, prepared: PreparedRun): Promise<RunHandle>;
  send?(handle: RunHandle, input: UserInput): Promise<void>;
  events(handle: RunHandle): AsyncIterable<AdapterEvent>;
  cancel(handle: RunHandle): Promise<void>;
  checkpoint?(handle: RunHandle): Promise<CheckpointRef>;
  restore?(ref: CheckpointRef, runSpec: RunSpec): Promise<RunHandle>;
  collect(handle: RunHandle): Promise<ArtifactManifest>;
  dispose(handle: RunHandle): Promise<void>;
}

export function defineHarnessAdapter<T extends HarnessAdapter>(adapter: T): T {
  return adapter;
}

export function missingCapabilities(
  declared: HarnessCapabilities,
  required: readonly (keyof HarnessCapabilities)[],
): string[] {
  return required.filter((capability) => !declared[capability]);
}

export function supportsAllCapabilities(
  declared: HarnessCapabilities,
  required: readonly (keyof HarnessCapabilities)[],
): boolean {
  return missingCapabilities(declared, required).length === 0;
}

import { join, resolve } from 'node:path';

export interface ApiConfig {
  host: string;
  port: number;
  dataDir: string;
  runtimeDir: string;
  artifactDir: string;
}

function boundedPort(value: string | undefined): number {
  const port = Number(value ?? 4310);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`PORT must be an integer between 1 and 65535, received '${value}'`);
  }
  return port;
}

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): ApiConfig {
  const home = resolve(environment.AGENT_FABRIC_HOME?.trim() || '.agent-fabric');
  const configuredDataDir = environment.DATA_DIR?.trim();
  const dataDir =
    configuredDataDir === 'memory://'
      ? configuredDataDir
      : configuredDataDir
        ? resolve(configuredDataDir)
        : join(home, 'pgdata');

  return {
    host: environment.HOST?.trim() || '127.0.0.1',
    port: boundedPort(environment.PORT),
    dataDir,
    runtimeDir: resolve(environment.RUNTIME_DIR?.trim() || join(home, 'runs')),
    artifactDir: resolve(environment.ARTIFACT_DIR?.trim() || join(home, 'artifacts')),
  };
}

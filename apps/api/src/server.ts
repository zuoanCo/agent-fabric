import { ControlPlaneService } from '@agent-fabric/control-plane';
import {
  FakeHarnessExecutor,
  LocalArtifactCollector,
  LocalArtifactStore,
  LocalWorkspaceMaterializer,
} from '@agent-fabric/local-runtime';
import {
  DrizzleControlPlaneRepository,
  initializeFabricDatabase,
} from '@agent-fabric/storage-postgres';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { RandomIdGenerator, SystemClock } from './ids.js';

const config = loadConfig();
const database = await initializeFabricDatabase({ dataDir: config.dataDir });
const artifactStorage = new LocalArtifactStore(config.artifactDir);
const controlPlane = new ControlPlaneService({
  repository: new DrizzleControlPlaneRepository(database.db),
  materializer: new LocalWorkspaceMaterializer(),
  executor: new FakeHarnessExecutor(),
  collector: new LocalArtifactCollector(artifactStorage),
  runtimeBaseDir: config.runtimeDir,
  ids: new RandomIdGenerator(),
  clock: new SystemClock(),
});
const app = createApp({
  logger: true,
  controlPlane,
  artifactStorage,
});

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await database.client.close();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

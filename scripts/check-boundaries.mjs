import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

/**
 * Explicit dependency policy for the modular monolith.
 * Adding a new workspace package or changing an allowed dependency requires updating this map.
 */
const POLICY = {
  'packages/protocol': {
    name: '@agent-fabric/protocol',
    allows: [],
    nodeBuiltins: [],
  },
  'packages/digest': {
    name: '@agent-fabric/digest',
    allows: ['@agent-fabric/protocol'],
    nodeBuiltins: ['node:crypto'],
  },
  'packages/workspace-resolver': {
    name: '@agent-fabric/workspace-resolver',
    allows: ['@agent-fabric/protocol', '@agent-fabric/digest'],
    nodeBuiltins: [],
  },
  'packages/adapter-sdk': {
    name: '@agent-fabric/adapter-sdk',
    allows: ['@agent-fabric/protocol'],
    nodeBuiltins: [],
  },
  'apps/api': {
    name: '@agent-fabric/api',
    allows: ['@agent-fabric/protocol', '@agent-fabric/workspace-resolver'],
    nodeBuiltins: [],
  },
};

const BLOCKED_IN_DOMAIN_PACKAGES = [
  'fastify',
  'pg',
  'drizzle-orm',
  'nats',
  'ioredis',
  'kafkajs',
  '@aws-sdk/',
  '@kubernetes/client-node',
];

const errors = [];
const workspaceDirs = [];

for (const base of ['packages', 'apps']) {
  const basePath = join(root, base);
  if (!existsSync(basePath)) {
    continue;
  }
  for (const entry of readdirSync(basePath)) {
    const candidate = join(basePath, entry);
    if (statSync(candidate).isDirectory()) {
      workspaceDirs.push(`${base}/${entry}`);
    }
  }
}

const workspaceNames = new Map();

for (const dir of workspaceDirs) {
  const policy = POLICY[dir];
  const pkgPath = join(root, dir, 'package.json');
  if (!policy) {
    errors.push(`${dir}: workspace package is not registered in scripts/check-boundaries.mjs`);
    continue;
  }
  if (!existsSync(pkgPath)) {
    errors.push(`${dir}: missing package.json`);
    continue;
  }

  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  if (pkg.name !== policy.name) {
    errors.push(`${dir}: package name '${pkg.name}' does not match policy '${policy.name}'`);
  }
  workspaceNames.set(pkg.name, { dir, policy, pkg });

  const deps = Object.keys(pkg.dependencies ?? {}).filter((name) =>
    name.startsWith('@agent-fabric/'),
  );

  for (const dep of deps) {
    if (!policy.allows.includes(dep)) {
      errors.push(`${dir}: dependency '${dep}' is not allowed by the boundary policy`);
    }
    if (pkg.dependencies?.[dep] !== 'workspace:*') {
      errors.push(`${dir}: workspace dependency '${dep}' must use 'workspace:*'`);
    }
  }

  if (dir.startsWith('packages/')) {
    const srcPath = join(root, dir, 'src');
    if (!existsSync(srcPath)) {
      errors.push(`${dir}: missing src directory`);
      continue;
    }

    for (const file of walkTsFiles(srcPath)) {
      const rel = relative(root, file).replaceAll('\\', '/');
      const source = readFileSync(file, 'utf8');
      const specifiers = collectImportSpecifiers(source);

      for (const specifier of specifiers) {
        if (specifier.startsWith('node:')) {
          if (!policy.nodeBuiltins.includes(specifier)) {
            errors.push(`${rel}: Node builtin '${specifier}' is not allowed in this package`);
          }
          continue;
        }

        if (specifier.startsWith('@agent-fabric/')) {
          const segments = specifier.split('/');
          const packageName = `${segments[0]}/${segments[1]}`;
          if (segments.length > 2) {
            errors.push(`${rel}: deep workspace import '${specifier}' is forbidden`);
          }
          if (!policy.allows.includes(packageName)) {
            errors.push(`${rel}: import '${packageName}' is not allowed by the boundary policy`);
          }
          continue;
        }

        if (
          BLOCKED_IN_DOMAIN_PACKAGES.some(
            (blocked) => specifier === blocked || specifier.startsWith(blocked),
          )
        ) {
          errors.push(
            `${rel}: infrastructure dependency '${specifier}' must stay at the composition root`,
          );
        }
      }
    }
  }
}

function walkTsFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(fullPath);
    }
  }
  return files;
}

function collectImportSpecifiers(source) {
  const specifiers = new Set();
  const patterns = [/(?:from\s+|import\s*\()\s*['"]([^'"]+)['"]/g, /import\s+['"]([^'"]+)['"]/g];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      if (match[1]) {
        specifiers.add(match[1]);
      }
    }
  }
  return [...specifiers];
}

const adjacency = new Map();
for (const [name, { pkg }] of workspaceNames) {
  adjacency.set(
    name,
    Object.keys(pkg.dependencies ?? {}).filter((dep) => workspaceNames.has(dep)),
  );
}

const visiting = new Set();
const visited = new Set();
const stack = [];

function visit(name) {
  if (visited.has(name)) {
    return;
  }
  if (visiting.has(name)) {
    const cycleStart = stack.indexOf(name);
    errors.push(`dependency cycle: ${[...stack.slice(cycleStart), name].join(' -> ')}`);
    return;
  }
  visiting.add(name);
  stack.push(name);
  for (const next of adjacency.get(name) ?? []) {
    visit(next);
  }
  stack.pop();
  visiting.delete(name);
  visited.add(name);
}

for (const name of adjacency.keys()) {
  visit(name);
}

if (errors.length > 0) {
  console.error(`Boundary check failed with ${errors.length} violation(s):`);
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(
  `Boundary check passed: ${workspaceDirs.length} workspaces, ${workspaceNames.size} registered packages, 0 cycles.`,
);

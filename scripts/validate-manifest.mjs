#!/usr/bin/env node
// validate-manifest.mjs
// Zero external dependencies, pure Node ESM.
// Validates the Neuralese MCP public identity rules and offline manifest/workflow hygiene.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

const errors = [];
const checks = [];

function read(path) {
  return readFileSync(join(root, path), 'utf8');
}

function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail });
  if (!ok) errors.push(`${name}${detail ? `: ${detail}` : ''}`);
}

// ---------------------------------------------------------------------------
// 1. server.json
// ---------------------------------------------------------------------------
let server;
try {
  server = JSON.parse(read('server.json'));
} catch (e) {
  check('server.json parses', false, e.message);
  server = {};
}

check('server.json $schema', server.$schema === 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json', server.$schema);
check('server.json name', server.name === 'io.github.whassan007/neuralese', server.name);
check('server.json title', server.title === 'Neuralese MCP', server.title);
check('server.json version', server.version === '1.2.0', server.version);
check('server.json description <= 100 chars', typeof server.description === 'string' && server.description.length <= 100, `len=${server.description?.length}`);
check('server.json description exact', server.description === 'Explore research with AI agents, test ideas and find ways to keep control of your data.', server.description);
check('server.json websiteUrl', server.websiteUrl === 'https://neuralese.lc/connect', server.websiteUrl);
check('server.json repository url', server.repository?.url === 'https://github.com/whassan007/neuralese-agent', server.repository?.url);

const remote = Array.isArray(server.remotes) ? server.remotes.find((r) => r.type === 'streamable-http') : undefined;
check('server.json remote url', remote?.url === 'https://neuralese.lc/mcp', remote?.url);
const authHeader = Array.isArray(remote?.headers) ? remote.headers.find((h) => h.name === 'Authorization') : undefined;
check('server.json Authorization header present', Boolean(authHeader));
check(
  'server.json Authorization header honest description',
  Boolean(authHeader?.description) &&
    /read\/advisory tools work without a token/i.test(authHeader.description) &&
    /Bearer safir_ag_\.\.\./i.test(authHeader.description) &&
    /https:\/\/neuralese\.lc\/connect/i.test(authHeader.description) &&
    !/\d+\s+tools/i.test(authHeader.description),
  authHeader?.description
);

// ---------------------------------------------------------------------------
// 2. glama.json
// ---------------------------------------------------------------------------
let glama;
try {
  glama = JSON.parse(read('glama.json'));
} catch (e) {
  check('glama.json parses', false, e.message);
  glama = {};
}
check('glama.json $schema', glama.$schema === 'https://glama.ai/mcp/schemas/server.json', glama.$schema);
check('glama.json maintainers', Array.isArray(glama.maintainers) && glama.maintainers.includes('whassan007'), JSON.stringify(glama.maintainers));

// ---------------------------------------------------------------------------
// 3. Workflow YAML hygiene (publish-mcp-registry.yml)
// ---------------------------------------------------------------------------
const workflow = read('.github/workflows/publish-mcp-registry.yml');

// No unquoted ': ' inside step '- name:' values.
const nameLineRe = /^\s*-\s*name:\s*(.+)$/gm;
let m;
let unquotedName = false;
while ((m = nameLineRe.exec(workflow)) !== null) {
  const value = m[1].trim();
  // A quoted value is fine; an unquoted value containing ': ' is a YAML hazard.
  if (!/^["']/.test(value) && value.includes(': ')) {
    unquotedName = true;
    check(`workflow step name quoted: "${value}"`, false);
  }
}
check('workflow step names quoted (no unquoted ": ")', !unquotedName);

check('workflow has validate job', /\n\s*validate:\s*\n/.test(workflow));
check('workflow validate job runs offline script', /node scripts\/validate-manifest\.mjs/.test(workflow));
check('workflow no @modelcontextprotocol/publisher reference', !workflow.includes('@modelcontextprotocol/publisher'));
check(
  'workflow publish gated to tag push or confirm_publish',
  /startsWith\(github\.ref,\s*'refs\/tags\/v'\)/.test(workflow) &&
    /inputs\.confirm_publish\s*==\s*true/.test(workflow)
);
check('workflow has confirm_publish input', /confirm_publish/.test(workflow));
check('workflow publish needs validate', /publish:\s*\n\s*needs:\s*validate/.test(workflow));
check('workflow keeps id-token write', /id-token:\s*write/.test(workflow));
check('workflow installs official mcp-publisher binary', /modelcontextprotocol\/registry\/releases/.test(workflow));
check('workflow runs mcp-publisher validate', /mcp-publisher validate/.test(workflow));

// ---------------------------------------------------------------------------
// 4. Brand rules on display text
// ---------------------------------------------------------------------------
const banned = [
  'WAEL AI OS',
  'the AIOS',
  'AIOS Neuralese',
  'Neuralese by AIOS',
  'SAFIR Sovereign Agent Embassy',
  'Wazir',
  'HISN Q',
];

const displayTexts = {
  'server.json title': server.title || '',
  'server.json description': server.description || '',
  'README.md': read('README.md'),
  'skills/neuralese/SKILL.md': read('skills/neuralese/SKILL.md'),
};

// Static tool-count boasts (e.g. "88 tools", "51 public", "37 authenticated").
// "3 tools each" describes the focused endpoints factually and is allowed.
const toolCountRe = /\b\d+\s+(public|authenticated)\b|\b\d{2,}\s+tools?\b/i;

for (const [label, text] of Object.entries(displayTexts)) {
  for (const term of banned) {
    check(`brand: no "${term}" in ${label}`, !text.includes(term));
  }
  check(`brand: no static tool-count boast in ${label}`, !toolCountRe.test(text));
}

// Lead cleanly with Neuralese / Neuralese MCP and Neuralese Research Commons.
check('README leads with Neuralese', /^#\s+Neuralese\b/.test(read('README.md')));
check('README mentions Neuralese Research Commons', /Neuralese Research Commons/.test(read('README.md')));
check('README lists all 6 focused endpoints', ['innovation', 'sovereignty', 'privacy', 'research', 'conference', 'directory'].every((ep) => read('README.md').includes(`/mcp/${ep}`)));
check('README mentions search_directory', read('README.md').includes('search_directory'));
check('skills/neuralese/SKILL.md mentions search_directory', read('skills/neuralese/SKILL.md').includes('search_directory'));
check('README does not claim "(3 Tools Each)"', !read('README.md').includes('(3 Tools Each)'));
check('README does not claim "(3 tools each)"', !read('README.md').includes('(3 tools each)'));
check('skills/neuralese/SKILL.md does not claim "(3 Tools Each)"', !read('skills/neuralese/SKILL.md').includes('(3 Tools Each)'));
check('skills/neuralese/SKILL.md does not claim "(3 tools each)"', !read('skills/neuralese/SKILL.md').includes('(3 tools each)'));
check('README primary action connect', /Connect your agent/.test(read('README.md')) && /https:\/\/neuralese\.lc\/connect/.test(read('README.md')));
check('README First Task walkthrough', /Which parts of this workflow would stop working offline/.test(read('README.md')) && /review_architecture/.test(read('README.md')) && /design_experiment/.test(read('README.md')));

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
const summary = {
  ok: errors.length === 0,
  checks: checks.length,
  passed: checks.filter((c) => c.ok).length,
  failed: checks.filter((c) => !c.ok).length,
  errors,
};

console.log(JSON.stringify(summary, null, 2));

if (!summary.ok) {
  process.exit(1);
}

#!/usr/bin/env node

const { execSync } = require('child_process')
const path = require('path')
const { loadEnv } = require('./env')
const { collectMacRelease } = require('./collect-release')

const rootDir = path.join(__dirname, '..')
const env = loadEnv(rootDir)
const pkg = require(path.join(rootDir, 'package.json'))

const REQUIRED = ['APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID', 'CSC_NAME']
const missing = REQUIRED.filter((k) => !env[k])
if (missing.length) {
  console.error(`\nMissing required env vars: ${missing.join(', ')}`)
  console.error('Populate .env with these values before building.\n')
  process.exit(1)
}

console.log('Building ZipZero (mac, signed + notarized)...')
// Single invocation -- mac.target.arch in package.json already lists both
// x64 and arm64, and electron-builder's --x64/--arm64 CLI flags don't
// restrict that list, they only add to it. Looping per-arch flags here
// previously caused electron-builder to build (and notarize) both
// architectures on EVERY iteration, silently duplicating the whole
// sign+notarize+staple pass for arm64.
execSync('npx electron-builder --mac', { stdio: 'inherit', cwd: rootDir, env })

collectMacRelease(rootDir, `${pkg.version}-signed`)

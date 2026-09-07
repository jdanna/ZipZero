#!/usr/bin/env node

const { execSync } = require('child_process')
const path = require('path')
const { collectMacRelease } = require('./collect-release')

const rootDir = path.join(__dirname, '..')
const pkg = require(path.join(rootDir, 'package.json'))

// Unsigned build: skip .env entirely and strip Apple credentials from the
// child's environment so build/notarize.js's presence check can't fire and
// attempt a real notarization submission against an unsigned app.
const env = { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' }
delete env.APPLE_ID
delete env.APPLE_APP_SPECIFIC_PASSWORD
delete env.APPLE_TEAM_ID

console.log('Building ZipZero (mac, unsigned)...')
execSync(
  'npx electron-builder --mac --config.mac.identity=null --config.mac.hardenedRuntime=false',
  { stdio: 'inherit', cwd: rootDir, env }
)

collectMacRelease(rootDir, pkg.version)

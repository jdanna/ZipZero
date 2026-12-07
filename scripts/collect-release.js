const fs = require('fs')
const path = require('path')

function findFile(dir, predicate) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'releases') continue
      const found = findFile(full, predicate)
      if (found) return found
    } else if (predicate(entry.name)) {
      return full
    }
  }
  return null
}

// Copies the built arm64/x64 DMGs out of dist/ into dist/releases/<releaseSubdir>/
// alongside a manifest.json, so the finished installers are easy to find
// among electron-builder's other output (unpacked .app bundles, blockmaps, etc).
function collectMacRelease(rootDir, releaseSubdir) {
  const distDir = path.join(rootDir, 'dist')
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'))
  const releaseDir = path.join(distDir, 'releases', releaseSubdir)

  // Match on the current version: dist/ keeps DMGs from earlier builds.
  const arm64Dmg = findFile(distDir, (f) => f.endsWith(`-${pkg.version}-arm64.dmg`))
  const x64Dmg = findFile(distDir, (f) => f.endsWith(`-${pkg.version}.dmg`))

  const missing = [!arm64Dmg && 'arm64 DMG', !x64Dmg && 'x64 DMG'].filter(Boolean)
  if (missing.length) {
    console.error(`\nMissing artifacts: ${missing.join(', ')}`)
    process.exit(1)
  }

  fs.mkdirSync(releaseDir, { recursive: true })
  for (const file of [arm64Dmg, x64Dmg]) {
    fs.copyFileSync(file, path.join(releaseDir, path.basename(file)))
  }

  const manifest = {
    version: pkg.version,
    arm64: path.basename(arm64Dmg),
    x64: path.basename(x64Dmg),
  }
  fs.writeFileSync(path.join(releaseDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')

  console.log(`\nRelease → dist/releases/${releaseSubdir}/`)
  console.log(`  ${path.basename(arm64Dmg)}`)
  console.log(`  ${path.basename(x64Dmg)}`)
  console.log('  manifest.json')
}

module.exports = { collectMacRelease }

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

// Fallback safe DATABASE_URL so first deploy never crashes even if env var is omitted
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'file:../data/portal.db'
  console.log(`DATABASE_URL not set; using default: ${process.env.DATABASE_URL}`)
}

// Ensure SQLite parent directory exists
if (process.env.DATABASE_URL.startsWith('file:')) {
  let filePath = process.env.DATABASE_URL.slice(5)
  if (!path.isAbsolute(filePath)) {
    filePath = path.resolve(process.cwd(), 'prisma', filePath)
  }
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true })
  console.log(`Ensured SQLite directory exists: ${dir}`)
}

function runNode(scriptPath, args = []) {
  const res = spawnSync(process.execPath, [scriptPath, ...args], {
    stdio: 'inherit',
    env: process.env,
  })
  if (res.error) {
    console.error(`Failed to execute ${scriptPath}:`, res.error)
    process.exit(1)
  }
  if (res.status !== 0) {
    process.exit(res.status || 1)
  }
}

const prismaCli = path.join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js')
const nextCli = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next')
const seedScript = path.join(process.cwd(), 'prisma', 'seed.js')

runNode(prismaCli, ['db', 'push', '--skip-generate'])
runNode(seedScript)

const port = process.env.PORT || '3000'
const host = process.env.HOSTNAME || '0.0.0.0'
console.log(`Starting Next.js server on http://${host}:${port}`)
runNode(nextCli, ['start', '-H', host, '-p', port])

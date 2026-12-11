const fs = require('fs')
const path = require('path')
const { spawnSync, spawn } = require('child_process')

// Fallback safe DATABASE_URL so first deploy never crashes even if env var is omitted
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'file:../data/portal.db'
  console.log(`[boot] DATABASE_URL not set; using default: ${process.env.DATABASE_URL}`)
}

// Ensure SQLite parent directory exists
if (process.env.DATABASE_URL.startsWith('file:')) {
  let filePath = process.env.DATABASE_URL.slice(5)
  if (!path.isAbsolute(filePath)) {
    filePath = path.resolve(process.cwd(), 'prisma', filePath)
  }
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true })
  console.log(`[boot] Ensured SQLite directory exists: ${dir}`)
}

function runSync(scriptPath, args = []) {
  const res = spawnSync(process.execPath, [scriptPath, ...args], {
    stdio: 'inherit',
    env: process.env,
  })
  if (res.error) {
    console.error(`[boot] Failed to execute ${scriptPath}:`, res.error)
    process.exit(1)
  }
  if (res.status !== 0) {
    console.error(`[boot] Command exited with code ${res.status}: ${scriptPath} ${args.join(' ')}`)
    process.exit(res.status || 1)
  }
}

const prismaCli = path.join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js')
const nextCli = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next')
const seedScript = path.join(process.cwd(), 'prisma', 'seed.js')

console.log('[boot] 1/3 Pushing Prisma schema to SQLite...')
runSync(prismaCli, ['db', 'push', '--skip-generate'])

console.log('[boot] 2/3 Running seed...')
runSync(seedScript)

// Always bind to 0.0.0.0 (never use process.env.HOSTNAME, which Docker sets to container ID)
const port = process.env.PORT || '3000'
const bindHost = process.env.BIND_HOST || '0.0.0.0'
console.log(`[boot] 3/3 Starting Next.js on http://${bindHost}:${port} (basePath=${process.env.NEXT_PUBLIC_BASE_PATH || '/'})`)

const child = spawn(process.execPath, [nextCli, 'start', '-H', bindHost, '-p', port], {
  stdio: 'inherit',
  env: process.env,
})

process.on('SIGTERM', () => child.kill('SIGTERM'))
process.on('SIGINT', () => child.kill('SIGINT'))
child.on('exit', (code) => process.exit(code ?? 0))

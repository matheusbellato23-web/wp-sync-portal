const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')

const prisma = new PrismaClient()

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@webco.com.br').trim().toLowerCase()
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@2026'
  const adminName = process.env.ADMIN_NAME || 'Shirlei'

  const existingUser = await prisma.user.findUnique({ where: { email: adminEmail } })
  if (!existingUser) {
    const hashedPassword = await bcrypt.hash(adminPassword, 10)
    await prisma.user.create({
      data: {
        email: adminEmail,
        name: adminName,
        password: hashedPassword,
        role: 'ADMIN',
        onboardingDismissed: false,
      },
    })
    console.log(`Seeded initial admin user: ${adminEmail} (${adminName})`)
  } else if (existingUser.name === 'Redação' && !process.env.ADMIN_NAME) {
    await prisma.user.update({
      where: { id: existingUser.id },
      data: { name: 'Shirlei' },
    })
  }

  const existingConfig = await prisma.syncConfig.findUnique({ where: { id: 'default' } })
  if (!existingConfig) {
    const rawAuthor = process.env.WP_SOURCE_AUTHOR_ID
    const parsedAuthor = rawAuthor ? parseInt(rawAuthor, 10) : 959
    await prisma.syncConfig.create({
      data: {
        id: 'default',
        portalName: 'Sync Editorial',
        sourceUrl: (process.env.WP_SOURCE_URL || 'https://www.brasilrealnews.com.br').replace(/\/+$/, ''),
        sourceName: 'Brasil Real News (BRN)',
        sourceDefaultAuthorId: Number.isNaN(parsedAuthor) ? 959 : parsedAuthor,
        targetUrl: (process.env.WP_TARGET_URL || 'https://www.rabihnews.com.br').replace(/\/+$/, ''),
        targetName: 'Rabih News (RN)',
        targetUsername: process.env.WP_TARGET_USERNAME || '',
        targetAppPassword: process.env.WP_TARGET_APP_PASSWORD || '',
        defaultStatus: 'draft',
        defaultDateMode: 'now',
        rehostInlineImages: true,
        fallbackCategoryId: 1,
        alwaysIncludeFallback: true,
        syncTags: true,
        categoryMappingJson: '{}',
        autoSyncEnabled: false,
        autoSyncIntervalMinutes: 15,
        autoSyncLookbackHours: 48,
        autoSyncDurationPreset: '7d',
        autoSyncExpiresAt: null,
      },
    })
    console.log('Seeded default SyncConfig (BRN -> RabihNews)')
  } else if (!existingConfig.autoSyncEnabled && !existingConfig.autoSyncLastRunAt && existingConfig.defaultStatus === 'publish') {
    await prisma.syncConfig.update({
      where: { id: 'default' },
      data: { defaultStatus: 'draft' },
    })
  }

  // Recover any batches interrupted by a container restart or redeploy
  const staleBatches = await prisma.syncBatch.findMany({
    where: { status: { in: ['RUNNING', 'QUEUED'] } },
    select: { id: true, name: true },
  })
  if (staleBatches.length > 0) {
    const staleIds = staleBatches.map((b) => b.id)
    await prisma.syncBatchItem.updateMany({
      where: { batchId: { in: staleIds }, status: 'PROCESSING' },
      data: { status: 'PENDING', errorMessage: null },
    })
    await prisma.syncBatch.updateMany({
      where: { id: { in: staleIds } },
      data: { status: 'PAUSED' },
    })
    await prisma.syncLog.create({
      data: {
        type: 'BATCH',
        level: 'WARN',
        message: `${staleBatches.length} lote(s) interrompido(s) por reinicialização do servidor foram pausados com segurança e podem ser retomados em Lotes & Fila.`,
      },
    })
    console.log(`[seed] Recovered ${staleBatches.length} interrupted batch(es) -> PAUSED`)
  }
}

main()
  .catch((e) => {
    console.error('Seed error:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

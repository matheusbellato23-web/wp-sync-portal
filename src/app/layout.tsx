import type { Metadata, Viewport } from 'next'
import './globals.css'
import PortalShell from '@/components/PortalShell'

export const metadata: Metadata = {
  title: 'Sync Editorial — Automação e Replicação WordPress',
  description:
    'Portal de varredura, edição e replicação automática de matérias entre portais WordPress.',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0038a8',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Archivo:wght@400;500;600;700&family=Source+Serif+4:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans min-h-screen bg-slate-100 text-foreground">
        <PortalShell>{children}</PortalShell>
      </body>
    </html>
  )
}

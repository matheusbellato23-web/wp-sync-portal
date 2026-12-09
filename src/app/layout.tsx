import type { Metadata, Viewport } from 'next'
import { Archivo, Archivo_Black, Source_Serif_4 } from 'next/font/google'
import './globals.css'
import PortalShell from '@/components/PortalShell'

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-archivo',
  display: 'swap',
})

const archivoBlack = Archivo_Black({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-archivo-black',
  display: 'swap',
})

const sourceSerif = Source_Serif_4({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-source-serif',
  display: 'swap',
})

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
    <html
      lang="pt-BR"
      className={`${archivo.variable} ${archivoBlack.variable} ${sourceSerif.variable}`}
    >
      <body className="font-sans min-h-screen bg-slate-100 text-foreground">
        <PortalShell>{children}</PortalShell>
      </body>
    </html>
  )
}

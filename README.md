# Sync Editorial — Portal de Automação e Replicação WordPress

Portal web desenvolvido em **Next.js 14 + Prisma + SQLite + TipTap** para varredura, edição visual/HTML, envio em lote e replicação automática (**Auto-Sync**) de matérias entre dois sites WordPress — pré-configurado para **Brasil Real News (BRN)** → **Rabih News (RN)**, mas reutilizável para qualquer par de WordPress.

---

## Principais Recursos

- **Varredura Inteligente**: Filtra matérias por período (preset pronto **"Novembro até ontem"**), autor (padrão `Redação BRN`, ID `959`), categoria, busca e status.
- **Proteção Anti-Duplicidade**: Cruza histórico local SQLite + posts reais do WordPress destino (por slug, título normalizado e similaridade) marcando automaticamente o que já existe no destino.
- **Editor Visual & Código HTML (padrão Lavras Notícias)**:
  - Editor TipTap completo (títulos, fontes, tamanhos 9px–32px, cores, alinhamento, imagens flutuantes esquerda/direita com legenda, vídeos/embeds e botão **Fonte 10px**).
  - Botão **Código HTML** para edição direta do HTML antes da replicação.
  - Pré-visualização ao vivo.
- **Data e Hora de Brasília (`America/Sao_Paulo`)**:
  - **Padrão: hora do envio (agora)**, com campo personalizável e atalhos rápidos (**Usar agora** e **Data original do BRN**).
  - Datas futuras agendam automaticamente a publicação (`status: future`) no WordPress destino.
- **Re-hospedagem de Mídias**: Envia automaticamente a imagem destacada e (configurável, padrão ativo) todas as imagens internas do texto para a biblioteca de mídia do destino, limpando `srcset` do domínio antigo.
- **Lotes em Background**: Coleta todas as matérias pendentes de um período em 1 clique e processa em fila persistente com progresso em tempo real, cancelamento e botão de reenvio apenas para erros.
- **Auto-Sync Contínuo**: Monitora novas matérias na origem a cada X minutos e replica automaticamente para o destino (também suporta disparo via cron externo em `POST /api/cron/sync`).

---

## 1. Como Gerar a Senha de Aplicativo no WordPress Destino

A REST API oficial do WordPress **não aceita a senha normal de login do `/wp-admin`**; ela exige uma **Application Password** (nativa do WordPress, sem plugin):

1. Acesse `https://www.rabihnews.com.br/wp-admin` com o usuário que publicará as matérias (ex.: `kenner.wilk@gmail.com`).
2. No menu lateral, clique em **Usuários → Perfil**.
3. Role até a seção **Senhas de aplicativo (Application Passwords)**.
4. Em *Nome da nova senha de aplicativo*, digite `Sync Editorial` e clique em **Adicionar nova senha de aplicativo**.
5. Copie a senha gerada (ex.: `xxxx xxxx xxxx xxxx xxxx xxxx`) e cole na tela **Configurações** do portal (ou na variável `WP_TARGET_APP_PASSWORD` no Coolify).
6. Clique em **Testar Conexões** para confirmar que o usuário tem permissão de publicar e subir imagens.

---

## 2. Rodando Localmente

```bash
npm install
npm run dev
```

Acesse `http://localhost:3000/login`.

- **Login inicial padrão** (definido em `.env`):
  - E-mail: `admin@webco.com.br`
  - Senha: `Admin@2026` *(altere em Configurações ou via variáveis de ambiente em produção)*

---

## 3. Deploy no Coolify (Docker + Volume Persistente)

O projeto inclui um `Dockerfile` multi-stage pronto para o Coolify.

1. Crie um novo recurso no **Coolify** apontando para o repositório GitHub (Build Pack: **Dockerfile**).
2. Configure as **Variáveis de Ambiente**:
   - `DATABASE_URL=file:/app/data/portal.db`
   - `JWT_SECRET=<gere-uma-chave-longa-aleatoria>`
   - `ADMIN_EMAIL=<email-da-cliente-ou-webco>`
   - `ADMIN_PASSWORD=<senha-forte>`
   - `ADMIN_NAME=Redação`
   - `WP_SOURCE_URL=https://www.brasilrealnews.com.br`
   - `WP_SOURCE_AUTHOR_ID=959`
   - `WP_TARGET_URL=https://www.rabihnews.com.br`
   - `WP_TARGET_USERNAME=<usuario-ou-email-do-rabihnews>`
   - `WP_TARGET_APP_PASSWORD=<application-password-gerada-no-wp>`
   - `CRON_SECRET=<opcional-token-para-cron-externo>`
3. **Importante — Persistência do SQLite**: Em **Storages / Persistent Volumes** no Coolify, adicione um volume montado em:
   - Destination Path: `/app/data`
   - *(Opcional)* Outro volume em `/app/public/uploads` caso editem muitas capas locais.
4. Faça o **Deploy** e acesse pelo domínio configurado com HTTPS.

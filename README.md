# Band Setlist

App colaborativo para bandas escolherem o repertório a partir do catálogo Cifra Club (top 828 músicas). Cada integrante entra com um **código de 6 caracteres**, marca músicas no Picker e todos acompanham o **consenso** e **matches** em tempo real.

## Requisitos

- Node.js 18+

## Instalação e uso

```bash
cd band-setlist
cp .env.example .env
npm install
npm run init-db
npm start
```

Abra [http://localhost:3456](http://localhost:3456).

### Fluxo

1. **Criar banda** — nome da banda, seu nome (admin) e opcionalmente outros integrantes.
2. **Compartilhar código** — no painel da banda, copie o link de convite.
3. **Entrar** — cada integrante usa o código e escolhe o próprio nome na lista.
4. **Picker** — marque músicas (✓ Escolhida, ? Talvez, ✗ Jamais). Salva automaticamente.
5. **Consenso** — veja quem escolheu o quê e músicas com **match** (2+ integrantes).

No **painel da banda**, o admin pode **renomear**, **adicionar** e **remover** integrantes (exceto a si mesmo).

## Migração do projeto setlist

Para importar as listas antigas (`setlist/lists/*.json`) em uma banda **Demo** com código fixo `DEMOSB`:

```bash
npm run migrate
```

Depois entre com o código `DEMOSB` em http://localhost:3456.

## Atualizar catálogo

O catálogo está em `data/default.json`. Para regenerar a partir do HTML do Cifra Club (no projeto original ou copiado em `scripts/`):

```bash
node scripts/extract-from-cifraclub.js caminho/para/cifraclub_picker.html
```

## API (resumo)

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/catalog` | Catálogo de músicas |
| POST | `/api/bands` | Criar banda |
| GET | `/api/bands/by-code/:code` | Banda + integrantes + status |
| GET/PUT | `/api/bands/:id/picks/:memberId` | Votos do integrante |
| GET | `/api/bands/:id/consensus` | Agregação e matches |
| GET/PUT | `/api/bands/:id/blocked-artists` | Artistas bloqueados por banda |

Banco: **libSQL** — local em `data/setlist.db` ou remoto no [Turso](https://turso.tech).

## Deploy (GitHub + Vercel + Turso)

### 1. Banco Turso (produção)

```bash
turso auth login
turso db create band-setlist
turso db show band-setlist --url
turso db tokens create band-setlist
npm run init-db   # com TURSO_DATABASE_URL e TURSO_AUTH_TOKEN no .env
```

### 2. Variáveis na Vercel

| Variável | Valor |
|----------|--------|
| `TURSO_DATABASE_URL` | `libsql://...` do Turso |
| `TURSO_AUTH_TOKEN` | token do Turso |

### 3. Publicar

```bash
gh repo create band-setlist --public --source=. --remote=origin --push
vercel link
vercel env add TURSO_DATABASE_URL production
vercel env add TURSO_AUTH_TOKEN production
vercel --prod
```

Conecte o repositório `webereaugusto/band-setlist` no dashboard Vercel para deploy automático a cada push.

## Estrutura

```
band-setlist/
  api/             # Entrada serverless (Vercel)
  server/          # Express + libSQL
  public/          # SPA (rotas hash)
  data/            # default.json + setlist.db (local)
  scripts/         # migrate, init-db, extract
```

Porta padrão: **3456** (`PORT` no ambiente para alterar).

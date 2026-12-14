# DocFlow API (`docflow-api`)

Backend RESTful independente do **DocFlow** (extraído e adaptado da versão `2.0.1`), estruturado para rodar em arquitetura **Serverless na Vercel**, conectado ao **PostgreSQL no Neon** via **Sequelize ORM** e autenticado com **JWT**, pronto para integração com o **Frontend PWA**.

## Stack Tecnológica

- **Runtime & Framework:** Node.js (`>= 20`) + Express
- **ORM & Banco de Dados:** Sequelize + PostgreSQL (Neon) com `pg` e `pg-hstore`
- **Autenticação & Segurança:** `jsonwebtoken`, `bcryptjs`, `crypto` nativo (`aes-256-gcm`), `cors`
- **Validação & Upload:** `express-validator`, `multer` (`memoryStorage`)
- **E-mail (Opcional):** `nodemailer`
- **Hospedagem:** Vercel Serverless Functions

---

## Estrutura de Diretórios

```text
docflow-api/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── vercel.json
├── app.js
├── config/
│   └── database.js
├── models/
│   ├── index.js
│   ├── Empresa.js
│   ├── Cliente.js
│   ├── Processo.js
│   ├── DocumentoChecklist.js
│   └── LembreteEnviado.js
├── services/
│   ├── cryptoService.js
│   ├── empresaService.js
│   ├── clienteService.js
│   └── processoService.js
├── middlewares/
│   ├── authMiddleware.js
│   ├── uploadMiddleware.js
│   └── errorMiddleware.js
├── controllers/
│   ├── authController.js
│   ├── empresaController.js
│   ├── clienteController.js
│   ├── processoController.js
│   ├── documentoController.js
│   └── lembreteController.js
└── routes/
    ├── authRoutes.js
    ├── empresaRoutes.js
    ├── clienteRoutes.js
    ├── processoRoutes.js
    ├── documentoRoutes.js
    ├── lembreteRoutes.js
    └── uploadRoutes.js
```

---

## Modelagem de Dados e Relacionamentos (5 Entidades)

Definidos em [`models/index.js`](models/index.js):

- **`Empresa` (`1:N`) `Cliente`** (`empresaId`, `onDelete: 'CASCADE'`): conta corporativa (tenant) com CNPJ/e-mail únicos, plano (`GRATIS` | `PRO`) e tokens de recuperação de senha.
- **`Cliente` (`1:N`) `Processo`** (`clienteId`, `onDelete: 'CASCADE'`): clientes vinculados à empresa (CPF opcional).
- **`Processo` (`1:N`) `DocumentoChecklist`** (`processoId`, `onDelete: 'CASCADE'`): processos de coleta com `tokenAcesso` (UUID v4 público) e status (`EM_ANDAMENTO` | `CONCLUIDO`).
- **`Processo` (`1:N`) `LembreteEnviado`** (`processoId`, `onDelete: 'CASCADE'`): registro de lembretes disparados para documentos pendentes (Plano Pro).

> O `defaultScope` de `DocumentoChecklist` omite `arquivoConteudo` nas listagens JSON para evitar trafegar buffers binários cifrados desnecessariamente; o escopo `comConteudo` é carregado apenas na rota de download decifrado.

---

## Endpoints da API

> Rotas privadas exigem `Authorization: Bearer <token>`.

### Healthcheck
- `GET /` — Informações da API
- `GET /health` — Status de disponibilidade

### Autenticação e Conta (`/auth`)
- `POST /auth/register` — Cadastra empresa e retorna `{ token, user, empresa }`
- `POST /auth/login` — Autentica e retorna `{ token, user, empresa, usoPlano }`
- `GET /auth/me` *(JWT)* — Valida o token atual e retorna `{ user, empresa, usoPlano }`
- `PUT /auth/me` *(JWT)* — Atualiza dados cadastrais da empresa
- `PUT /auth/password` *(JWT)* — Altera a senha validando a senha atual
- `DELETE /auth/me` *(JWT)* — Exclui a conta mediante confirmação de senha
- `POST /auth/forgot-password` — Gera token de redefinição (persistido no Postgres) e envia e-mail SMTP se configurado
- `GET /auth/reset-password/:token` — Valida se o token de redefinição está ativo
- `POST /auth/reset-password/:token` — Redefine a senha com o token
- `GET /auth/planos` *(JWT)* — Retorna planos disponíveis e consumo atual
- `POST /auth/planos/assinar` *(JWT)* — Ativa Plano Pro
- `POST /auth/planos/cancelar` *(JWT)* — Retorna para o Plano Gratuito

### CRUD Completo das Entidades
- **Empresas (`/empresas`)** *(JWT em leitura/edição/exclusão)*:
  - `GET /empresas`, `GET /empresas/:id`, `POST /empresas`, `PUT /empresas/:id`, `DELETE /empresas/:id`
- **Clientes (`/clientes`)** *(JWT)*:
  - `GET /clientes?busca=`, `GET /clientes/:id`, `POST /clientes`, `PUT /clientes/:id`, `DELETE /clientes/:id`
- **Processos (`/processos`)** *(JWT)*:
  - `GET /processos?busca=&status=&ordem=`, `GET /processos/:id`, `POST /processos`, `PUT /processos/:id`, `DELETE /processos/:id`
  - Sub-rotas: `GET/POST /processos/:id/documentos`, `PUT/DELETE /processos/:id/documentos/:documentoId`, `GET /processos/:id/documentos/:documentoId/download`, `POST /processos/:id/documentos/:documentoId/rejeitar`, `GET/POST /processos/:id/lembretes`, `DELETE /processos/:id/lembretes/:lembreteId`
- **Documentos (`/documentos`)** *(JWT)*:
  - `GET /documentos?processoId=&status=`, `GET /documentos/:id`, `POST /documentos`, `PUT /documentos/:id`, `DELETE /documentos/:id`, `GET /documentos/:id/download`, `POST /documentos/:id/rejeitar`
- **Lembretes (`/lembretes`)** *(JWT)*:
  - `GET /lembretes?processoId=`, `GET /lembretes/:id`, `POST /lembretes`, `PUT /lembretes/:id`, `DELETE /lembretes/:id`

### Portal Público de Upload (`/upload`)
- `GET /upload/:token` — Retorna os metadados do processo e checklist pendente para o cliente enviar arquivos sem login
- `POST /upload/:token` — Recebe `multipart/form-data` (`documentoId` + `arquivo`), cifra com AES-256-GCM e conclui o processo automaticamente ao receber o último documento

---

## Como Rodar Localmente

1. **Instale as dependências:**
   ```bash
   npm install
   ```

2. **Configure as variáveis de ambiente:**
   Copie `.env.example` para `.env` e preencha os valores (em especial a `DATABASE_URL` do Neon):
   ```env
   DATABASE_URL="postgresql://usuario:senha@ep-seu-endpoint.region.aws.neon.tech/neondb?sslmode=require"
   JWT_SECRET="sua_chave_jwt_secreta"
   JWT_EXPIRES_IN="24h"
   ENCRYPTION_KEY="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
   BASE_URL="http://localhost:5173"
   FRONTEND_URL="http://localhost:5173"
   PORT=3000
   NODE_ENV="development"
   ```

3. **Inicie o servidor:**
   ```bash
   npm run dev
   ```
   *(Ou `npm start` para execução sem watch mode.)*

---

## Deploy na Vercel

1. Suba o repositório `docflow-api` no GitHub (garantindo que `.env` **não** seja commitado — já está no `.gitignore`).
2. Importe o projeto na **Vercel**.
3. Configure as **Environment Variables** na Vercel:
   - `DATABASE_URL` (string de conexão do Neon com `?sslmode=require`)
   - `JWT_SECRET`
   - `ENCRYPTION_KEY` (64 caracteres hexadecimais = 32 bytes)
   - `FRONTEND_URL` e `BASE_URL` (URL do seu Frontend PWA em produção)
   - `NODE_ENV=production`
   - *(Opcional)* `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
4. Faça o deploy — o [`vercel.json`](vercel.json) já roteia todas as rotas para [`app.js`](app.js) e as tabelas são sincronizadas automaticamente no Neon na primeira requisição.

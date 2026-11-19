require('dotenv').config();
const express = require('express');
const cors = require('cors');

const cryptoService = require('./services/cryptoService');
const { syncDatabase } = require('./models');
const { notFoundHandler, errorHandler } = require('./middlewares/errorMiddleware');

const authRoutes = require('./routes/authRoutes');
const empresaRoutes = require('./routes/empresaRoutes');
const clienteRoutes = require('./routes/clienteRoutes');
const processoRoutes = require('./routes/processoRoutes');
const documentoRoutes = require('./routes/documentoRoutes');
const lembreteRoutes = require('./routes/lembreteRoutes');
const uploadRoutes = require('./routes/uploadRoutes');

// CB-11: Valida a chave de criptografia AES-256-GCM (32 bytes) na inicialização
if (process.env.ENCRYPTION_KEY) {
  cryptoService.obterChaveCriptografia();
} else {
  console.warn(
    '[DocFlow API] Aviso: ENCRYPTION_KEY não definida no ambiente. A criptografia AES-256-GCM falhará até que a variável seja configurada.'
  );
}

const app = express();

// Necessário atrás de proxies reversos / Vercel Edge
app.set('trust proxy', 1);

// Configuração explícita de CORS e Preflight OPTIONS (crítico para Vercel + PWA)
const corsOptions = {
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'Accept',
    'Origin',
    'X-Requested-With'
  ],
  optionsSuccessStatus: 200
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Parsers de requisição JSON e urlencoded
app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: true, limit: '6mb' }));

// Garante resposta imediata 200 em preflight OPTIONS antes do sync e do authMiddleware
app.use(async (req, res, next) => {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  try {
    await syncDatabase();
    return next();
  } catch (err) {
    return next(err);
  }
});

// Rota raiz / healthcheck da API
app.get('/', (req, res) => {
  res.status(200).json({
    sucesso: true,
    message: 'DocFlow API em operação.',
    servico: 'DocFlow API',
    versao: '2.0.1',
    ambiente: process.env.NODE_ENV || 'development'
  });
});

app.get('/health', (req, res) => {
  res.status(200).json({
    sucesso: true,
    message: 'API saudável.',
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

// Registro de rotas RESTful completas para todas as entidades e autenticação
app.use('/auth', authRoutes);
app.use('/empresas', empresaRoutes);
app.use('/clientes', clienteRoutes);
app.use('/processos', processoRoutes);
app.use('/documentos', documentoRoutes);
app.use('/lembretes', lembreteRoutes);
app.use('/upload', uploadRoutes);

// Middlewares de 404 e Tratamento Central de Erros em JSON
app.use(notFoundHandler);
app.use(errorHandler);

// Executa o servidor HTTP apenas localmente (fora da Vercel)
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  syncDatabase()
    .then(() => {
      app.listen(PORT, () => {
        console.log('=====================================================');
        console.log(`🚀 DocFlow API em execução: http://localhost:${PORT}`);
        console.log(`📂 Ambiente: ${process.env.NODE_ENV || 'development'}`);
        console.log('=====================================================');
      });
    })
    .catch((err) => {
      console.error('[DocFlow API] Erro ao sincronizar banco Neon:', err);
      process.exit(1);
    });
}

module.exports = app;

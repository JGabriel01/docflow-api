const multer = require('multer');

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/x-pdf',
  'image/jpeg',
  'image/jpg',
  'image/png'
];

const ALLOWED_EXT_REGEX = /\.(pdf|jpe?g|png)$/i;

// 4.5 MB recomendados para Vercel Serverless Functions (limite de payload da Vercel é 4.5 MB);
// mantemos validação explícita configurável via variável ou 5 MB conforme especificação v2.0.1.
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Configuração do Multer exclusivamente em memória (memoryStorage - RN-09).
 * Nenhum arquivo enviado pelo cliente é salvo no sistema de arquivos local,
 * garantindo compatibilidade total com Serverless (Vercel) e criptografia AES-256-GCM em buffer.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES
  },
  fileFilter: (req, file, cb) => {
    const mimeOk = ALLOWED_MIME_TYPES.includes(file.mimetype);
    const extOk = ALLOWED_EXT_REGEX.test(file.originalname || '');
    if (mimeOk || (extOk && file.mimetype === 'application/octet-stream')) {
      return cb(null, true);
    }
    const erro = new Error(
      'Formato de arquivo não permitido. Envie PDF, JPG ou PNG.'
    );
    erro.code = 'FORMATO_INVALIDO';
    return cb(erro, false);
  }
});

/**
 * Middleware wrapper que captura erros de tamanho ou formato do Multer e responde em JSON 400.
 */
function tratarUploadSingle(req, res, next) {
  const middleware = upload.single('arquivo');
  middleware(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        req.erroUploadMulter =
          'O arquivo excede o tamanho máximo permitido de 5 MB.';
      } else {
        req.erroUploadMulter =
          err.message ||
          'Formato de arquivo não permitido. Envie PDF, JPG ou PNG.';
      }
    }
    next();
  });
}

module.exports = {
  upload,
  tratarUploadSingle,
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES
};

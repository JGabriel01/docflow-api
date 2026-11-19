/**
 * Tratamento de rota não encontrada (404) em JSON padronizado.
 */
function notFoundHandler(req, res) {
  const msg = 'Endpoint ou recurso não encontrado.';
  return res.status(404).json({
    sucesso: false,
    error: msg,
    message: msg,
    erro: msg,
    caminho: req.originalUrl
  });
}

/**
 * Middleware central de tratamento de erros em JSON padronizado.
 */
function errorHandler(err, req, res, next) {
  if (process.env.NODE_ENV !== 'test') {
    console.error('[DocFlow API Error]:', err);
  }

  let statusCode = err.status || 500;
  let mensagem =
    err.message ||
    'Ocorreu um erro inesperado ao processar sua solicitação.';
  let detalhe;

  if (
    err.name === 'SequelizeConnectionError' ||
    err.name === 'SequelizeConnectionRefusedError' ||
    err.name === 'SequelizeHostNotFoundError'
  ) {
    statusCode = 500;
    if (!process.env.DATABASE_URL) {
      mensagem =
        'A variável de ambiente DATABASE_URL não está configurada neste ambiente (ex.: Vercel Environment Variables).';
    } else {
      mensagem =
        'Não foi possível conectar ao banco de dados PostgreSQL (Neon). Verifique a variável DATABASE_URL.';
      detalhe = err.message;
    }
  } else if (err.name === 'SequelizeValidationError') {
    statusCode = 400;
    mensagem = err.errors.map((e) => e.message).join(' ');
  } else if (err.name === 'SequelizeUniqueConstraintError') {
    statusCode = 400;
    mensagem =
      'Registro duplicado: um dos valores únicos informados já está cadastrado.';
  } else if (err.name === 'SequelizeForeignKeyConstraintError') {
    statusCode = 400;
    mensagem =
      'Não foi possível concluir a operação pois existem registros dependentes vinculados ou uma referência inválida.';
  } else if (statusCode === 500 && process.env.NODE_ENV === 'production') {
    mensagem = 'Erro interno no servidor ao processar a requisição.';
  }

  return res.status(statusCode).json({
    sucesso: false,
    error: mensagem,
    message: mensagem,
    erro: mensagem,
    ...(detalhe ? { detalhe } : {}),
    ...(err.code ? { codigo: err.code } : {}),
    ...(err.field ? { campo: err.field } : {})
  });
}

module.exports = {
  notFoundHandler,
  errorHandler
};

const jwt = require('jsonwebtoken');
const empresaService = require('../services/empresaService');

/**
 * Middleware de proteção JWT para rotas privadas (RN-07 / CB-12).
 * Libera preflight OPTIONS sem bloqueio, valida o header `Authorization: Bearer <token>`
 * e injeta `req.empresa` e `req.user`.
 */
async function authMiddleware(req, res, next) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      const msg =
        'Token de autenticação não fornecido. Envie o header Authorization: Bearer <token>.';
      return res.status(401).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      const msg = 'Token de autenticação inválido.';
      return res.status(401).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const decoded = jwt.verify(token, empresaService.obterJwtSecret());
    const empresa = await empresaService.buscarEmpresaPorId(decoded.id);

    if (!empresa || !empresa.ativa) {
      const msg = 'Empresa não encontrada ou inativa.';
      return res.status(401).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    req.empresa = empresa;
    req.user = empresa;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      const msg = 'Sessão expirada. Faça login novamente.';
      return res.status(401).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }
    const msg = 'Token inválido ou malformado.';
    return res.status(401).json({
      sucesso: false,
      error: msg,
      message: msg,
      erro: msg
    });
  }
}

module.exports = {
  authMiddleware,
  requireAuth: authMiddleware
};

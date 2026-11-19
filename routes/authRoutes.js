const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const { authMiddleware } = require('../middlewares/authMiddleware');

const router = express.Router();

/**
 * Normaliza aliases comuns vindos de formulários PWA (ex.: password -> senha, name/nome -> razaoSocial).
 */
function normalizarCamposAuth(req, res, next) {
  if (req.body) {
    if (req.body.senha === undefined && req.body.password !== undefined) {
      req.body.senha = req.body.password;
    }
    if (
      req.body.razaoSocial === undefined &&
      (req.body.name !== undefined || req.body.nome !== undefined)
    ) {
      req.body.razaoSocial = req.body.name ?? req.body.nome;
    }
  }
  next();
}

const validacaoLogin = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Informe o e-mail corporativo.')
    .isEmail()
    .withMessage('Informe um e-mail válido.'),
  body('senha').notEmpty().withMessage('Informe a senha de acesso.')
];

const validacaoCadastroEmpresa = [
  body('razaoSocial')
    .trim()
    .notEmpty()
    .withMessage('A Razão Social é obrigatória.'),
  body('cnpj')
    .trim()
    .notEmpty()
    .withMessage('O CNPJ é obrigatório.')
    .custom((valor) => {
      const digitos = String(valor).replace(/\D/g, '');
      if (digitos.length !== 14) {
        throw new Error('Informe um CNPJ válido com 14 dígitos.');
      }
      return true;
    }),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('O e-mail corporativo é obrigatório.')
    .isEmail()
    .withMessage('Informe um e-mail corporativo válido.'),
  body('senha')
    .notEmpty()
    .withMessage('A senha é obrigatória.')
    .isLength({ min: 6 })
    .withMessage('A senha deve possuir no mínimo 6 caracteres.')
];

// Autenticação JWT pública
router.post(
  '/register',
  normalizarCamposAuth,
  validacaoCadastroEmpresa,
  authController.register
);
router.post(
  '/login',
  normalizarCamposAuth,
  validacaoLogin,
  authController.login
);

// Recuperação e Redefinição de Senha pública
router.post(
  '/forgot-password',
  [body('email').trim().isEmail().withMessage('Informe um e-mail corporativo válido.')],
  authController.solicitarRedefinicaoSenha
);
router.get('/reset-password/:token', authController.validarTokenRedefinicao);
router.post('/reset-password/:token', authController.redefinirSenha);

// Rotas privadas da conta da empresa (JWT obrigatório)
router.get('/me', authMiddleware, authController.me);
router.put(
  '/me',
  authMiddleware,
  normalizarCamposAuth,
  [
    body('razaoSocial').trim().notEmpty().withMessage('Informe a Razão Social.'),
    body('email').trim().isEmail().withMessage('Informe um e-mail válido.')
  ],
  authController.atualizarDadosEmpresa
);
router.put(
  '/password',
  authMiddleware,
  [
    body('senhaAtual').notEmpty().withMessage('Informe a senha atual.'),
    body('novaSenha')
      .isLength({ min: 6 })
      .withMessage('A nova senha deve ter no mínimo 6 caracteres.')
  ],
  authController.alterarSenhaEmpresa
);
router.delete('/me', authMiddleware, authController.excluirContaEmpresa);

// Gestão de Planos (GRATIS <-> PRO)
router.get('/planos', authMiddleware, authController.exibirPlanos);
router.post('/planos/assinar', authMiddleware, authController.assinarPlanoPro);
router.post('/planos/cancelar', authMiddleware, authController.cancelarPlanoPro);

module.exports = router;

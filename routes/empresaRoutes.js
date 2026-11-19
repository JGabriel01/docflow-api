const express = require('express');
const { body } = require('express-validator');
const empresaController = require('../controllers/empresaController');
const { authMiddleware } = require('../middlewares/authMiddleware');

const router = express.Router();

function normalizarCamposEmpresa(req, res, next) {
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

const validacaoNovaEmpresa = [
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

const validacaoAtualizarEmpresa = [
  body('razaoSocial')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('A Razão Social não pode ficar vazia.'),
  body('email')
    .optional()
    .trim()
    .isEmail()
    .withMessage('Informe um e-mail válido.')
];

router.get('/', authMiddleware, empresaController.listarEmpresas);
router.get('/:id', authMiddleware, empresaController.obterEmpresa);
router.post(
  '/',
  normalizarCamposEmpresa,
  validacaoNovaEmpresa,
  empresaController.criarEmpresa
);
router.put(
  '/:id',
  authMiddleware,
  normalizarCamposEmpresa,
  validacaoAtualizarEmpresa,
  empresaController.atualizarEmpresa
);
router.delete('/:id', authMiddleware, empresaController.excluirEmpresa);

module.exports = router;

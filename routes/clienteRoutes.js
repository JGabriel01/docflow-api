const express = require('express');
const { body } = require('express-validator');
const clienteController = require('../controllers/clienteController');
const { authMiddleware } = require('../middlewares/authMiddleware');

const router = express.Router();

// Todas as rotas de clientes exigem autenticação JWT e respeitam isolamento multi-tenant
router.use(authMiddleware);

const validacaoCliente = [
  body('nome').trim().notEmpty().withMessage('O nome do cliente é obrigatório.'),
  body('cpf')
    .optional({ nullable: true, checkFalsy: true })
    .custom((valor) => {
      const digitos = String(valor).replace(/\D/g, '');
      if (digitos.length !== 11) {
        throw new Error('Informe um CPF válido com 11 dígitos.');
      }
      return true;
    }),
  body('email')
    .optional({ nullable: true, checkFalsy: true })
    .isEmail()
    .withMessage('Informe um e-mail válido.')
];

router.get('/', clienteController.listarClientes);
router.get('/:id', clienteController.buscarCliente);
router.post('/', validacaoCliente, clienteController.cadastrarCliente);
router.put('/:id', clienteController.atualizarCliente);
router.delete('/:id', clienteController.excluirCliente);

module.exports = router;

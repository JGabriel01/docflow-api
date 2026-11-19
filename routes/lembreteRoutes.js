const express = require('express');
const lembreteController = require('../controllers/lembreteController');
const { authMiddleware } = require('../middlewares/authMiddleware');

const router = express.Router();

// Todas as rotas diretas de lembretes exigem autenticação JWT
router.use(authMiddleware);

router.get('/', lembreteController.listarLembretes);
router.get('/:id', lembreteController.obterLembrete);
router.post('/', lembreteController.criarLembrete);
router.put('/:id', lembreteController.atualizarLembrete);
router.delete('/:id', lembreteController.excluirLembrete);

module.exports = router;

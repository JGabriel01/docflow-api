const express = require('express');
const documentoController = require('../controllers/documentoController');
const { authMiddleware } = require('../middlewares/authMiddleware');

const router = express.Router();

// Todas as rotas diretas de documentos exigem autenticação JWT
router.use(authMiddleware);

router.get('/', documentoController.listarDocumentos);
router.get('/:id', documentoController.obterDocumento);
router.post('/', documentoController.criarDocumento);
router.put('/:id', documentoController.atualizarDocumento);
router.delete('/:id', documentoController.excluirDocumento);
router.get('/:id/download', documentoController.baixarDocumento);
router.post('/:id/rejeitar', documentoController.rejeitarDocumento);

module.exports = router;

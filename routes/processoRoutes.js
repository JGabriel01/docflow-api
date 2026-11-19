const express = require('express');
const { body } = require('express-validator');
const processoController = require('../controllers/processoController');
const documentoController = require('../controllers/documentoController');
const { authMiddleware } = require('../middlewares/authMiddleware');

const router = express.Router();

// Todas as rotas de processos exigem empresa autenticada via JWT (RN-07)
router.use(authMiddleware);

const validacaoNovoProcesso = [
  body('nomeProcesso')
    .trim()
    .notEmpty()
    .withMessage('Informe o nome ou identificação do processo.')
];

// CRUD de Processos
router.get('/', processoController.listarProcessos);
router.post('/', validacaoNovoProcesso, processoController.criarProcesso);
router.get('/:id', processoController.obterProcesso);
router.put('/:id', processoController.atualizarProcesso);
router.delete('/:id', processoController.excluirProcesso);

// Sub-rotas de Documentos da Checklist vinculados ao Processo
router.get('/:id/documentos', documentoController.listarDocumentos);
router.post('/:id/documentos', documentoController.criarDocumento);
router.put('/:id/documentos/:documentoId', documentoController.atualizarDocumento);
router.delete('/:id/documentos/:documentoId', documentoController.excluirDocumento);
router.get(
  '/:id/documentos/:documentoId/download',
  documentoController.baixarDocumento
);
router.post(
  '/:id/documentos/:documentoId/rejeitar',
  documentoController.rejeitarDocumento
);

// Sub-rotas de Lembretes Enviados (Exclusivo Plano Pro)
router.get('/:id/lembretes', processoController.listarLembretes);
router.post('/:id/lembretes', processoController.enviarLembrete);
router.delete('/:id/lembretes/:lembreteId', processoController.excluirLembreteProcesso);

module.exports = router;

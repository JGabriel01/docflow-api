const express = require('express');
const processoController = require('../controllers/processoController');
const { tratarUploadSingle } = require('../middlewares/uploadMiddleware');

const router = express.Router();

// Rotas públicas do cliente (acessadas exclusivamente via tokenAcesso UUID)
router.get('/:token', processoController.obterUploadPublico);
router.post('/:token', tratarUploadSingle, processoController.processarUploadPublico);

module.exports = router;

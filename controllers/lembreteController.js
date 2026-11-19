const processoService = require('../services/processoService');

/**
 * GET /lembretes
 * Lista todos os lembretes da empresa autenticada (com include de Processo e Cliente).
 */
async function listarLembretes(req, res, next) {
  try {
    const { processoId } = req.query;
    const lembretes = await processoService.listarTodosLembretesEmpresa(
      req.empresa.id,
      { processoId }
    );

    return res.status(200).json({
      sucesso: true,
      message: 'Lembretes listados com sucesso.',
      lembretes
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /lembretes/:id
 * Obtém um lembrete específico com dados do Processo e Cliente associados.
 */
async function obterLembrete(req, res, next) {
  try {
    const lembrete = await processoService.obterLembretePorId(
      req.empresa.id,
      req.params.id
    );

    if (!lembrete) {
      const msg = 'Lembrete não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    return res.status(200).json({
      sucesso: true,
      message: 'Lembrete encontrado.',
      lembrete
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /lembretes
 * Registra e dispara um novo lembrete para um processo (Exclusivo Plano Pro).
 */
async function criarLembrete(req, res, next) {
  try {
    const { processoId } = req.body;
    if (!processoId) {
      const msg = 'Informe o processoId para enviar o lembrete.';
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const resultado = await processoService.registrarLembrete(
      req.empresa.id,
      processoId
    );

    if (!resultado) {
      const msg = 'Processo não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Lembrete registrado com sucesso.';
    return res.status(201).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      ...resultado
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /lembretes/:id
 * Atualiza a data/hora de um lembrete existente.
 */
async function atualizarLembrete(req, res, next) {
  try {
    const { dataHoraEnvio } = req.body;
    const lembrete = await processoService.atualizarLembrete(
      req.empresa.id,
      req.params.id,
      { dataHoraEnvio }
    );

    if (!lembrete) {
      const msg = 'Lembrete não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Lembrete atualizado com sucesso.';
    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      lembrete
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /lembretes/:id
 * Exclui um lembrete pertencente à empresa autenticada.
 */
async function excluirLembrete(req, res, next) {
  try {
    const removido = await processoService.excluirLembrete(
      req.empresa.id,
      null,
      req.params.id
    );

    if (!removido) {
      const msg = 'Lembrete não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Lembrete excluído com sucesso.';
    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listarLembretes,
  obterLembrete,
  criarLembrete,
  atualizarLembrete,
  excluirLembrete
};

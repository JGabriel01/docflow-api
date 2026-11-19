const processoService = require('../services/processoService');

/**
 * GET /documentos ou GET /processos/:id/documentos
 * Lista os documentos da checklist pertencentes à empresa autenticada.
 */
async function listarDocumentos(req, res, next) {
  try {
    const processoId = req.params.id || req.query.processoId || null;
    const status = req.query.status || null;

    const documentos = await processoService.listarDocumentosEmpresa(
      req.empresa.id,
      { processoId, status }
    );

    return res.status(200).json({
      sucesso: true,
      message: 'Documentos listados com sucesso.',
      documentos
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /documentos/:id
 * Obtém os metadados de um documento específico com seu processo e cliente associados.
 */
async function obterDocumento(req, res, next) {
  try {
    const documento = await processoService.obterDocumentoDetalhe(
      req.empresa.id,
      req.params.id
    );

    if (!documento) {
      const msg = 'Documento não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    return res.status(200).json({
      sucesso: true,
      message: 'Documento encontrado.',
      documento
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /documentos ou POST /processos/:id/documentos
 * Adiciona um novo item à checklist de um processo.
 */
async function criarDocumento(req, res, next) {
  try {
    const processoId = req.params.id || req.body.processoId;
    const { nomeDocumento } = req.body;

    if (!processoId) {
      const msg =
        'Informe o processoId para adicionar o documento à checklist.';
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const documento = await processoService.adicionarDocumentoChecklist(
      req.empresa.id,
      processoId,
      { nomeDocumento }
    );

    if (!documento) {
      const msg = 'Processo não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Documento adicionado à checklist com sucesso.';
    return res.status(201).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      documento
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /documentos/:id ou PUT /processos/:id/documentos/:documentoId
 * Atualiza o nome e/ou status de um documento da checklist.
 */
async function atualizarDocumento(req, res, next) {
  try {
    const processoId = req.params.documentoId ? req.params.id : null;
    const documentoId = req.params.documentoId || req.params.id;
    const { nomeDocumento, status } = req.body;

    const documento = await processoService.atualizarDocumentoChecklist(
      req.empresa.id,
      processoId,
      documentoId,
      { nomeDocumento, status }
    );

    if (!documento) {
      const msg = 'Documento não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Documento atualizado com sucesso.';
    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      documento
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /documentos/:id ou DELETE /processos/:id/documentos/:documentoId
 * Remove um item da checklist do processo.
 */
async function excluirDocumento(req, res, next) {
  try {
    const processoId = req.params.documentoId ? req.params.id : null;
    const documentoId = req.params.documentoId || req.params.id;

    const removido = await processoService.removerDocumentoChecklist(
      req.empresa.id,
      processoId,
      documentoId
    );

    if (!removido) {
      const msg = 'Documento não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Documento removido da checklist com sucesso.';
    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /documentos/:id/download ou GET /processos/:id/documentos/:documentoId/download
 * Decifra o conteúdo AES-256-GCM armazenado no PostgreSQL e envia o arquivo para download.
 */
async function baixarDocumento(req, res, next) {
  try {
    const processoId = req.params.documentoId ? req.params.id : null;
    const documentoId = req.params.documentoId || req.params.id;

    const arquivo = await processoService.baixarDocumentoDecifrado(
      req.empresa.id,
      processoId,
      documentoId
    );

    if (!arquivo) {
      const msg =
        'Este documento ainda está pendente de envio ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    res.setHeader('Content-Type', arquivo.arquivoTipo);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(arquivo.arquivoNome)}"`
    );
    return res.status(200).send(arquivo.conteudo);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /documentos/:id/rejeitar ou POST /processos/:id/documentos/:documentoId/rejeitar
 * Rejeita o documento recebido (devolve para PENDENTE, limpa bytes cifrados e reabre o processo).
 */
async function rejeitarDocumento(req, res, next) {
  try {
    const processoId = req.params.documentoId ? req.params.id : null;
    const documentoId = req.params.documentoId || req.params.id;
    const { motivo = '' } = req.body || {};

    const resultado = await processoService.rejeitarDocumento(
      req.empresa.id,
      processoId,
      documentoId,
      motivo
    );

    if (!resultado) {
      const msg = 'Documento não encontrado ou ainda não foi enviado.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = `Documento "${resultado.documentoNome}" devolvido para pendente. Solicite o reenvio ao cliente.`;
    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      notificacaoRejeicao: resultado
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listarDocumentos,
  obterDocumento,
  criarDocumento,
  atualizarDocumento,
  excluirDocumento,
  baixarDocumento,
  rejeitarDocumento
};

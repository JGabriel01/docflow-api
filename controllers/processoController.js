const { validationResult } = require('express-validator');
const processoService = require('../services/processoService');

/**
 * GET /processos
 * Lista os processos da empresa autenticada com filtros, contadores e uso do plano.
 */
async function listarProcessos(req, res, next) {
  try {
    const empresaId = req.empresa.id;
    const { busca = '', status = '', ordem = 'recentes' } = req.query;

    const [{ processos, contadores }, usoPlano] = await Promise.all([
      processoService.listarProcessos(empresaId, { busca, status, ordem }),
      processoService.obterUsoPlanoEmpresa(empresaId)
    ]);

    return res.status(200).json({
      sucesso: true,
      message: 'Processos listados com sucesso.',
      processos,
      contadores,
      usoPlano,
      documentosSugeridos: processoService.DOCUMENTOS_SUGERIDOS_PADRAO
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /processos/:id
 * Retorna os detalhes completos de um processo (cliente, documentos, lembretes e links).
 */
async function obterProcesso(req, res, next) {
  try {
    const empresaId = req.empresa.id;
    const [processo, usoPlano] = await Promise.all([
      processoService.obterProcessoDetalhe(empresaId, req.params.id),
      processoService.obterUsoPlanoEmpresa(empresaId)
    ]);

    if (!processo) {
      const msg =
        'O processo solicitado não foi encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    return res.status(200).json({
      sucesso: true,
      message: 'Processo carregado com sucesso.',
      processo,
      usoPlano
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /processos
 * Cria um novo processo e sua checklist de documentos.
 */
async function criarProcesso(req, res, next) {
  try {
    const validacao = validationResult(req);
    if (!validacao.isEmpty()) {
      const msg = validacao.array()[0].msg;
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const empresaId = req.empresa.id;
    const {
      clienteId,
      nomeCliente,
      cpfCliente,
      emailCliente,
      telefoneCliente,
      nomeProcesso
    } = req.body;

    const rawDocs = req.body['documentos[]'] || req.body.documentos || [];
    const documentos = Array.isArray(rawDocs)
      ? rawDocs
      : rawDocs
      ? [rawDocs]
      : [];

    const processo = await processoService.criarProcesso(empresaId, {
      clienteId,
      nomeCliente,
      cpfCliente,
      emailCliente,
      telefoneCliente,
      nomeProcesso,
      documentos
    });
    const msg = 'Processo criado com sucesso.';

    return res.status(201).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      processo
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /processos/:id
 * Atualiza nomeProcesso, clienteId, status, checklist ou regenera o token público do processo.
 */
async function atualizarProcesso(req, res, next) {
  try {
    const { nomeProcesso, clienteId, status, regenerarToken, documentos } = req.body;
    const processo = await processoService.atualizarProcesso(
      req.empresa.id,
      req.params.id,
      { nomeProcesso, clienteId, status, regenerarToken, documentos }
    );

    if (!processo) {
      const msg = 'Processo não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Processo atualizado com sucesso.';
    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      processo
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /processos/:id
 * Exclui um processo da empresa autenticada.
 */
async function excluirProcesso(req, res, next) {
  try {
    const excluido = await processoService.excluirProcesso(
      req.empresa.id,
      req.params.id
    );

    if (!excluido) {
      const msg = 'Processo não encontrado ou sem permissão para excluir.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Processo excluído com sucesso.';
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
 * GET /processos/:id/lembretes
 * Lista os lembretes enviados para o processo.
 */
async function listarLembretes(req, res, next) {
  try {
    const lembretes = await processoService.listarLembretes(
      req.empresa.id,
      req.params.id
    );

    if (lembretes === null) {
      const msg = 'Processo não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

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
 * POST /processos/:id/lembretes
 * Registra e dispara um lembrete de envio pendente (Plano Pro).
 */
async function enviarLembrete(req, res, next) {
  try {
    const resultado = await processoService.registrarLembrete(
      req.empresa.id,
      req.params.id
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
 * DELETE /processos/:id/lembretes/:lembreteId
 * Remove um lembrete vinculado ao processo.
 */
async function excluirLembreteProcesso(req, res, next) {
  try {
    const removido = await processoService.excluirLembrete(
      req.empresa.id,
      req.params.id,
      req.params.lembreteId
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

    const msg = 'Lembrete removido com sucesso.';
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
 * GET /upload/:token
 * Endpoint público para o cliente visualizar a checklist do processo via UUID.
 */
async function obterUploadPublico(req, res, next) {
  try {
    const { token } = req.params;
    const processo = await processoService.obterProcessoPorTokenPublico(token);

    if (!processo) {
      const msg =
        'Este link não é mais válido. Solicite um novo link à empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    return res.status(200).json({
      sucesso: true,
      message: 'Checklist carregada com sucesso.',
      processo
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /upload/:token
 * Recebe o arquivo do cliente (multipart/form-data), cifra com AES-256-GCM e armazena no PostgreSQL.
 */
async function processarUploadPublico(req, res, next) {
  try {
    const { token } = req.params;
    const { documentoId } = req.body;

    const processoAtual = await processoService.obterProcessoPorTokenPublico(token);
    if (!processoAtual) {
      const msg = 'Link expirado ou inválido.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    if (req.erroUploadMulter || !req.file) {
      const msgErro =
        req.erroUploadMulter ||
        'Selecione um arquivo válido (PDF, JPG ou PNG de até 5 MB).';
      return res.status(400).json({
        sucesso: false,
        error: msgErro,
        message: msgErro,
        erro: msgErro
      });
    }

    if (!documentoId) {
      const msg = 'Informe o documentoId correspondente ao arquivo enviado.';
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const resultado = await processoService.receberDocumentoPublico(
      token,
      documentoId,
      req.file
    );

    const mensagemSucesso = resultado.processoConcluido
      ? 'Todos os documentos foram recebidos! Processo concluído.'
      : 'Documento recebido com sucesso.';

    return res.status(200).json({
      sucesso: true,
      message: mensagemSucesso,
      mensagem: mensagemSucesso,
      processoConcluido: resultado.processoConcluido,
      progresso: resultado.processo.progresso,
      documentosRecebidos: resultado.processo.documentosRecebidos,
      totalDocumentos: resultado.processo.totalDocumentos,
      arquivoNome: req.file.originalname,
      documentoId: Number(documentoId),
      processo: resultado.processo
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listarProcessos,
  obterProcesso,
  criarProcesso,
  atualizarProcesso,
  excluirProcesso,
  listarLembretes,
  enviarLembrete,
  excluirLembreteProcesso,
  obterUploadPublico,
  processarUploadPublico
};

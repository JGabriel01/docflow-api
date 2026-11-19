const { Op } = require('sequelize');
const {
  sequelize,
  Empresa,
  Cliente,
  Processo,
  DocumentoChecklist,
  LembreteEnviado
} = require('../models');
const clienteService = require('./clienteService');
const cryptoService = require('./cryptoService');

const LIMITE_PROCESSOS_GRATIS = 3;
const LIMITE_DOCUMENTOS_GRATIS = 3;
const DOCUMENTOS_SUGERIDOS_PADRAO = [
  'RG / CNH (Frente e Verso)',
  'Comprovante de Residência',
  'Holerite / Comprovante de Renda',
  'Contrato Social ou Certidão'
];

/**
 * Retorna a URL base configurada para montar links públicos de upload.
 */
function obterBaseUrl() {
  return (
    process.env.FRONTEND_URL ||
    process.env.BASE_URL ||
    process.env.VERCEL_URL
      ? (process.env.FRONTEND_URL ||
          process.env.BASE_URL ||
          `https://${process.env.VERCEL_URL}`)
      : 'http://localhost:3000'
  ).replace(/\/+$/, '');
}

/**
 * Retorna o plano atual da empresa e as cotas/limites de uso em vigor.
 * @param {number} empresaId
 */
async function obterUsoPlanoEmpresa(empresaId) {
  const id = Number(empresaId);
  const [empresa, totalProcessos] = await Promise.all([
    Empresa.findByPk(id, { attributes: ['plano'] }),
    Processo.count({
      include: [
        {
          model: Cliente,
          as: 'cliente',
          where: { empresaId: id },
          attributes: []
        }
      ]
    })
  ]);

  const plano = empresa && empresa.plano === 'PRO' ? 'PRO' : 'GRATIS';
  const isPro = plano === 'PRO';

  return {
    plano,
    isPro,
    totalProcessos,
    limiteProcessos: isPro ? null : LIMITE_PROCESSOS_GRATIS,
    processosRestantes: isPro
      ? null
      : Math.max(0, LIMITE_PROCESSOS_GRATIS - totalProcessos),
    limiteAtingido: !isPro && totalProcessos >= LIMITE_PROCESSOS_GRATIS,
    limiteDocumentosPorProcesso: isPro ? null : LIMITE_DOCUMENTOS_GRATIS
  };
}

/**
 * Calcula métricas de progresso da checklist de documentos de um processo.
 * @param {Array} documentos
 */
function calcularProgresso(documentos = []) {
  const totalDocumentos = documentos.length;
  const documentosRecebidos = documentos.filter(
    (doc) => doc.status === 'RECEBIDO'
  ).length;
  const documentosPendentes = totalDocumentos - documentosRecebidos;
  const progresso =
    totalDocumentos > 0
      ? Math.round((documentosRecebidos / totalDocumentos) * 100)
      : 0;

  return {
    totalDocumentos,
    documentosRecebidos,
    documentosPendentes,
    progresso
  };
}

/**
 * Formata uma data no padrão brasileiro DD/MM/AAAA às HH:mm.
 * @param {Date|string} data
 */
function formatarDataBR(data) {
  if (!data) return '-';
  const dt = new Date(data);
  if (Number.isNaN(dt.getTime())) return '-';
  const dataStr = dt.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo'
  });
  const horaStr = dt.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo'
  });
  return `${dataStr} às ${horaStr}`;
}

/**
 * Enriquecimento visual e de negócio de um registro de Processo.
 * @param {Object} processoModel
 */
function enriquecerProcesso(processoModel) {
  const processo =
    typeof processoModel.toJSON === 'function'
      ? processoModel.toJSON()
      : processoModel;

  const stats = calcularProgresso(processo.documentos || []);
  const baseUrl = obterBaseUrl();
  const linkPublico = `${baseUrl}/upload/${processo.tokenAcesso}`;

  let linkWhatsapp = null;
  if (processo.cliente && processo.cliente.telefone) {
    let digitos = String(processo.cliente.telefone).replace(/\D/g, '');
    if (digitos.length === 10 || digitos.length === 11) {
      digitos = '55' + digitos;
    }
    if (digitos.length >= 12) {
      const msgWhatsapp = `Olá, ${processo.cliente.nome}! Segue o link seguro para envio dos documentos do processo "${processo.nomeProcesso}": ${linkPublico}`;
      linkWhatsapp = `https://wa.me/${digitos}?text=${encodeURIComponent(msgWhatsapp)}`;
    }
  }

  let linkEmail = null;
  if (processo.cliente && processo.cliente.email) {
    const assunto = `Envio de Documentos — ${processo.nomeProcesso}`;
    const corpo = `Olá, ${processo.cliente.nome}!\n\nSolicitamos o envio seguro dos documentos necessários para o processo "${processo.nomeProcesso}".\n\nAcesse o link exclusivo abaixo para realizar o envio direto pelo celular ou computador:\n${linkPublico}\n\nObrigado!`;
    linkEmail = `mailto:${processo.cliente.email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  }

  return {
    ...processo,
    ...stats,
    dataCriacaoFormatada: formatarDataBR(processo.createdAt),
    dataConclusaoFormatada: processo.dataConclusao
      ? formatarDataBR(processo.dataConclusao)
      : null,
    linkPublico,
    linkWhatsapp,
    linkEmail
  };
}

/**
 * Gera o mapa de numeração sequencial por empresa (#1, #2, #3...)
 * com base na ordem de criação dos processos da própria conta.
 * @param {number} empresaId
 */
async function obterMapaNumerosEmpresa(empresaId) {
  const lista = await Processo.findAll({
    include: [
      {
        model: Cliente,
        as: 'cliente',
        where: { empresaId: Number(empresaId) },
        attributes: []
      }
    ],
    attributes: ['id'],
    order: [
      ['createdAt', 'ASC'],
      ['id', 'ASC']
    ]
  });

  const mapa = new Map();
  lista.forEach((item, idx) => {
    mapa.set(item.id, idx + 1);
  });
  return mapa;
}

/**
 * Lista os processos da empresa autenticada com suporte a busca por CPF/Nome/ID e filtro por status.
 * @param {number} empresaId
 * @param {Object} filtros
 */
async function listarProcessos(
  empresaId,
  { busca = '', status = '', ordem = 'recentes' } = {}
) {
  const empId = Number(empresaId);
  const termo = String(busca || '').trim();
  const termoDigitos = termo.replace(/\D/g, '');
  const statusFiltro = String(status || '').trim().toUpperCase();
  const ordemFiltro = String(ordem || 'recentes').trim().toLowerCase();

  const todosProcessosEmpresa = await Processo.findAll({
    include: [
      {
        model: Cliente,
        as: 'cliente',
        where: { empresaId: empId },
        attributes: []
      }
    ],
    attributes: ['id', 'status'],
    order: [
      ['createdAt', 'ASC'],
      ['id', 'ASC']
    ]
  });

  const mapaNumeros = new Map();
  const mapaNumeroParaId = new Map();
  todosProcessosEmpresa.forEach((p, idx) => {
    const numero = idx + 1;
    mapaNumeros.set(p.id, numero);
    mapaNumeroParaId.set(numero, p.id);
  });

  const contadores = {
    todos: todosProcessosEmpresa.length,
    emAndamento: todosProcessosEmpresa.filter(
      (p) => p.status === 'EM_ANDAMENTO'
    ).length,
    concluidos: todosProcessosEmpresa.filter((p) => p.status === 'CONCLUIDO')
      .length
  };

  const whereProcesso = {};
  if (statusFiltro === 'EM_ANDAMENTO' || statusFiltro === 'CONCLUIDO') {
    whereProcesso.status = statusFiltro;
  }

  if (termo) {
    const condicoesBusca = [
      { nomeProcesso: { [Op.iLike]: `%${termo}%` } },
      { '$cliente.nome$': { [Op.iLike]: `%${termo}%` } },
      { '$cliente.cpf$': { [Op.iLike]: `%${termo}%` } }
    ];

    if (termoDigitos) {
      const cpfComMascara = clienteService.formatarCpf(termoDigitos);
      condicoesBusca.push({
        '$cliente.cpf$': { [Op.iLike]: `%${cpfComMascara}%` }
      });

      const idNumerico = Number(termoDigitos);
      if (
        Number.isInteger(idNumerico) &&
        idNumerico > 0 &&
        termoDigitos.length <= 8
      ) {
        const idMapeado = mapaNumeroParaId.get(idNumerico);
        condicoesBusca.push({ id: idMapeado || idNumerico });
      }
    }

    whereProcesso[Op.or] = condicoesBusca;
  }

  let order = [
    ['createdAt', 'DESC'],
    ['id', 'DESC']
  ];
  if (ordemFiltro === 'antigos') {
    order = [
      ['createdAt', 'ASC'],
      ['id', 'ASC']
    ];
  } else if (ordemFiltro === 'nome') {
    order = [
      ['nomeProcesso', 'ASC'],
      ['createdAt', 'DESC']
    ];
  } else if (ordemFiltro === 'cliente') {
    order = [
      [{ model: Cliente, as: 'cliente' }, 'nome', 'ASC'],
      ['createdAt', 'DESC']
    ];
  }

  const processos = await Processo.findAll({
    where: whereProcesso,
    include: [
      {
        model: Cliente,
        as: 'cliente',
        where: { empresaId: empId },
        required: true
      },
      {
        model: DocumentoChecklist,
        as: 'documentos'
      }
    ],
    order: [...order, [{ model: DocumentoChecklist, as: 'documentos' }, 'id', 'ASC']]
  });

  return {
    processos: processos.map((p) => ({
      ...enriquecerProcesso(p),
      numeroExibicao: mapaNumeros.get(p.id) || p.id
    })),
    contadores
  };
}

/**
 * Cria um novo processo com sua checklist personalizada de documentos (RN-03, RN-04, CB-04).
 * Suporta tanto cliente já existente (clienteId) quanto cadastro rápido de cliente.
 * @param {number} empresaId
 * @param {Object} dados
 */
async function criarProcesso(
  empresaId,
  {
    clienteId,
    nomeCliente,
    cpfCliente,
    emailCliente,
    telefoneCliente,
    nomeProcesso,
    documentos
  }
) {
  let clienteAlvo = null;

  if (clienteId && String(clienteId).trim() !== '' && String(clienteId) !== 'novo') {
    clienteAlvo = await clienteService.buscarClientePorId(
      empresaId,
      Number(clienteId)
    );
    if (!clienteAlvo) {
      const erro = new Error('Cliente não encontrado.');
      erro.status = 404;
      erro.code = 'CLIENTE_NAO_ENCONTRADO';
      throw erro;
    }
  } else if (nomeCliente && String(nomeCliente).trim().length > 0) {
    clienteAlvo = await clienteService.obterOuCriarCliente(empresaId, {
      nome: nomeCliente,
      email: emailCliente,
      telefone: telefoneCliente,
      cpf: cpfCliente
    });
  } else {
    const erro = new Error('Informe o cliente ou o nome do cliente para o processo.');
    erro.status = 400;
    erro.code = 'CLIENTE_OBRIGATORIO';
    erro.field = 'nomeCliente';
    throw erro;
  }

  const listaBruta = Array.isArray(documentos)
    ? documentos
    : documentos
    ? [documentos]
    : [];

  const documentosValidos = [
    ...new Set(
      listaBruta
        .map((doc) => String(doc || '').trim())
        .filter((doc) => doc.length > 0)
    )
  ];

  if (documentosValidos.length === 0) {
    const erro = new Error(
      'Informe pelo menos um documento obrigatório para a checklist do processo.'
    );
    erro.status = 400;
    erro.code = 'DOCUMENTOS_OBRIGATORIOS';
    erro.field = 'documentos';
    throw erro;
  }

  const usoPlano = await obterUsoPlanoEmpresa(empresaId);
  if (!usoPlano.isPro) {
    if (usoPlano.limiteAtingido) {
      const erro = new Error(
        `Você atingiu o limite de ${LIMITE_PROCESSOS_GRATIS} processos do Plano Gratuito. Faça upgrade para o Plano Pro (R$ 59,90/mês) para criar processos ilimitados.`
      );
      erro.status = 403;
      erro.code = 'LIMITE_PLANO_GRATIS';
      erro.field = 'limite';
      throw erro;
    }

    if (documentosValidos.length > LIMITE_DOCUMENTOS_GRATIS) {
      const erro = new Error(
        `O Plano Gratuito permite no máximo ${LIMITE_DOCUMENTOS_GRATIS} documentos por processo. Assine o Plano Pro (R$ 59,90/mês) para checklists ilimitadas.`
      );
      erro.status = 403;
      erro.code = 'LIMITE_DOCUMENTOS_GRATIS';
      erro.field = 'documentos';
      throw erro;
    }

    const contemPersonalizado = documentosValidos.some(
      (doc) => !DOCUMENTOS_SUGERIDOS_PADRAO.includes(doc)
    );
    if (contemPersonalizado) {
      const erro = new Error(
        'Documentos personalizados são exclusivos do Plano Pro (R$ 59,90/mês). No Plano Gratuito, selecione até 3 documentos sugeridos.'
      );
      erro.status = 403;
      erro.code = 'DOCUMENTO_PERSONALIZADO_RESTRITO';
      erro.field = 'documentos';
      throw erro;
    }
  }

  const processoIdCriado = await sequelize.transaction(async (t) => {
    const novoProcesso = await Processo.create(
      {
        clienteId: clienteAlvo.id,
        nomeProcesso: String(nomeProcesso || 'Processo Inicial').trim(),
        status: 'EM_ANDAMENTO'
      },
      { transaction: t }
    );

    await DocumentoChecklist.bulkCreate(
      documentosValidos.map((nomeDocumento) => ({
        processoId: novoProcesso.id,
        nomeDocumento,
        status: 'PENDENTE'
      })),
      { transaction: t }
    );

    return novoProcesso.id;
  });

  return obterProcessoDetalhe(empresaId, processoIdCriado);
}

/**
 * Obtém os detalhes de um processo pertencente à empresa autenticada (CB-12).
 * @param {number} empresaId
 * @param {number} processoId
 */
async function obterProcessoDetalhe(empresaId, processoId) {
  const idNumerico = Number(processoId);
  if (!Number.isInteger(idNumerico) || idNumerico <= 0) {
    return null;
  }

  const processo = await Processo.findOne({
    where: { id: idNumerico },
    include: [
      {
        model: Cliente,
        as: 'cliente',
        where: { empresaId: Number(empresaId) },
        required: true
      },
      {
        model: DocumentoChecklist,
        as: 'documentos'
      },
      {
        model: LembreteEnviado,
        as: 'lembretes'
      }
    ],
    order: [
      [{ model: DocumentoChecklist, as: 'documentos' }, 'id', 'ASC'],
      [{ model: LembreteEnviado, as: 'lembretes' }, 'dataHoraEnvio', 'DESC']
    ]
  });

  if (!processo) {
    return null;
  }

  const mapaNumeros = await obterMapaNumerosEmpresa(empresaId);
  return {
    ...enriquecerProcesso(processo),
    numeroExibicao: mapaNumeros.get(processo.id) || processo.id
  };
}

/**
 * Atualiza um processo pertencente à empresa autenticada (nome, cliente, status, checklist ou token).
 * @param {number} empresaId
 * @param {number} processoId
 * @param {Object} dados
 */
async function atualizarProcesso(
  empresaId,
  processoId,
  { nomeProcesso, clienteId, status, regenerarToken, documentos }
) {
  const idNumerico = Number(processoId);
  if (!Number.isInteger(idNumerico) || idNumerico <= 0) {
    return null;
  }

  const processo = await Processo.findOne({
    where: { id: idNumerico },
    include: [
      {
        model: Cliente,
        as: 'cliente',
        where: { empresaId: Number(empresaId) },
        required: true
      }
    ]
  });

  if (!processo) {
    return null;
  }

  const atualizacoes = {};
  if (nomeProcesso !== undefined) {
    const nomeLimpo = String(nomeProcesso).trim();
    if (!nomeLimpo) {
      const erro = new Error('O nome do processo não pode ficar vazio.');
      erro.status = 400;
      erro.code = 'NOME_PROCESSO_OBRIGATORIO';
      throw erro;
    }
    atualizacoes.nomeProcesso = nomeLimpo;
  }

  if (clienteId !== undefined && clienteId !== null && String(clienteId).trim() !== '') {
    const novoCliente = await clienteService.buscarClientePorId(
      empresaId,
      Number(clienteId)
    );
    if (!novoCliente) {
      const erro = new Error('Cliente não encontrado ou não pertence à sua empresa.');
      erro.status = 404;
      erro.code = 'CLIENTE_NAO_ENCONTRADO';
      throw erro;
    }
    atualizacoes.clienteId = novoCliente.id;
  }

  if (status !== undefined) {
    const statusNorm = String(status).trim().toUpperCase();
    if (statusNorm !== 'EM_ANDAMENTO' && statusNorm !== 'CONCLUIDO') {
      const erro = new Error('Status de processo inválido. Use EM_ANDAMENTO ou CONCLUIDO.');
      erro.status = 400;
      erro.code = 'STATUS_INVALIDO';
      throw erro;
    }
    atualizacoes.status = statusNorm;
    atualizacoes.dataConclusao = statusNorm === 'CONCLUIDO' ? new Date() : null;
  }

  if (regenerarToken) {
    const crypto = require('crypto');
    atualizacoes.tokenAcesso = crypto.randomUUID();
  }

  if (Array.isArray(documentos)) {
    const docsValidos = [
      ...new Set(
        documentos.map((d) => String(d || '').trim()).filter((d) => d.length > 0)
      )
    ];

    if (docsValidos.length === 0) {
      const erro = new Error(
        'Informe pelo menos um documento obrigatório para a checklist do processo.'
      );
      erro.status = 400;
      erro.code = 'DOCUMENTOS_OBRIGATORIOS';
      throw erro;
    }

    const usoPlano = await obterUsoPlanoEmpresa(empresaId);
    if (!usoPlano.isPro) {
      if (docsValidos.length > LIMITE_DOCUMENTOS_GRATIS) {
        const erro = new Error(
          `O Plano Gratuito permite no máximo ${LIMITE_DOCUMENTOS_GRATIS} documentos por processo.`
        );
        erro.status = 403;
        erro.code = 'LIMITE_DOCUMENTOS_GRATIS';
        throw erro;
      }
      if (docsValidos.some((d) => !DOCUMENTOS_SUGERIDOS_PADRAO.includes(d))) {
        const erro = new Error(
          'Documentos personalizados são exclusivos do Plano Pro (R$ 59,90/mês).'
        );
        erro.status = 403;
        erro.code = 'DOCUMENTO_PERSONALIZADO_RESTRITO';
        throw erro;
      }
    }

    await sequelize.transaction(async (t) => {
      await processo.update(atualizacoes, { transaction: t });
      const existentes = await DocumentoChecklist.findAll({
        where: { processoId: processo.id },
        transaction: t
      });

      const nomesExistentes = new Set(existentes.map((e) => e.nomeDocumento));
      const novosNomes = new Set(docsValidos);

      // Remove apenas pendentes que saíram da checklist
      for (const docExistente of existentes) {
        if (!novosNomes.has(docExistente.nomeDocumento) && docExistente.status === 'PENDENTE') {
          await docExistente.destroy({ transaction: t });
        }
      }

      // Adiciona novos itens que ainda não existiam
      const paraCriar = docsValidos
        .filter((nome) => !nomesExistentes.has(nome))
        .map((nomeDocumento) => ({
          processoId: processo.id,
          nomeDocumento,
          status: 'PENDENTE'
        }));

      if (paraCriar.length > 0) {
        await DocumentoChecklist.bulkCreate(paraCriar, { transaction: t });
        if (atualizacoes.status === undefined && processo.status === 'CONCLUIDO') {
          await processo.update(
            { status: 'EM_ANDAMENTO', dataConclusao: null },
            { transaction: t }
          );
        }
      }
    });
  } else {
    await processo.update(atualizacoes);
  }

  return obterProcessoDetalhe(empresaId, processo.id);
}

/**
 * Exclui um processo pertencente à empresa autenticada.
 * Os documentos e lembretes vinculados são removidos via cascade.
 * @param {number} empresaId
 * @param {number} processoId
 */
async function excluirProcesso(empresaId, processoId) {
  const idNumerico = Number(processoId);
  if (!Number.isInteger(idNumerico) || idNumerico <= 0) {
    return false;
  }

  const processo = await Processo.findOne({
    where: { id: idNumerico },
    include: [
      {
        model: Cliente,
        as: 'cliente',
        where: { empresaId: Number(empresaId) },
        required: true,
        attributes: []
      }
    ]
  });

  if (!processo) {
    return false;
  }

  await processo.destroy();
  return true;
}

/**
 * Lista documentos da checklist pertencentes à empresa autenticada (com filtro opcional por processoId ou status).
 * @param {number} empresaId
 * @param {Object} filtros
 */
async function listarDocumentosEmpresa(empresaId, { processoId, status } = {}) {
  const whereDoc = {};
  if (processoId) {
    whereDoc.processoId = Number(processoId);
  }
  if (status) {
    const st = String(status).trim().toUpperCase();
    if (st === 'PENDENTE' || st === 'RECEBIDO') {
      whereDoc.status = st;
    }
  }

  return DocumentoChecklist.findAll({
    where: whereDoc,
    include: [
      {
        model: Processo,
        as: 'processo',
        required: true,
        include: [
          {
            model: Cliente,
            as: 'cliente',
            where: { empresaId: Number(empresaId) },
            required: true
          }
        ]
      }
    ],
    order: [['id', 'ASC']]
  });
}

/**
 * Obtém um documento específico garantindo isolamento multi-tenant.
 * @param {number} empresaId
 * @param {number} documentoId
 */
async function obterDocumentoDetalhe(empresaId, documentoId) {
  const docId = Number(documentoId);
  if (!Number.isInteger(docId) || docId <= 0) return null;

  return DocumentoChecklist.findOne({
    where: { id: docId },
    include: [
      {
        model: Processo,
        as: 'processo',
        required: true,
        include: [
          {
            model: Cliente,
            as: 'cliente',
            where: { empresaId: Number(empresaId) },
            required: true
          }
        ]
      }
    ]
  });
}

/**
 * Adiciona um novo item à checklist de um processo respeitando os limites do plano.
 * @param {number} empresaId
 * @param {number} processoId
 * @param {Object} dados
 */
async function adicionarDocumentoChecklist(empresaId, processoId, { nomeDocumento }) {
  const procId = Number(processoId);
  const nomeLimpo = String(nomeDocumento || '').trim();
  if (!nomeLimpo) {
    const erro = new Error('Informe o nome do documento.');
    erro.status = 400;
    erro.code = 'NOME_DOCUMENTO_OBRIGATORIO';
    throw erro;
  }

  const processo = await Processo.findOne({
    where: { id: procId },
    include: [
      {
        model: Cliente,
        as: 'cliente',
        where: { empresaId: Number(empresaId) },
        required: true
      },
      {
        model: DocumentoChecklist,
        as: 'documentos'
      }
    ]
  });

  if (!processo) {
    return null;
  }

  const usoPlano = await obterUsoPlanoEmpresa(empresaId);
  if (!usoPlano.isPro) {
    if ((processo.documentos || []).length >= LIMITE_DOCUMENTOS_GRATIS) {
      const erro = new Error(
        `O Plano Gratuito permite no máximo ${LIMITE_DOCUMENTOS_GRATIS} documentos por processo.`
      );
      erro.status = 403;
      erro.code = 'LIMITE_DOCUMENTOS_GRATIS';
      throw erro;
    }

    if (!DOCUMENTOS_SUGERIDOS_PADRAO.includes(nomeLimpo)) {
      const erro = new Error(
        'Documentos personalizados são exclusivos do Plano Pro (R$ 59,90/mês).'
      );
      erro.status = 403;
      erro.code = 'DOCUMENTO_PERSONALIZADO_RESTRITO';
      throw erro;
    }
  }

  return sequelize.transaction(async (t) => {
    const docCriado = await DocumentoChecklist.create(
      {
        processoId: processo.id,
        nomeDocumento: nomeLimpo,
        status: 'PENDENTE'
      },
      { transaction: t }
    );

    if (processo.status === 'CONCLUIDO') {
      await processo.update(
        { status: 'EM_ANDAMENTO', dataConclusao: null },
        { transaction: t }
      );
    }

    return docCriado;
  });
}

/**
 * Atualiza um documento da checklist (nomeDocumento e/ou status).
 * Recalcula automaticamente o status do processo pai caso o status seja alterado.
 * @param {number} empresaId
 * @param {number|null} processoId
 * @param {number} documentoId
 * @param {Object} dados
 */
async function atualizarDocumentoChecklist(
  empresaId,
  processoId,
  documentoId,
  { nomeDocumento, status }
) {
  const whereDoc = { id: Number(documentoId) };
  if (processoId) {
    whereDoc.processoId = Number(processoId);
  }

  const doc = await DocumentoChecklist.findOne({
    where: whereDoc,
    include: [
      {
        model: Processo,
        as: 'processo',
        required: true,
        include: [
          {
            model: Cliente,
            as: 'cliente',
            where: { empresaId: Number(empresaId) },
            required: true
          }
        ]
      }
    ]
  });

  if (!doc) {
    return null;
  }

  const atualizacoes = {};

  if (nomeDocumento !== undefined) {
    const nomeLimpo = String(nomeDocumento).trim();
    if (!nomeLimpo) {
      const erro = new Error('O nome do documento não pode ficar vazio.');
      erro.status = 400;
      erro.code = 'NOME_DOCUMENTO_OBRIGATORIO';
      throw erro;
    }

    const usoPlano = await obterUsoPlanoEmpresa(empresaId);
    if (!usoPlano.isPro && !DOCUMENTOS_SUGERIDOS_PADRAO.includes(nomeLimpo)) {
      const erro = new Error(
        'Documentos personalizados são exclusivos do Plano Pro (R$ 59,90/mês).'
      );
      erro.status = 403;
      erro.code = 'DOCUMENTO_PERSONALIZADO_RESTRITO';
      throw erro;
    }

    atualizacoes.nomeDocumento = nomeLimpo;
  }

  if (status !== undefined) {
    const statusNorm = String(status).trim().toUpperCase();
    if (statusNorm !== 'PENDENTE' && statusNorm !== 'RECEBIDO') {
      const erro = new Error('Status inválido para documento. Use PENDENTE ou RECEBIDO.');
      erro.status = 400;
      erro.code = 'STATUS_DOCUMENTO_INVALIDO';
      throw erro;
    }
    atualizacoes.status = statusNorm;
    if (statusNorm === 'PENDENTE') {
      atualizacoes.arquivoNome = null;
      atualizacoes.arquivoTipo = null;
      atualizacoes.arquivoConteudo = null;
      atualizacoes.dataEnvio = null;
    } else if (!doc.dataEnvio) {
      atualizacoes.dataEnvio = new Date();
    }
  }

  await sequelize.transaction(async (t) => {
    if (Object.keys(atualizacoes).length > 0) {
      await doc.update(atualizacoes, { transaction: t });
    }

    if (atualizacoes.status !== undefined) {
      const pendentesRestantes = await DocumentoChecklist.count({
        where: { processoId: doc.processoId, status: 'PENDENTE' },
        transaction: t
      });

      await Processo.update(
        pendentesRestantes === 0
          ? { status: 'CONCLUIDO', dataConclusao: new Date() }
          : { status: 'EM_ANDAMENTO', dataConclusao: null },
        { where: { id: doc.processoId }, transaction: t }
      );
    }
  });

  return obterDocumentoDetalhe(empresaId, doc.id);
}

/**
 * Remove um item da checklist e recalcula o status do processo caso todos os restantes estejam recebidos.
 * @param {number} empresaId
 * @param {number|null} processoId
 * @param {number} documentoId
 */
async function removerDocumentoChecklist(empresaId, processoId, documentoId) {
  const whereDoc = { id: Number(documentoId) };
  if (processoId) {
    whereDoc.processoId = Number(processoId);
  }

  const doc = await DocumentoChecklist.findOne({
    where: whereDoc,
    include: [
      {
        model: Processo,
        as: 'processo',
        required: true,
        include: [
          {
            model: Cliente,
            as: 'cliente',
            where: { empresaId: Number(empresaId) },
            required: true
          }
        ]
      }
    ]
  });

  if (!doc) {
    return false;
  }

  const targetProcessoId = doc.processoId;

  await sequelize.transaction(async (t) => {
    await doc.destroy({ transaction: t });

    const [totalRestante, pendentesRestantes] = await Promise.all([
      DocumentoChecklist.count({
        where: { processoId: targetProcessoId },
        transaction: t
      }),
      DocumentoChecklist.count({
        where: { processoId: targetProcessoId, status: 'PENDENTE' },
        transaction: t
      })
    ]);

    if (totalRestante > 0 && pendentesRestantes === 0) {
      await Processo.update(
        { status: 'CONCLUIDO', dataConclusao: new Date() },
        { where: { id: targetProcessoId }, transaction: t }
      );
    }
  });

  return true;
}

/**
 * Busca um processo pelo tokenAcesso público para envio pelo cliente (RN-08, CB-07).
 * Retorna null se o token não existir ou se o processo já estiver CONCLUIDO.
 * @param {string} tokenAcesso
 */
async function obterProcessoPorTokenPublico(tokenAcesso) {
  if (!tokenAcesso) return null;

  const processo = await Processo.findOne({
    where: { tokenAcesso: String(tokenAcesso).trim() },
    include: [
      {
        model: Cliente,
        as: 'cliente',
        include: [
          {
            model: Empresa,
            as: 'empresa',
            attributes: ['id', 'razaoSocial', 'email']
          }
        ]
      },
      {
        model: DocumentoChecklist,
        as: 'documentos',
        attributes: [
          'id',
          'nomeDocumento',
          'status',
          'arquivoNome',
          'arquivoTipo',
          'dataEnvio'
        ]
      }
    ],
    order: [[{ model: DocumentoChecklist, as: 'documentos' }, 'id', 'ASC']]
  });

  if (!processo || processo.status !== 'EM_ANDAMENTO') {
    return null;
  }

  return enriquecerProcesso(processo);
}

/**
 * Registra o envio criptografado de um documento pelo cliente e conclui o processo
 * automaticamente caso seja o último documento pendente (RN-05, RN-09, RN-10).
 * @param {string} tokenAcesso
 * @param {number} documentoId
 * @param {Object} arquivoMulter
 */
async function receberDocumentoPublico(tokenAcesso, documentoId, arquivoMulter) {
  const conteudoCifrado = cryptoService.cifrarArquivo(arquivoMulter.buffer);

  return sequelize.transaction(async (t) => {
    const processo = await Processo.findOne({
      where: { tokenAcesso: String(tokenAcesso).trim() },
      include: [
        {
          model: DocumentoChecklist,
          as: 'documentos'
        }
      ],
      transaction: t
    });

    if (!processo || processo.status !== 'EM_ANDAMENTO') {
      const erro = new Error(
        'Este link não é mais válido. Solicite um novo link à empresa.'
      );
      erro.status = 404;
      throw erro;
    }

    const docAlvo = (processo.documentos || []).find(
      (d) => d.id === Number(documentoId)
    );

    if (!docAlvo) {
      const erro = new Error('Documento não encontrado neste processo.');
      erro.status = 404;
      throw erro;
    }

    // Operação idempotente: se já foi recebido, mantém estado atual
    if (docAlvo.status !== 'RECEBIDO') {
      await docAlvo.update(
        {
          status: 'RECEBIDO',
          arquivoNome: arquivoMulter.originalname,
          arquivoTipo: arquivoMulter.mimetype,
          arquivoConteudo: conteudoCifrado,
          dataEnvio: new Date()
        },
        { transaction: t }
      );
    }

    // Verifica se ainda restam documentos pendentes no processo (RN-05)
    const pendentesRestantes = await DocumentoChecklist.count({
      where: {
        processoId: processo.id,
        status: 'PENDENTE'
      },
      transaction: t
    });

    let processoConcluido = false;
    if (pendentesRestantes === 0) {
      await processo.update(
        {
          status: 'CONCLUIDO',
          dataConclusao: new Date()
        },
        { transaction: t }
      );
      processoConcluido = true;
    }

    const processoAtualizado = await Processo.findByPk(processo.id, {
      include: [
        {
          model: Cliente,
          as: 'cliente',
          include: [
            {
              model: Empresa,
              as: 'empresa',
              attributes: ['id', 'razaoSocial']
            }
          ]
        },
        {
          model: DocumentoChecklist,
          as: 'documentos',
          attributes: [
            'id',
            'nomeDocumento',
            'status',
            'arquivoNome',
            'arquivoTipo',
            'dataEnvio'
          ]
        }
      ],
      order: [[{ model: DocumentoChecklist, as: 'documentos' }, 'id', 'ASC']],
      transaction: t
    });

    return {
      processo: enriquecerProcesso(processoAtualizado),
      processoConcluido
    };
  });
}

/**
 * Obtém e decifra um documento recebido para download pela empresa autenticada (RN-07, RN-10, CB-12).
 * @param {number} empresaId
 * @param {number|null} processoId
 * @param {number} documentoId
 */
async function baixarDocumentoDecifrado(empresaId, processoId, documentoId) {
  const whereDoc = { id: Number(documentoId) };
  if (processoId) {
    whereDoc.processoId = Number(processoId);
  }

  const documento = await DocumentoChecklist.scope('comConteudo').findOne({
    where: whereDoc,
    include: [
      {
        model: Processo,
        as: 'processo',
        required: true,
        include: [
          {
            model: Cliente,
            as: 'cliente',
            where: { empresaId: Number(empresaId) },
            required: true,
            attributes: []
          }
        ],
        attributes: []
      }
    ]
  });

  if (
    !documento ||
    documento.status !== 'RECEBIDO' ||
    !documento.arquivoConteudo
  ) {
    return null;
  }

  const bufferClaro = cryptoService.decifrarArquivo(
    Buffer.from(documento.arquivoConteudo)
  );

  return {
    arquivoNome: documento.arquivoNome || `documento-${documento.id}.pdf`,
    arquivoTipo: documento.arquivoTipo || 'application/octet-stream',
    conteudo: bufferClaro
  };
}

/**
 * Rejeita um documento recebido (retorna para PENDENTE, limpa o arquivo e reabre o processo)
 * e prepara/envia notificação para o cliente reenviar.
 * @param {number} empresaId
 * @param {number|null} processoId
 * @param {number} documentoId
 * @param {string} motivo
 */
async function rejeitarDocumento(empresaId, processoId, documentoId, motivo = '') {
  const docId = Number(documentoId);
  if (!Number.isInteger(docId) || docId <= 0) {
    return null;
  }

  const whereDoc = { id: docId };
  if (processoId) {
    const procId = Number(processoId);
    if (!Number.isInteger(procId) || procId <= 0) return null;
    whereDoc.processoId = procId;
  }

  const documento = await DocumentoChecklist.findOne({
    where: whereDoc,
    include: [
      {
        model: Processo,
        as: 'processo',
        required: true,
        include: [
          {
            model: Cliente,
            as: 'cliente',
            where: { empresaId: Number(empresaId) },
            required: true,
            include: [
              {
                model: Empresa,
                as: 'empresa',
                attributes: ['razaoSocial']
              }
            ]
          }
        ]
      }
    ]
  });

  if (!documento || documento.status !== 'RECEBIDO') {
    return null;
  }

  const processo = documento.processo;

  await sequelize.transaction(async (t) => {
    await documento.update(
      {
        status: 'PENDENTE',
        arquivoNome: null,
        arquivoTipo: null,
        arquivoConteudo: null,
        dataEnvio: null
      },
      { transaction: t }
    );

    await processo.update(
      {
        status: 'EM_ANDAMENTO',
        dataConclusao: null
      },
      { transaction: t }
    );
  });

  const baseUrl = obterBaseUrl();
  const linkPublico = `${baseUrl}/upload/${processo.tokenAcesso}`;
  const motivoLimpo = String(motivo || '').trim();
  const nomeEmpresa =
    processo.cliente && processo.cliente.empresa
      ? processo.cliente.empresa.razaoSocial
      : 'DocFlow';
  const nomeCliente = processo.cliente ? processo.cliente.nome : 'Cliente';

  const textoMensagem = `Olá, ${nomeCliente}! O documento "${documento.nomeDocumento}" do processo "${processo.nomeProcesso}" (${nomeEmpresa}) precisa ser reenviado porque apresentou divergência.${
    motivoLimpo ? ` Motivo: ${motivoLimpo}.` : ''
  } Por favor, envie novamente pelo link seguro: ${linkPublico}`;

  let linkWhatsapp = null;
  if (processo.cliente && processo.cliente.telefone) {
    let digitos = String(processo.cliente.telefone).replace(/\D/g, '');
    if (digitos.length === 10 || digitos.length === 11) {
      digitos = '55' + digitos;
    }
    if (digitos.length >= 12) {
      linkWhatsapp = `https://wa.me/${digitos}?text=${encodeURIComponent(textoMensagem)}`;
    }
  }

  let linkEmail = null;
  let emailEnviadoAutomaticamente = false;
  if (processo.cliente && processo.cliente.email) {
    const assunto = `Reenvio necessário: ${documento.nomeDocumento} — ${processo.nomeProcesso}`;
    linkEmail = `mailto:${encodeURIComponent(processo.cliente.email)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(textoMensagem)}`;

    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      try {
        const nodemailer = require('nodemailer');
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: String(process.env.SMTP_SECURE || 'false') === 'true',
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
          }
        });

        await transporter.sendMail({
          from: process.env.SMTP_FROM || `"${nomeEmpresa}" <${process.env.SMTP_USER}>`,
          to: processo.cliente.email,
          subject: assunto,
          html: `
            <p>Olá, <strong>${nomeCliente}</strong>.</p>
            <p>O documento <strong>${documento.nomeDocumento}</strong> enviado no processo <strong>${processo.nomeProcesso}</strong> (${nomeEmpresa}) precisa ser reenviado pois apresentou divergência.</p>
            ${motivoLimpo ? `<p><strong>Observação:</strong> ${motivoLimpo}</p>` : ''}
            <p><a href="${linkPublico}">Clique aqui para enviar o documento novamente</a></p>
          `
        });
        emailEnviadoAutomaticamente = true;
      } catch (mailErr) {
        console.error('[DocFlow API] Falha ao enviar notificação SMTP:', mailErr.message);
      }
    }
  }

  return {
    processoId: processo.id,
    documentoId: documento.id,
    documentoNome: documento.nomeDocumento,
    clienteNome: nomeCliente,
    clienteEmail: processo.cliente ? processo.cliente.email : null,
    clienteTelefone: processo.cliente ? processo.cliente.telefone : null,
    motivo: motivoLimpo,
    emailEnviadoAutomaticamente,
    linkPublico,
    linkWhatsapp,
    linkEmail
  };
}

/**
 * Lista o histórico de lembretes enviados de um processo (Plano Pro).
 * @param {number} empresaId
 * @param {number} processoId
 */
async function listarLembretes(empresaId, processoId) {
  const processo = await Processo.findOne({
    where: { id: Number(processoId) },
    include: [
      {
        model: Cliente,
        as: 'cliente',
        where: { empresaId: Number(empresaId) },
        required: true
      },
      {
        model: LembreteEnviado,
        as: 'lembretes'
      }
    ],
    order: [[{ model: LembreteEnviado, as: 'lembretes' }, 'dataHoraEnvio', 'DESC']]
  });

  if (!processo) return null;
  return processo.lembretes || [];
}

/**
 * Registra e dispara um lembrete de envio de documentos pendentes (Exclusivo Plano Pro).
 * @param {number} empresaId
 * @param {number} processoId
 */
async function registrarLembrete(empresaId, processoId) {
  const usoPlano = await obterUsoPlanoEmpresa(empresaId);
  if (!usoPlano.isPro) {
    const erro = new Error(
      'O envio e registro de lembretes é um recurso exclusivo do Plano Pro.'
    );
    erro.status = 403;
    erro.code = 'RECURSO_EXCLUSIVO_PRO';
    throw erro;
  }

  const processo = await Processo.findOne({
    where: { id: Number(processoId) },
    include: [
      {
        model: Cliente,
        as: 'cliente',
        where: { empresaId: Number(empresaId) },
        required: true,
        include: [
          {
            model: Empresa,
            as: 'empresa',
            attributes: ['razaoSocial']
          }
        ]
      },
      {
        model: DocumentoChecklist,
        as: 'documentos'
      }
    ]
  });

  if (!processo) return null;

  const pendentes = (processo.documentos || []).filter(
    (d) => d.status === 'PENDENTE'
  );
  if (pendentes.length === 0) {
    const erro = new Error('Este processo não possui documentos pendentes.');
    erro.status = 400;
    erro.code = 'SEM_PENDENCIAS';
    throw erro;
  }

  const lembrete = await LembreteEnviado.create({
    processoId: processo.id,
    dataHoraEnvio: new Date()
  });

  const enriquecido = enriquecerProcesso(processo);

  if (
    processo.cliente &&
    processo.cliente.email &&
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS
  ) {
    try {
      const nodemailer = require('nodemailer');
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: String(process.env.SMTP_SECURE || 'false') === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS
        }
      });

      const nomeEmpresa =
        processo.cliente.empresa?.razaoSocial || 'DocFlow';
      const listaDocsHtml = pendentes
        .map((d) => `<li>${d.nomeDocumento}</li>`)
        .join('');

      await transporter.sendMail({
        from: process.env.SMTP_FROM || `"${nomeEmpresa}" <${process.env.SMTP_USER}>`,
        to: processo.cliente.email,
        subject: `Lembrete de envio de documentos — ${processo.nomeProcesso}`,
        html: `
          <p>Olá, <strong>${processo.cliente.nome}</strong>.</p>
          <p>Este é um lembrete referente ao processo <strong>${processo.nomeProcesso}</strong> (${nomeEmpresa}).</p>
          <p>Documentos pendentes:</p>
          <ul>${listaDocsHtml}</ul>
          <p><a href="${enriquecido.linkPublico}">Clique aqui para enviar pelo link seguro</a></p>
        `
      });
    } catch (mailErr) {
      console.error('[DocFlow API] Falha ao enviar lembrete SMTP:', mailErr.message);
    }
  }

  return {
    lembrete,
    linkPublico: enriquecido.linkPublico,
    linkWhatsapp: enriquecido.linkWhatsapp,
    linkEmail: enriquecido.linkEmail
  };
}

/**
 * Lista todos os lembretes da empresa autenticada com include de Processo e Cliente.
 * @param {number} empresaId
 * @param {Object} filtros
 */
async function listarTodosLembretesEmpresa(empresaId, { processoId } = {}) {
  const whereLembrete = {};
  if (processoId) {
    whereLembrete.processoId = Number(processoId);
  }

  return LembreteEnviado.findAll({
    where: whereLembrete,
    include: [
      {
        model: Processo,
        as: 'processo',
        required: true,
        include: [
          {
            model: Cliente,
            as: 'cliente',
            where: { empresaId: Number(empresaId) },
            required: true
          }
        ]
      }
    ],
    order: [['dataHoraEnvio', 'DESC']]
  });
}

/**
 * Busca um lembrete específico por ID garantindo isolamento multi-tenant.
 * @param {number} empresaId
 * @param {number} lembreteId
 */
async function obterLembretePorId(empresaId, lembreteId) {
  const id = Number(lembreteId);
  if (!Number.isInteger(id) || id <= 0) return null;

  return LembreteEnviado.findOne({
    where: { id },
    include: [
      {
        model: Processo,
        as: 'processo',
        required: true,
        include: [
          {
            model: Cliente,
            as: 'cliente',
            where: { empresaId: Number(empresaId) },
            required: true
          }
        ]
      }
    ]
  });
}

/**
 * Atualiza a data/hora ou processo de um lembrete existente.
 * @param {number} empresaId
 * @param {number} lembreteId
 * @param {Object} dados
 */
async function atualizarLembrete(empresaId, lembreteId, { dataHoraEnvio }) {
  const lembrete = await obterLembretePorId(empresaId, lembreteId);
  if (!lembrete) return null;

  if (dataHoraEnvio !== undefined) {
    const dt = new Date(dataHoraEnvio);
    if (Number.isNaN(dt.getTime())) {
      const erro = new Error('Informe uma data/hora válida para o lembrete.');
      erro.status = 400;
      erro.code = 'DATA_INVALIDA';
      throw erro;
    }
    await lembrete.update({ dataHoraEnvio: dt });
  }

  return obterLembretePorId(empresaId, lembrete.id);
}

/**
 * Exclui um lembrete pertencente à empresa autenticada.
 * @param {number} empresaId
 * @param {number|null} processoId
 * @param {number} lembreteId
 */
async function excluirLembrete(empresaId, processoId, lembreteId) {
  const id = Number(lembreteId);
  if (!Number.isInteger(id) || id <= 0) return false;

  const whereLembrete = { id };
  if (processoId) {
    whereLembrete.processoId = Number(processoId);
  }

  const lembrete = await LembreteEnviado.findOne({
    where: whereLembrete,
    include: [
      {
        model: Processo,
        as: 'processo',
        required: true,
        include: [
          {
            model: Cliente,
            as: 'cliente',
            where: { empresaId: Number(empresaId) },
            required: true
          }
        ]
      }
    ]
  });

  if (!lembrete) return false;

  await lembrete.destroy();
  return true;
}

module.exports = {
  LIMITE_PROCESSOS_GRATIS,
  LIMITE_DOCUMENTOS_GRATIS,
  DOCUMENTOS_SUGERIDOS_PADRAO,
  obterUsoPlanoEmpresa,
  calcularProgresso,
  formatarDataBR,
  listarProcessos,
  criarProcesso,
  obterProcessoDetalhe,
  atualizarProcesso,
  excluirProcesso,
  listarDocumentosEmpresa,
  obterDocumentoDetalhe,
  adicionarDocumentoChecklist,
  atualizarDocumentoChecklist,
  removerDocumentoChecklist,
  rejeitarDocumento,
  obterProcessoPorTokenPublico,
  receberDocumentoPublico,
  baixarDocumentoDecifrado,
  listarLembretes,
  registrarLembrete,
  listarTodosLembretesEmpresa,
  obterLembretePorId,
  atualizarLembrete,
  excluirLembrete
};

require('dotenv').config();
const express = require('express');
const axios = require('axios');
const winston = require('winston');

const app = express();
const PORT = process.env.PORT || 3000;

// Configuração do Winston Logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'ellevchat-zendesk-webhook' },
  transports: [
    // Logs de erro em arquivo separado
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    // Todos os logs em arquivo combinado
    new winston.transports.File({ filename: 'logs/combined.log' }),
    // Logs no console com formato legível
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message, timestamp, ...meta }) => {
          const metaStr = Object.keys(meta).length > 1 ? JSON.stringify(meta, null, 2) : '';
          return `${timestamp} [${level}]: ${message} ${metaStr}`;
        })
      )
    })
  ]
});

// Middleware para parsear JSON
app.use(express.json());

// Configuração do Zendesk
const ZENDESK_SUBDOMAIN = process.env.ZENDESK_SUBDOMAIN;
const ZENDESK_EMAIL = process.env.ZENDESK_EMAIL;
const ZENDESK_API_TOKEN = process.env.ZENDESK_API_TOKEN;

const zendeskApi = axios.create({
  baseURL: `https://${ZENDESK_SUBDOMAIN}.zendesk.com/api/v2`,
  auth: {
    username: `${ZENDESK_EMAIL}/token`,
    password: ZENDESK_API_TOKEN
  },
  headers: {
    'Content-Type': 'application/json'
  }
});

// ============================================
// BASE DE DADOS MOCK - BOLETOS
// ============================================

/**
 * Função mock para buscar boleto pelo número de telefone
 * @param {string} phone - Número de telefone do cliente
 * @returns {Object|null} - Dados do boleto ou null se não encontrado
 */
function findBoleto(phone) {
  // Base de dados mock de boletos
  const boletosDatabase = {
    '5511999999999': {
      id: 'BOL-001',
      clientName: 'João Silva',
      value: 'R$ 150,00',
      dueDate: '2026-02-15',
      status: 'pendente',
      link: 'https://pagamentos.exemplo.com/boleto/BOL-001'
    },
    '5511888888888': {
      id: 'BOL-002',
      clientName: 'Maria Santos',
      value: 'R$ 320,50',
      dueDate: '2026-02-20',
      status: 'pendente',
      link: 'https://pagamentos.exemplo.com/boleto/BOL-002'
    },
    '5511777777777': {
      id: 'BOL-003',
      clientName: 'Carlos Oliveira',
      value: 'R$ 89,90',
      dueDate: '2026-01-30',
      status: 'vencido',
      link: 'https://pagamentos.exemplo.com/boleto/BOL-003'
    }
  };

  // Normaliza o telefone removendo caracteres especiais
  const normalizedPhone = phone.replace(/\D/g, '');
  
  const boleto = boletosDatabase[normalizedPhone] || null;
  
  if (boleto) {
    logger.info('Boleto encontrado na base de dados', { phone: normalizedPhone, boletoId: boleto.id });
  } else {
    logger.warn('Boleto não encontrado na base de dados', { phone: normalizedPhone });
  }
  
  return boleto;
}

// ============================================
// FUNÇÕES DO ZENDESK
// ============================================

/**
 * Cria um ticket no Zendesk
 * @param {Object} data - Dados do EllevChat
 * @param {string} data.clientName - Nome do cliente
 * @param {string} data.phoneNumber - Número de telefone do cliente
 * @param {string} data.message - Conteúdo da mensagem
 * @returns {Promise<Object>} - Resposta da API do Zendesk
 */
async function createZendeskTicket(data) {
  const { clientName, phoneNumber, message } = data;

  const ticketPayload = {
    ticket: {
      subject: `Atendimento EllevChat - ${clientName}`,
      comment: {
        body: `Nome do Cliente: ${clientName}\nTelefone: ${phoneNumber}\n\nMensagem:\n${message}`
      },
      requester: {
        name: clientName,
        phone: phoneNumber
      },
      priority: 'normal'
    }
  };

  try {
    const response = await zendeskApi.post('/tickets.json', ticketPayload);
    logger.info('Ticket criado com sucesso no Zendesk', { 
      ticketId: response.data.ticket.id,
      clientName,
      phoneNumber
    });
    return response.data;
  } catch (error) {
    logger.error('Erro ao criar ticket no Zendesk', { 
      error: error.response?.data || error.message,
      clientName,
      phoneNumber
    });
    throw error;
  }
}

/**
 * Adiciona um comentário a um ticket existente no Zendesk
 * @param {number} ticketId - ID do ticket
 * @param {string} comment - Texto do comentário
 * @param {boolean} isPublic - Se o comentário é público (true) ou privado (false)
 * @returns {Promise<Object>} - Resposta da API do Zendesk
 */
async function addTicketComment(ticketId, comment, isPublic = true) {
  const commentPayload = {
    ticket: {
      comment: {
        body: comment,
        public: isPublic
      }
    }
  };

  try {
    const response = await zendeskApi.put(`/tickets/${ticketId}.json`, commentPayload);
    logger.info('Comentário adicionado ao ticket', { 
      ticketId,
      isPublic,
      commentType: isPublic ? 'público' : 'privado'
    });
    return response.data;
  } catch (error) {
    logger.error('Erro ao adicionar comentário ao ticket', { 
      ticketId,
      error: error.response?.data || error.message
    });
    throw error;
  }
}

// ============================================
// PROCESSAMENTO DE MENSAGENS
// ============================================

/**
 * Verifica se a mensagem contém a palavra "boleto"
 * @param {string} message - Mensagem a ser verificada
 * @returns {boolean}
 */
function containsBoletoKeyword(message) {
  if (!message) return false;
  return message.toLowerCase().includes('boleto');
}

/**
 * Processa mensagem relacionada a boleto
 * @param {Object} ellevChatData - Dados do EllevChat
 * @param {number} ticketId - ID do ticket criado
 * @returns {Promise<Object|null>} - Resultado do processamento
 */
async function processBoletoMessage(ellevChatData, ticketId) {
  const { phoneNumber, clientName } = ellevChatData;
  
  logger.info('Processando solicitação de boleto', { clientName, phoneNumber });
  
  const boleto = findBoleto(phoneNumber);
  
  if (boleto) {
    const boletoComment = `
📋 **BOLETO ENCONTRADO**

Cliente: ${boleto.clientName}
ID do Boleto: ${boleto.id}
Valor: ${boleto.value}
Vencimento: ${boleto.dueDate}
Status: ${boleto.status}

🔗 Link para pagamento: ${boleto.link}
    `.trim();
    
    // Envia como comentário público para que o cliente veja
    await addTicketComment(ticketId, boletoComment, true);
    
    logger.info('Link do boleto enviado ao ticket', { 
      ticketId,
      boletoId: boleto.id,
      status: 'sucesso'
    });
    
    return { found: true, boleto };
  } else {
    const notFoundComment = `
⚠️ **BOLETO NÃO ENCONTRADO**

Não foi possível localizar boletos pendentes para o telefone: ${phoneNumber}

Ação necessária: Verificar manualmente no sistema de faturamento.
    `.trim();
    
    // Envia como comentário privado (nota interna) para o agente
    await addTicketComment(ticketId, notFoundComment, false);
    
    logger.warn('Boleto não encontrado para o cliente', { 
      ticketId,
      phoneNumber,
      status: 'não_encontrado'
    });
    
    return { found: false, boleto: null };
  }
}

// ============================================
// ENDPOINT WEBHOOK
// ============================================

app.post('/ellevchat-webhook', async (req, res) => {
  const requestId = Date.now().toString(36) + Math.random().toString(36).substr(2);
  
  // Log completo do body para mapeamento dos campos da API do EllevChat
  logger.info('Requisição recebida do EllevChat', {
    requestId,
    headers: req.headers,
    body: req.body
  });
  
  console.log('=== REQUISIÇÃO RECEBIDA DO ELLEVCHAT ===');
  console.log('Request ID:', requestId);
  console.log('Timestamp:', new Date().toISOString());
  console.log('Body:', JSON.stringify(req.body, null, 2));
  console.log('==========================================');

  try {
    // TODO: Ajustar o mapeamento dos campos conforme a estrutura real da API do EllevChat
    const ellevChatData = {
      clientName: req.body.clientName || req.body.name || req.body.contact?.name || 'Cliente não identificado',
      phoneNumber: req.body.phoneNumber || req.body.phone || req.body.contact?.phone || 'Não informado',
      message: req.body.message || req.body.text || req.body.content || JSON.stringify(req.body)
    };

    // Cria o ticket no Zendesk
    const ticketResult = await createZendeskTicket(ellevChatData);
    const ticketId = ticketResult.ticket.id;

    let boletoResult = null;

    // Verifica se a mensagem contém a palavra "boleto"
    if (containsBoletoKeyword(ellevChatData.message)) {
      logger.info('Palavra-chave "boleto" detectada na mensagem', { requestId, ticketId });
      boletoResult = await processBoletoMessage(ellevChatData, ticketId);
    }

    logger.info('Webhook processado com sucesso', {
      requestId,
      ticketId,
      hasBoletoRequest: !!boletoResult,
      boletoFound: boletoResult?.found || false
    });

    res.status(200).json({
      success: true,
      message: 'Ticket criado com sucesso',
      ticketId,
      boletoProcessed: !!boletoResult,
      boletoFound: boletoResult?.found || false
    });
  } catch (error) {
    logger.error('Erro ao processar webhook', {
      requestId,
      error: error.message,
      stack: error.stack
    });

    res.status(500).json({
      success: false,
      message: 'Erro ao processar webhook',
      error: error.message
    });
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  logger.info(`Servidor iniciado na porta ${PORT}`);
  console.log(`Servidor rodando na porta ${PORT}`);
  console.log(`Webhook endpoint: POST http://localhost:${PORT}/ellevchat-webhook`);
});

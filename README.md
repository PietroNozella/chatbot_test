# EllevChat → Zendesk Webhook Integration

Sistema de integração automatizada entre EllevChat e Zendesk com processamento inteligente de mensagens e busca de boletos.

## 📋 Conceito

Este servidor Node.js atua como uma ponte entre o EllevChat (plataforma de chat) e o Zendesk (sistema de tickets de suporte), automatizando o fluxo de atendimento ao cliente.

### Fluxo de Funcionamento

```
┌─────────────┐         ┌──────────────┐         ┌──────────────┐
│  EllevChat  │─────────│  Webhook     │─────────│   Zendesk    │
│  (Cliente)  │  POST   │  Server      │   API   │  (Tickets)   │
└─────────────┘         └──────────────┘         └──────────────┘
                               │
                               │ Busca boleto
                               ↓
                        ┌──────────────┐
                        │  Base de     │
                        │  Dados Mock  │
                        └──────────────┘
```

### O que o sistema faz:

1. **Recebe mensagens do EllevChat** através do endpoint webhook
2. **Cria automaticamente um ticket no Zendesk** com:
   - Nome do cliente
   - Número de telefone
   - Conteúdo da mensagem
3. **Detecta palavras-chave** (ex: "boleto") na mensagem
4. **Busca informações** na base de dados quando detectar "boleto"
5. **Adiciona comentários automáticos** ao ticket com:
   - Link do boleto (comentário público) se encontrado
   - Nota interna (comentário privado) se não encontrado
6. **Registra tudo** em logs detalhados para auditoria

## 🚀 Instalação

### Pré-requisitos

- Node.js 16+ instalado
- Conta no Zendesk com API habilitada
- Token de API do Zendesk

### Passos

1. Clone ou baixe este repositório

2. Instale as dependências:
```bash
npm install
```

3. Configure as variáveis de ambiente:
```bash
# Copie o arquivo de exemplo
cp env.example .env

# Edite o .env com suas credenciais
```

4. Configure o arquivo `.env`:
```env
ZENDESK_SUBDOMAIN=sua-empresa
ZENDESK_EMAIL=seu-email@empresa.com
ZENDESK_API_TOKEN=seu-token-aqui
PORT=3000
```

## 🔑 Como obter as credenciais do Zendesk

1. **Subdomain**: É o nome antes de `.zendesk.com` na URL (ex: `empresa.zendesk.com` → subdomain é `empresa`)
2. **Email**: Email do administrador do Zendesk
3. **API Token**: 
   - Acesse: Admin → Channels → API
   - Ative a opção "Token Access"
   - Clique em "Add API Token"
   - Copie o token gerado

## ▶️ Executar o Servidor

### Modo Produção
```bash
npm start
```

### Modo Desenvolvimento (auto-reload)
```bash
npm run dev
```

O servidor estará disponível em: `http://localhost:3000`

## 📡 Endpoints

### `POST /ellevchat-webhook`

Recebe notificações do EllevChat e processa automaticamente.

**Exemplo de requisição:**
```json
{
  "clientName": "João Silva",
  "phoneNumber": "5511999999999",
  "message": "Olá, gostaria de receber o boleto"
}
```

**Exemplo de resposta (sucesso):**
```json
{
  "success": true,
  "message": "Ticket criado com sucesso",
  "ticketId": 12345,
  "boletoProcessed": true,
  "boletoFound": true
}
```

### `GET /health`

Verifica se o servidor está funcionando.

**Resposta:**
```json
{
  "status": "ok",
  "timestamp": "2026-01-23T10:30:00.000Z"
}
```

## 🗂️ Sistema de Logs

O sistema utiliza **Winston** para logging estruturado:

### Arquivos de Log

- `logs/error.log` - Apenas erros
- `logs/combined.log` - Todos os logs (info, warn, error)
- Console - Logs coloridos em tempo real

### Eventos Registrados

✅ **Sucesso:**
- Ticket criado no Zendesk
- Boleto encontrado
- Comentário adicionado ao ticket

❌ **Erro:**
- Falha na criação do ticket
- Erro na API do Zendesk
- Erro no processamento do webhook

⚠️ **Avisos:**
- Boleto não encontrado
- Campos faltantes na requisição

### Exemplo de Log

```json
{
  "level": "info",
  "message": "Ticket criado com sucesso no Zendesk",
  "timestamp": "2026-01-23 10:30:15",
  "ticketId": 12345,
  "clientName": "João Silva",
  "phoneNumber": "5511999999999"
}
```

## 🎯 Processamento Inteligente de Mensagens

### Detecção de Palavras-chave

O sistema analisa cada mensagem em busca de palavras-chave específicas:

| Palavra-chave | Ação |
|---------------|------|
| **boleto** | Busca boleto na base de dados e envia link |

### Função `findBoleto(phone)`

Base de dados mock para testes:

```javascript
{
  '5511999999999': {
    id: 'BOL-001',
    value: 'R$ 150,00',
    dueDate: '2026-02-15',
    status: 'pendente',
    link: 'https://pagamentos.exemplo.com/boleto/BOL-001'
  }
}
```

**Como funciona:**
1. Recebe o número de telefone
2. Normaliza (remove caracteres especiais)
3. Busca na base de dados
4. Retorna o boleto ou `null`

### Comentários Automáticos no Zendesk

#### Boleto Encontrado (Público)
```
📋 BOLETO ENCONTRADO

Cliente: João Silva
ID do Boleto: BOL-001
Valor: R$ 150,00
Vencimento: 2026-02-15
Status: pendente

🔗 Link para pagamento: https://pagamentos.exemplo.com/boleto/BOL-001
```

#### Boleto Não Encontrado (Privado - Nota Interna)
```
⚠️ BOLETO NÃO ENCONTRADO

Não foi possível localizar boletos pendentes para o telefone: 5511999999999

Ação necessária: Verificar manualmente no sistema de faturamento.
```

## 🔧 Configuração no EllevChat

Para conectar o EllevChat ao webhook:

1. Acesse as configurações de integrações no EllevChat
2. Adicione um novo webhook
3. Configure a URL: `http://seu-servidor:3000/ellevchat-webhook`
4. Método: `POST`
5. Selecione os eventos que devem disparar o webhook

## 🧪 Testando o Sistema

### Teste Manual com cURL

```bash
curl -X POST http://localhost:3000/ellevchat-webhook \
  -H "Content-Type: application/json" \
  -d '{
    "clientName": "João Silva",
    "phoneNumber": "5511999999999",
    "message": "Preciso do meu boleto"
  }'
```

### Telefones de Teste (Base Mock)

| Telefone | Status | Valor |
|----------|--------|-------|
| 5511999999999 | Pendente | R$ 150,00 |
| 5511888888888 | Pendente | R$ 320,50 |
| 5511777777777 | Vencido | R$ 89,90 |

## 📂 Estrutura do Projeto

```
chatbot/
├── server.js           # Servidor principal
├── package.json        # Dependências do projeto
├── .env               # Variáveis de ambiente (não comitar!)
├── env.example        # Template de variáveis
├── README.md          # Este arquivo
└── logs/              # Diretório de logs (criado automaticamente)
    ├── error.log      # Apenas erros
    └── combined.log   # Todos os logs
```

## 🛠️ Tecnologias Utilizadas

- **Node.js** - Runtime JavaScript
- **Express** - Framework web
- **Axios** - Cliente HTTP para API do Zendesk
- **Winston** - Sistema de logging
- **dotenv** - Gerenciamento de variáveis de ambiente

## 📈 Próximos Passos / Melhorias Futuras

- [ ] Conectar a uma base de dados real (MongoDB, PostgreSQL)
- [ ] Adicionar autenticação no webhook (API Key, JWT)
- [ ] Implementar mais palavras-chave (segunda via, cancelamento, etc)
- [ ] Dashboard de métricas e analytics
- [ ] Testes unitários e integração
- [ ] Rate limiting para proteger contra abuso
- [ ] Integração com outras plataformas (WhatsApp Business, Telegram)

## 🐛 Troubleshooting

### Erro: "ZENDESK_SUBDOMAIN is undefined"
**Solução:** Verifique se o arquivo `.env` está configurado corretamente.

### Erro: "Authentication failed"
**Solução:** Confirme se o email e token da API do Zendesk estão corretos.

### Logs não aparecem
**Solução:** Crie a pasta `logs/` manualmente: `mkdir logs`

### Webhook não recebe dados
**Solução:** Verifique se o EllevChat está configurado com a URL correta e se o servidor está acessível.

## 📄 Licença

Este projeto é de código aberto para fins educacionais e de desenvolvimento.

## 👤 Autor

Desenvolvido para integração EllevChat → Zendesk

## 🤝 Contribuindo

Sugestões e melhorias são bem-vindas! Sinta-se à vontade para:
- Reportar bugs
- Sugerir novas features
- Submeter pull requests

---

**Nota:** A base de dados de boletos é **MOCK** (simulada) para fins de desenvolvimento. Em produção, substitua pela integração com seu sistema real de faturamento.


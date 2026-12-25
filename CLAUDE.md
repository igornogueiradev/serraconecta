# Meu Executivo Gramado — Painel de Gestão

Webapp pessoal exclusivo de Igor (igor_flavio12@hotmail.com) para gestão de agendamentos, financeiro e leads do serviço de transfer executivo na Serra Gaúcha.

**Painel:** https://serraconecta-1737c.web.app  
**Landing page:** https://meuexecutivogramado.vercel.app (repo: github.com/igornogueiradev/meuexecutivogramado)  
**Stack:** React + TypeScript + Vite + Tailwind + shadcn/ui + Firebase (Firestore + Auth + Hosting)  
**Idioma:** Sempre responder em português-br.

---

## Regras de trabalho

- Após qualquer alteração no painel: `npm run build && firebase deploy --only hosting,firestore` (sem o CLI instalado: `npx -y firebase-tools deploy --only hosting,firestore --project serraconecta-1737c`)
- Depois de publicar, sempre fazer o commit e enviar para o GitHub (`git push origin main`), sem perguntar
- Para a landing page: editar em `c:\Users\Igor\Projetos\meuexecutivogramado` e `git push origin main` (Vercel faz deploy automático)
- Nunca criar arquivos de documentação extras além deste CLAUDE.md
- Não adicionar comentários desnecessários no código

---

## Acesso e segurança

- Login bloqueado para qualquer e-mail diferente de `igor_flavio12@hotmail.com` (validação em `src/pages/Login.tsx`)
- Sem tela de cadastro — só login
- Firestore rules: dados financeiros/agenda/leads são privados (só autenticado lê); leads aceitam escrita pública (da landing page)

---

## Identidade visual

- **Cores:** verde `#70885f` (HSL 95 18% 45%) como primária, azul escuro `#13324a` (HSL 206 59% 18%) como secundária
- Definidas em `src/index.css` via variáveis CSS `--primary` e `--secondary`
- Alinhadas com a landing page meuexecutivogramado.vercel.app

---

## Histórico de implementações

### Transformação para painel pessoal (jun/2026)
- Removidas: páginas de Disponibilidades, Repasses, Minhas Disponibilidades, Meus Repasses, Solicitações
- `src/pages/Login.tsx` — simplificado (só login), bloqueio de e-mails não autorizados, marca renomeada
- `src/pages/HomePage.tsx` — reescrita como dashboard pessoal (compromissos de amanhã + atalhos rápidos)
- `src/components/AppSidebar.tsx` — apenas Início, Leads, Agenda, Perfil, Financeiro
- `src/components/BottomNav.tsx` — Início, Leads, Agenda, Financeiro, Perfil
- `src/index.css` — paleta de cores atualizada para verde/azul escuro da marca

### Sistema de Leads
- `src/pages/LeadsPage.tsx` — listagem de leads com filtros, WhatsApp, conversão em agendamento
- `src/hooks/useLeads.ts` — fetch/update de leads no Firestore
- Firestore collection `leads`: escrita pública (landing page), leitura/update apenas autenticado
- Lead status: `novo` → `respondido` → `agendado`

### Integração Landing Page ↔ Painel
- `meuexecutivogramado/script.js` — ao submeter o formulário de orçamento, salva lead no Firestore E abre WhatsApp
- `meuexecutivogramado/index.html` — script carregado como módulo ES para permitir imports Firebase

### Formulário do site por serviço (out/2026)
- Site grava no lead: `servico` (`transfer` | `city_tour` | `transfer_city_tour`), `passageiros`, `adultos`, `criancas`, `transfer{}`, `voo_ida{}`, `voo_volta{}`, `city_tour{}`
- `src/pages/LeadsPage.tsx` exibe esses dados; "Converter em Agendamento" usa `leadParaAgendamentos()` e, em Transfer + City Tour, oferece criar o passeio em seguida

### Agendamento por categoria (out/2026)
- Tipos no formulário: Transfer, Passeio / City Tour, Outro (Fretamento removido; registros antigos continuam abrindo)
- `src/pages/financeiro/AgendamentoForm.tsx` — formulário único usado por NovoAgendamento e EditarAgendamento; campos mudam conforme o tipo
- `src/utils/financeiro/agendamento.ts` — `layoutTipo()`, rótulos por tipo, `montarRota()`/`separarRota()`, conversão de lead
- `destino` continua sendo o texto exibido (rota, roteiro ou descrição); `origem` guarda origem / embarque / local
- Edição usa `salvarEdicaoAgendamento()` (apaga campos esvaziados com `deleteField`)
- Questionário: CPF obrigatório (`src/utils/cpf.ts`); vem pré-preenchido com os dados do agendamento
- `questionario_respostas`: ID do documento = ID do agendamento; regras permitem `get` público e `list` só do dono (idem `agendamentos`)

### Motoristas parceiros (nov/2026)
- `motoristas/{id}` (nome, telefone, token) — cadastro em `src/pages/financeiro/Motoristas.tsx`
- Agendamento: `motoristas_ida[]` e `motoristas_volta[]` (um por carro; `"eu"` = o próprio Igor; vazio = só o Igor). Campos antigos `motorista_id`/`motorista_volta_id` são lidos por `motoristasDoTrecho()` e convertidos ao editar
- Agenda: filtro Todos / Eu / cada motorista, por trecho
- `agenda_motorista/{token}`: cópia sem valores dos serviços de hoje em diante, refeita por `sincronizarAgendasMotoristas()` sempre que a Agenda carrega; página pública `/m/:token` (`src/pages/MotoristaAgenda.tsx`)
- Agenda: botão "Confirmar com cliente" por trecho — WhatsApp com `mensagemConfirmacao()` (`src/utils/whatsapp.ts`), texto por tipo; usa dados do questionário se houver
- Volta com `origem_volta` + `destino_volta` (rota montada); `formatarRota()` troca ">" antigos por "→"

### City Tour dentro do Transfer (dez/2026)
- Agendamento de Transfer pode ter `city_tour { data, hora, hora_fim?, embarque?, roteiro?, valor? }` e `motoristas_tour[]` — vira um trecho próprio (`'tour'`) na Agenda, na agenda do motorista e no "Confirmar com cliente"
- `valorCombinado` continua sendo o TOTAL; `city_tour.valor` é a parte do tour (`valorTransfer()` = total − tour)
- Sugestão de saída pelo horário do voo: `horaSaidaParaVoo()` = voo − 4h40 (embarque 40 min antes + 4h)
- Site: "Horário do voo de volta" grava em `voo_volta.horario`; `transfer.hora_volta` de leads antigos é tratado como horário do voo
- Lead "Transfer + City Tour" vira um agendamento só (`leadParaAgendamento()`); questionário pede `embarque_tour` e roteiro

### City Tour em vários dias (dez/2026)
- `city_tours[] { data, hora, hora_fim?, embarque?, roteiro?, valor?, motoristas? }` substitui `city_tour` + `motoristas_tour` (lidos por `diasTour()` e convertidos ao editar). No Transfer são os dias de tour; no Passeio são os dias 2 em diante (dia 1 = campos principais)
- Trechos `tour-N` (= `diasTour(a)[N]`); `diasDoServico()` lista todos os dias (passeio inclui o dia 1); `valorTransfer()` = total − soma dos valores dos dias
- Resposta: `dias_tour[] { embarque, roteiro }` alinhado com `diasDoServico()`; `respostaDoDia()` lê, com fallback para `embarque_tour`/`ponto_embarque`/`roteiro` (ainda gravados para o dia 1)
- Contrato com 1 dia sai idêntico ao anterior (não invalida aceites); com mais dias lista "1º dia", "2º dia"...
- Questionário mostra cada etapa (`etapasViagem()`) com Embarque e Destino explícitos: aeroporto fixo + voo dentro da etapa; hospedagem (nome + endereço) pedida na primeira vez que a cidade aparece

### WhatsApp, avaliação e comissão (dez/2026)
- `numeroWhatsApp()`: com "+" ou "00" é internacional (sem 55); 10/11 dígitos sem "+" recebem 55. `usuarioWhatsApp()`: contato com letras = nome de usuário → abre o WhatsApp só com o texto (na página do motorista o usuário é copiado)
- Página do motorista: botão do cliente abre com `mensagemMotorista()` (nome do motorista, data, rota, embarque, voo; carro e placa ficam para o dia)
- Agenda: "Pedir avaliação" em serviços concluídos ou passados → `mensagemAvaliacao()` com link do Google; marca `agendamento.avaliacao_pedida`
- Receita só de comissão (repasse em que o cliente paga direto ao colega): aceita sem km e sem corrida

### Contrato do cliente (dez/2026)
- Todos os tipos (`contratoAplicavel()`); em "Outro" a descrição do agendamento é o "Tipo de serviço" e a hora extra fica a acordar; texto em `src/utils/contrato.ts` (`montarContrato()`), contratada fixa em `CONTRATADA` (Thayná Dantas de Araújo – ME)
- PDF A4: `src/utils/generateContratoPDF.ts`; tela: `src/components/ContratoView.tsx`; assinatura da contratada em `public/assinatura-contratada.png`
- Termos (entrada %, hora extra tour, espera no aeroporto) editáveis no Perfil (`users.contrato`), gravados em `agendamento.contrato_termos` ao criar; sem isso usa `TERMOS_PADRAO` (30% / R$ 60 / R$ 50 após a 1ª hora). `espera_transfer` substituiu `hora_extra_transfer` (R$ 40), que é ignorado
- Data do contrato = `created_at` do agendamento
- Fluxo: cliente preenche (nome e sobrenome obrigatórios) e aceita → `resposta.contrato_aceito_em` + `contrato_aceito_doc` (cópia do texto aceito) + `agendamento.contrato_aceito` → Igor confere e assina → `agendamento.contrato_assinado { em, doc }`; o PDF assinado usa sempre essa cópia
- `src/components/ContratoPainel.tsx` (card da Agenda): alertas, assinar, pedir correção, corrigir pelo painel, prévia, enviar. Só assina se o texto atual for igual ao aceito (`aceiteVigente()`); se mudou, pede novo aceite (`contrato_reaceite`)
- Cliente desenha a assinatura (`src/components/AssinaturaPad.tsx`, obrigatória) → `resposta.assinatura_cliente` (PNG em data URL), copiada para o contrato e o PDF
- Ao assinar, nome e telefone da resposta vão para `clienteNome`/`clienteTelefone` (`cliente_sincronizado`); `atualizarClientesAssinados()` faz isso uma vez nos já assinados
- `resposta.telefone_extra`: segundo contato opcional (Agenda, voucher e agenda do motorista)
- Voucher e contrato só aparecem para o cliente depois de `contrato_assinado`
- Saída no horário do voo ou depois dele: `saidaIncompativel()`; o formulário não salva, o contrato usa voo − 4h40 (`comSaidaAjustada()`) e o painel só assina depois de "Usar saída às ..."
- Regras: cliente só grava a resposta antes de responder ou com `questionario_edicao_habilitada`
- Versão 2 do contrato (`VERSAO_CONTRATO`, gravada em `ContratoDoc.versao`): serviço por etapa em ordem de data (Ida / Trecho adicional / City Tour / Volta com Data e horário, Embarque e Destino com o hotel) + Resumo; cancelamento com reembolso integral em até 7 dias úteis (≥ 48h ou por iniciativa da contratada). Contrato já aceito sem `versao` continua na versão 1 (`versaoDoContrato()`), texto idêntico ao antigo
- Versão 3: cancelamento com mais de 72h → remarcação ou reembolso integral; entre 72h e 48h → 70% do valor pago; ambos em até 7 dias úteis (`restituicao()`). Aceites v1/v2 continuam com o próprio texto
- Versão 4: saldo de 70% "integralmente quitado até a data de realização do serviço, antes do seu início"; rótulo "Saldo até o dia do serviço" (`quitacaoSaldo`/`rotuloSaldo`)
- O FAQ da landing page (cancelamento, reserva, pagamento) deve dizer o mesmo que o contrato: mudou um, muda o outro

### Trechos adicionais (dez/2026)
- `trechos_extras[] { data, hora, origem, destino, motoristas? }` no Transfer (ex.: POA → Nova Petrópolis → Gramado → POA); cada um vira trecho `extra-N` na Agenda, agenda do motorista, voucher, questionário, contrato e "Confirmar com cliente". Valor incluído no valor do transfer
- Saída da volta é manual, com sugestão (botão "Usar") de voo − 4h40

### Questionário por etapas da viagem (dez/2026)
- Regras em `src/utils/questionario.ts`: `etapasViagem()` (ordem cronológica, usada no questionário, voucher e WhatsApp), `cidadesHospedagem()`, `cidadeDoTour()`, `vooInformado()` (dado do cliente, senão o do agendamento), `equipamentosSugeridos()` (< 4 anos cadeirinha; 4 a 7 assento)
- Resposta: `hoteis[] { cidade, hotel }` (substitui `hotel`, lido só em respostas antigas), `horario_voo*`, `voo*_pendente`, `idades_criancas[]` (0 = menos de 1 ano), `atencao[]` + `atencao_detalhe` (geram `item_volumoso*` e `mobilidade_reduzida*`)
- `agendamento.entrada_combinada` (R$): se preenchida, o contrato usa esse valor no lugar do percentual (`entradaDoContrato()`)

### Transfer sem voo: hotel em Porto Alegre etc. (dez/2026)
- `agendamento.ida_aeroporto` / `volta_aeroporto`: escolha "Aeroporto" ou "Hotel / endereço" por trecho; `false` esconde o voo em tudo e pede o hotel. Sem o campo (agendamentos antigos), `pontaAeroporto()` decide pelo texto ou pelo voo gravado
- Contrato: "Busca em hotel ou endereço" com tolerância de 30 min (`TOLERANCIA_ENDERECO_MIN`) e depois `espera_transfer` por hora; só entra quando o campo existe, para não mudar contratos já aceitos
- Formulário: "Aeroporto" com hotel na ponta do voo não salva (sugere "Aeroporto POA"); trechos fora de ordem geram aviso e confirmação

### Fluxo de atendimento e calendário (dez/2026)
- `src/utils/atendimento.ts`: `pendencias()` dá o próximo passo de cada serviço ativo e futuro: enviar questionário → lembrar (2 dias sem resposta, `LEMBRETE_DIAS`) → conferir e assinar → enviar contrato e voucher → confirmar com o cliente (48h antes, por trecho, `CONFIRMAR_HORAS`) → pedir avaliação (do dia seguinte até 7 dias, `AVALIACAO_DIAS`)
- Entrada e conclusão/saldo ficam manuais (em "Mais ações" do card)
- Campos: `questionario_enviado_em`, `lembrete_questionario_em`, `contrato_enviado_em`, `confirmacoes { [chaveTrecho]: data }` (`'principal'` quando não há trecho)
- Agenda: faixa laranja com o botão do passo + "Já fiz"; chip "N pendências" filtra; busca por nome, destino ou dígitos do telefone; visão Lista / Semana / Mês (componente `Calendario`)

### Parcerias (dez/2026)
- `parcerias/{id}` (nome, telefone?, informacoes? em texto livre) — parques, lojas etc. com comissão por indicação; só o dono lê/escreve
- `src/pages/ParceriasPage.tsx` (`/parcerias`): busca por nome (ignora acento/maiúscula), ordem alfabética; CRUD em `src/integrations/firebase/parcerias.ts`
- Acesso: menu lateral e "Acesso rápido" da Home (junto com Motoristas)

### Módulo Financeiro
- Páginas: Dashboard, NovaReceita, EditarReceita, NovoGasto, EditarGasto, Historico, Relatorios, Agenda, NovoAgendamento, EditarAgendamento
- `src/hooks/financeiro/` — hooks de receitas, gastos e agendamentos
- `src/integrations/firebase/financeiro.ts` — funções CRUD do Firestore
- `src/utils/financeiro/formatters.ts` — `toLocalDate()` helper, formatadores de moeda/data

### Geração de Voucher PDF
- `src/utils/generateVoucherPDF.ts` — jsPDF, largura 105 mm e altura variável, código `SC-XXXXXXXX`: cartão do passageiro, linha do tempo por etapa (embarque/destino com o hotel do cliente, voo, roteiro), passageiros e bagagem, pagamento. Sem bloco "Importante" (Igor pode querer depois); sem dados de carro/motorista
- O botão da Agenda gera igual ao do cliente (busca a resposta do questionário)
- `src/pages/financeiro/Agenda.tsx` — botão "Gerar Voucher" em cada card expandido

### Questionário do Cliente
- `src/pages/QuestionarioCliente.tsx` — página pública (`/q/:id`); expira após data/hora do agendamento
- `src/integrations/firebase/questionario.ts` — CRUD `questionario_respostas`; marca `agendamento.questionario_respondido = true`
- `src/hooks/useQuestionario.ts` — hook por agendamento_id
- `src/utils/whatsapp.ts` — `generateQuestionarioWhatsApp()` e `generateQuestionarioLink()`
- `src/pages/financeiro/Agenda.tsx` — botão "Questionário", badges amarelo/verde, bloco "Dados do Cliente"

### Perfil do Usuário
- `src/pages/ProfilePage.tsx` — Nome da Agência + Telefone/WhatsApp
- `src/hooks/useUserProfile.ts` — fetch/update de perfil

---

## Tipos principais (`src/integrations/firebase/types.ts`)

```ts
UserProfile  { full_name, phone, user_type, created_at, agency_name? }
Agendamento  { data, hora, clienteNome?, tipo, destino?, valorCombinado?, status, questionario_enviado?, questionario_respondido? }
Receita      { data, kmTotal, ganhosPorApp[], valorParticular?, ... }
Gasto        { categoria, descricao, valor, data, kmAtual?, litros? }
Lead         { nome, telefone, data_desejada?, destino?, servico?, mensagem?, status: 'novo'|'respondido'|'agendado' }
QuestionarioResposta { agendamento_id, owner_id, nome, telefone, adultos, criancas?, bagagens_23kg?, ... }
```

---

## Pendências conhecidas

- **Firebase Storage** — ativar em https://console.firebase.google.com/project/serraconecta-1737c/storage para habilitar upload de logo no perfil
- **Índice Firestore para leads** — se aparecer erro de índice ao listar leads, criar índice em `created_at desc` na coleção `leads`

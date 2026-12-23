import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlusCircle, Pencil, Trash2, ChevronDown, ChevronLeft, ChevronRight, CheckCircle2, XCircle, CalendarDays, FileDown, Send, ClipboardList, Users, MessageCircle, Star, Bell, PenLine, MoreHorizontal } from 'lucide-react';
import { FinanceiroLayout } from './FinanceiroLayout';
import { useAgendamentos } from '@/hooks/financeiro/useAgendamentos';
import { useUserProfile } from '@/hooks/useUserProfile';
import { atualizarAgendamento, deletarAgendamento } from '@/integrations/firebase/financeiro';
import { atualizarClientesAssinados, getRespostaPorAgendamento } from '@/integrations/firebase/questionario';
import { formatarMoeda, formatarData, LABEL_TIPO_AGENDAMENTO, LABEL_STATUS, COR_STATUS } from '@/utils/financeiro/formatters';
import { diaDoTrecho, diasDoServico, diasTour, isTransfer, labelRota, labelOrigem, formatarPassageiros, formatarVoo, formatarRota, layoutTipo, montarRota, motoristasDoTrecho, temVariosTrechos, valorTransfer, EU, type TrechoAgendamento } from '@/utils/financeiro/agendamento';
import { useMotoristas } from '@/hooks/useMotoristas';
import { sincronizarAgendasMotoristas } from '@/integrations/firebase/motoristas';
import { generateVoucherPDF } from '@/utils/generateVoucherPDF';
import { statusContrato } from '@/utils/contrato';
import { chaveLugar, formatarIdades, linhasTour, linhasViagem } from '@/utils/questionario';
import { chaveTrecho, confirmado, pendenciasDoCard, type Passo, type Pendencia } from '@/utils/atendimento';
import { ContratoPainel } from '@/components/ContratoPainel';
import { generateQuestionarioWhatsApp, linkWhatsApp, mensagemAvaliacao, mensagemConfirmacao, mensagemContrato, mensagemLembrete } from '@/utils/whatsapp';
import {
  addDays, addMonths, addWeeks, endOfMonth, endOfWeek, format, isSameMonth, isToday, isTomorrow, startOfDay, startOfMonth, startOfWeek,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import type { Agendamento, QuestionarioResposta, StatusAgendamento } from '@/integrations/firebase/types';

type Leg = TrechoAgendamento;

interface CardItem {
  agendamento: Agendamento;
  leg: Leg;
  cardKey: string;
  displayData: string;
  displayHora: string;
  displayDestino: string | undefined;
}

function labelData(dataStr: string): string {
  const d = new Date(dataStr + 'T12:00:00');
  if (isToday(d)) return 'Hoje';
  if (isTomorrow(d)) return 'Amanhã';
  const outroAno = d.getFullYear() !== new Date().getFullYear();
  return format(d, outroAno ? "EEEE, dd 'de' MMMM 'de' yyyy" : "EEEE, dd 'de' MMMM", { locale: ptBR });
}

function itensDe(a: Agendamento): CardItem[] {
  const dividido = temVariosTrechos(a);
  const items: CardItem[] = [{
    agendamento: a, leg: dividido ? 'ida' : undefined, cardKey: dividido ? `${a.id}-ida` : a.id!,
    displayData: a.data, displayHora: a.hora, displayDestino: formatarRota(a.destino),
  }];
  a.trechos_extras?.forEach((t, i) => items.push({
    agendamento: a, leg: `extra-${i}`, cardKey: `${a.id}-extra-${i}`,
    displayData: t.data, displayHora: t.hora, displayDestino: montarRota(t.origem, t.destino),
  }));
  diasTour(a).forEach((t, i) => {
    if (t.data) items.push({ agendamento: a, leg: `tour-${i}`, cardKey: `${a.id}-tour-${i}`, displayData: t.data, displayHora: t.hora, displayDestino: t.roteiro });
  });
  if (a.ida_e_volta && a.data_volta) items.push({
    agendamento: a, leg: 'volta', cardKey: `${a.id}-volta`,
    displayData: a.data_volta, displayHora: a.hora_volta ?? '', displayDestino: formatarRota(a.destino_volta),
  });
  return items;
}

function buildItems(agendamentos: Agendamento[], hoje: Date, onlyFuture: boolean): CardItem[] {
  return agendamentos.flatMap(a => {
    const ativo = a.status !== 'cancelado' && a.status !== 'concluido';
    return itensDe(a).filter(item => {
      const futuro = startOfDay(new Date(item.displayData + 'T12:00:00')) >= hoje;
      if (!item.leg || item.leg === 'ida') return onlyFuture ? futuro && ativo : !futuro || !ativo;
      return ativo && onlyFuture === futuro;
    });
  });
}

function agrupar(items: CardItem[]) {
  const grupos: Record<string, CardItem[]> = {};
  for (const item of items) (grupos[item.displayData] ||= []).push(item);
  return Object.entries(grupos).sort(([x], [y]) => x.localeCompare(y));
}

function soDigitos(s?: string) {
  return (s ?? '').replace(/\D/g, '');
}

export default function Agenda() {
  const navigate = useNavigate();
  const { agendamentos, isLoading, refetch } = useAgendamentos();
  const { motoristas } = useMotoristas();
  const [filtroMotorista, setFiltroMotorista] = useState<string>('todos');
  const { profile } = useUserProfile();
  const [expandidoKey, setExpandidoKey] = useState<string | null>(null);
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);
  const [mostrarPassados, setMostrarPassados] = useState(false);
  const [busca, setBusca] = useState('');
  const [soPendencias, setSoPendencias] = useState(false);
  const [visao, setVisao] = useState<'lista' | 'semana' | 'mes'>('lista');
  const [referencia, setReferencia] = useState(() => new Date());
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null);

  const hoje = startOfDay(new Date());
  const assinatura = `${profile?.full_name?.split(' ')[0] || 'Igor'}, ${profile?.agency_name || 'Meu Executivo Gramado'}`;

  useEffect(() => {
    if (isLoading) return;
    sincronizarAgendasMotoristas(agendamentos).catch(e => console.error('Agenda dos motoristas:', e));
    atualizarClientesAssinados(agendamentos)
      .then(mudou => { if (mudou) refetch(); })
      .catch(e => console.error('Dados do cliente:', e));
  }, [agendamentos, isLoading, refetch]);

  const idsValidos = (ids: string[]) => {
    const validos = ids.filter(id => id === EU || motoristas.some(m => m.id === id));
    return validos.length ? validos : [EU];
  };
  const nomesEquipe = (ids: string[]) => {
    const validos = idsValidos(ids);
    if (validos.length === 1 && validos[0] === EU) return undefined;
    return validos.map(id => id === EU ? 'Eu' : motoristas.find(m => m.id === id)!.nome).join(', ');
  };
  const passaFiltro = (item: CardItem) => {
    if (filtroMotorista === 'todos') return true;
    return idsValidos(motoristasDoTrecho(item.agendamento, item.leg)).includes(filtroMotorista);
  };

  const termo = chaveLugar(busca);
  const passaBusca = (item: CardItem) => {
    if (!termo) return true;
    const a = item.agendamento;
    const digitos = soDigitos(busca);
    if (digitos.length >= 3 && soDigitos(a.clienteTelefone).includes(digitos)) return true;
    return [a.clienteNome, a.destino, a.destino_volta, item.displayDestino].some(t => chaveLugar(t).includes(termo));
  };
  const visivel = (item: CardItem) => passaFiltro(item) && passaBusca(item);
  const agora = Date.now();
  const pendenciasDe = (item: CardItem) => pendenciasDoCard(item.agendamento, item.leg, agora);

  const todosItems = agendamentos.filter(a => a.status !== 'cancelado').flatMap(itensDe).filter(visivel);
  const comPendencia = todosItems.filter(item => pendenciasDe(item).length > 0);
  const totalPendencias = comPendencia.reduce((n, item) => n + pendenciasDe(item).length, 0);
  const futurosItems = buildItems(agendamentos, hoje, true).filter(visivel);
  const passadosItems = buildItems(agendamentos, hoje, false).filter(visivel);
  const grupos = agrupar(soPendencias ? comPendencia : futurosItems);

  async function marcarStatus(id: string, status: StatusAgendamento) {
    await atualizarAgendamento(id, { status });
    refetch();
    setExpandidoKey(null);
  }

  async function confirmarDelete(id: string) {
    await deletarAgendamento(id);
    refetch();
    setConfirmandoId(null);
    setExpandidoKey(null);
  }

  function handleConcluir(a: Agendamento) {
    marcarStatus(a.id!, 'concluido');
    const saldo = (a.valorCombinado ?? 0) - (a.adiantamentoPago ?? 0);
    navigate('/financeiro/nova-receita', {
      state: {
        data: a.data,
        valorParticular: saldo > 0 ? saldo : (a.valorCombinado ?? undefined),
      },
    });
  }

  async function handleQuestionario(a: Agendamento) {
    if (!a.questionario_enviado) {
      await atualizarAgendamento(a.id!, { questionario_enviado: true, questionario_enviado_em: new Date().toISOString() });
      refetch();
    }
    const waLink = generateQuestionarioWhatsApp(a);
    window.open(waLink, '_blank');
  }

  async function handleAvaliacao(a: Agendamento) {
    window.open(linkWhatsApp(a.clienteTelefone, mensagemAvaliacao(a, assinatura)), '_blank');
    if (!a.avaliacao_pedida) {
      await atualizarAgendamento(a.id!, { avaliacao_pedida: true });
      refetch();
    }
  }

  async function executarPasso(item: CardItem, p: Pendencia, pular = false) {
    const a = item.agendamento;
    const agoraIso = new Date().toISOString();
    if (p.passo === 'contrato') { setExpandidoKey(item.cardKey); return; }
    if (p.passo === 'questionario') {
      if (!pular) window.open(generateQuestionarioWhatsApp(a), '_blank');
      await atualizarAgendamento(a.id!, { questionario_enviado: true, questionario_enviado_em: agoraIso });
    }
    if (p.passo === 'lembrete') {
      if (!pular) window.open(linkWhatsApp(a.clienteTelefone, mensagemLembrete(a, assinatura)), '_blank');
      await atualizarAgendamento(a.id!, { lembrete_questionario_em: agoraIso });
    }
    if (p.passo === 'enviar') {
      if (!pular) window.open(linkWhatsApp(a.clienteTelefone, mensagemContrato('assinado', a.id!, a.clienteNome)), '_blank');
      await atualizarAgendamento(a.id!, { contrato_enviado_em: agoraIso });
    }
    if (p.passo === 'confirmar') {
      if (!pular) {
        const janela = window.open('', '_blank');
        const r = a.questionario_respondido ? await getRespostaPorAgendamento(a.id!) : null;
        const url = linkWhatsApp(r?.telefone || a.clienteTelefone, mensagemConfirmacao(a, p.leg, r, assinatura));
        if (janela) janela.location.href = url; else window.open(url, '_blank');
      }
      await marcarConfirmacao(a, p.leg);
      return;
    }
    if (p.passo === 'avaliacao') {
      if (pular) await atualizarAgendamento(a.id!, { avaliacao_pedida: true });
      else { await handleAvaliacao(a); return; }
    }
    refetch();
  }

  async function marcarConfirmacao(a: Agendamento, leg: TrechoAgendamento) {
    await atualizarAgendamento(a.id!, { confirmacoes: { ...a.confirmacoes, [chaveTrecho(leg)]: new Date().toISOString() } });
    refetch();
  }

  function mudarPeriodo(delta: number) {
    setDiaSelecionado(null);
    setReferencia(r => (visao === 'mes' ? addMonths(r, delta) : addWeeks(r, delta)));
  }

  function renderCard(item: CardItem) {
    const { agendamento: a, leg, cardKey, displayData, displayHora, displayDestino } = item;
    return (
      <CardAgendamento
        key={cardKey}
        agendamento={a}
        leg={leg}
        displayData={displayData}
        displayHora={displayHora}
        displayDestino={displayDestino}
        motoristaNome={nomesEquipe(motoristasDoTrecho(a, leg))}
        assinatura={assinatura}
        nomesEquipe={nomesEquipe}
        expandido={expandidoKey === cardKey}
        confirmando={confirmandoId === a.id && (!leg || leg === 'ida')}
        onToggle={() => setExpandidoKey(expandidoKey === cardKey ? null : cardKey)}
        onEditar={() => navigate(`/financeiro/editar-agendamento/${a.id}`)}
        onConcluir={() => handleConcluir(a)}
        onCancelar={() => marcarStatus(a.id!, 'cancelado')}
        onConfirmar={() => marcarStatus(a.id!, 'confirmado')}
        onExcluir={() => setConfirmandoId(a.id!)}
        onConfirmarDelete={() => confirmarDelete(a.id!)}
        onCancelarDelete={() => setConfirmandoId(null)}
        onVoucher={async () => generateVoucherPDF(a, null, a.questionario_respondido ? await getRespostaPorAgendamento(a.id!) : null)}
        onQuestionario={() => handleQuestionario(a)}
        onAvaliacao={() => handleAvaliacao(a)}
        pendencias={pendenciasDe(item)}
        onPasso={(p, pular) => executarPasso(item, p, pular)}
        onConfirmouCliente={() => marcarConfirmacao(a, leg)}
        onAlterado={refetch}
      />
    );
  }

  return (
    <FinanceiroLayout titulo="Agenda" helpKey="financeiro-agenda">
      <div className="flex flex-col gap-4">

        <button onClick={() => navigate('/financeiro/novo-agendamento')}
          className="w-full bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white font-semibold py-3 rounded-2xl flex items-center justify-center gap-2 transition-colors">
          <PlusCircle size={20} />
          Novo Compromisso
        </button>

        <div className="flex items-center gap-2">
          <div className="flex-1 flex gap-2 overflow-x-auto pb-1">
            {[{ id: 'todos', nome: 'Todos' }, { id: EU, nome: 'Eu' }, ...motoristas.map(m => ({ id: m.id!, nome: m.nome }))].map(f => (
              <button key={f.id} onClick={() => setFiltroMotorista(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  filtroMotorista === f.id ? 'bg-blue-700 text-white' : 'bg-white text-slate-500 border border-slate-200'
                }`}>
                {f.nome}
              </button>
            ))}
          </div>
          <button onClick={() => navigate('/financeiro/motoristas')}
            className="flex items-center gap-1 text-xs text-blue-700 font-medium whitespace-nowrap px-2 py-1.5">
            <Users size={14} /> Motoristas
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome, telefone ou destino"
            className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <div className="flex items-center gap-2">
            <div className="flex bg-white border border-slate-200 rounded-xl p-0.5">
              {([['lista', 'Lista'], ['semana', 'Semana'], ['mes', 'Mês']] as const).map(([v, t]) => (
                <button key={v} onClick={() => { setVisao(v); setDiaSelecionado(null); setReferencia(new Date()); }}
                  className={`px-3 py-1 rounded-lg text-xs font-medium ${visao === v ? 'bg-blue-700 text-white' : 'text-slate-500'}`}>
                  {t}
                </button>
              ))}
            </div>
            <button onClick={() => { setSoPendencias(p => !p); setVisao('lista'); }} disabled={!totalPendencias}
              className={`ml-auto px-3 py-1.5 rounded-full text-xs font-semibold disabled:opacity-50 ${
                soPendencias ? 'bg-orange-500 text-white' : totalPendencias ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-500'
              }`}>
              {totalPendencias ? `${totalPendencias} pendência${totalPendencias > 1 ? 's' : ''}` : 'Sem pendências'}
            </button>
          </div>
        </div>

        {visao !== 'lista' ? (
          <Calendario visao={visao} referencia={referencia} items={todosItems} diaSelecionado={diaSelecionado}
            temPendencia={item => pendenciasDe(item).length > 0}
            onDia={d => setDiaSelecionado(diaSelecionado === d ? null : d)} onMudar={mudarPeriodo} renderCard={renderCard} />
        ) : (
          <>
            {grupos.length === 0 && (
              <div className="bg-white rounded-2xl p-8 shadow-sm text-center">
                <CalendarDays size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">{busca ? 'Nada encontrado' : 'Nenhum compromisso agendado'}</p>
                {!busca && <p className="text-slate-400 text-sm mt-1">Toque em "Novo Compromisso" para adicionar</p>}
              </div>
            )}

            {grupos.map(([key, lista]) => (
              <div key={key}>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2 px-1 capitalize">
                  {labelData(key)}
                </p>
                <div className="flex flex-col gap-2">
                  {lista.sort((a, b) => a.displayHora.localeCompare(b.displayHora)).map(item => renderCard(item))}
                </div>
              </div>
            ))}

            {!soPendencias && passadosItems.length > 0 && (
              <div>
                <button onClick={() => setMostrarPassados(p => !p)}
                  className="w-full flex items-center justify-between px-1 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wide">
                  <span>Histórico ({passadosItems.length})</span>
                  <ChevronDown size={14} className={`transition-transform ${mostrarPassados ? 'rotate-180' : ''}`} />
                </button>
                {(mostrarPassados || !!busca) && (
                  <div className="flex flex-col gap-2 mt-1">
                    {passadosItems.sort((a, b) => b.displayData.localeCompare(a.displayData)).map(item => renderCard(item))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

      </div>
    </FinanceiroLayout>
  );
}

interface CardProps {
  agendamento: Agendamento;
  leg: Leg;
  displayData: string;
  displayHora: string;
  displayDestino: string | undefined;
  motoristaNome?: string;
  assinatura: string;
  nomesEquipe: (ids: string[]) => string | undefined;
  expandido: boolean;
  confirmando: boolean;
  onToggle: () => void;
  onEditar: () => void;
  onConcluir: () => void;
  onCancelar: () => void;
  onConfirmar: () => void;
  onExcluir: () => void;
  onConfirmarDelete: () => void;
  onCancelarDelete: () => void;
  onVoucher: () => void;
  onQuestionario: () => void;
  onAvaliacao: () => void;
  onAlterado: () => Promise<void>;
  pendencias: Pendencia[];
  onPasso: (p: Pendencia, pular?: boolean) => Promise<void>;
  onConfirmouCliente: () => Promise<void>;
}

const ICONE_PASSO: Record<Passo, typeof Send> = {
  questionario: Send, lembrete: Bell, contrato: PenLine, enviar: Send, confirmar: MessageCircle, avaliacao: Star,
};

function CardAgendamento({
  agendamento: a, leg, displayData, displayHora, displayDestino, motoristaNome, assinatura, nomesEquipe,
  expandido, confirmando,
  onToggle, onEditar, onConcluir, onCancelar, onConfirmar,
  onExcluir, onConfirmarDelete, onCancelarDelete, onVoucher, onQuestionario, onAvaliacao, onAlterado, pendencias, onPasso, onConfirmouCliente,
}: CardProps) {
  const ativo = a.status === 'agendado' || a.status === 'confirmado';
  const principal = !leg || leg === 'ida';
  const passeio = layoutTipo(a.tipo) === 'passeio';
  const dias = diasDoServico(a);
  const tours = isTransfer(a.tipo) ? dias : [];
  const ehTour = !!leg?.startsWith('tour-');
  const numeroDia = dias.length > 1 && (ehTour || passeio) ? diaDoTrecho(a, leg) + 1 : 0;
  const [resposta, setResposta] = useState<QuestionarioResposta | null>(null);
  const [maisAcoes, setMaisAcoes] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (expandido && a.questionario_respondido && !resposta) {
      getRespostaPorAgendamento(a.id!).then(setResposta);
    }
  }, [expandido, a.questionario_respondido]);

  async function recarregar() {
    setResposta(await getRespostaPorAgendamento(a.id!));
    await onAlterado();
  }

  const extra = leg?.startsWith('extra-');
  const contrato = principal ? statusContrato(a) : null;
  const aguardandoResposta = !!a.questionario_respondido && !resposta;

  function confirmarComCliente() {
    const telefone = resposta?.telefone || a.clienteTelefone;
    window.open(linkWhatsApp(telefone, mensagemConfirmacao(a, leg, resposta, assinatura)), '_blank');
    if (!confirmado(a, leg)) onConfirmouCliente();
  }

  async function passo(p: Pendencia, pular?: boolean) {
    setOcupado(true);
    try { await onPasso(p, pular); } finally { setOcupado(false); }
  }

  const direcaoEfetiva = leg === 'ida' && a.ida_e_volta ? 'in' : leg === 'volta' ? 'out' : a.direcao;

  const legBadge = ehTour || numeroDia
    ? <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-100 text-emerald-700">🗺️ {passeio ? `DIA ${numeroDia}` : numeroDia ? `TOUR ${numeroDia}` : 'TOUR'}</span>
    : extra
    ? <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-700">📍 TRECHO</span>
    : direcaoEfetiva === 'in'
    ? <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-blue-100 text-blue-700">🛬 IN</span>
    : direcaoEfetiva === 'out'
    ? <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-teal-100 text-teal-700">🛫 OUT</span>
    : null;

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
      <button className="w-full flex items-center gap-3 px-4 py-3 text-left" onClick={onToggle}>
        <div className="w-16 flex-shrink-0 text-center">
          <p className="text-sm font-bold text-blue-700">{displayHora}</p>
          <p className="text-xs text-slate-400">{formatarData(displayData)}</p>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-800 truncate">
            {ehTour && !passeio ? 'City Tour' : `${LABEL_TIPO_AGENDAMENTO[a.tipo] ?? a.tipo}${tours.length ? ' + City Tour' : ''}`}
          </p>
          <p className="text-xs text-slate-400 truncate">
            {a.clienteNome ?? ''}
            {a.clienteNome && displayDestino ? ' · ' : ''}
            {displayDestino ?? ''}
            {!a.clienteNome && !displayDestino ? 'Sem detalhes' : ''}
          </p>
          {motoristaNome && <p className="text-xs text-indigo-600 font-medium truncate">🚗 {motoristaNome}</p>}
        </div>
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          {legBadge}
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${COR_STATUS[a.status]}`}>
            {LABEL_STATUS[a.status]}
          </span>
          {contrato ? (
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${contrato.cor}`}>{contrato.texto}</span>
          ) : a.questionario_respondido ? (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">Respondido</span>
          ) : a.questionario_enviado ? (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-700">Aguardando</span>
          ) : null}
          {a.valorCombinado && principal && (
            <span className="text-xs font-semibold text-green-700">{formatarMoeda(a.valorCombinado)}</span>
          )}
        </div>
        <ChevronDown size={14} className={`text-slate-400 flex-shrink-0 transition-transform ${expandido ? 'rotate-180' : ''}`} />
      </button>

      {pendencias.length > 0 && (
        <div className="px-4 pb-3 flex flex-col gap-1.5">
          {pendencias.map(p => {
            const Icone = ICONE_PASSO[p.passo];
            return (
              <div key={p.passo + (p.leg ?? '')} className="flex items-center gap-2">
                <button onClick={() => passo(p)} disabled={ocupado}
                  className="flex-1 flex items-center justify-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold py-2 rounded-xl disabled:opacity-60">
                  <Icone size={15} /> {p.texto}
                </button>
                {p.passo !== 'contrato' && (
                  <button onClick={() => passo(p, true)} disabled={ocupado} className="text-xs text-slate-500 hover:text-slate-700 px-2 py-2">
                    Já fiz
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {expandido && (
        <div className="px-4 pb-3 border-t border-slate-100">
          <div className="py-2 flex flex-col gap-1 text-sm text-slate-600">

            {temVariosTrechos(a) ? (
              <>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">{a.ida_e_volta ? '🛬 IN' : isTransfer(a.tipo) ? '🚗 Transfer' : passeio ? '🗺️ Dia 1' : 'Serviço'}</span>
                  <span className="text-right">{a.hora}{a.hora_fim ? `–${a.hora_fim}` : ''} · {formatarData(a.data)}{a.destino ? ` · ${formatarRota(a.destino)}` : ''}</span>
                </div>
                {a.trechos_extras?.map((t, i) => (
                  <div key={i} className="flex justify-between gap-2">
                    <span className="text-slate-400">📍 Trecho</span>
                    <span className="text-right">{t.hora} · {formatarData(t.data)} · {montarRota(t.origem, t.destino)}</span>
                  </div>
                ))}
                {diasTour(a).map((tour, i) => (
                  <div key={i} className="flex justify-between gap-2">
                    <span className="text-slate-400">🗺️ {passeio ? `Dia ${i + 2}` : diasTour(a).length > 1 ? `Tour ${i + 1}` : 'Tour'}</span>
                    <span className="text-right">
                      {tour.hora}{tour.hora_fim ? `–${tour.hora_fim}` : ''} · {formatarData(tour.data)}
                      {tour.roteiro ? ` · ${tour.roteiro}` : ''}{tour.embarque ? ` · embarque: ${tour.embarque}` : ''}
                    </span>
                  </div>
                ))}
                {a.ida_e_volta && a.data_volta && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">🛫 OUT</span>
                    <span className="text-right">{a.hora_volta} · {formatarData(a.data_volta)}{a.destino_volta ? ` · ${formatarRota(a.destino_volta)}` : ''}</span>
                  </div>
                )}
              </>
            ) : (
              displayDestino && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">{labelRota(a.tipo)}</span>
                  <span className="text-right">{displayDestino}</span>
                </div>
              )
            )}

            {a.origem && !isTransfer(a.tipo) && <Row label={dias.length > 1 ? `${labelOrigem(a.tipo)} (dia 1)` : labelOrigem(a.tipo)} value={a.origem} />}
            {a.hora_fim && dias.length <= 1 && <Row label="Término previsto" value={a.hora_fim} />}
            {temVariosTrechos(a) ? (
              <>
                {nomesEquipe(motoristasDoTrecho(a)) && <Row label={a.ida_e_volta ? 'Motoristas da ida' : passeio ? 'Motoristas do dia 1' : 'Motoristas do transfer'} value={nomesEquipe(motoristasDoTrecho(a))!} />}
                {a.trechos_extras?.map((t, i) => {
                  const equipe = nomesEquipe(motoristasDoTrecho(a, `extra-${i}`));
                  return equipe && <Row key={i} label={`Motoristas (${t.destino})`} value={equipe} />;
                })}
                {diasTour(a).map((t, i) => {
                  const equipe = nomesEquipe(motoristasDoTrecho(a, `tour-${i}`));
                  return equipe && <Row key={`t${i}`} label={`Motoristas (${passeio ? `dia ${i + 2}` : `tour ${formatarData(t.data)}`})`} value={equipe} />;
                })}
                {a.ida_e_volta && nomesEquipe(motoristasDoTrecho(a, 'volta')) && <Row label="Motoristas da volta" value={nomesEquipe(motoristasDoTrecho(a, 'volta'))!} />}
              </>
            ) : (
              nomesEquipe(motoristasDoTrecho(a)) && <Row label="Motoristas" value={nomesEquipe(motoristasDoTrecho(a))!} />
            )}
            {a.clienteTelefone && <Row label="Telefone" value={a.clienteTelefone} />}
            {(a.adultos || a.criancas) && <Row label="Passageiros" value={formatarPassageiros(a.adultos, a.criancas)} />}
            {a.voo_ida && <Row label={a.ida_e_volta ? 'Voo de ida' : 'Voo'} value={formatarVoo(a.voo_ida)} />}
            {a.voo_volta && <Row label="Voo de volta" value={formatarVoo(a.voo_volta)} />}

            {a.valorCombinado && diasTour(a).some(t => t.valor !== undefined) && (
              <>
                <Row label={passeio ? 'Dia 1' : 'Transfer'} value={formatarMoeda(valorTransfer(a) ?? 0)} />
                {diasTour(a).map((t, i) => t.valor !== undefined && (
                  <Row key={`v${i}`} label={passeio ? `Dia ${i + 2}` : `City Tour ${formatarData(t.data)}`} value={formatarMoeda(t.valor)} />
                ))}
              </>
            )}
            {a.valorCombinado && (
              <div className="flex justify-between">
                <span className="text-slate-400">Valor total</span>
                <span className="text-green-700 font-medium">{formatarMoeda(a.valorCombinado)}</span>
              </div>
            )}
            {a.entrada_combinada && <Row label="Entrada combinada" value={formatarMoeda(a.entrada_combinada)} />}
            {(a.adiantamentoPago ?? 0) > 0 && (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-400">Adiantamento pago</span>
                  <span className="text-blue-600 font-medium">{formatarMoeda(a.adiantamentoPago!)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-1 mt-1">
                  <span className="text-slate-500 font-medium">Saldo a receber</span>
                  <span className="text-orange-600 font-semibold">
                    {formatarMoeda((a.valorCombinado ?? 0) - a.adiantamentoPago!)}
                  </span>
                </div>
              </>
            )}
            {a.observacao && <p className="text-xs text-slate-400 italic mt-1">{a.observacao}</p>}
          </div>

          {resposta && (
            <div className="mt-2 mb-3 bg-slate-50 rounded-xl p-3 flex flex-col gap-1 text-xs text-slate-600">
              <p className="font-semibold text-slate-700 flex items-center gap-1 mb-1">
                <ClipboardList size={13} /> Dados do Cliente
              </p>
              <Row label="Nome" value={resposta.nome} />
              <Row label="Telefone" value={resposta.telefone} />
              {resposta.telefone_extra && <Row label="Outro telefone" value={resposta.telefone_extra} />}
              {resposta.cpf && <Row label="CPF" value={resposta.cpf} />}
              {linhasViagem(a, resposta).map(([rotulo, valor], i) => <Row key={i} label={rotulo} value={valor} />)}
              <Row label="Adultos" value={String(resposta.adultos)} />
              {(resposta.criancas ?? 0) > 0 && (
                <>
                  <Row label="Crianças" value={String(resposta.criancas)} />
                  {!!resposta.idades_criancas?.length && <Row label="Idades" value={formatarIdades(resposta.idades_criancas)} />}
                  {(resposta.cadeirinha ?? 0) > 0 && <Row label="Cadeirinha" value={`${resposta.cadeirinha} (motorista fornece)`} />}
                  {(resposta.elevacao ?? 0) > 0 && <Row label="Elevação" value={`${resposta.elevacao} (motorista fornece)`} />}
                </>
              )}
              {((resposta.bagagens_23kg ?? 0) + (resposta.bagagens_10kg ?? 0) + (resposta.bolsas ?? 0)) > 0 && (
                <Row label="Bagagens" value={[
                  (resposta.bagagens_23kg ?? 0) > 0 ? `${resposta.bagagens_23kg}×23kg` : '',
                  (resposta.bagagens_10kg ?? 0) > 0 ? `${resposta.bagagens_10kg}×10kg` : '',
                  (resposta.bolsas ?? 0) > 0 ? `${resposta.bolsas} bolsa(s)` : '',
                ].filter(Boolean).join(' | ')} />
              )}
              {resposta.item_volumoso && <Row label="Item volumoso" value={resposta.item_volumoso_desc || 'Sim'} />}
              {linhasTour(a, resposta).map(([rotulo, valor], i) => <Row key={`tour${i}`} label={rotulo} value={valor} />)}
              {resposta.mobilidade_reduzida && <Row label="Mobilidade" value={resposta.mobilidade_reduzida_desc || 'Necessita atenção'} />}
              {resposta.observacoes && <Row label="Obs." value={resposta.observacoes} />}
            </div>
          )}

          {resposta && principal && <ContratoPainel agendamento={a} resposta={resposta} onAlterado={recarregar} />}

          {!confirmando && !maisAcoes ? (
            <button onClick={() => setMaisAcoes(true)}
              className="mt-2 w-full flex items-center justify-center gap-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl py-2">
              <MoreHorizontal size={14} /> Mais ações
            </button>
          ) : !confirmando ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {ativo && (
                <button onClick={confirmarComCliente} disabled={aguardandoResposta}
                  className="flex items-center gap-1 text-xs text-green-700 hover:text-green-900 py-1 font-medium disabled:opacity-50">
                  <MessageCircle size={14} /> Confirmar com cliente
                </button>
              )}
              {ativo && principal && (
                <>
                  {a.status === 'agendado' && (
                    <button onClick={onConfirmar}
                      className="flex items-center gap-1 text-xs text-green-600 hover:text-green-800 py-1">
                      <CheckCircle2 size={14} /> Marcar confirmado
                    </button>
                  )}
                  <button onClick={onConcluir}
                    className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 py-1">
                    <CheckCircle2 size={14} /> Concluir → Receita
                  </button>
                  <button onClick={onCancelar}
                    className="flex items-center gap-1 text-xs text-orange-500 hover:text-orange-700 py-1">
                    <XCircle size={14} /> Cancelar
                  </button>
                </>
              )}
              {ativo && principal && (
                <button onClick={onQuestionario}
                  className="flex items-center gap-1 text-xs text-teal-600 hover:text-teal-800 py-1">
                  <Send size={14} /> Questionário
                </button>
              )}
              {principal && a.status !== 'cancelado' && (a.status === 'concluido' || displayData < format(new Date(), 'yyyy-MM-dd')) && (
                <button onClick={onAvaliacao}
                  className="flex items-center gap-1 text-xs text-amber-600 hover:text-amber-800 py-1 font-medium">
                  <Star size={14} /> {a.avaliacao_pedida ? 'Avaliação pedida ✓ (reenviar)' : 'Pedir avaliação'}
                </button>
              )}
              <button onClick={onVoucher}
                className="flex items-center gap-1 text-xs text-purple-600 hover:text-purple-800 py-1">
                <FileDown size={14} /> Gerar Voucher
              </button>
              {principal && (
                <>
                  <button onClick={onEditar}
                    className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 py-1">
                    <Pencil size={14} /> Editar
                  </button>
                  <button onClick={onExcluir}
                    className="flex items-center gap-1 text-xs text-red-400 hover:text-red-600 py-1">
                    <Trash2 size={14} /> Excluir
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="mt-2 flex gap-2">
              <button onClick={onConfirmarDelete}
                className="flex-1 bg-red-600 text-white text-xs py-2 rounded-xl font-medium">
                Confirmar exclusão
              </button>
              <button onClick={onCancelarDelete}
                className="flex-1 bg-slate-100 text-slate-700 text-xs py-2 rounded-xl font-medium">
                Cancelar
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const DIAS_SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function Calendario({ visao, referencia, items, diaSelecionado, temPendencia, onDia, onMudar, renderCard }: {
  visao: 'semana' | 'mes';
  referencia: Date;
  items: CardItem[];
  diaSelecionado: string | null;
  temPendencia: (item: CardItem) => boolean;
  onDia: (dia: string) => void;
  onMudar: (delta: number) => void;
  renderCard: (item: CardItem) => JSX.Element;
}) {
  const inicio = visao === 'mes' ? startOfWeek(startOfMonth(referencia)) : startOfWeek(referencia);
  const fim = visao === 'mes' ? endOfWeek(endOfMonth(referencia)) : endOfWeek(referencia);
  const dias: Date[] = [];
  for (let d = inicio; d <= fim; d = addDays(d, 1)) dias.push(d);
  const chave = (d: Date) => format(d, 'yyyy-MM-dd');
  const porDia = new Map<string, CardItem[]>();
  items.forEach(i => porDia.set(i.displayData, [...(porDia.get(i.displayData) ?? []), i]));
  const titulo = visao === 'mes'
    ? format(referencia, "MMMM 'de' yyyy", { locale: ptBR })
    : `${format(inicio, 'dd/MM')} a ${format(fim, 'dd/MM/yyyy')}`;
  const doPeriodo = (d: string) => (visao === 'mes' ? isSameMonth(new Date(`${d}T12:00:00`), referencia) : d >= chave(inicio) && d <= chave(fim));
  const listados = [...porDia.entries()]
    .filter(([d]) => (diaSelecionado ? d === diaSelecionado : doPeriodo(d)))
    .sort(([x], [y]) => x.localeCompare(y));

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-white rounded-2xl shadow-sm p-3">
        <div className="flex items-center justify-between mb-2">
          <button onClick={() => onMudar(-1)} aria-label="Anterior" className="p-2 text-slate-500"><ChevronLeft size={18} /></button>
          <p className="text-sm font-semibold text-slate-700 capitalize">{titulo}</p>
          <button onClick={() => onMudar(1)} aria-label="Próximo" className="p-2 text-slate-500"><ChevronRight size={18} /></button>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {DIAS_SEMANA.map((d, i) => <p key={i} className="text-center text-[10px] font-semibold text-slate-400">{d}</p>)}
          {dias.map(d => {
            const k = chave(d);
            const lista = porDia.get(k) ?? [];
            const fora = visao === 'mes' && !isSameMonth(d, referencia);
            const selecionado = diaSelecionado === k;
            const pendente = lista.some(temPendencia);
            return (
              <button key={k} onClick={() => onDia(k)}
                className={`rounded-lg py-1.5 flex flex-col items-center gap-0.5 ${visao === 'semana' ? 'min-h-[56px]' : 'min-h-[44px]'} ${
                  selecionado ? 'bg-blue-700 text-white' : isToday(d) ? 'bg-blue-50 text-blue-700' : fora ? 'text-slate-300' : 'text-slate-700'
                }`}>
                <span className="text-xs font-semibold">{format(d, 'd')}</span>
                {lista.length > 0 && (
                  <span className={`text-[10px] font-bold rounded-full px-1.5 ${
                    selecionado ? 'bg-white text-blue-700' : pendente ? 'bg-orange-500 text-white' : 'bg-emerald-100 text-emerald-700'
                  }`}>{lista.length}</span>
                )}
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-slate-400 mt-2 text-center">Laranja: tem pendência. Toque num dia para ver só ele.</p>
      </div>

      {listados.length === 0 && (
        <p className="text-sm text-slate-400 text-center py-6">Nenhum serviço {diaSelecionado ? 'neste dia' : visao === 'mes' ? 'neste mês' : 'nesta semana'}.</p>
      )}
      {listados.map(([d, lista]) => (
        <div key={d}>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2 px-1 capitalize">{labelData(d)}</p>
          <div className="flex flex-col gap-2">
            {lista.sort((a, b) => a.displayHora.localeCompare(b.displayHora)).map(renderCard)}
          </div>
        </div>
      ))}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-slate-400 shrink-0">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

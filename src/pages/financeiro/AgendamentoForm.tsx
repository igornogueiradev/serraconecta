import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { addDays, format } from 'date-fns';
import { useMotoristas } from '@/hooks/useMotoristas';
import { LABEL_TIPO_AGENDAMENTO, LABEL_STATUS } from '@/utils/financeiro/formatters';
import { TIPOS_AGENDAMENTO, ROTEIROS, EU, diasTour, layoutTipo, montarRota, separarRota, motoristasDoTrecho, horaSaidaParaVoo, valorTransfer } from '@/utils/financeiro/agendamento';
import { ehAeroporto, ehEndereco, nomeAeroporto, saidaAposVoo, sugereAeroporto } from '@/utils/questionario';
import { entradaDoContrato } from '@/utils/contrato';
import { useUserProfile } from '@/hooks/useUserProfile';
import { formatarMoeda } from '@/utils/financeiro/formatters';
import type { Agendamento, AgendamentoCityTour, LeadVoo, StatusAgendamento, TipoAgendamento, TrechoExtra } from '@/integrations/firebase/types';

export type DadosAgendamento = Omit<Agendamento,
  'id' | 'user_id' | 'created_at' | 'questionario_enviado' | 'questionario_respondido' | 'questionario_edicao_habilitada'
  | 'contrato_termos' | 'contrato_aceito' | 'contrato_reaceite' | 'contrato_assinado' | 'cliente_sincronizado' | 'avaliacao_pedida'
  | 'questionario_enviado_em' | 'lembrete_questionario_em' | 'contrato_enviado_em' | 'confirmacoes'>;

const STATUS_OPTIONS: StatusAgendamento[] = ['agendado', 'confirmado', 'concluido', 'cancelado'];
const VOO_VAZIO = { companhia: '', numero: '', horario: '' };

const inputCls = 'w-full border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500';
const labelCls = 'text-sm font-medium text-slate-600';
const cardCls = 'bg-white rounded-2xl p-4 shadow-sm flex flex-col gap-3';

interface Props {
  inicial?: Partial<Agendamento>;
  comStatus?: boolean;
  textoBotao: string;
  icone: ReactNode;
  onSalvar: (dados: DadosAgendamento) => Promise<void>;
}

function vooParaDados(voo: typeof VOO_VAZIO): LeadVoo | undefined {
  const dados = {
    companhia: voo.companhia.trim() || undefined,
    numero: voo.numero.trim().toUpperCase() || undefined,
    horario: voo.horario || undefined,
  };
  return dados.companhia || dados.numero || dados.horario ? dados : undefined;
}

interface TourForm {
  data: string;
  hora: string;
  hora_fim: string;
  embarque: string;
  roteiro: string;
  roteiroLivre: boolean;
  motoristas: string[];
  valor: string;
}

function tourParaForm(t: AgendamentoCityTour): TourForm {
  return {
    data: t.data ?? '', hora: t.hora ?? '', hora_fim: t.hora_fim ?? '', embarque: t.embarque ?? '', roteiro: t.roteiro ?? '',
    roteiroLivre: !!t.roteiro && !ROTEIROS.includes(t.roteiro),
    motoristas: t.motoristas?.length ? t.motoristas : [EU], valor: t.valor !== undefined ? String(t.valor) : '',
  };
}

function diaSeguinte(data: string) {
  return data ? format(addDays(new Date(`${data}T12:00:00`), 1), 'yyyy-MM-dd') : '';
}

function Campo({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 flex-1 min-w-0">
      <label className={labelCls}>{label}</label>
      {children}
    </div>
  );
}

export function AgendamentoForm({ inicial = {}, comStatus, textoBotao, icone, onSalvar }: Props) {
  const layoutInicial = layoutTipo(inicial.tipo ?? 'transfer');
  const tipoInicial = layoutInicial === 'transfer' ? 'transfer' : inicial.tipo!;
  const [origemInicial, destinoInicial] = layoutInicial === 'transfer'
    ? separarRota(inicial.destino, inicial.origem)
    : [inicial.origem ?? '', inicial.destino ?? ''];

  const [tipo, setTipo] = useState<TipoAgendamento>(tipoInicial);
  const [status, setStatus] = useState<StatusAgendamento>(inicial.status ?? 'agendado');
  const [clienteNome, setClienteNome] = useState(inicial.clienteNome ?? '');
  const [clienteTelefone, setClienteTelefone] = useState(inicial.clienteTelefone ?? '');
  const [adultos, setAdultos] = useState(inicial.adultos ? String(inicial.adultos) : '');
  const [criancas, setCriancas] = useState(inicial.criancas ? String(inicial.criancas) : '');
  const [data, setData] = useState(inicial.data ?? format(new Date(), 'yyyy-MM-dd'));
  const [hora, setHora] = useState(inicial.hora ?? '');
  const [horaFim, setHoraFim] = useState(inicial.hora_fim ?? '');
  const [origem, setOrigem] = useState(origemInicial);
  const [destino, setDestino] = useState(destinoInicial);
  const [roteiroLivre, setRoteiroLivre] = useState(
    layoutInicial === 'passeio' && !!destinoInicial && !ROTEIROS.includes(destinoInicial));
  const [direcao, setDirecao] = useState<'in' | 'out' | ''>(inicial.direcao ?? '');
  const [idaEVolta, setIdaEVolta] = useState(!!inicial.ida_e_volta);
  const [dataVolta, setDataVolta] = useState(inicial.data_volta ?? '');
  const [horaVolta, setHoraVolta] = useState(inicial.hora_volta ?? '');
  const [origemVoltaInicial, destinoVoltaInicial] = separarRota(inicial.destino_volta, inicial.origem_volta);
  const [origemVolta, setOrigemVolta] = useState(origemVoltaInicial);
  const [destinoVolta, setDestinoVolta] = useState(destinoVoltaInicial);
  const [motoristasIda, setMotoristasIda] = useState<string[]>(motoristasDoTrecho(inicial));
  const [motoristasVolta, setMotoristasVolta] = useState<string[]>(motoristasDoTrecho(inicial, 'volta'));
  const [tours, setTours] = useState<TourForm[]>(() => diasTour(inicial).map(tourParaForm));
  const [incluirTour, setIncluirTour] = useState(layoutInicial === 'transfer' && diasTour(inicial).length > 0);
  const [extras, setExtras] = useState<TrechoExtra[]>(inicial.trechos_extras ?? []);
  const [idaAeroporto, setIdaAeroporto] = useState(inicial.ida_aeroporto);
  const [voltaAeroporto, setVoltaAeroporto] = useState(inicial.volta_aeroporto);
  const { motoristas } = useMotoristas();
  const { profile } = useUserProfile();
  const termosPerfil = profile?.contrato;
  const [vooIda, setVooIda] = useState({ ...VOO_VAZIO, ...inicial.voo_ida });
  const [vooVolta, setVooVolta] = useState({ ...VOO_VAZIO, ...inicial.voo_volta });
  const [valorCombinado, setValorCombinado] = useState(() => {
    const v = valorTransfer(inicial);
    return v ? String(v) : '';
  });
  const [adiantamentoPago, setAdiantamentoPago] = useState(inicial.adiantamentoPago ? String(inicial.adiantamentoPago) : '');
  const [entradaCombinada, setEntradaCombinada] = useState(inicial.entrada_combinada ? String(inicial.entrada_combinada) : '');
  const [observacao, setObservacao] = useState(inicial.observacao ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const layout = layoutTipo(tipo);
  const tipos = TIPOS_AGENDAMENTO.includes(tipoInicial) ? TIPOS_AGENDAMENTO : [...TIPOS_AGENDAMENTO, tipoInicial];
  const ultimaParada = (lista: TrechoExtra[]) => lista[lista.length - 1]?.destino || destino;
  const rotaVoltaPadrao = montarRota(ultimaParada(extras), origem);

  const padraoAeroporto = (voo: LeadVoo | undefined, de: string, para: string) =>
    !!voo || (inicial.id ? ehAeroporto(de) || ehAeroporto(para) : sugereAeroporto(de, para));
  const idaComVoo = idaAeroporto ?? padraoAeroporto(inicial.voo_ida, origem, destino);
  const voltaComVoo = voltaAeroporto ?? padraoAeroporto(inicial.voo_volta, origemVolta, destinoVolta);

  const idaParaVoo = !idaEVolta && direcao === 'out';
  const hotelNaIda = idaComVoo && !ehAeroporto(origem) && !ehAeroporto(destino) && ehEndereco(idaParaVoo ? destino : origem);
  const hotelNaVolta = idaEVolta && voltaComVoo && !ehAeroporto(origemVolta) && !ehAeroporto(destinoVolta) && ehEndereco(destinoVolta);

  const sequencia = [
    { nome: 'Ida', quando: data && hora ? `${data} ${hora}` : '' },
    ...extras.map((t, i) => ({ nome: `Trecho adicional ${i + 1}`, quando: t.data && t.hora ? `${t.data} ${t.hora}` : '' })),
    ...(idaEVolta ? [{ nome: 'Volta', quando: dataVolta && horaVolta ? `${dataVolta} ${horaVolta}` : '' }] : []),
  ].filter(t => t.quando);
  const foraDeOrdem = layout === 'transfer'
    ? sequencia.slice(1).flatMap((t, i) => (t.quando <= sequencia[i].quando ? [`${t.nome} começa antes ou junto de: ${sequencia[i].nome}.`] : []))
    : [];

  const soEu = (lista: string[]) => lista.length === 1 && lista[0] === EU;
  const comTour = layout === 'transfer' && incluirTour;
  const comDias = comTour || (layout === 'passeio' && tours.length > 0);
  const numero = (v: string) => (v ? parseFloat(v) || 0 : 0);
  const valorTotal = numero(valorCombinado) + (comDias ? tours.reduce((soma, t) => soma + numero(t.valor), 0) : 0);
  const entradaContrato = entradaDoContrato({
    valorCombinado: valorTotal, entrada_combinada: numero(entradaCombinada) || undefined, contrato_termos: inicial.contrato_termos ?? termosPerfil,
  });
  const pago = numero(adiantamentoPago);
  const entradaDiferente = valorTotal > 0 && pago > 0 && pago < valorTotal && Math.abs(pago - entradaContrato.valor) >= 0.01;

  function novoDia(lista: TourForm[]): TourForm {
    const ultimo = lista[lista.length - 1];
    if (layout === 'passeio') {
      return {
        data: diaSeguinte(ultimo?.data ?? data), hora: ultimo?.hora ?? hora, hora_fim: ultimo?.hora_fim ?? horaFim,
        embarque: ultimo?.embarque ?? origem, roteiro: '', roteiroLivre: false, motoristas: ultimo?.motoristas ?? motoristasIda, valor: '',
      };
    }
    return {
      data: ultimo ? diaSeguinte(ultimo.data) : data, hora: ultimo?.hora ?? '', hora_fim: ultimo?.hora_fim ?? '',
      embarque: ultimo?.embarque ?? destino, roteiro: '', roteiroLivre: false, motoristas: ultimo?.motoristas ?? motoristasIda, valor: '',
    };
  }

  function marcarTour(marcado: boolean) {
    setIncluirTour(marcado);
    if (marcado && !tours.length) setTours([novoDia([])]);
  }

  function mudarTour(i: number, campos: Partial<TourForm>) {
    setTours(tours.map((t, j) => (j === i ? { ...t, ...campos } : t)));
  }

  function removerTour(i: number) {
    const novos = tours.filter((_, j) => j !== i);
    setTours(novos);
    if (!novos.length) setIncluirTour(false);
  }

  function mudarExtras(novos: TrechoExtra[]) {
    if (idaEVolta && origemVolta.trim() === ultimaParada(extras).trim()) setOrigemVolta(ultimaParada(novos));
    setExtras(novos);
  }

  function mudarExtra(i: number, campos: Partial<TrechoExtra>) {
    mudarExtras(extras.map((t, j) => (j === i ? { ...t, ...campos } : t)));
  }

  function sugestaoSaida(horarioVoo: string, saida: string, usar: (h: string) => void) {
    if (!horarioVoo) return null;
    const sugestao = horaSaidaParaVoo(horarioVoo);
    const diaAnterior = sugestao > horarioVoo;
    return (
      <div className="flex flex-col gap-1">
        {saida !== sugestao && (
          <div className="flex items-center justify-between gap-2 bg-white border border-blue-200 rounded-xl px-3 py-2 text-xs text-blue-800">
            <span>Sugestão de saída: <b>{sugestao}</b>{diaAnterior ? ' do dia anterior' : ''} (voo {horarioVoo} − 4h40)</span>
            <button type="button" onClick={() => usar(sugestao)} className="bg-blue-700 text-white font-medium rounded-lg px-3 py-1.5">
              Usar
            </button>
          </div>
        )}
        {saida && saida >= horarioVoo && !diaAnterior && (
          <p className="text-xs text-red-600 font-medium">A saída está no horário do voo ou depois dele. Confira.</p>
        )}
      </div>
    );
  }

  function mudarVooVolta(voo: typeof VOO_VAZIO) {
    const anterior = vooVolta.horario ? horaSaidaParaVoo(vooVolta.horario) : '';
    const sugestao = voo.horario ? horaSaidaParaVoo(voo.horario) : '';
    if (sugestao && sugestao < voo.horario && (!horaVolta || horaVolta === anterior)) setHoraVolta(sugestao);
    setVooVolta(voo);
  }

  function marcarIdaEVolta(marcado: boolean) {
    setIdaEVolta(marcado);
    if (!marcado) return;
    if (!origemVolta.trim() && !destinoVolta.trim()) {
      setOrigemVolta(ultimaParada(extras));
      setDestinoVolta(origem);
    }
    if (soEu(motoristasVolta)) setMotoristasVolta(motoristasIda);
  }

  function campoMotorista(label: string, valor: string[], onChange: (v: string[]) => void) {
    const opcoes = [{ id: EU, nome: 'Eu' }, ...motoristas.map(m => ({ id: m.id!, nome: m.nome }))];
    function alternar(id: string) {
      const nova = valor.includes(id) ? valor.filter(v => v !== id) : [...valor, id];
      onChange(nova.length ? nova : [EU]);
    }
    return (
      <Campo label={label}>
        <div className="flex flex-wrap gap-2">
          {opcoes.map(o => (
            <button key={o.id} type="button" onClick={() => alternar(o.id)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                valor.includes(o.id) ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-200 text-slate-600 bg-white'
              }`}>
              {o.nome}
            </button>
          ))}
        </div>
        {motoristas.length > 0 && <p className="text-xs text-slate-400">Marque um motorista por carro.</p>}
        {motoristas.length === 0 && (
          <Link to="/financeiro/motoristas" className="text-xs text-blue-600 hover:underline">
            Cadastrar motoristas
          </Link>
        )}
      </Campo>
    );
  }

  function trocarTipo(novo: TipoAgendamento) {
    if (layoutTipo(novo) !== layout) {
      setDestino('');
      setRoteiroLivre(false);
      setTours([]);
      setIncluirTour(false);
    }
    setTipo(novo);
  }

  async function handleSalvar() {
    setErro('');
    const transfer = layout === 'transfer';
    const voltar = transfer && idaEVolta;
    if (!data) { setErro('Informe a data.'); return; }
    if (!hora) { setErro(transfer ? 'Informe o horário da ida.' : 'Informe o horário de início.'); return; }
    if (layout === 'outro' && !destino.trim()) { setErro('Informe a descrição do serviço.'); return; }
    if (voltar && !dataVolta) { setErro('Informe a data da volta.'); return; }
    if (voltar && !horaVolta) { setErro('Informe o horário de saída do carro na volta.'); return; }
    const saidaErrada = voltar ? voltaComVoo && saidaAposVoo(horaVolta, vooVolta.horario) : transfer && idaComVoo && direcao === 'out' && saidaAposVoo(hora, vooIda.horario);
    if (saidaErrada) { setErro(`A saída precisa ser antes do voo. Sugestão: ${saidaErrada}.`); return; }
    if (transfer && extras.some(t => !t.data || !t.hora || !t.origem.trim() || !t.destino.trim())) {
      setErro('Preencha origem, destino, data e horário de cada trecho adicional.');
      return;
    }
    if (transfer && (hotelNaIda || hotelNaVolta)) {
      setErro(`A ${hotelNaVolta ? 'volta' : 'ida'} está marcada como Aeroporto, mas com um hotel no lugar dele. Corrija o local ou marque Hotel / endereço.`);
      return;
    }
    const faltaDia = comDias ? tours.findIndex(t => !t.data || !t.hora) : -1;
    if (faltaDia >= 0) {
      setErro(`Informe a data e o horário de início do ${transfer ? 'city tour' : 'passeio'} (${transfer ? `dia ${faltaDia + 1}` : `dia ${faltaDia + 2}`}).`);
      return;
    }

    if (entradaCombinada && numero(entradaCombinada) > valorTotal) { setErro('A entrada combinada não pode ser maior que o valor total.'); return; }

    if (foraDeOrdem.length && !window.confirm(`Horários fora de ordem:\n\n${foraDeOrdem.join('\n')}\n\nSalvar mesmo assim?`)) return;

    const dados: DadosAgendamento = {
      tipo, status, data, hora,
      clienteNome: clienteNome.trim() || undefined,
      clienteTelefone: clienteTelefone.trim() || undefined,
      adultos: adultos ? parseInt(adultos, 10) : undefined,
      criancas: criancas ? parseInt(criancas, 10) || undefined : undefined,
      origem: origem.trim() || undefined,
      destino: (transfer ? montarRota(origem, destino) : destino.trim()) || undefined,
      hora_fim: !transfer && horaFim ? horaFim : undefined,
      direcao: transfer && !idaEVolta && direcao ? direcao : undefined,
      ida_e_volta: voltar || undefined,
      data_volta: voltar ? dataVolta : undefined,
      hora_volta: voltar ? horaVolta : undefined,
      origem_volta: voltar ? (origemVolta.trim() || undefined) : undefined,
      destino_volta: voltar ? (montarRota(origemVolta, destinoVolta) || rotaVoltaPadrao || undefined) : undefined,
      motorista_id: undefined,
      motorista_volta_id: undefined,
      motoristas_ida: soEu(motoristasIda) ? undefined : motoristasIda,
      motoristas_volta: voltar && !soEu(motoristasVolta) ? motoristasVolta : undefined,
      ida_aeroporto: transfer ? idaAeroporto ?? (inicial.id ? undefined : idaComVoo) : undefined,
      volta_aeroporto: voltar ? voltaAeroporto ?? (inicial.id && inicial.ida_e_volta ? undefined : voltaComVoo) : undefined,
      voo_ida: transfer && idaComVoo ? vooParaDados(vooIda) : undefined,
      voo_volta: voltar && voltaComVoo ? vooParaDados(vooVolta) : undefined,
      city_tour: undefined,
      city_tours: comDias
        ? tours
          .map(t => ({
            data: t.data, hora: t.hora, hora_fim: t.hora_fim || undefined,
            embarque: t.embarque.trim() || undefined, roteiro: t.roteiro.trim() || undefined,
            valor: t.valor ? numero(t.valor) : undefined,
            motoristas: soEu(t.motoristas) ? undefined : t.motoristas,
          }))
          .sort((x, y) => (x.data + x.hora).localeCompare(y.data + y.hora))
        : undefined,
      trechos_extras: transfer && extras.length
        ? extras
          .map(t => ({
            data: t.data, hora: t.hora, origem: t.origem.trim(), destino: t.destino.trim(),
            motoristas: t.motoristas && !soEu(t.motoristas) ? t.motoristas : undefined,
          }))
          .sort((x, y) => (x.data + x.hora).localeCompare(y.data + y.hora))
        : undefined,
      motoristas_tour: undefined,
      valorCombinado: valorCombinado || (comDias && tours.some(t => t.valor)) ? valorTotal : undefined,
      entrada_combinada: numero(entradaCombinada) || undefined,
      adiantamentoPago: adiantamentoPago ? parseFloat(adiantamentoPago) : undefined,
      observacao: observacao.trim() || undefined,
    };

    try {
      setSalvando(true);
      await onSalvar(dados);
    } catch {
      setErro('Erro ao salvar. Tente novamente.');
    } finally {
      setSalvando(false);
    }
  }

  function escolherVolta(comVoo: boolean) {
    setVoltaAeroporto(comVoo);
    const copiado = destinoVolta.trim() === origem.trim();
    if (comVoo && copiado && !ehAeroporto(origemVolta) && !ehAeroporto(destinoVolta)) setDestinoVolta(nomeAeroporto(destinoVolta));
  }

  function avisoHotel(lugar: string, trocar: (v: string) => void) {
    const aeroporto = nomeAeroporto(lugar);
    return (
      <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs text-amber-800">
        <span>Está marcado Aeroporto, mas o local é "{lugar}".</span>
        <button type="button" onClick={() => trocar(aeroporto)} className="bg-amber-600 text-white font-medium rounded-lg px-3 py-1.5 shrink-0">
          Usar {aeroporto}
        </button>
      </div>
    );
  }

  function escolhaAeroporto(titulo: string, comVoo: boolean, escolher: (v: boolean) => void) {
    return (
      <div className="flex flex-col gap-1">
        <p className={labelCls}>{titulo}</p>
        <div className="flex gap-2">
          {[{ v: true, t: '✈️ Aeroporto' }, { v: false, t: '🏨 Hotel / endereço' }].map(o => (
            <button key={o.t} type="button" aria-pressed={comVoo === o.v} onClick={() => escolher(o.v)}
              className={`flex-1 py-2 rounded-xl text-sm font-medium border transition-colors ${
                comVoo === o.v ? 'bg-blue-700 border-blue-700 text-white' : 'border-slate-200 text-slate-600 bg-white'
              }`}>
              {o.t}
            </button>
          ))}
        </div>
        {!comVoo && <p className="text-xs text-slate-500">Sem voo. O cliente informa o hotel ou endereço de cada cidade no questionário.</p>}
      </div>
    );
  }

  function camposVoo(voo: typeof VOO_VAZIO, setVoo: (v: typeof VOO_VAZIO) => void, titulo: string) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{titulo}</p>
        <div className="grid grid-cols-3 gap-2">
          <Campo label="Companhia">
            <input type="text" placeholder="Ex: Gol" value={voo.companhia}
              onChange={e => setVoo({ ...voo, companhia: e.target.value })} className={inputCls} />
          </Campo>
          <Campo label="Nº do voo">
            <input type="text" placeholder="G3 1234" value={voo.numero}
              onChange={e => setVoo({ ...voo, numero: e.target.value })} className={inputCls} />
          </Campo>
          <Campo label="Hora do voo">
            <input type="time" value={voo.horario} aria-label="Horário do voo"
              onChange={e => setVoo({ ...voo, horario: e.target.value })} className={inputCls} />
          </Campo>
        </div>
      </div>
    );
  }

  function cardDia(t: TourForm, i: number, titulo: string) {
    return (
      <div key={i} className="bg-emerald-50 rounded-2xl p-4 flex flex-col gap-3 border border-emerald-100">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">{titulo}</p>
          <button type="button" onClick={() => removerTour(i)} className="text-xs text-red-500 hover:text-red-700 font-medium py-1">
            Remover
          </button>
        </div>
        <Campo label="Roteiro">
          <select value={t.roteiroLivre ? 'personalizado' : t.roteiro}
            onChange={e => {
              const livre = e.target.value === 'personalizado';
              mudarTour(i, { roteiroLivre: livre, roteiro: livre ? '' : e.target.value });
            }} className={inputCls}>
            <option value="">Selecione</option>
            {ROTEIROS.map(r => <option key={r} value={r}>{r}</option>)}
            <option value="personalizado">Personalizado</option>
          </select>
        </Campo>
        {t.roteiroLivre && (
          <Campo label="Descreva o roteiro">
            <input type="text" placeholder="Ex: Caracol, Snowland e centro de Gramado" value={t.roteiro}
              onChange={e => mudarTour(i, { roteiro: e.target.value })} className={inputCls} />
          </Campo>
        )}
        <Campo label="Local de embarque">
          <input type="text" placeholder="Hotel ou endereço" value={t.embarque}
            onChange={e => mudarTour(i, { embarque: e.target.value })} className={inputCls} />
        </Campo>
        <Campo label="Data *">
          <input type="date" value={t.data} min={data} onChange={e => mudarTour(i, { data: e.target.value })} className={inputCls} />
        </Campo>
        <div className="flex gap-3">
          <Campo label="Início *">
            <input type="time" value={t.hora} onChange={e => mudarTour(i, { hora: e.target.value })} className={inputCls} />
          </Campo>
          <Campo label="Término previsto">
            <input type="time" value={t.hora_fim} onChange={e => mudarTour(i, { hora_fim: e.target.value })} className={inputCls} />
          </Campo>
        </div>
        {campoMotorista('Motoristas deste dia', t.motoristas, v => mudarTour(i, { motoristas: v }))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">

      <div className={cardCls}>
        <label className={labelCls}>Tipo de compromisso</label>
        <div className="flex gap-2">
          {tipos.map(t => (
            <button key={t} type="button" onClick={() => trocarTipo(t)}
              className={`flex-1 py-2.5 px-1 rounded-xl text-sm font-medium border transition-colors ${
                tipo === t ? 'bg-blue-700 border-blue-700 text-white' : 'border-slate-200 text-slate-600'
              }`}>
              {LABEL_TIPO_AGENDAMENTO[t] ?? t}
            </button>
          ))}
        </div>
      </div>

      <div className={cardCls}>
        <Campo label="Nome do cliente (opcional)">
          <input type="text" placeholder="Ex: João Silva" value={clienteNome}
            onChange={e => setClienteNome(e.target.value)} className={inputCls} />
        </Campo>
        <Campo label="Telefone / WhatsApp (opcional)">
          <input type="tel" placeholder="(00) 00000-0000" value={clienteTelefone}
            onChange={e => setClienteTelefone(e.target.value)} className={inputCls} />
        </Campo>
        <div className="flex gap-3">
          <Campo label="Adultos">
            <input type="number" inputMode="numeric" min={1} placeholder="Ex: 2" value={adultos}
              onChange={e => setAdultos(e.target.value)} className={inputCls} />
          </Campo>
          <Campo label="Crianças">
            <input type="number" inputMode="numeric" min={0} placeholder="Ex: 0" value={criancas}
              onChange={e => setCriancas(e.target.value)} className={inputCls} />
          </Campo>
        </div>
      </div>

      {layout === 'transfer' && (
        <>
          <div className={cardCls}>
            {idaEVolta && <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide">✈ Ida</p>}
            <Campo label="Origem">
              <input type="text" placeholder="Ex: Aeroporto POA ou hotel" value={origem}
                onChange={e => setOrigem(e.target.value)} className={inputCls} />
            </Campo>
            <Campo label="Destino">
              <input type="text" placeholder="Ex: Gramado" value={destino}
                onChange={e => setDestino(e.target.value)} className={inputCls} />
            </Campo>
            <div className="flex gap-3">
              <Campo label="Data *">
                <input type="date" value={data} onChange={e => setData(e.target.value)} className={inputCls} />
              </Campo>
              <Campo label="Horário *">
                <input type="time" value={hora} onChange={e => setHora(e.target.value)} className={inputCls} />
              </Campo>
            </div>
            {escolhaAeroporto(idaEVolta ? 'A ida envolve aeroporto?' : 'Envolve aeroporto?', idaComVoo, setIdaAeroporto)}
            {hotelNaIda && avisoHotel(idaParaVoo ? destino : origem, idaParaVoo ? setDestino : setOrigem)}
            {idaComVoo && camposVoo(vooIda, setVooIda, idaEVolta ? 'Voo de ida (opcional)' : 'Voo (opcional)')}
            {idaComVoo && !idaEVolta && direcao === 'out' && sugestaoSaida(vooIda.horario, hora, setHora)}
            {campoMotorista(idaEVolta ? 'Motoristas da ida' : 'Motoristas', motoristasIda, setMotoristasIda)}
          </div>

          {extras.map((t, i) => (
            <div key={i} className="bg-amber-50 rounded-2xl p-4 flex flex-col gap-3 border border-amber-100">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-amber-700 uppercase tracking-wide">📍 Trecho adicional {i + 1}</p>
                <button type="button" onClick={() => mudarExtras(extras.filter((_, j) => j !== i))}
                  className="text-xs text-red-500 hover:text-red-700 font-medium py-1">
                  Remover
                </button>
              </div>
              <Campo label="Origem *">
                <input type="text" placeholder="Ex: Nova Petrópolis" value={t.origem}
                  onChange={e => mudarExtra(i, { origem: e.target.value })} className={inputCls} />
              </Campo>
              <Campo label="Destino *">
                <input type="text" placeholder="Ex: Gramado" value={t.destino}
                  onChange={e => mudarExtra(i, { destino: e.target.value })} className={inputCls} />
              </Campo>
              <div className="flex gap-3">
                <Campo label="Data *">
                  <input type="date" value={t.data} min={data} onChange={e => mudarExtra(i, { data: e.target.value })} className={inputCls} />
                </Campo>
                <Campo label="Horário *">
                  <input type="time" value={t.hora} onChange={e => mudarExtra(i, { hora: e.target.value })} className={inputCls} />
                </Campo>
              </div>
              {campoMotorista('Motoristas do trecho', t.motoristas?.length ? t.motoristas : [EU], v => mudarExtra(i, { motoristas: v }))}
            </div>
          ))}

          <button type="button"
            onClick={() => mudarExtras([...extras, { data: '', hora: '', origem: ultimaParada(extras), destino: '', motoristas: motoristasIda }])}
            className="w-full bg-white border border-dashed border-slate-300 text-slate-600 text-sm font-medium py-3 rounded-2xl">
            + Adicionar trecho
          </button>

          <div className="bg-white rounded-2xl p-4 shadow-sm">
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={idaEVolta} onChange={e => marcarIdaEVolta(e.target.checked)}
                className="w-4 h-4 rounded accent-blue-600" />
              <span className="text-sm font-medium text-slate-700">Ida e volta</span>
            </label>
          </div>

          {idaEVolta ? (
            <div className="bg-blue-50 rounded-2xl p-4 flex flex-col gap-3 border border-blue-100">
              <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide">🔄 Volta</p>
              <div className="flex gap-3">
                <Campo label="Data da volta *">
                  <input type="date" value={dataVolta} min={data}
                    onChange={e => setDataVolta(e.target.value)} className={inputCls} />
                </Campo>
              </div>
              {escolhaAeroporto('A volta envolve aeroporto?', voltaComVoo, escolherVolta)}
              {hotelNaVolta && avisoHotel(destinoVolta, setDestinoVolta)}
              {voltaComVoo && camposVoo(vooVolta, mudarVooVolta, 'Voo de volta')}
              <Campo label="Saída do carro na volta (busca do cliente) *">
                <input type="time" value={horaVolta}
                  onChange={e => setHoraVolta(e.target.value)} className={inputCls} />
              </Campo>
              {voltaComVoo && sugestaoSaida(vooVolta.horario, horaVolta, setHoraVolta)}
              <Campo label="Origem">
                <input type="text" placeholder={ultimaParada(extras) || 'Ex: Gramado'} value={origemVolta}
                  onChange={e => setOrigemVolta(e.target.value)} className={inputCls} />
              </Campo>
              <Campo label="Destino">
                <input type="text" placeholder={origem || 'Ex: Aeroporto POA'} value={destinoVolta}
                  onChange={e => setDestinoVolta(e.target.value)} className={inputCls} />
              </Campo>
              {campoMotorista('Motoristas da volta', motoristasVolta, setMotoristasVolta)}
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-4 shadow-sm flex flex-col gap-2">
              <label className={labelCls}>Direção (opcional)</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setDirecao(direcao === 'in' ? '' : 'in')}
                  className={`flex-1 py-2 rounded-xl text-sm font-medium border transition-colors ${
                    direcao === 'in' ? 'bg-blue-100 border-blue-300 text-blue-700' : 'border-slate-200 text-slate-500'
                  }`}>
                  🛬 IN
                </button>
                <button type="button" onClick={() => setDirecao(direcao === 'out' ? '' : 'out')}
                  className={`flex-1 py-2 rounded-xl text-sm font-medium border transition-colors ${
                    direcao === 'out' ? 'bg-teal-100 border-teal-300 text-teal-700' : 'border-slate-200 text-slate-500'
                  }`}>
                  🛫 OUT
                </button>
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl p-4 shadow-sm">
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={incluirTour} onChange={e => marcarTour(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-600" />
              <span className="text-sm font-medium text-slate-700">Incluir City Tour</span>
            </label>
          </div>

          {incluirTour && tours.map((t, i) => cardDia(t, i, tours.length > 1 ? `🗺️ City Tour · dia ${i + 1}` : '🗺️ City Tour'))}

          {incluirTour && (
            <button type="button" onClick={() => setTours([...tours, novoDia(tours)])}
              className="w-full bg-white border border-dashed border-emerald-300 text-emerald-700 text-sm font-medium py-3 rounded-2xl">
              + Adicionar outro dia de City Tour
            </button>
          )}
        </>
      )}

      {layout === 'passeio' && (
        <div className={cardCls}>
          {tours.length > 0 && <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">🗺️ Passeio · dia 1</p>}
          <Campo label="Roteiro">
            <select value={roteiroLivre ? 'personalizado' : destino}
              onChange={e => {
                const livre = e.target.value === 'personalizado';
                setRoteiroLivre(livre);
                setDestino(livre ? '' : e.target.value);
              }} className={inputCls}>
              <option value="">Selecione</option>
              {ROTEIROS.map(r => <option key={r} value={r}>{r}</option>)}
              <option value="personalizado">Personalizado</option>
            </select>
          </Campo>
          {roteiroLivre && (
            <Campo label="Descreva o roteiro">
              <input type="text" placeholder="Ex: Caracol, Snowland e centro de Gramado" value={destino}
                onChange={e => setDestino(e.target.value)} className={inputCls} />
            </Campo>
          )}
          <Campo label="Local de embarque">
            <input type="text" placeholder="Hotel ou endereço" value={origem}
              onChange={e => setOrigem(e.target.value)} className={inputCls} />
          </Campo>
          <Campo label="Data *">
            <input type="date" value={data} onChange={e => setData(e.target.value)} className={inputCls} />
          </Campo>
          <div className="flex gap-3">
            <Campo label="Início *">
              <input type="time" value={hora} onChange={e => setHora(e.target.value)} className={inputCls} />
            </Campo>
            <Campo label="Término previsto">
              <input type="time" value={horaFim} onChange={e => setHoraFim(e.target.value)} className={inputCls} />
            </Campo>
          </div>
          {campoMotorista(tours.length ? 'Motoristas do dia 1' : 'Motoristas', motoristasIda, setMotoristasIda)}
        </div>
      )}

      {layout === 'passeio' && tours.map((t, i) => cardDia(t, i, `🗺️ Passeio · dia ${i + 2}`))}

      {layout === 'passeio' && (
        <button type="button" onClick={() => setTours([...tours, novoDia(tours)])}
          className="w-full bg-white border border-dashed border-emerald-300 text-emerald-700 text-sm font-medium py-3 rounded-2xl">
          + Adicionar outro dia de passeio
        </button>
      )}

      {layout === 'outro' && (
        <div className={cardCls}>
          <Campo label="Descrição do serviço * (sai no contrato)">
            <input type="text" placeholder="Ex: Levar documentos ao cartório" value={destino}
              onChange={e => setDestino(e.target.value)} className={inputCls} />
          </Campo>
          <Campo label="Local (opcional)">
            <input type="text" placeholder="Endereço ou ponto de encontro" value={origem}
              onChange={e => setOrigem(e.target.value)} className={inputCls} />
          </Campo>
          <Campo label="Data *">
            <input type="date" value={data} onChange={e => setData(e.target.value)} className={inputCls} />
          </Campo>
          <div className="flex gap-3">
            <Campo label="Início *">
              <input type="time" value={hora} onChange={e => setHora(e.target.value)} className={inputCls} />
            </Campo>
            <Campo label="Término previsto">
              <input type="time" value={horaFim} onChange={e => setHoraFim(e.target.value)} className={inputCls} />
            </Campo>
          </div>
          {campoMotorista('Motoristas', motoristasIda, setMotoristasIda)}
        </div>
      )}

      <div className={cardCls}>
        <Campo label={comTour ? 'Valor do transfer' : comDias ? 'Valor do dia 1' : 'Valor combinado (opcional)'}>
          <div className="flex items-center gap-2">
            <span className="text-slate-400 text-sm">R$</span>
            <input type="number" inputMode="decimal" placeholder="0,00" value={valorCombinado}
              onChange={e => setValorCombinado(e.target.value)} className={inputCls} />
          </div>
        </Campo>
        {comDias && (
          <>
            {tours.map((t, i) => (
              <Campo key={i} label={comTour ? `Valor do city tour${tours.length > 1 ? ` · dia ${i + 1}` : ''}` : `Valor do dia ${i + 2}`}>
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 text-sm">R$</span>
                  <input type="number" inputMode="decimal" placeholder="0,00" value={t.valor}
                    onChange={e => mudarTour(i, { valor: e.target.value })} className={inputCls} />
                </div>
              </Campo>
            ))}
            <div className="flex justify-between items-center border-t border-slate-100 pt-2">
              <span className="text-sm font-medium text-slate-600">Total</span>
              <span className="text-sm font-semibold text-green-700">{formatarMoeda(valorTotal)}</span>
            </div>
          </>
        )}
        <Campo label="Entrada combinada (opcional, sai no contrato)">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 text-sm">R$</span>
            <input type="number" inputMode="decimal" value={entradaCombinada}
              placeholder={valorTotal ? entradaContrato.valor.toFixed(2).replace('.', ',') : '0,00'}
              onChange={e => setEntradaCombinada(e.target.value)} className={inputCls} />
          </div>
          {valorTotal > 0 && (
            <p className="text-xs text-slate-500">
              No contrato: entrada de {formatarMoeda(entradaContrato.valor)}{entradaContrato.combinada ? '' : ' (percentual padrão)'} e saldo de {formatarMoeda(entradaContrato.saldo)}.
            </p>
          )}
        </Campo>
        <Campo label="Adiantamento pago (opcional)">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 text-sm">R$</span>
            <input type="number" inputMode="decimal" placeholder="0,00" value={adiantamentoPago}
              onChange={e => setAdiantamentoPago(e.target.value)} className={inputCls} />
          </div>
          {entradaDiferente && (
            <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs text-amber-800">
              <span>O valor pago é diferente da entrada do contrato.</span>
              <button type="button" onClick={() => setEntradaCombinada(adiantamentoPago)} className="bg-amber-600 text-white font-medium rounded-lg px-3 py-1.5 shrink-0">
                Usar {formatarMoeda(pago)}
              </button>
            </div>
          )}
        </Campo>
      </div>

      {comStatus && (
        <div className={cardCls}>
          <Campo label="Status">
            <select value={status} onChange={e => setStatus(e.target.value as StatusAgendamento)} className={inputCls}>
              {STATUS_OPTIONS.map(s => <option key={s} value={s}>{LABEL_STATUS[s]}</option>)}
            </select>
          </Campo>
        </div>
      )}

      <div className={cardCls}>
        <Campo label="Observação (opcional)">
          <textarea rows={2} placeholder="Ex: Cadeirinha, bagagem extra, ponto de referência..." value={observacao}
            onChange={e => setObservacao(e.target.value)} className={`${inputCls} resize-none`} />
        </Campo>
      </div>

      {foraDeOrdem.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-sm text-amber-800">
          <p className="font-semibold">Horários fora de ordem</p>
          {foraDeOrdem.map(t => <p key={t}>{t}</p>)}
        </div>
      )}

      {erro && <p className="text-red-600 text-sm text-center">{erro}</p>}

      <button onClick={handleSalvar} disabled={salvando}
        className="w-full bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white font-semibold py-3.5 rounded-2xl flex items-center justify-center gap-2 transition-colors disabled:opacity-60">
        {icone}
        {salvando ? 'Salvando...' : textoBotao}
      </button>

    </div>
  );
}

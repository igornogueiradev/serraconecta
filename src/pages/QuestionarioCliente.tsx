import { useState, useEffect, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import {
  getAgendamentoParaQuestionario,
  getRespostaPorAgendamento,
  salvarResposta,
} from '@/integrations/firebase/questionario';
import { generateVoucherPDF } from '@/utils/generateVoucherPDF';
import { generateContratoPDF } from '@/utils/generateContratoPDF';
import { contratoAplicavel, entradaDoContrato, lerContrato, montarContrato, nomeCompleto, type ContratoDoc } from '@/utils/contrato';
import { AssinaturaPad } from '@/components/AssinaturaPad';
import { ContratoView } from '@/components/ContratoView';
import { formatarMoeda, LABEL_TIPO_AGENDAMENTO } from '@/utils/financeiro/formatters';
import type { Agendamento, HotelCidade, QuestionarioResposta } from '@/integrations/firebase/types';
import { isTransfer, layoutTipo, labelRota, labelOrigem, formatarRota } from '@/utils/financeiro/agendamento';
import {
  ATENCOES, atencoesIniciais, buscarHotel, camposAtencao, chaveLugar, comSaidaAjustada, cidadeDoTour, cidadesHospedagem, equipamentosSugeridos, pontaAeroporto, rotuloHotel,
  etapasViagem, formatarIdades, hoteisIniciais, linhasViagem, type Atencao,
} from '@/utils/questionario';
import { formatarCPF, validarCPF, mascararCPF } from '@/utils/cpf';
import { FileDown, FileText, Lock, CheckCircle2, ArrowLeft, Minus, Plus } from 'lucide-react';

const VAZIO = {
  nome: '', telefone: '', telefone_extra: '', cpf: '', ponto_embarque: '',
  hoteis: [] as HotelCidade[],
  num_voo: '', horario_voo: '', voo_pendente: false,
  num_voo_ida: '', horario_voo_ida: '', voo_ida_pendente: false,
  num_voo_volta: '', horario_voo_volta: '', voo_volta_pendente: false,
  adultos: 1, criancas: 0, idades: [] as string[], cadeirinha: 0, elevacao: 0,
  bagagens_23kg: 0, bagagens_10kg: 0, bolsas: 0,
  roteiro: '', embarque_tour: '', tour_no_hotel: false,
  atencao: [] as Atencao[], atencao_detalhe: '',
  observacoes: '',
};
type FormState = typeof VAZIO;
type SufixoVoo = '' | '_ida' | '_volta';

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function diaCurto(data: string) {
  const [, m, d] = data.split('-');
  return `${d}/${m} (${DIAS[new Date(`${data}T12:00:00`).getDay()]})`;
}

function estadoInicial(a: Agendamento, r: QuestionarioResposta | null): FormState {
  const hoteis = hoteisIniciais(a, r);
  const hotelTour = buscarHotel(hoteis, cidadeDoTour(a));
  const previsto = a.city_tour?.embarque ?? '';
  const nomeDeCidade = cidadesHospedagem(a).some(c => chaveLugar(c) === chaveLugar(previsto));
  const embarque = r ? r.embarque_tour ?? '' : nomeDeCidade ? '' : previsto;
  const tour_no_hotel = !!cidadeDoTour(a) && (!embarque || embarque === hotelTour);
  const comum = { hoteis, embarque_tour: tour_no_hotel ? '' : embarque, tour_no_hotel };
  if (!r) {
    return {
      ...VAZIO,
      ...comum,
      nome: a.clienteNome ?? '',
      telefone: a.clienteTelefone ?? '',
      ponto_embarque: a.origem ?? '',
      num_voo: a.voo_ida?.numero ?? '',
      horario_voo: a.voo_ida?.horario ?? '',
      num_voo_ida: a.voo_ida?.numero ?? '',
      horario_voo_ida: a.voo_ida?.horario ?? '',
      num_voo_volta: a.voo_volta?.numero ?? '',
      horario_voo_volta: a.voo_volta?.horario ?? '',
      adultos: a.adultos ?? 1,
      criancas: a.criancas ?? 0,
      idades: Array(a.criancas ?? 0).fill(''),
      roteiro: layoutTipo(a.tipo) === 'passeio' ? (a.destino ?? '') : (a.city_tour?.roteiro ?? ''),
    };
  }
  const criancas = r.criancas ?? 0;
  return {
    ...comum,
    nome: r.nome ?? '',
    telefone: r.telefone ?? '',
    telefone_extra: r.telefone_extra ?? '',
    cpf: r.cpf ?? '',
    ponto_embarque: r.ponto_embarque ?? '',
    num_voo: r.num_voo ?? '',
    horario_voo: r.horario_voo ?? a.voo_ida?.horario ?? '',
    voo_pendente: r.voo_pendente ?? false,
    num_voo_ida: r.num_voo_ida ?? '',
    horario_voo_ida: r.horario_voo_ida ?? a.voo_ida?.horario ?? '',
    voo_ida_pendente: r.voo_ida_pendente ?? false,
    num_voo_volta: r.num_voo_volta ?? '',
    horario_voo_volta: r.horario_voo_volta ?? a.voo_volta?.horario ?? '',
    voo_volta_pendente: r.voo_volta_pendente ?? false,
    adultos: r.adultos ?? 1,
    criancas,
    idades: Array.from({ length: criancas }, (_, i) => (r.idades_criancas?.[i] !== undefined ? String(r.idades_criancas[i]) : '')),
    cadeirinha: r.cadeirinha ?? 0,
    elevacao: r.elevacao ?? 0,
    bagagens_23kg: r.bagagens_23kg ?? 0,
    bagagens_10kg: r.bagagens_10kg ?? 0,
    bolsas: r.bolsas ?? 0,
    roteiro: r.roteiro ?? '',
    ...atencoesIniciais(r),
    observacoes: r.observacoes ?? '',
  };
}

function dadosDoForm(a: Agendamento, f: FormState): Omit<QuestionarioResposta, 'agendamento_id' | 'owner_id'> {
  const transfer = isTransfer(a.tipo);
  const voo = (s: SufixoVoo) => {
    const semVoo = (s === '_volta' ? a.volta_aeroporto : a.ida_aeroporto) === false;
    const vazio = semVoo || f[`voo${s}_pendente`];
    return {
      [`num_voo${s}`]: vazio ? '' : f[`num_voo${s}`].trim().toUpperCase(),
      [`horario_voo${s}`]: vazio ? '' : f[`horario_voo${s}`],
      [`voo${s}_pendente`]: !semVoo && f[`voo${s}_pendente`],
    };
  };
  const hoteis = f.hoteis.map(h => ({ ...h, hotel: h.hotel.trim() }));
  return {
    nome: f.nome.trim(),
    telefone: f.telefone.trim(),
    telefone_extra: f.telefone_extra.trim(),
    cpf: f.cpf,
    hotel: '',
    hoteis,
    ponto_embarque: transfer ? '' : f.ponto_embarque.trim(),
    ...(!transfer ? {} : a.ida_e_volta ? { ...voo('_ida'), ...voo('_volta') } : voo('')),
    adultos: f.adultos,
    criancas: f.criancas,
    idades_criancas: f.idades.filter(i => i !== '').map(Number),
    cadeirinha: f.criancas ? f.cadeirinha : 0,
    elevacao: f.criancas ? f.elevacao : 0,
    bagagens_23kg: f.bagagens_23kg,
    bagagens_10kg: f.bagagens_10kg,
    bolsas: f.bolsas,
    roteiro: f.roteiro.trim(),
    embarque_tour: f.tour_no_hotel ? buscarHotel(hoteis, cidadeDoTour(a)) ?? '' : f.embarque_tour.trim(),
    ...camposAtencao(f.atencao, f.atencao_detalhe),
    observacoes: f.observacoes.trim(),
  };
}

function formatDate(dateStr: string) {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}
function MiniVoucher({ agendamento: original }: { agendamento: Agendamento }) {
  const agendamento = { ...original, destino: formatarRota(original.destino) };
  const etapas = etapasViagem(agendamento);
  const total = agendamento.valorCombinado ?? 0;
  const pago = agendamento.adiantamentoPago ?? 0;
  const entrada = entradaDoContrato(agendamento);
  return (
    <div style={{ background: '#13324a' }} className="rounded-2xl px-5 py-4 mb-5 text-white">
      <div className="flex items-center gap-2 mb-3">
        <img src="/LOGO.png" alt="logo" className="w-10 h-10 object-cover rounded-md" />
        <div>
          <p className="font-bold text-sm leading-tight">Meu Executivo Gramado</p>
          <p className="text-xs opacity-60">Transfer Executivo · Serra Gaúcha</p>
        </div>
      </div>
      <div className="border-t border-white/20 pt-3 flex flex-col gap-1.5 text-sm">
        <div className="flex justify-between">
          <span className="opacity-60">Serviço</span>
          <span className="font-medium">{LABEL_TIPO_AGENDAMENTO[agendamento.tipo] ?? agendamento.tipo}</span>
        </div>

        {etapas.length > 1 ? (
          <div className="flex flex-col gap-2.5 border-t border-white/10 pt-2.5 mt-1">
            {etapas.map((e, i) => (
              <div key={i}>
                <div className="flex justify-between gap-4">
                  <span className="opacity-80">{e.emoji} {e.titulo === 'Volta' ? 'Volta (saída)' : e.titulo}</span>
                  <span className="font-medium text-right">
                    {diaCurto(e.data)}{e.hora ? `, ${e.hora}` : ''}{e.hora_fim ? ` – ${e.hora_fim}` : ''}
                  </span>
                </div>
                {e.texto && <p className="text-xs opacity-70 pl-6">{e.texto}</p>}
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="flex justify-between">
              <span className="opacity-60">Data</span>
              <span className="font-medium">
                {formatDate(agendamento.data)} às {agendamento.hora}
                {agendamento.hora_fim ? ` – ${agendamento.hora_fim}` : ''}
              </span>
            </div>
            {agendamento.destino && (
              <div className="flex justify-between gap-4">
                <span className="opacity-60 shrink-0">{labelRota(agendamento.tipo)}</span>
                <span className="font-medium text-right">{agendamento.destino}</span>
              </div>
            )}
            {agendamento.origem && !isTransfer(agendamento.tipo) && (
              <div className="flex justify-between gap-4">
                <span className="opacity-60 shrink-0">{labelOrigem(agendamento.tipo)}</span>
                <span className="font-medium text-right">{agendamento.origem}</span>
              </div>
            )}
          </>
        )}

        {total > 0 && (
          <div className="flex flex-col gap-1 border-t border-white/10 pt-2 mt-1">
            <div className="flex justify-between">
              <span className="opacity-60">Valor total</span>
              <span className="font-semibold" style={{ color: '#a8c496' }}>{formatarMoeda(total)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="opacity-60">{pago > 0 ? 'Entrada paga' : 'Entrada para reservar'}</span>
              <span>{formatarMoeda(pago > 0 ? pago : entrada.valor)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="opacity-60">Saldo no dia do serviço</span>
              <span>{formatarMoeda(pago > 0 ? total - pago : entrada.saldo)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-slate-400 shrink-0">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

const inputCls = 'w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';

function Campo({ label, ajuda, children }: { label: string; ajuda?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs text-slate-500 mb-1">{label}</span>
      {children}
      {ajuda && <span className="block text-xs text-slate-400 mt-1">{ajuda}</span>}
    </label>
  );
}

function Contador({ label, ajuda, valor, min = 0, max = 99, onChange }: {
  label: string; ajuda?: string; valor: number; min?: number; max?: number; onChange: (v: number) => void;
}) {
  const btn = 'w-10 h-10 flex items-center justify-center rounded-full border border-slate-300 text-slate-700 bg-white disabled:opacity-30';
  return (
    <div className="flex items-center justify-between gap-3" role="group" aria-label={label}>
      <div>
        <p className="text-sm text-slate-700">{label}</p>
        {ajuda && <p className="text-xs text-slate-400">{ajuda}</p>}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button type="button" aria-label={`Diminuir ${label}`} disabled={valor <= min} onClick={() => onChange(valor - 1)} className={btn}><Minus size={16} /></button>
        <span className="w-8 text-center font-semibold text-slate-800" aria-live="polite">{valor}</span>
        <button type="button" aria-label={`Aumentar ${label}`} disabled={valor >= max} onClick={() => onChange(valor + 1)} className={btn}><Plus size={16} /></button>
      </div>
    </div>
  );
}

export default function QuestionarioCliente() {
  const { id } = useParams<{ id: string }>();
  const [agendamento, setAgendamento] = useState<Agendamento | null>(null);
  const [resposta, setResposta] = useState<QuestionarioResposta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [revisandoContrato, setRevisandoContrato] = useState(false);
  const [baixandoContrato, setBaixandoContrato] = useState(false);
  const [expirado, setExpirado] = useState(false);
  const [erro, setErro] = useState('');
  const [form, setForm] = useState<FormState>(VAZIO);
  const [assinatura, setAssinatura] = useState('');

  useEffect(() => {
    if (!id) return;
    async function load() {
      const ag = (await getAgendamentoParaQuestionario(id!)) as Agendamento | null;
      if (!ag) { setIsLoading(false); return; }

      const momentos = [`${ag.data}T${ag.hora || '00:00'}`];
      if (ag.ida_e_volta && ag.data_volta) momentos.push(`${ag.data_volta}T${ag.hora_volta || '00:00'}`);
      if (ag.city_tour?.data) momentos.push(`${ag.city_tour.data}T${ag.city_tour.hora || '00:00'}`);
      ag.trechos_extras?.forEach(t => momentos.push(`${t.data}T${t.hora}`));
      const ultimo = momentos.sort().pop()!;
      if (new Date(`${ultimo}:00`) < new Date()) {
        setExpirado(true); setIsLoading(false); return;
      }

      setAgendamento(ag as Agendamento);
      const resp = await getRespostaPorAgendamento(id!);
      if (resp) {
        setResposta(resp);
        setForm(estadoInicial(ag, resp));
        if (ag.questionario_edicao_habilitada && ag.contrato_reaceite && contratoAplicavel(ag)
          && nomeCompleto(resp.nome ?? '') && validarCPF(resp.cpf ?? '')) {
          setRevisandoContrato(true);
        }
      } else {
        setForm(estadoInicial(ag, null));
      }
      setIsLoading(false);
    }
    load();
  }, [id]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(f => ({ ...f, [key]: value }));
  }

  function setCriancas(criancas: number) {
    setForm(f => ({
      ...f, criancas,
      idades: Array.from({ length: criancas }, (_, i) => f.idades[i] ?? ''),
      cadeirinha: Math.min(f.cadeirinha, criancas),
      elevacao: Math.min(f.elevacao, criancas),
    }));
  }

  function alternarAtencao(item: Atencao) {
    set('atencao', form.atencao.includes(item) ? form.atencao.filter(i => i !== item) : [...form.atencao, item]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !agendamento) return;
    setErro('');
    if (!nomeCompleto(form.nome)) { setErro('Informe seu nome completo, com sobrenome.'); return; }
    if (!validarCPF(form.cpf)) { setErro('Informe um CPF válido.'); return; }
    if (form.idades.some(i => i === '')) { setErro('Informe a idade de cada criança.'); return; }
    if (contratoAplicavel(agendamento)) {
      setRevisandoContrato(true);
      window.scrollTo(0, 0);
      return;
    }
    await salvar(false);
  }

  async function salvar(aceitouContrato: boolean) {
    if (!id || !agendamento) return;
    if (aceitouContrato && !assinatura) { setErro('Desenhe sua assinatura no quadro acima.'); return; }
    setErro('');
    setIsSaving(true);
    const respostas = { ...dadosDoForm(agendamento, form), ...(aceitouContrato ? { assinatura_cliente: assinatura } : {}) };
    const dados = {
      agendamento_id: id, owner_id: agendamento.user_id, ...respostas,
      ...(aceitouContrato ? {
        contrato_aceito_em: new Date().toISOString(),
        contrato_aceito_doc: JSON.stringify(montarContrato(agendamento, respostas)),
      } : {}),
    };
    try {
      await salvarResposta(id, dados, aceitouContrato);
      setResposta({ ...dados });
      setRevisandoContrato(false);
      setAssinatura('');
      setEnviado(true);
      window.scrollTo(0, 0);
    } catch {
      setErro('Não foi possível enviar. Tente novamente.');
    } finally {
      setIsSaving(false);
    }
  }

  async function baixarContrato(contrato: ContratoDoc) {
    setBaixandoContrato(true);
    try { await generateContratoPDF(contrato); }
    finally { setBaixandoContrato(false); }
  }

  async function handleDownload(ag: Agendamento, resp: QuestionarioResposta | null) {
    setIsDownloading(true);
    try { await generateVoucherPDF(ag, null, resp); }
    finally { setIsDownloading(false); }
  }

  const btnAzul = 'w-full flex items-center justify-center gap-2 text-white font-semibold py-3 rounded-2xl text-sm transition-colors disabled:opacity-60';

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-700" />
    </div>
  );

  if (expirado) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="bg-white rounded-2xl shadow p-8 max-w-sm w-full text-center">
        <p className="text-3xl mb-3">⏰</p>
        <h2 className="font-semibold text-slate-800 mb-2">Link expirado</h2>
        <p className="text-slate-500 text-sm">Este link não está mais disponível após a data do serviço.</p>
      </div>
    </div>
  );

  if (!agendamento) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="bg-white rounded-2xl shadow p-8 max-w-sm w-full text-center">
        <p className="text-3xl mb-3">🔍</p>
        <h2 className="font-semibold text-slate-800 mb-2">Reserva não encontrada</h2>
        <p className="text-slate-500 text-sm">O link pode estar inválido ou expirado.</p>
      </div>
    </div>
  );

  const bloqueado = !!agendamento.questionario_respondido && !agendamento.questionario_edicao_habilitada;
  const transfer = isTransfer(agendamento.tipo);
  const comTour = transfer && !!agendamento.city_tour;
  const temContrato = contratoAplicavel(agendamento);
  const cidadeTour = cidadeDoTour(agendamento);
  const hotelTour = buscarHotel(form.hoteis, cidadeTour);
  const sugestao = equipamentosSugeridos(form.idades.filter(i => i !== '').map(Number));

  function blocoVoo(s: SufixoVoo) {
    if ((s === '_volta' ? agendamento!.volta_aeroporto : agendamento!.ida_aeroporto) === false) return null;
    const ponta = pontaAeroporto(agendamento!, s === '_volta');
    const chegada = ponta === 'origem';
    const partida = ponta === 'destino';
    const sentido = chegada ? 'de chegada' : partida ? 'de partida' : s === '_ida' ? 'da ida' : s === '_volta' ? 'da volta' : '';
    const pendente = form[`voo${s}_pendente`];
    const obrigatorio = (chegada || partida) && !pendente;
    return (
      <div className={`${s === '_volta' ? 'bg-teal-50' : 'bg-blue-50'} rounded-xl p-3 flex flex-col gap-3`}>
        <p className={`text-sm font-medium ${s === '_volta' ? 'text-teal-800' : 'text-blue-800'}`}>
          {partida || s === '_volta' ? '🛫' : '🛬'} Voo {sentido}{chegada || partida ? '' : ' (se houver)'}
        </p>
        {!pendente && (
          <div className="grid grid-cols-2 gap-3">
            <Campo label={`Número do voo${obrigatorio ? ' *' : ''}`}>
              <input required={obrigatorio} value={form[`num_voo${s}`]} onChange={e => set(`num_voo${s}`, e.target.value)}
                placeholder="Ex: G3 1234" className={inputCls} />
            </Campo>
            <Campo label={`Horário ${chegada ? 'do pouso' : partida ? 'da decolagem' : 'do voo'}${obrigatorio ? ' *' : ''}`}>
              <input type="time" required={obrigatorio} value={form[`horario_voo${s}`]} onChange={e => set(`horario_voo${s}`, e.target.value)}
                className={inputCls} />
            </Campo>
          </div>
        )}
        {(chegada || partida) && (
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input type="checkbox" checked={pendente} onChange={e => set(`voo${s}_pendente`, e.target.checked)} className="w-4 h-4 accent-blue-600" />
            <span className="text-sm text-slate-700">Ainda não tenho os dados deste voo</span>
          </label>
        )}
      </div>
    );
  }

  const assinado = enviado ? null : lerContrato(agendamento.contrato_assinado?.doc);

  const botaoContrato = assinado ? (
    <button onClick={() => baixarContrato(assinado)} disabled={baixandoContrato}
      style={{ background: '#70885f' }} className={`${btnAzul} mb-3`}>
      <FileText size={18} />
      {baixandoContrato ? 'Gerando...' : 'Baixar meu Contrato'}
    </button>
  ) : temContrato && (
    <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 mb-3 text-sm text-blue-800">
      <p className="font-semibold">Contrato em conferência</p>
      <p>Vamos conferir os seus dados e enviar pelo WhatsApp o link para baixar o contrato assinado e o voucher.</p>
    </div>
  );

  const botaoVoucher = (assinado || !temContrato) && (
    <button onClick={() => handleDownload(agendamento, resposta)} disabled={isDownloading}
      style={{ background: '#13324a' }} className={`${btnAzul} mb-3`}>
      <FileDown size={18} />
      {isDownloading ? 'Gerando...' : 'Baixar meu Voucher'}
    </button>
  );

  if (revisandoContrato && !enviado) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-8">
        <div className="max-w-2xl mx-auto flex flex-col gap-4">
          <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-sm text-blue-800">
            <p className="font-semibold">{agendamento.contrato_reaceite ? 'Contrato atualizado: leia e assine' : 'Último passo: leia e assine o contrato'}</p>
            <p>Confira os dados do serviço e as condições abaixo. Para concluir, assine no quadro no final da página e toque em "Li e aceito o contrato".</p>
          </div>
          <ContratoView contrato={montarContrato(agendamento, dadosDoForm(agendamento, form))} />
          <AssinaturaPad onChange={v => { setAssinatura(v); if (v) setErro(''); }} />
          {erro && <p className="text-red-600 text-sm text-center">{erro}</p>}
          <button onClick={() => salvar(true)} disabled={isSaving}
            style={{ background: '#70885f' }} className={btnAzul}>
            <CheckCircle2 size={18} />
            {isSaving ? 'Enviando...' : 'Li e aceito o contrato'}
          </button>
          <button onClick={() => { setRevisandoContrato(false); setAssinatura(''); setErro(''); window.scrollTo(0, 0); }} disabled={isSaving}
            className="w-full flex items-center justify-center gap-2 text-slate-600 font-medium py-3 rounded-2xl text-sm bg-white border border-slate-200">
            <ArrowLeft size={16} /> Voltar e corrigir meus dados
          </button>
        </div>
      </div>
    );
  }

  // Tela bloqueada
  if (bloqueado && !enviado) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-8">
        <div className="max-w-lg mx-auto">
          <MiniVoucher agendamento={comSaidaAjustada(agendamento, resposta)} />
          <div className="bg-white rounded-2xl shadow-sm p-5 mb-4">
            <div className="flex items-center gap-2 mb-4">
              <CheckCircle2 size={18} className="text-green-600" />
              <h2 className="font-semibold text-slate-700">Seus dados confirmados</h2>
            </div>
            <div className="flex flex-col gap-2 text-sm text-slate-600">
              {resposta?.nome && <Row label="Nome" value={resposta.nome} />}
              {resposta?.telefone && <Row label="Telefone" value={resposta.telefone} />}
              {resposta?.telefone_extra && <Row label="Outro telefone" value={resposta.telefone_extra} />}
              {resposta?.cpf && <Row label="CPF" value={mascararCPF(resposta.cpf)} />}
              {resposta && linhasViagem(agendamento, resposta).map(([rotulo, valor], i) => <Row key={i} label={rotulo} value={valor} />)}
              <Row label="Adultos" value={String(resposta?.adultos ?? 1)} />
              {(resposta?.criancas ?? 0) > 0 && <Row label="Crianças" value={String(resposta?.criancas)} />}
              {!!resposta?.idades_criancas?.length && <Row label="Idades" value={formatarIdades(resposta.idades_criancas)} />}
              {(resposta?.cadeirinha ?? 0) > 0 && <Row label="Cadeirinha" value={String(resposta?.cadeirinha)} />}
              {(resposta?.elevacao ?? 0) > 0 && <Row label="Elevação" value={String(resposta?.elevacao)} />}
              {resposta?.roteiro && <Row label="Roteiro" value={resposta.roteiro} />}
              {resposta?.embarque_tour && <Row label="Embarque do tour" value={resposta.embarque_tour} />}
              {resposta?.item_volumoso && <Row label="Item volumoso" value={resposta.item_volumoso_desc || 'Sim'} />}
              {resposta?.mobilidade_reduzida && <Row label="Mobilidade" value={resposta.mobilidade_reduzida_desc || 'Necessita atenção'} />}
              {resposta?.observacoes && <Row label="Obs." value={resposta.observacoes} />}
            </div>
          </div>
          {botaoContrato}
          {botaoVoucher}
          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-700">
            <Lock size={14} className="shrink-0" />
            <p>Para corrigir alguma informação, entre em contato com a agência.</p>
          </div>
        </div>
      </div>
    );
  }

  // Tela de confirmação pós-envio
  if (enviado) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-8">
        <div className="max-w-lg mx-auto">
          <MiniVoucher agendamento={comSaidaAjustada(agendamento, resposta)} />
          <div className="bg-white rounded-2xl shadow-sm p-6 text-center mb-4">
            <CheckCircle2 size={48} className="mx-auto mb-3 text-green-500" />
            <h2 className="font-semibold text-slate-800 mb-1">Dados confirmados!</h2>
            <p className="text-slate-500 text-sm">Recebemos suas informações. Até logo! 🙏</p>
          </div>
          {botaoContrato}
          {botaoVoucher}
        </div>
      </div>
    );
  }

  // Formulário
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="max-w-lg mx-auto">
        <MiniVoucher agendamento={comSaidaAjustada(agendamento, dadosDoForm(agendamento, form))} />

        {resposta && agendamento.questionario_edicao_habilitada && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 mb-4 text-sm text-blue-700">
            Edição habilitada pela agência. Corrija os dados e confirme.
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm p-5 flex flex-col gap-4">
          <h2 className="font-semibold text-slate-700">Seus dados</h2>

          <Campo label="Nome completo *">
            <input required value={form.nome} onChange={e => set('nome', e.target.value)}
              placeholder="Nome e sobrenome, como no documento" className={inputCls} />
          </Campo>
          <Campo label="Telefone / WhatsApp *">
            <input required type="tel" value={form.telefone} onChange={e => set('telefone', e.target.value)}
              placeholder="(00) 00000-0000" className={inputCls} />
          </Campo>
          <Campo label="Outro telefone para contato (opcional)" ajuda="De quem viaja com você ou de um familiar, caso não consigamos falar no primeiro.">
            <input type="tel" value={form.telefone_extra} onChange={e => set('telefone_extra', e.target.value)}
              placeholder="(00) 00000-0000" className={inputCls} />
          </Campo>
          <Campo label="CPF *">
            <input required inputMode="numeric" value={form.cpf}
              onChange={e => set('cpf', formatarCPF(e.target.value))}
              placeholder="000.000.000-00" className={inputCls} />
          </Campo>

          <hr className="border-slate-100" />
          <h2 className="font-semibold text-slate-700">Sua viagem</h2>

          {transfer && blocoVoo(agendamento.ida_e_volta ? '_ida' : '')}

          {form.hoteis.map((h, i) => (
            <Campo key={h.cidade} label={rotuloHotel(h.cidade)}
              ajuda="Se ainda não souber, deixe em branco e nos avise depois.">
              <input value={h.hotel} placeholder="Nome do hotel ou endereço completo" className={inputCls}
                onChange={e => set('hoteis', form.hoteis.map((x, j) => (j === i ? { ...x, hotel: e.target.value } : x)))} />
            </Campo>
          ))}

          {!transfer && (
            <Campo label="Hotel / local de encontro">
              <input value={form.ponto_embarque} onChange={e => set('ponto_embarque', e.target.value)}
                placeholder="Nome do hotel ou endereço" className={inputCls} />
            </Campo>
          )}

          {comTour && (
            <div className="bg-emerald-50 rounded-xl p-3 flex flex-col gap-3">
              <p className="text-sm text-emerald-800 font-medium">🗺️ City Tour, {diaCurto(agendamento.city_tour!.data)}</p>
              {cidadeTour && (
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input type="checkbox" checked={form.tour_no_hotel} onChange={e => set('tour_no_hotel', e.target.checked)} className="w-4 h-4 accent-emerald-700" />
                  <span className="text-sm text-slate-700">Embarcar no hotel de {cidadeTour}{hotelTour ? ` (${hotelTour})` : ''}</span>
                </label>
              )}
              {!form.tour_no_hotel && (
                <Campo label="Local de embarque do passeio">
                  <input value={form.embarque_tour} onChange={e => set('embarque_tour', e.target.value)}
                    placeholder="Hotel ou endereço" className={inputCls} />
                </Campo>
              )}
              <Campo label="Roteiro / lugares que quer conhecer">
                <textarea value={form.roteiro} rows={3} onChange={e => set('roteiro', e.target.value)}
                  placeholder="Ex: Cascata do Caracol, Snowland..." className={`${inputCls} resize-none`} />
              </Campo>
            </div>
          )}

          {layoutTipo(agendamento.tipo) === 'passeio' && (
            <Campo label="Roteiro / pontos de interesse">
              <textarea value={form.roteiro} rows={3} onChange={e => set('roteiro', e.target.value)}
                placeholder="Ex: Cascata do Caracol, Snowland, centro de Gramado..." className={`${inputCls} resize-none`} />
            </Campo>
          )}

          {transfer && agendamento.ida_e_volta && blocoVoo('_volta')}

          <hr className="border-slate-100" />
          <h2 className="font-semibold text-slate-700">Passageiros</h2>
          <Contador label="Adultos" valor={form.adultos} min={1} onChange={v => set('adultos', v)} />
          <Contador label="Crianças" ajuda="Inclua bebês" valor={form.criancas} onChange={setCriancas} />

          {form.criancas > 0 && (
            <div className="bg-blue-50 rounded-xl p-3 flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                {form.idades.map((idade, i) => (
                  <Campo key={i} label={form.criancas > 1 ? `Idade da ${i + 1}ª criança *` : 'Idade da criança *'}>
                    <select required value={idade} className={inputCls}
                      onChange={e => set('idades', form.idades.map((x, j) => (j === i ? e.target.value : x)))}>
                      <option value="">Selecione</option>
                      {Array.from({ length: 18 }, (_, n) => (
                        <option key={n} value={n}>{n === 0 ? 'Menos de 1 ano' : n === 1 ? '1 ano' : `${n} anos`}</option>
                      ))}
                    </select>
                  </Campo>
                ))}
              </div>
              <p className="text-sm text-blue-800 font-medium">Equipamentos que o motorista deve levar</p>
              {sugestao.cadeirinha + sugestao.elevacao > 0
                && (sugestao.cadeirinha !== form.cadeirinha || sugestao.elevacao !== form.elevacao) && (
                <div className="flex items-center justify-between gap-2 bg-white border border-blue-200 rounded-xl px-3 py-2 text-xs text-blue-800">
                  <span>Sugestão pelas idades: {[
                    sugestao.cadeirinha ? `${sugestao.cadeirinha} bebê conforto ou cadeirinha` : '',
                    sugestao.elevacao ? `${sugestao.elevacao} assento de elevação` : '',
                  ].filter(Boolean).join(' e ')}</span>
                  <button type="button" className="bg-blue-700 text-white font-medium rounded-lg px-3 py-1.5 shrink-0"
                    onClick={() => setForm(f => ({ ...f, ...sugestao }))}>Usar</button>
                </div>
              )}
              <Contador label="Bebê conforto ou cadeirinha" valor={form.cadeirinha} max={form.criancas} onChange={v => set('cadeirinha', v)} />
              <Contador label="Assento de elevação" valor={form.elevacao} max={form.criancas} onChange={v => set('elevacao', v)} />
              <p className="text-xs text-blue-600">Se você for levar o seu, deixe em zero.</p>
            </div>
          )}

          {transfer && (
            <>
              <hr className="border-slate-100" />
              <h2 className="font-semibold text-slate-700">Bagagens</h2>
              <Contador label="Malas grandes" ajuda="Despachadas, até 23 kg" valor={form.bagagens_23kg} onChange={v => set('bagagens_23kg', v)} />
              <Contador label="Malas de mão" ajuda="Até 10 kg" valor={form.bagagens_10kg} onChange={v => set('bagagens_10kg', v)} />
              <Contador label="Bolsas e mochilas" valor={form.bolsas} onChange={v => set('bolsas', v)} />
            </>
          )}

          <hr className="border-slate-100" />
          <div className="flex flex-col gap-3">
            <div>
              <h2 className="font-semibold text-slate-700">Precisa de atenção especial?</h2>
              <p className="text-xs text-slate-400">Marque o que se aplica, se houver.</p>
            </div>
            {(Object.keys(ATENCOES) as Atencao[]).map(item => (
              <label key={item} className="flex items-center gap-2 cursor-pointer select-none">
                <input type="checkbox" checked={form.atencao.includes(item)} onChange={() => alternarAtencao(item)} className="w-4 h-4 accent-blue-600" />
                <span className="text-sm text-slate-700">{ATENCOES[item]}</span>
              </label>
            ))}
            {form.atencao.length > 0 && (
              <Campo label="Detalhes (opcional)">
                <input value={form.atencao_detalhe} onChange={e => set('atencao_detalhe', e.target.value)}
                  placeholder="Ex: cadeira dobrável, precisa de ajuda para embarcar" className={inputCls} />
              </Campo>
            )}
          </div>

          <Campo label="Observações (opcional)">
            <textarea value={form.observacoes} rows={3} onChange={e => set('observacoes', e.target.value)}
              placeholder="Algo mais que devemos saber?" className={`${inputCls} resize-none`} />
          </Campo>

          {erro && <p className="text-red-600 text-sm text-center">{erro}</p>}

          <button type="submit" disabled={isSaving}
            style={{ background: '#13324a' }} className={btnAzul}>
            {isSaving ? 'Enviando...' : temContrato ? 'Continuar para o contrato' : resposta ? 'Atualizar dados' : 'Confirmar dados'}
          </button>
        </form>
      </div>
    </div>
  );
}

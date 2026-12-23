import { useState } from 'react';
import { AlertTriangle, FileText, MessageCircle, Pencil, PenLine, Send, X, Check } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { assinarContrato, corrigirResposta, liberarQuestionario } from '@/integrations/firebase/questionario';
import { aceiteVigente, alertasContrato, contratoAplicavel, lerContrato, mesmoContrato, montarContrato, nomeCompleto, semAceite } from '@/utils/contrato';
import { formatarCPF, validarCPF } from '@/utils/cpf';
import { diasDoServico, isTransfer, layoutTipo } from '@/utils/financeiro/agendamento';
import { atualizarAgendamento } from '@/integrations/firebase/financeiro';
import { hoteisIniciais, respostaDoDia, rotuloHotel, saidaIncompativel } from '@/utils/questionario';
import { generateContratoPDF } from '@/utils/generateContratoPDF';
import { linkWhatsApp, mensagemContrato, type MensagemContrato } from '@/utils/whatsapp';
import type { Agendamento, QuestionarioResposta } from '@/integrations/firebase/types';

interface Props {
  agendamento: Agendamento;
  resposta: QuestionarioResposta;
  onAlterado: () => Promise<void>;
}

const btn = 'flex items-center justify-center gap-1.5 text-xs font-medium py-2 px-3 rounded-xl disabled:opacity-50';
const inputCls = 'w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';

type CampoTexto = 'nome' | 'telefone' | 'telefone_extra' | 'cpf' | 'ponto_embarque' | 'num_voo' | 'num_voo_ida' | 'num_voo_volta' | 'horario_voo' | 'horario_voo_ida' | 'horario_voo_volta' | 'embarque_tour' | 'roteiro' | 'observacoes';

export function ContratoPainel({ agendamento: a, resposta: r, onAlterado }: Props) {
  const { toast } = useToast();
  const [ocupado, setOcupado] = useState(false);
  const [corrigindo, setCorrigindo] = useState(false);

  const temContrato = contratoAplicavel(a);
  const ativo = a.status === 'agendado' || a.status === 'confirmado';
  const assinado = lerContrato(a.contrato_assinado?.doc);
  const atual = montarContrato(a, r);
  const mudouDepois = !!assinado && !mesmoContrato(assinado, atual);
  const aguardandoCliente = !!a.questionario_edicao_habilitada;
  const saida = saidaIncompativel(a, r);
  const aceito = aceiteVigente(a, r);
  const podeAssinar = !assinado && !aguardandoCliente && aceito && !saida;
  const alertas = assinado ? [] : alertasContrato(a, r);

  function abrirWhatsApp(tipo: MensagemContrato) {
    window.open(linkWhatsApp(r.telefone || a.clienteTelefone, mensagemContrato(tipo, a.id!, r.nome || a.clienteNome)), '_blank');
    if (tipo === 'assinado' && !a.contrato_enviado_em) {
      atualizarAgendamento(a.id!, { contrato_enviado_em: new Date().toISOString() }).then(onAlterado).catch(() => {});
    }
  }

  async function executar(acao: () => Promise<void>) {
    setOcupado(true);
    try {
      await acao();
    } catch (e) {
      const mudou = e instanceof Error && e.message === 'contrato-mudou';
      toast({
        title: mudou ? 'O contrato mudou' : 'Não foi possível concluir',
        description: mudou ? 'Os dados foram atualizados. Confira de novo antes de assinar.' : 'Tente novamente.',
        variant: 'destructive',
      });
      if (mudou) await onAlterado();
    } finally {
      setOcupado(false);
    }
  }

  function assinar() {
    if (alertas.length && !window.confirm(`Há pontos a conferir:\n\n${alertas.join('\n')}\n\nAssinar mesmo assim?`)) return;
    executar(async () => {
      await assinarContrato(a, r);
      await onAlterado();
      toast({ title: 'Contrato assinado', description: 'Agora envie o link ao cliente.' });
    });
  }

  function liberar(apenasAceite: boolean) {
    if (assinado && !window.confirm('O contrato assinado deixa de valer e o cliente precisará aceitar de novo. Continuar?')) return;
    executar(async () => {
      await liberarQuestionario(a.id!, apenasAceite);
      abrirWhatsApp(apenasAceite ? 'aceite' : 'correcao');
      await onAlterado();
    });
  }

  if (corrigindo) {
    return (
      <FormCorrecao agendamento={a} resposta={r} onCancelar={() => setCorrigindo(false)}
        onSalvar={async dados => {
          const { precisaAceite } = await corrigirResposta(a, r, dados);
          setCorrigindo(false);
          await onAlterado();
          toast({
            title: 'Dados corrigidos',
            description: precisaAceite ? 'O contrato mudou. Envie o link para o cliente aceitar de novo.' : undefined,
          });
        }} />
    );
  }

  const situacao = !temContrato ? null
    : assinado ? (mudouDepois ? 'O agendamento mudou depois da assinatura. O PDF continua com o texto assinado; para atualizar, peça um novo aceite.' : 'Assinado pelos dois. Envie o link para o cliente baixar.')
    : aguardandoCliente ? (a.contrato_reaceite ? 'Aguardando o cliente aceitar o contrato atualizado.' : 'Aguardando o cliente corrigir os dados e aceitar o contrato.')
    : saida && aceito ? 'O cliente aceitou. Ajuste o horário de saída para poder assinar.'
    : podeAssinar ? 'O cliente aceitou. Confira os dados acima e assine.'
    : a.contrato_aceito ? 'O contrato mudou depois do aceite do cliente. Peça um novo aceite antes de assinar.'
    : 'O cliente ainda não aceitou este contrato.';

  return (
    <div className="mb-3 border border-slate-200 rounded-xl p-3 flex flex-col gap-2.5">
      {temContrato && (
        <p className="text-xs font-semibold text-slate-700 flex items-center gap-1"><FileText size={13} /> Contrato</p>
      )}
      {situacao && <p className={`text-xs ${mudouDepois ? 'text-amber-700' : 'text-slate-500'}`}>{situacao}</p>}

      {alertas.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 flex flex-col gap-1 text-xs text-red-700">
          <p className="font-semibold flex items-center gap-1"><AlertTriangle size={13} /> Confira</p>
          {alertas.map(t => <p key={t}>{t}</p>)}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {saida && ativo && !assinado && (
          <button disabled={ocupado} className={`${btn} bg-amber-600 text-white`}
            onClick={() => executar(async () => {
              await atualizarAgendamento(a.id!, { [saida.campo]: saida.sugerida });
              await onAlterado();
              toast({ title: `Saída alterada para ${saida.sugerida}` });
            })}>
            <Check size={14} /> Usar saída às {saida.sugerida}
          </button>
        )}
        {podeAssinar && ativo && (
          <button onClick={assinar} disabled={ocupado} className={`${btn} bg-emerald-700 text-white`}>
            <PenLine size={14} /> Assinar contrato
          </button>
        )}
        {assinado && (
          <button onClick={() => abrirWhatsApp('assinado')} className={`${btn} bg-emerald-700 text-white`}>
            <Send size={14} /> Enviar ao cliente
          </button>
        )}
        {aguardandoCliente && ativo && (
          <button onClick={() => abrirWhatsApp(temContrato && a.contrato_reaceite ? 'aceite' : 'correcao')} className={`${btn} bg-emerald-700 text-white`}>
            <MessageCircle size={14} /> Reenviar link
          </button>
        )}
        {temContrato && ativo && !aguardandoCliente && (assinado ? mudouDepois : !aceito) && (
          <button onClick={() => liberar(true)} disabled={ocupado} className={`${btn} bg-blue-700 text-white`}>
            <MessageCircle size={14} /> {a.contrato_aceito ? 'Pedir novo aceite' : 'Pedir aceite'}
          </button>
        )}
        {temContrato && (
          <button onClick={() => generateContratoPDF(assinado ?? (aceito ? atual : semAceite(atual)))} className={`${btn} bg-slate-100 text-slate-700`}>
            <FileText size={14} /> {assinado ? 'Baixar contrato' : 'Ver prévia'}
          </button>
        )}
        {ativo && (!aguardandoCliente || a.contrato_reaceite) && (
          <button onClick={() => liberar(false)} disabled={ocupado} className={`${btn} bg-slate-100 text-slate-700`}>
            <MessageCircle size={14} /> Pedir correção
          </button>
        )}
        {ativo && !assinado && (
          <button onClick={() => setCorrigindo(true)} disabled={ocupado} className={`${btn} bg-slate-100 text-slate-700`}>
            <Pencil size={14} /> Corrigir eu mesmo
          </button>
        )}
      </div>
    </div>
  );
}

function FormCorrecao({ agendamento: a, resposta: r, onSalvar, onCancelar }: {
  agendamento: Agendamento;
  resposta: QuestionarioResposta;
  onSalvar: (dados: Partial<QuestionarioResposta>) => Promise<void>;
  onCancelar: () => void;
}) {
  const transfer = isTransfer(a.tipo);
  const passeio = layoutTipo(a.tipo) === 'passeio';
  const diasServico = diasDoServico(a);
  const todos: [CampoTexto, string][] = [
    ['nome', 'Nome completo'],
    ['telefone', 'Telefone'],
    ['telefone_extra', 'Outro telefone (opcional)'],
    ['cpf', 'CPF'],
    ...(transfer && a.ida_e_volta
      ? [['num_voo_ida', 'Voo de chegada'], ['horario_voo_ida', 'Horário do voo de chegada'], ['num_voo_volta', 'Voo de volta'], ['horario_voo_volta', 'Horário do voo de volta']] as [CampoTexto, string][]
      : transfer ? [['num_voo', 'Voo'], ['horario_voo', 'Horário do voo']] as [CampoTexto, string][]
      : passeio ? [] : [['ponto_embarque', 'Embarque'], ['roteiro', 'Roteiro']] as [CampoTexto, string][]),
    ['observacoes', 'Observações'],
  ];
  const campos = todos.filter(([c]) => !(c.includes('voo') && (c.endsWith('_volta') ? a.volta_aeroporto : a.ida_aeroporto) === false));
  const [textos, setTextos] = useState<Partial<Record<CampoTexto, string>>>(
    () => Object.fromEntries(campos.map(([c]) => [c, r[c] ?? ''])));
  const [hoteis, setHoteis] = useState(() => hoteisIniciais(a, r));
  const [dias, setDias] = useState(() => diasServico.map((_, i) => {
    const d = respostaDoDia(a, r, i);
    return { embarque: d.embarque ?? '', roteiro: d.roteiro ?? '' };
  }));
  const [idades, setIdades] = useState((r.idades_criancas ?? []).join(', '));
  const [adultos, setAdultos] = useState(String(r.adultos));
  const [criancas, setCriancas] = useState(String(r.criancas ?? 0));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    const nAdultos = parseInt(adultos, 10);
    if (!nomeCompleto(textos.nome ?? '')) { setErro('Informe nome e sobrenome.'); return; }
    if (!validarCPF(textos.cpf ?? '')) { setErro('Informe um CPF válido.'); return; }
    if (!(nAdultos >= 1)) { setErro('Informe a quantidade de adultos.'); return; }
    const nCriancas = parseInt(criancas, 10) || 0;
    const listaIdades = nCriancas ? idades.split(/[^\d]+/).filter(Boolean).map(Number) : [];
    if (listaIdades.length && listaIdades.length !== nCriancas) { setErro('Informe uma idade para cada criança, separadas por vírgula.'); return; }
    setErro('');
    setSalvando(true);
    try {
      await onSalvar({ ...textos, nome: textos.nome!.trim(), adultos: nAdultos, criancas: nCriancas,
        ...(listaIdades.length || r.idades_criancas ? { idades_criancas: listaIdades } : {}),
        ...(hoteis.length ? { hoteis: hoteis.map(h => ({ ...h, hotel: h.hotel.trim() })), hotel: '', ponto_embarque: '' } : {}),
        ...(dias.length ? {
          dias_tour: dias.map(d => ({ embarque: d.embarque.trim(), roteiro: d.roteiro.trim() })),
          roteiro: dias[0].roteiro.trim(),
          ...(passeio ? { ponto_embarque: dias[0].embarque.trim() } : { embarque_tour: dias[0].embarque.trim() }),
        } : {}),
        ...(textos.num_voo ? { voo_pendente: false } : {}),
        ...(textos.num_voo_ida ? { voo_ida_pendente: false } : {}),
        ...(textos.num_voo_volta ? { voo_volta_pendente: false } : {}),
      });
    } catch {
      setErro('Não foi possível salvar. Tente novamente.');
      setSalvando(false);
    }
  }

  return (
    <div className="mb-3 border border-slate-200 rounded-xl p-3 flex flex-col gap-2.5">
      <p className="text-xs font-semibold text-slate-700">Corrigir dados do cliente</p>
      {contratoAplicavel(a) && (
        <p className="text-xs text-slate-500">Se a correção mudar o contrato, o cliente precisa aceitar de novo antes da sua assinatura.</p>
      )}
      {campos.map(([campo, rotulo]) => (
        <label key={campo} className="flex flex-col gap-1 text-xs text-slate-500">
          {rotulo}
          <input type={campo.startsWith('horario') ? 'time' : 'text'} value={textos[campo] ?? ''} className={inputCls}
            onChange={e => setTextos({ ...textos, [campo]: campo === 'cpf' ? formatarCPF(e.target.value) : e.target.value })} />
        </label>
      ))}
      {hoteis.map((h, i) => (
        <label key={h.cidade} className="flex flex-col gap-1 text-xs text-slate-500">
          {rotuloHotel(h.cidade)}
          <input value={h.hotel} className={inputCls}
            onChange={e => setHoteis(hoteis.map((x, j) => (j === i ? { ...x, hotel: e.target.value } : x)))} />
        </label>
      ))}
      {dias.map((d, i) => {
        const titulo = `${passeio ? 'Passeio' : 'City Tour'}${dias.length > 1 ? ` ${diasServico[i].data.split('-').reverse().slice(0, 2).join('/')}` : ''}`;
        const mudar = (campos: Partial<typeof d>) => setDias(dias.map((x, j) => (j === i ? { ...x, ...campos } : x)));
        return (
          <div key={i} className="flex flex-col gap-2 bg-emerald-50 rounded-lg p-2">
            <label className="flex flex-col gap-1 text-xs text-slate-500">
              {titulo}: embarque
              <input value={d.embarque} onChange={e => mudar({ embarque: e.target.value })} className={inputCls} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-500">
              {titulo}: roteiro
              <input value={d.roteiro} onChange={e => mudar({ roteiro: e.target.value })} className={inputCls} />
            </label>
          </div>
        );
      })}
      <div className="flex gap-2">
        <label className="flex-1 flex flex-col gap-1 text-xs text-slate-500">
          Adultos
          <input type="number" min={1} value={adultos} onChange={e => setAdultos(e.target.value)} className={inputCls} />
        </label>
        <label className="flex-1 flex flex-col gap-1 text-xs text-slate-500">
          Crianças
          <input type="number" min={0} value={criancas} onChange={e => setCriancas(e.target.value)} className={inputCls} />
        </label>
      </div>
      {Number(criancas) > 0 && (
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          Idades das crianças (separadas por vírgula; 0 = menos de 1 ano)
          <input value={idades} onChange={e => setIdades(e.target.value)} className={inputCls} />
        </label>
      )}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
      <div className="flex gap-2">
        <button onClick={salvar} disabled={salvando} className={`${btn} flex-1 bg-blue-700 text-white`}>
          <Check size={14} /> {salvando ? 'Salvando...' : 'Salvar'}
        </button>
        <button onClick={onCancelar} disabled={salvando} className={`${btn} flex-1 bg-slate-100 text-slate-700`}>
          <X size={14} /> Cancelar
        </button>
      </div>
    </div>
  );
}

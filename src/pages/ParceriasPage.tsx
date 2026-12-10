import { useState, useEffect, useCallback } from 'react';
import { Plus, Search, Pencil, Trash2, Check, X, MessageCircle, Handshake } from 'lucide-react';
import { FinanceiroLayout } from './financeiro/FinanceiroLayout';
import { useToast } from '@/hooks/use-toast';
import {
  listarParcerias, criarParceria, atualizarParceria, excluirParceria, type DadosParceria,
} from '@/integrations/firebase/parcerias';
import { linkWhatsApp } from '@/utils/whatsapp';
import type { Parceria } from '@/integrations/firebase/types';

const inputCls = 'w-full border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500';
const VAZIO: DadosParceria = { nome: '', telefone: '', informacoes: '' };

function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function CamposParceria({ dados, onChange }: { dados: DadosParceria; onChange: (d: DadosParceria) => void }) {
  return (
    <>
      <input type="text" placeholder="Nome da parceria — Ex: Snowland" value={dados.nome}
        onChange={e => onChange({ ...dados, nome: e.target.value })} className={inputCls} />
      <input type="tel" placeholder="Telefone / WhatsApp (opcional)" value={dados.telefone}
        onChange={e => onChange({ ...dados, telefone: e.target.value })} className={inputCls} />
      <textarea rows={5} value={dados.informacoes}
        placeholder="Informações — Ex: nº de cadastro, % de comissão, se precisa emitir nota fiscal, como indicar o cliente..."
        onChange={e => onChange({ ...dados, informacoes: e.target.value })} className={`${inputCls} resize-y`} />
    </>
  );
}

export default function ParceriasPage() {
  const { toast } = useToast();
  const [parcerias, setParcerias] = useState<Parceria[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState('');
  const [criando, setCriando] = useState(false);
  const [nova, setNova] = useState<DadosParceria>(VAZIO);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setParcerias(await listarParcerias());
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function adicionar() {
    if (nova.nome.trim().length < 2) {
      toast({ title: 'Informe o nome da parceria', variant: 'destructive' });
      return;
    }
    setSalvando(true);
    try {
      await criarParceria(nova);
      setNova(VAZIO);
      setCriando(false);
      await carregar();
    } catch {
      toast({ title: 'Erro ao salvar', description: 'Tente novamente.', variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  }

  const termo = normalizar(busca);
  const visiveis = termo ? parcerias.filter(p => normalizar(p.nome).includes(termo)) : parcerias;

  return (
    <FinanceiroLayout titulo="Parcerias">
      <div className="flex flex-col gap-4">

        {criando ? (
          <div className="bg-white rounded-2xl p-4 shadow-sm flex flex-col gap-3">
            <p className="text-sm font-semibold text-slate-700">Nova parceria</p>
            <CamposParceria dados={nova} onChange={setNova} />
            <div className="flex gap-2">
              <button onClick={adicionar} disabled={salvando}
                className="flex-1 bg-blue-700 hover:bg-blue-800 text-white font-semibold py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-60">
                <Check size={18} /> {salvando ? 'Salvando...' : 'Salvar'}
              </button>
              <button onClick={() => { setCriando(false); setNova(VAZIO); }} disabled={salvando}
                className="flex-1 bg-slate-100 text-slate-600 font-medium py-2.5 rounded-xl flex items-center justify-center gap-2">
                <X size={18} /> Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button onClick={() => setCriando(true)}
            className="w-full bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white font-semibold py-3 rounded-2xl flex items-center justify-center gap-2 transition-colors">
            <Plus size={20} /> Nova parceria
          </button>
        )}

        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" placeholder="Pesquisar parceria pelo nome" value={busca}
            onChange={e => setBusca(e.target.value)} className={`${inputCls} pl-9 bg-white`} />
        </div>

        {carregando && <p className="text-center text-sm text-slate-400 py-6">Carregando...</p>}

        {!carregando && parcerias.length === 0 && (
          <div className="bg-white rounded-2xl p-8 shadow-sm text-center">
            <Handshake size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500 font-medium">Nenhuma parceria cadastrada</p>
            <p className="text-slate-400 text-sm mt-1">Toque em "Nova parceria" para adicionar</p>
          </div>
        )}

        {!carregando && parcerias.length > 0 && visiveis.length === 0 && (
          <p className="text-center text-sm text-slate-400 py-6">Nenhuma parceria encontrada para "{busca}".</p>
        )}

        {visiveis.map(p => <CardParceria key={p.id} parceria={p} onAlterado={carregar} />)}
      </div>
    </FinanceiroLayout>
  );
}

function CardParceria({ parceria: p, onAlterado }: { parceria: Parceria; onAlterado: () => Promise<void> }) {
  const { toast } = useToast();
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const original: DadosParceria = { nome: p.nome, telefone: p.telefone ?? '', informacoes: p.informacoes ?? '' };
  const [dados, setDados] = useState<DadosParceria>(original);

  async function salvar() {
    if (dados.nome.trim().length < 2) {
      toast({ title: 'Informe o nome da parceria', variant: 'destructive' });
      return;
    }
    await atualizarParceria(p.id!, dados);
    setEditando(false);
    await onAlterado();
  }

  async function excluir() {
    await excluirParceria(p.id!);
    await onAlterado();
  }

  if (editando) {
    return (
      <div className="bg-white rounded-2xl p-4 shadow-sm flex flex-col gap-3">
        <CamposParceria dados={dados} onChange={setDados} />
        <div className="flex gap-2">
          <button onClick={salvar} className="flex-1 bg-blue-700 text-white text-sm py-2 rounded-xl flex items-center justify-center gap-1">
            <Check size={15} /> Salvar
          </button>
          <button onClick={() => { setEditando(false); setDados(original); }}
            className="flex-1 bg-slate-100 text-slate-600 text-sm py-2 rounded-xl flex items-center justify-center gap-1">
            <X size={15} /> Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
      <button className="w-full text-left px-4 py-3" onClick={() => setAberto(!aberto)}>
        <p className="font-medium text-slate-800">{p.nome}</p>
        {p.telefone && <p className="text-xs text-slate-400">{p.telefone}</p>}
        {!aberto && p.informacoes && <p className="text-xs text-slate-500 mt-1 line-clamp-2 whitespace-pre-line">{p.informacoes}</p>}
      </button>

      {aberto && (
        <div className="px-4 pb-3 border-t border-slate-100 flex flex-col gap-3">
          <p className="text-sm text-slate-600 whitespace-pre-wrap break-words pt-3">
            {p.informacoes || <span className="text-slate-400 italic">Sem informações cadastradas.</span>}
          </p>

          {confirmandoExclusao ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-slate-600">Excluir a parceria {p.nome}?</p>
              <div className="flex gap-2">
                <button onClick={excluir} className="flex-1 bg-red-600 text-white text-xs py-2 rounded-xl font-medium">
                  Confirmar exclusão
                </button>
                <button onClick={() => setConfirmandoExclusao(false)}
                  className="flex-1 bg-slate-100 text-slate-700 text-xs py-2 rounded-xl font-medium">
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {p.telefone && (
                <button onClick={() => window.open(linkWhatsApp(p.telefone, ''), '_blank')}
                  className="flex items-center gap-1 text-xs text-green-600 hover:text-green-800 py-1">
                  <MessageCircle size={14} /> WhatsApp
                </button>
              )}
              <button onClick={() => { setDados(original); setEditando(true); }}
                className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 py-1">
                <Pencil size={14} /> Editar
              </button>
              <button onClick={() => setConfirmandoExclusao(true)}
                className="flex items-center gap-1 text-xs text-red-400 hover:text-red-600 py-1">
                <Trash2 size={14} /> Excluir
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

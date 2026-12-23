import { db, auth } from './client';
import {
  collection, doc, addDoc, updateDoc, deleteDoc, getDoc, getDocs, setDoc, query, where, deleteField, writeBatch, arrayRemove,
} from 'firebase/firestore';
import { format } from 'date-fns';
import { getRespostaPorAgendamento } from './questionario';
import { LABEL_TIPO_AGENDAMENTO } from '@/utils/financeiro/formatters';
import { EU, diaDoTrecho, diaTour, diasTour, extraComoTransfer, trechoExtra, formatarPassageiros, formatarRota, formatarVoo, isTransfer, layoutTipo, motoristasDoTrecho, type TrechoAgendamento } from '@/utils/financeiro/agendamento';
import { formatarIdades, locaisDoTrecho, respostaDoDia, vooInformado } from '@/utils/questionario';
import type { Agendamento, AgendaMotorista, Motorista, QuestionarioResposta, ServicoMotorista } from './types';

function uid(): string {
  const user = auth.currentUser;
  if (!user) throw new Error('Usuário não autenticado');
  return user.uid;
}

function novoToken() {
  return crypto.randomUUID().replace(/-/g, '');
}

export function linkAgendaMotorista(token: string) {
  return `${window.location.origin}/m/${token}`;
}

export async function listarMotoristas(): Promise<Motorista[]> {
  const snap = await getDocs(query(collection(db, 'motoristas'), where('user_id', '==', uid())));
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }) as Motorista)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function criarMotorista(nome: string, telefone: string) {
  await addDoc(collection(db, 'motoristas'), {
    user_id: uid(),
    nome: nome.trim(),
    ...(telefone.trim() ? { telefone: telefone.trim() } : {}),
    token: novoToken(),
    created_at: new Date().toISOString(),
  });
}

export async function atualizarMotorista(id: string, nome: string, telefone: string) {
  await updateDoc(doc(db, 'motoristas', id), {
    nome: nome.trim(),
    telefone: telefone.trim() || deleteField(),
  });
}

async function apagarAgendaPublica(token: string) {
  try {
    await deleteDoc(doc(db, 'agenda_motorista', token));
  } catch {
    // a agenda pública ainda não tinha sido gerada
  }
}

export async function gerarNovoLink(motorista: Motorista) {
  await apagarAgendaPublica(motorista.token);
  await updateDoc(doc(db, 'motoristas', motorista.id!), { token: novoToken() });
}

export async function excluirMotorista(motorista: Motorista) {
  const userId = uid();
  const batch = writeBatch(db);
  for (const campo of ['motorista_id', 'motorista_volta_id']) {
    const snap = await getDocs(query(
      collection(db, 'agendamentos'),
      where('user_id', '==', userId),
      where(campo, '==', motorista.id),
    ));
    snap.docs.forEach(d => batch.update(d.ref, { [campo]: deleteField() }));
  }
  for (const campo of ['motoristas_ida', 'motoristas_volta', 'motoristas_tour']) {
    const snap = await getDocs(query(
      collection(db, 'agendamentos'),
      where('user_id', '==', userId),
      where(campo, 'array-contains', motorista.id),
    ));
    snap.docs.forEach(d => batch.update(d.ref, { [campo]: arrayRemove(motorista.id) }));
  }
  batch.delete(doc(db, 'motoristas', motorista.id!));
  await batch.commit();
  await apagarAgendaPublica(motorista.token);
}

export async function getAgendaMotorista(token: string): Promise<AgendaMotorista | null> {
  const snap = await getDoc(doc(db, 'agenda_motorista', token));
  return snap.exists() ? (snap.data() as AgendaMotorista) : null;
}

interface Trecho {
  agendamento: Agendamento;
  leg?: TrechoAgendamento;
  motoristaIds: string[];
  data: string;
  hora: string;
}

function semVazios<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== '')) as T;
}

function juntarNomes(nomes: string[]) {
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0];
}

function passageirosComIdades(r: QuestionarioResposta) {
  const idades = formatarIdades(r.idades_criancas);
  return `${formatarPassageiros(r.adultos, r.criancas)}${idades ? ` (${idades})` : ''}`;
}

function servicoParaMotorista(t: Trecho, r: QuestionarioResposta | null | undefined, equipe?: string): ServicoMotorista {
  const a = t.agendamento;
  const extra = trechoExtra(a, t.leg);
  if (extra) {
    return servicoParaMotorista(
      { ...t, agendamento: extraComoTransfer(a, extra), leg: undefined },
      r && { ...r, ponto_embarque: undefined, num_voo: undefined, horario_voo: undefined },
      equipe,
    );
  }
  const tour = diaTour(a, t.leg);
  if (tour) {
    const dia = respostaDoDia(a, r, diaDoTrecho(a, t.leg));
    return semVazios({
      data: tour.data,
      hora: tour.hora,
      hora_fim: tour.hora_fim,
      tipo: layoutTipo(a.tipo) === 'passeio' ? LABEL_TIPO_AGENDAMENTO[a.tipo] ?? a.tipo : 'City Tour',
      equipe,
      rota: tour.roteiro,
      embarque: dia.embarque || tour.embarque,
      hotel: r?.hotel,
      cliente_nome: r?.nome || a.clienteNome,
      cliente_telefone: r?.telefone || a.clienteTelefone,
      cliente_telefone_extra: r?.telefone_extra,
      passageiros: r ? passageirosComIdades(r) : formatarPassageiros(a.adultos, a.criancas),
      equipamentos: r ? [
        (r.cadeirinha ?? 0) > 0 ? `${r.cadeirinha} cadeirinha(s)` : '',
        (r.elevacao ?? 0) > 0 ? `${r.elevacao} assento(s) de elevação` : '',
        r.item_volumoso ? `Item volumoso: ${r.item_volumoso_desc || 'sim'}` : '',
        r.mobilidade_reduzida ? `Mobilidade reduzida: ${r.mobilidade_reduzida_desc || 'sim'}` : '',
      ].filter(Boolean).join(' · ') : '',
      observacao: a.observacao,
      observacao_cliente: [dia.roteiro ? `Roteiro: ${dia.roteiro}` : '', r?.observacoes ?? ''].filter(Boolean).join(' · '),
    });
  }
  const volta = t.leg === 'volta';
  const voo = formatarVoo(vooInformado(a, r, volta));
  const locais = isTransfer(a.tipo) ? locaisDoTrecho(a, r, volta) : { embarque: r?.ponto_embarque || a.origem, hotel: r?.hotel };

  const bagagens = r ? [
    (r.bagagens_23kg ?? 0) > 0 ? `${r.bagagens_23kg}×23kg` : '',
    (r.bagagens_10kg ?? 0) > 0 ? `${r.bagagens_10kg}×10kg` : '',
    (r.bolsas ?? 0) > 0 ? `${r.bolsas} bolsa(s)` : '',
  ].filter(Boolean).join(' | ') : '';

  const equipamentos = r ? [
    (r.cadeirinha ?? 0) > 0 ? `${r.cadeirinha} cadeirinha(s)` : '',
    (r.elevacao ?? 0) > 0 ? `${r.elevacao} assento(s) de elevação` : '',
    r.item_volumoso ? `Item volumoso: ${r.item_volumoso_desc || 'sim'}` : '',
    r.mobilidade_reduzida ? `Mobilidade reduzida: ${r.mobilidade_reduzida_desc || 'sim'}` : '',
  ].filter(Boolean).join(' · ') : '';

  const roteiroPrincipal = layoutTipo(a.tipo) === 'passeio' ? respostaDoDia(a, r, 0).roteiro : !diasTour(a).length ? r?.roteiro : undefined;
  const trecho = t.leg === 'ida' && a.ida_e_volta ? 'IN' : volta ? 'OUT'
    : a.direcao === 'in' ? 'IN' : a.direcao === 'out' ? 'OUT' : undefined;

  return semVazios({
    data: t.data,
    hora: t.hora,
    hora_fim: volta ? undefined : a.hora_fim,
    tipo: LABEL_TIPO_AGENDAMENTO[a.tipo] ?? a.tipo,
    trecho,
    equipe,
    rota: formatarRota(volta ? a.destino_volta : a.destino),
    embarque: locais.embarque,
    hotel: locais.hotel,
    cliente_nome: r?.nome || a.clienteNome,
    cliente_telefone: r?.telefone || a.clienteTelefone,
    cliente_telefone_extra: r?.telefone_extra,
    passageiros: r ? passageirosComIdades(r) : formatarPassageiros(a.adultos, a.criancas),
    voo,
    bagagens,
    equipamentos,
    observacao: a.observacao,
    observacao_cliente: [roteiroPrincipal ? `Roteiro: ${roteiroPrincipal}` : '', r?.observacoes ?? ''].filter(Boolean).join(' · '),
  });
}

export async function sincronizarAgendasMotoristas(agendamentos: Agendamento[]) {
  const motoristas = await listarMotoristas();
  if (!motoristas.length) return;

  const hoje = format(new Date(), 'yyyy-MM-dd');
  const trechos: Trecho[] = [];
  for (const a of agendamentos) {
    if (a.status !== 'agendado' && a.status !== 'confirmado') continue;
    if (a.ida_e_volta || (layoutTipo(a.tipo) === 'passeio' && diasTour(a).length)) {
      trechos.push({ agendamento: a, leg: 'ida', motoristaIds: motoristasDoTrecho(a), data: a.data, hora: a.hora });
      if (a.ida_e_volta && a.data_volta) {
        trechos.push({ agendamento: a, leg: 'volta', motoristaIds: motoristasDoTrecho(a, 'volta'), data: a.data_volta, hora: a.hora_volta ?? '' });
      }
    } else {
      trechos.push({ agendamento: a, motoristaIds: motoristasDoTrecho(a), data: a.data, hora: a.hora });
    }
    a.trechos_extras?.forEach((t, i) => {
      const leg: TrechoAgendamento = `extra-${i}`;
      trechos.push({ agendamento: a, leg, motoristaIds: motoristasDoTrecho(a, leg), data: t.data, hora: t.hora });
    });
    diasTour(a).forEach((t, i) => {
      const leg: TrechoAgendamento = `tour-${i}`;
      if (t.data) trechos.push({ agendamento: a, leg, motoristaIds: motoristasDoTrecho(a, leg), data: t.data, hora: t.hora });
    });
  }

  const nomes = new Map(motoristas.map(m => [m.id!, m.nome]));
  const relevantes = trechos.filter(t => t.data >= hoje && t.motoristaIds.some(id => nomes.has(id)));

  const respostas = new Map<string, QuestionarioResposta | null>();
  const respondidos = [...new Set(relevantes.filter(t => t.agendamento.questionario_respondido).map(t => t.agendamento.id!))];
  await Promise.all(respondidos.map(async id => respostas.set(id, await getRespostaPorAgendamento(id))));

  const userId = uid();
  const agora = new Date().toISOString();
  const perfil = await getDoc(doc(db, 'users', userId));
  const nomeDono = (perfil.data()?.full_name as string | undefined)?.split(' ')[0] || 'Igor';

  function equipePara(t: Trecho, motoristaId: string) {
    const validos = t.motoristaIds.filter(id => id === EU || nomes.has(id));
    if (validos.length < 2) return undefined;
    const outros = validos.filter(id => id !== motoristaId).map(id => id === EU ? nomeDono : nomes.get(id)!);
    return `${validos.length} carros: ${juntarNomes(['você', ...outros])}`;
  }
  await Promise.all(motoristas.map(m => {
    const servicos = relevantes
      .filter(t => t.motoristaIds.includes(m.id!))
      .sort((x, y) => (x.data + x.hora).localeCompare(y.data + y.hora))
      .map(t => servicoParaMotorista(t, respostas.get(t.agendamento.id!), equipePara(t, m.id!)));
    const agenda: AgendaMotorista = { user_id: userId, motorista_nome: m.nome, atualizado_em: agora, servicos };
    return setDoc(doc(db, 'agenda_motorista', m.token), agenda);
  }));
}

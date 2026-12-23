import { db, auth } from './client';
import {
  collection, deleteField, doc, getDoc, getDocs, query, where, setDoc, updateDoc,
} from 'firebase/firestore';
import type { Agendamento, QuestionarioResposta } from './types';
import { saidaIncompativel } from '@/utils/questionario';
import { aceiteVigente, assinarDoc, contratoAplicavel, lerContrato, mesmoContrato, montarContrato } from '@/utils/contrato';

export async function getAgendamentoParaQuestionario(id: string) {
  const snap = await getDoc(doc(db, 'agendamentos', id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

export async function getRespostaPorAgendamento(agendamentoId: string): Promise<QuestionarioResposta | null> {
  const snap = await getDoc(doc(db, 'questionario_respostas', agendamentoId));
  if (snap.exists()) return { id: snap.id, ...snap.data() } as QuestionarioResposta;

  // Respostas antigas foram gravadas com ID aleatório; só o dono logado consegue consultá-las.
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const antigas = await getDocs(query(
    collection(db, 'questionario_respostas'),
    where('agendamento_id', '==', agendamentoId),
    where('owner_id', '==', uid),
  ));
  if (antigas.empty) return null;
  const d = antigas.docs[0];
  return { id: d.id, ...d.data() } as QuestionarioResposta;
}

export async function salvarResposta(
  agendamentoId: string,
  dados: Omit<QuestionarioResposta, 'id' | 'created_at' | 'updated_at'>,
  contratoAceito = false,
): Promise<void> {
  const ref = doc(db, 'questionario_respostas', agendamentoId);
  const existente = await getDoc(ref);
  const now = new Date().toISOString();

  await setDoc(ref, {
    ...dados,
    ...(existente.exists() ? {} : { created_at: now }),
    updated_at: now,
  }, { merge: true });

  await updateDoc(doc(db, 'agendamentos', agendamentoId), {
    questionario_respondido: true,
    questionario_edicao_habilitada: false,
    ...(contratoAceito ? { contrato_aceito: true } : {}),
  });
}

export async function liberarQuestionario(agendamentoId: string, apenasAceite: boolean) {
  await updateDoc(doc(db, 'agendamentos', agendamentoId), {
    questionario_edicao_habilitada: true,
    contrato_aceito: false,
    contrato_reaceite: apenasAceite,
    contrato_assinado: deleteField(),
    contrato_enviado_em: deleteField(),
  });
}

export async function corrigirResposta(
  a: Agendamento,
  atual: QuestionarioResposta,
  correcao: Partial<QuestionarioResposta>,
): Promise<{ precisaAceite: boolean }> {
  const { id: _id, ...anterior } = atual;
  const nova: QuestionarioResposta = { ...anterior, ...correcao };
  const precisaAceite = contratoAplicavel(a) && !aceiteVigente(a, nova);
  if (precisaAceite) await liberarQuestionario(a.id!, true);
  await setDoc(doc(db, 'questionario_respostas', a.id!), { ...nova, updated_at: new Date().toISOString() }, { merge: true });
  return { precisaAceite };
}

export async function assinarContrato(a: Agendamento, r: QuestionarioResposta) {
  const [agendamento, resposta] = await Promise.all([
    getAgendamentoParaQuestionario(a.id!) as Promise<Agendamento | null>,
    getRespostaPorAgendamento(a.id!),
  ]);
  if (!agendamento || !resposta
    || !mesmoContrato(montarContrato(agendamento, resposta), montarContrato(a, r))
    || saidaIncompativel(agendamento, resposta)
    || !aceiteVigente(agendamento, resposta)) {
    throw new Error('contrato-mudou');
  }
  const em = new Date().toISOString();
  await updateDoc(doc(db, 'agendamentos', a.id!), {
    contrato_assinado: { em, doc: JSON.stringify(assinarDoc(agendamento, resposta, em)) },
    clienteNome: resposta.nome,
    clienteTelefone: resposta.telefone,
    cliente_sincronizado: true,
  });
}

export async function atualizarClientesAssinados(agendamentos: Agendamento[]): Promise<boolean> {
  const pendentes = agendamentos.filter(a => a.contrato_assinado && !a.cliente_sincronizado);
  await Promise.all(pendentes.map(a => {
    const cliente = lerContrato(a.contrato_assinado!.doc)?.cliente;
    return updateDoc(doc(db, 'agendamentos', a.id!), {
      ...(cliente?.nome ? { clienteNome: cliente.nome } : {}),
      ...(cliente?.telefone ? { clienteTelefone: cliente.telefone } : {}),
      cliente_sincronizado: true,
    });
  }));
  return pendentes.length > 0;
}

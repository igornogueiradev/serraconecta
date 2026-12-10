import { db, auth } from './client';
import { collection, doc, addDoc, updateDoc, deleteDoc, getDocs, query, where, deleteField } from 'firebase/firestore';
import type { Parceria } from './types';

function uid(): string {
  const user = auth.currentUser;
  if (!user) throw new Error('Usuário não autenticado');
  return user.uid;
}

export interface DadosParceria {
  nome: string;
  telefone: string;
  informacoes: string;
}

export async function listarParcerias(): Promise<Parceria[]> {
  const snap = await getDocs(query(collection(db, 'parcerias'), where('user_id', '==', uid())));
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }) as Parceria)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
}

export async function criarParceria(dados: DadosParceria) {
  await addDoc(collection(db, 'parcerias'), {
    user_id: uid(),
    nome: dados.nome.trim(),
    ...(dados.telefone.trim() ? { telefone: dados.telefone.trim() } : {}),
    ...(dados.informacoes.trim() ? { informacoes: dados.informacoes.trim() } : {}),
    created_at: new Date().toISOString(),
  });
}

export async function atualizarParceria(id: string, dados: DadosParceria) {
  await updateDoc(doc(db, 'parcerias', id), {
    nome: dados.nome.trim(),
    telefone: dados.telefone.trim() || deleteField(),
    informacoes: dados.informacoes.trim() || deleteField(),
  });
}

export async function excluirParceria(id: string) {
  await deleteDoc(doc(db, 'parcerias', id));
}

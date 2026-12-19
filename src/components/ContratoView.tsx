import { CONTRATADA, type ContratoDoc } from '@/utils/contrato';

export function ContratoView({ contrato: c }: { contrato: ContratoDoc }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden text-slate-700">
      <div style={{ background: '#13324a' }} className="px-5 py-4 text-white flex items-center gap-3 border-b-4 border-[#70885f]">
        <img src="/LOGO.png" alt="" className="w-11 h-11 object-cover rounded-md bg-white" />
        <div className="flex-1 min-w-0">
          <p className="font-bold leading-tight">{CONTRATADA.nome_fantasia}</p>
          <p className="text-xs opacity-60">Transfer Executivo · Serra Gaúcha</p>
        </div>
        <div className="text-right text-[11px] opacity-80 leading-tight">
          <p>{CONTRATADA.instagram}</p>
          <p>CNPJ {CONTRATADA.cnpj}</p>
        </div>
      </div>

      <div className="px-5 py-5 flex flex-col gap-4 text-sm leading-relaxed">
        <div className="text-center">
          <h2 className="font-bold text-[#13324a]">CONTRATO DE PRESTAÇÃO DE SERVIÇOS</h2>
          <p className="text-xs text-slate-400">Contrato nº {c.codigo}</p>
        </div>

        <p><span className="font-semibold text-[#70885f]">CONTRATADA: </span>{c.contratada}</p>
        <p><span className="font-semibold text-[#70885f]">CONTRATANTE: </span>{c.contratante}</p>

        {c.clausulas.map(cl => (
          <div key={cl.titulo} className="flex flex-col gap-2">
            <h3 className="font-bold text-[#13324a] text-[13px]">{cl.titulo}</h3>
            {cl.blocos.map((b, i) =>
              b.tipo === 'p' ? <p key={i}>{b.texto}</p>
              : b.tipo === 'sub' ? <p key={i} className="text-xs font-bold uppercase tracking-wide text-[#70885f] mt-1">{b.texto}</p>
              : (
                <div key={i} className="flex flex-col sm:flex-row sm:gap-3 pl-2 border-l-2 border-slate-100">
                  <span className="text-slate-400 sm:w-44 shrink-0">{b.rotulo}</span>
                  <span className="font-medium">{b.valor}</span>
                </div>
              ))}
          </div>
        ))}

        <p>{c.fechamento}</p>
        <p>{c.localData}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-2">
          <div>
            <div className="h-16 border-b border-slate-300 flex items-end justify-center">
              {c.assinaturaContratada && <img src="/assinatura-contratada.png" alt="Assinatura da contratada" className="h-20 -mb-1" />}
            </div>
            <p className="font-semibold text-[#13324a] mt-2">CONTRATADA</p>
            <p>{CONTRATADA.razao_social}</p>
            <p className="text-xs text-[#70885f]">{c.assinaturaContratada ?? 'Assina depois de conferir os seus dados.'}</p>
          </div>
          <div>
            <div className="h-16 border-b border-slate-300 flex items-end justify-center">
              {c.assinaturaCliente && <img src={c.assinaturaCliente} alt="Assinatura do contratante" className="max-h-16 max-w-full" />}
            </div>
            <p className="font-semibold text-[#13324a] mt-2">CONTRATANTE</p>
            <p>Nome: {c.cliente.nome}</p>
            <p>CPF: {c.cliente.cpf}</p>
            {c.aceite && <p className="text-xs text-[#70885f]">{c.aceite}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

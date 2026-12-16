"use client";
import { useState } from "react";
import { db } from "@/lib/db";
import type { Empresa } from "@/lib/empresa";
import { Btn, Input, erro } from "@/components/ui";

/** Reduz a logo para no máximo 300px e devolve como data URL (guardada no banco). */
function reduzirImagem(arq: File): Promise<string> {
  return new Promise((ok, falha) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 300 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src); ok(c.toDataURL("image/png"));
    };
    img.onerror = () => falha(new Error("Imagem inválida"));
    img.src = URL.createObjectURL(arq);
  });
}

const vazio = { razao_social: "", nome_fantasia: "", cnpj: "", endereco: "", telefone: "", logo_url: "" };

export default function FormEmpresa({ inicial, onSalvo }: { inicial?: Partial<Empresa>; onSalvo: () => void }) {
  const [f, setF] = useState<any>({ ...vazio, ...inicial });
  const [arq, setArq] = useState<File | null>(null);
  const [s, setS] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  async function salvar(e: any) {
    e.preventDefault(); setS(true);
    try {
      const sb = db();
      const logo_url = arq ? await reduzirImagem(arq) : f.logo_url || null;
      const dados = { razao_social: f.razao_social, nome_fantasia: f.nome_fantasia || null, cnpj: f.cnpj || null, endereco: f.endereco || null, telefone: f.telefone || null, logo_url };
      const r = inicial?.id ? await sb.from("empresas").update(dados).eq("id", inicial.id) : await sb.from("empresas").insert(dados);
      if (r.error) throw r.error;
      onSalvo();
    } catch (e) { erro(e); } finally { setS(false); }
  }
  return <form onSubmit={salvar} className="space-y-3">
    <Input label="Nome empresarial (razão social) *" required value={f.razao_social} onChange={set("razao_social")} />
    <Input label="Nome fantasia" value={f.nome_fantasia ?? ""} onChange={set("nome_fantasia")} />
    <div className="grid grid-cols-2 gap-3"><Input label="CNPJ" value={f.cnpj ?? ""} onChange={set("cnpj")} placeholder="00.000.000/0000-00" />
      <Input label="Telefone" value={f.telefone ?? ""} onChange={set("telefone")} /></div>
    <Input label="Endereço" value={f.endereco ?? ""} onChange={set("endereco")} />
    <label className="block text-sm"><span className="text-slate-600 mb-1 block">Logo</span><input type="file" accept="image/*" onChange={(e) => setArq(e.target.files?.[0] ?? null)} /></label>
    <Btn disabled={s} className="w-full">{s ? "Salvando…" : "Salvar"}</Btn>
  </form>;
}


"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { db } from "./db";

export type Empresa = { id: string; razao_social: string; nome_fantasia: string | null; cnpj: string | null; endereco: string | null; telefone: string | null; logo_url: string | null; taxas_cartao?: Record<string, number> | null };
const Ctx = createContext<{ empresa: Empresa | null; recarregar: () => void }>({ empresa: null, recarregar: () => {} });
export const KEY = "empresa_atual";
export const useEmpresa = () => useContext(Ctx);

export function EmpresaProvider({ children }: { children: ReactNode }) {
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [n, setN] = useState(0);
  const router = useRouter();
  useEffect(() => {
    const id = typeof window !== "undefined" ? localStorage.getItem(KEY) : null; // só guarda QUAL empresa está aberta
    if (!id) { router.replace("/empresas"); return; }
    db().from("empresas").select("*").eq("id", id).maybeSingle().then(({ data }) => {
      if (!data) { localStorage.removeItem(KEY); router.replace("/empresas"); } else setEmpresa(data);
    });
  }, [n, router]);
  if (!empresa) return <div className="p-10 text-slate-500">Carregando…</div>;
  return <Ctx.Provider value={{ empresa, recarregar: () => setN((x) => x + 1) }}>{children}</Ctx.Provider>;
}

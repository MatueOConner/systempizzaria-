"use client";
import { useEffect, useState } from "react";
import { auth } from "@/lib/db";
import { Btn, Input } from "@/components/ui";
import ModoEscuro from "@/components/ModoEscuro";

export default function Login() {
  const [primeiro, setPrimeiro] = useState(false);
  const [f, setF] = useState({ email: "", senha: "", nome: "", codigo: "", confirma: "" });
  const [msg, setMsg] = useState(""); const [load, setLoad] = useState(false);
  useEffect(() => { fetch("/api/auth/primeiro-acesso").then((r) => r.json()).then((d) => setPrimeiro(!!d.necessario)).catch(() => {}); }, []);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function enviar(e: any) {
    e.preventDefault(); setMsg("");
    if (primeiro && f.senha !== f.confirma) return setMsg("As senhas não conferem.");
    setLoad(true);
    const r: any = primeiro ? await auth.primeiroAcesso({ codigo: f.codigo.trim(), email: f.email, senha: f.senha, nome: f.nome }) : await auth.entrar(f.email, f.senha);
    setLoad(false);
    if (r.error) setMsg(typeof r.error === "string" ? r.error : r.error.message); else window.location.href = "/empresas";
  }
  return <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-900 to-slate-700 relative">
    <ModoEscuro className="absolute top-4 right-4 text-slate-200 hover:bg-slate-800" />
    <form onSubmit={enviar} className="bg-white rounded-2xl shadow-xl p-8 w-full max-w-sm space-y-4">
      <div><h1 className="text-2xl font-bold">Gestão Financeira</h1>
        <p className="text-sm text-slate-500">{primeiro ? "Primeiro acesso: crie o usuário administrador" : "Acesse sua conta"}</p></div>
      {primeiro && <><Input label="Código de primeiro acesso" required value={f.codigo} onChange={set("codigo")} />
        <Input label="Seu nome" value={f.nome} onChange={set("nome")} /></>}
      <Input label="E-mail" type="email" required value={f.email} onChange={set("email")} autoComplete="username" />
      <Input label="Senha" type="password" required value={f.senha} onChange={set("senha")} autoComplete={primeiro ? "new-password" : "current-password"} />
      {primeiro && <Input label="Confirme a senha" type="password" required value={f.confirma} onChange={set("confirma")} autoComplete="new-password" />}
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <Btn className="w-full py-3" disabled={load}>{load ? "Aguarde…" : primeiro ? "Criar acesso" : "Entrar"}</Btn>
    </form></div>;
}

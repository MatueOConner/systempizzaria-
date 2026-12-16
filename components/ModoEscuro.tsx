"use client";
import { useEffect, useState } from "react";

/** Botão ☾/☀ que alterna o modo escuro. A escolha fica salva neste navegador. */
export default function ModoEscuro({ className = "" }: { className?: string }) {
  const [escuro, setEscuro] = useState(false);
  useEffect(() => setEscuro(document.documentElement.classList.contains("dark")), []);
  function alternar() {
    const novo = !escuro;
    document.documentElement.classList.toggle("dark", novo);
    try { localStorage.setItem("tema", novo ? "escuro" : "claro"); } catch {}
    setEscuro(novo);
  }
  return <button type="button" onClick={alternar} title={escuro ? "Mudar para modo claro" : "Mudar para modo escuro"}
    className={`px-3 py-2 rounded-lg text-sm ${className}`}>{escuro ? "☀ Modo claro" : "☾ Modo escuro"}</button>;
}

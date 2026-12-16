import "./globals.css";
export const metadata = { title: "Gestão Financeira", description: "Gestão financeira multiempresa" };

// Aplica o tema antes de a página aparecer (evita "piscar" branco). Padrão: escuro.
const tema = `try{var t=localStorage.getItem('tema');if(t!=='claro')document.documentElement.classList.add('dark')}catch(e){document.documentElement.classList.add('dark')}`;

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: tema }} /></head>
    <body className="antialiased">{children}</body></html>;
}

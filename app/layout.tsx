import "./globals.css";
export const metadata = { title: "Gestão Financeira", description: "Gestão financeira multiempresa" };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR"><body className="antialiased">{children}</body></html>;
}

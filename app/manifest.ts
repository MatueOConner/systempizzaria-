import type { MetadataRoute } from "next";

/** Permite "Adicionar à tela inicial" no celular, com o ícone e as cores do sistema. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Gestão Financeira",
    short_name: "Gestão",
    description: "Fechamentos, contas e resultados das empresas",
    start_url: "/",
    display: "standalone",
    background_color: "#0e131b",
    theme_color: "#0e131b",
    lang: "pt-BR",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

import localFont from "next/font/local";

/**
 * Tipografia CORZ, conforme o guia de aplicação da identidade.
 *
 * LINE Seed JP: títulos, números de destaque e nomes. Peso 700.
 * Outfit: textos, legendas, tabelas e botões. Pesos 400 a 600.
 *
 * Os arquivos em src/fontes/ são recortes do conjunto latino dos
 * originais da pasta da marca. O LINE Seed completo passa de 3,5 MB por
 * peso por causa dos glifos japoneses; o recorte fica em ~33 KB.
 */

export const fonteDisplay = localFont({
  src: [
    { path: "../fontes/line-seed-Regular.woff2", weight: "400", style: "normal" },
    { path: "../fontes/line-seed-Bold.woff2", weight: "700", style: "normal" },
    { path: "../fontes/line-seed-ExtraBold.woff2", weight: "800", style: "normal" },
  ],
  variable: "--fonte-display",
  display: "swap",
  preload: true,
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
  adjustFontFallback: "Arial",
});

export const fonteCorpo = localFont({
  src: "../fontes/outfit.woff2",
  variable: "--fonte-corpo",
  display: "swap",
  weight: "100 900",
  preload: true,
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
  adjustFontFallback: "Arial",
});

export const classesDeFonte = [fonteDisplay.variable, fonteCorpo.variable].join(" ");

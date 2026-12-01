const caminhos = {
  qr: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h-3z M21 14v.01M14 21h.01M17 21h4v-4",
  salvar: "M16 21v-1.5a4.5 4.5 0 0 0-4.5-4.5h-4A4.5 4.5 0 0 0 3 19.5V21 M13.5 7.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M19 8v6M16 11h6",
  enviar: "M21.5 3 10.5 14M21.5 3l-7 18-4-7-7-4z",
  telefone: "M7 3H4c-1 0-1 1-1 2 0 7 8 15 15 15 1 0 2 0 2-1v-3l-5-2-2 2c-3-2-5-4-6-6l2-2z",
  email: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M3 7l9 6 9-6",
  whatsapp: "M3 21l1.3-4A9 9 0 1 1 8 20z M8.5 8.5c.5 3.5 3.5 6.5 7 7m-7-7 1.5-1 1.5 2.5-1 1m5 4.5 1-1.5-2.5-1.5-1 1",
  mapa: "M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  site: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 3a14 14 0 0 0 0 18 14 14 0 0 0 0-18 M3 12h18",
  instagram: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 7h.01",
  linkedin: "M5 9v10 M5 5h.01 M10 19V9m0 4a4 4 0 0 1 8 0v6",
  wifi: "M2 8.8a15 15 0 0 1 20 0M5 12.5a10.5 10.5 0 0 1 14 0M8.5 16a5.5 5.5 0 0 1 7 0M12 19.5h.01",
  pix: "m12 3 9 9-9 9-9-9z M8 12l4-4 4 4-4 4z",
  seta: "M7 17 17 7M8.5 7H17v8.5",
  fechar: "M18 6 6 18M6 6l12 12",
};

export function IconeCartao({ nome, className }: { nome: keyof typeof caminhos; className?: string }) {
  return (
    <svg className={className} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={caminhos[nome]} />
    </svg>
  );
}

import { readFile } from "node:fs/promises";
import { inicializarCartao, type DadosCartao } from "../src/lib/cartoes";
import { cadastrarMidia } from "../src/lib/midias";

const aprovados = [
  { slug: "dener", nome: "Dener Malta", cargo: "Coordenador", email: "dener.malta@corz.com.br" },
  { slug: "joares", nome: "Joares Rodrigues", cargo: "Diretor de Negócios", email: "joares.rodrigues@corz.com.br", celular: "(53) 99992-8300" },
  { slug: "junior", nome: "Junior Rodrigues", cargo: "Diretor", email: "junior.rodrigues@corz.com.br" },
  { slug: "mauricio", nome: "Maurício Barañano", cargo: "Comercial", email: "mauricio.baranano@corz.com.br" },
  { slug: "otavio", nome: "Otávio Nunes", cargo: "BizOps", email: "otavio.nunes@corz.com.br" },
  { slug: "pedro", nome: "Pedro Moraes", cargo: "Gestor de Projetos", email: "pedro.moraes@corz.com.br" },
  { slug: "tiago", nome: "Tiago Rezende", cargo: "CEO", email: "tiago.rezende@corz.com.br", celular: "(53) 98110-1111" },
];
const FOTOS = {
  joares: "a104d79e-0503-4483-bea5-ecc573875324",
  modelo: "e0f7ab75-e312-479e-b84c-096b78243ec0",
};

export async function semearCartoes() {
  const fotos = await Promise.all(Object.entries(FOTOS).map(async ([arquivo, fixo]) => {
    const nome = arquivo + ".jpg";
    const bytes = await readFile(new URL("./assets/cartoes/" + nome, import.meta.url));
    const midia = await cadastrarMidia({ bytes, nome, fixo, visibilidade: "publica", publicarUrl: false });
    return [arquivo, midia.id] as const;
  }));
  const ids = Object.fromEntries(fotos);
  for (const { slug, nome, cargo, email, celular = "" } of aprovados) {
    const site = "https://www.corz.com.br";
    const links: DadosCartao["links"] = [
      ...(slug === "joares" ? [{ titulo: "Instagram", endereco: "https://www.instagram.com/joaresrodrigues" }] : []),
      { titulo: "Site da CORZ", endereco: site },
    ];
    await inicializarCartao(slug, {
      nome, cargo, email, celular, site, links,
      empresa: "CORZ Tecnologia", telefoneFixo: "(53) 3027-2698",
      endereco: "Av. Dom Joaquim, 1014, Três Vendas, Pelotas/RS, 96020-260",
      mapa: "https://www.google.com/maps/search/?api=1&query=-31.7425516%2C-52.3393961&query_place_id=ChIJzxYg50qj64sRjqZpYSnGV8M",
      fotoId: slug === "joares" ? ids.joares : ids.modelo,
      mensagemWhatsapp: "Olá, " + nome.split(" ")[0] + "! Peguei seu contato pelo cartão digital da CORZ.",
      exibirVcard: true, wifi: { rede: "", senha: "", seguranca: "WPA" },
      pix: { chave: "", nome: "", cidade: "Pelotas" },
    });
  }
}

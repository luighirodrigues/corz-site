import { notFound } from "next/navigation";
import { exigirPermissao } from "@/lib/auth";
import { buscarCartao } from "@/lib/cartoes";
import { origensPublicas, PREFIXO_CARTOES } from "@/lib/dominios";
import EditorCartao from "./editor";

export const metadata = { title: "Editar cartão digital" };
export const dynamic = "force-dynamic";

export default async function AdminCartao({ params }: { params: Promise<{ slug: string }> }) {
  await exigirPermissao("cartoes:gerenciar");
  const { slug } = await params;
  const cartao = slug === "novo" ? null : await buscarCartao(slug);
  if (slug !== "novo" && !cartao) notFound();
  return <EditorCartao key={slug} inicial={cartao} origem={new URL(PREFIXO_CARTOES, origensPublicas().site).href} />;
}

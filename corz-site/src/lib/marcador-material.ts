export const BLOCO_MATERIAL_EDITOR = '<hr id="material-download" />';
const MARCADORES = /<hr\s+id="material-download"\s*\/?\s*>|<!-- material -->/g;

export function dividirConteudoMaterial(html: string, exibirBloco: boolean): [string, string | null] {
  const partes = html.split(MARCADORES);
  if (partes.length === 1 || !exibirBloco) return [partes.join(""), null];
  return [partes[0]!, partes.slice(1).join("")];
}

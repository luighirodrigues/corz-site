import { semearBio } from "./semear-bio";
import { semearCartoes } from "./semear-cartoes";
import { semearMateriais } from "./semear-materiais";

export async function semearEcossistema() {
  await semearBio();
  await semearCartoes();
  return semearMateriais();
}

"use client";

import { useSyncExternalStore } from "react";

const inscrever = () => () => {};
const noCliente = () => true;
const noServidor = () => false;

export function useHidratado() {
  return useSyncExternalStore(inscrever, noCliente, noServidor);
}

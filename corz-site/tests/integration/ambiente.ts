import { validarBancoDeTeste } from "./banco-teste";

Object.assign(process.env, { NODE_ENV: "test" });
process.env.DATABASE_URL = validarBancoDeTeste(process.env.CORZ_TESTE_DATABASE_URL);

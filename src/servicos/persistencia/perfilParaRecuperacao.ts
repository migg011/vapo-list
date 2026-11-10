import { db } from "@/biblioteca/firebase";
import { ErroDePersistencia, ErroDeValidacao } from "@/servicos/erros/erros";
import { segmentosDaIdentidade, segmentosDasSalasDoPerfil } from "./caminhos";
import { collection, doc, getDocFromServer, getDocsFromServer, limit, query } from "./firestore";

export async function verificarPerfilProvisorioVazio(uid: string): Promise<void> {
  if (!db) throw new ErroDePersistencia("Não foi possível verificar o perfil deste aparelho.");
  const [identidade, salas] = await Promise.all([
    getDocFromServer(doc(db, ...segmentosDaIdentidade(uid))),
    getDocsFromServer(query(collection(db, ...segmentosDasSalasDoPerfil(uid)), limit(1))),
  ]);
  if (identidade.exists() || !salas.empty) {
    throw new ErroDeValidacao("Este aparelho já tem um perfil com dados. Abra outro navegador para recuperar o outro perfil.");
  }
}

export async function buscarApelidoRecuperado(uid: string): Promise<string | null> {
  if (!db) throw new ErroDePersistencia("Não foi possível consultar o apelido recuperado.");
  const documento = await getDocFromServer(doc(db, ...segmentosDaIdentidade(uid)));
  const apelido: unknown = documento.data()?.apelido;
  return typeof apelido === "string" ? apelido : null;
}

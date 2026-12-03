"""
Padroniza os nomes dos produtos em administrativo.dim_produtos.

O que corrige:
  1. Acento perdido na importação: "Lavat??rio" ou "LavatÃ³rio" -> "Lavatório".
     O "?" é trocado só quando a palavra bate com o vocabulário abaixo (sem chute).
  2. Espaços sobrando e espaço antes de vírgula, ponto ou parêntese.
  3. Maiúsculas: cada palavra com a primeira letra maiúscula; "de", "da", "com", "para"...
     em minúsculo; siglas (até 3 letras, ex.: "LED", "PVC") e medidas ("1L", "500ml") como estão.

O que sobrar com "?" aparece como "revisar à mão" e não é alterado.
O nome anterior de cada produto fica em administrativo.controle_nomes_produtos e
--desfazer volta tudo. Pedidos já carregados no DW não dependem do nome (usam o id),
então o histórico não muda. Depois de gravar, rode o pipeline (pipeline_agora) para a
Gold e o Power BI pegarem os nomes novos.

Uso (na raiz do projeto, com o backend/.env preenchido):
  python scripts/seed/padronizar_produtos.py              # só mostra o que faria
  python scripts/seed/padronizar_produtos.py --executar   # grava
  python scripts/seed/padronizar_produtos.py --desfazer   # volta os nomes anteriores
"""
import argparse
import os
import re
import sys
import unicodedata

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "datalake"))

from carregar_dw import conectar  # noqa: E402

DDL = """
CREATE TABLE IF NOT EXISTS administrativo.controle_nomes_produtos(
    id_produto    INT PRIMARY KEY,
    nome_anterior VARCHAR(200) NOT NULL,
    alterado_em   TIMESTAMP NOT NULL DEFAULT NOW()
)
"""

# Palavras com acento comuns no catálogo (móveis de salão e produtos de beleza).
VOCABULARIO = """
lavatório lavatórios cadeira poltrona maca macas hidráulica hidráulico hidráulicas reclinável
reclináveis giratória giratório giratórias elétrica elétrico elétricas elétricos cerâmica cerâmico
ajustável ajustáveis estética estético estéticas acessório acessórios armário armários balcão
balcões recepção gaveteiro prateleira espelho bancada auxiliar cromado cromada alumínio plástico
plástica metálico metálica sintético sintética vinílico térmico térmica pneumática pneumático
encosto pezeira apoio braço braços cabeça pés pé louça mármore médio média médios médias único
única básico básica clássico clássica prático prática elegância luxo peça peças conjunto
máquina máquinas secador chapinha prancha escova tesoura navalha barbeiro barbearia salão salões
óleo óleos hidratação hidratante coloração reparação reconstrução nutrição proteção queratina
pós pré tônico sérum bálsamo loção loções água oxigenada oxidante descolorante matizador
tonalizante máscara máscaras condicionador cílios sobrancelha sobrancelhas depilação cutícula
cutículas esmalte unhas manicure pedicure lâmina lâminas higiênico higiênica descartável
descartáveis toalha toalhas papel lençol lençóis capa capas avental proteção ação nutritiva
volume líquido líquida cosmético cosméticos profissional coleção edição família ótimo
reposição limpeza solução soluções pigmentação camomila argan coco ômega vitamina pêssego
maracujá açaí mel algodão tecido couro veludo látex silicone acrílico acrílica madeira mdf
portátil portáteis cômoda módulo módulos móvel móveis nível níveis sofá estação estações técnica
técnico ergonômica ergonômico dobrável dobráveis removível removíveis lavável laváveis versátil
confortável regulável reguláveis automática automático magnética magnético difusor pinça pincel
pincéis ventilação vapor ozônio infravermelho ondulação alisamento progressiva química químico
natural orgânico orgânica vegano vegana colágeno ácido hialurônico creme máscara gás
""".split()

CONECTORES = {"de", "da", "do", "das", "dos", "e", "com", "para", "em", "a", "o", "na", "no", "sem", "por"}

MOJIBAKE = re.compile(r"[ÃÂ]")


def sem_acento(texto):
    base = unicodedata.normalize("NFKD", texto)
    return "".join(c for c in base if not unicodedata.combining(c))


def _padrao_interrogacao(palavra):
    """'lavatório' -> regex que aceita 'lavat?rio' e 'lavat??rio' (1 ou 2 '?' por letra acentuada)."""
    partes = []
    for c in palavra:
        partes.append(r"\?{1,2}" if sem_acento(c) != c else re.escape(c))
    return re.compile("^" + "".join(partes) + "$", re.IGNORECASE)


PADROES = [(_padrao_interrogacao(p), p) for p in VOCABULARIO if sem_acento(p) != p]


def _mesmo_formato(original, correta):
    if original.isupper():
        return correta.upper()
    if original[:1].isupper():
        return correta[:1].upper() + correta[1:]
    return correta


def corrigir_mojibake(nome):
    if not MOJIBAKE.search(nome):
        return nome
    for codificacao in ("cp1252", "latin-1"):
        try:
            return nome.encode(codificacao).decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            continue
    return nome


def corrigir_interrogacoes(nome):
    def troca(m):
        palavra = m.group(0)
        if "?" not in palavra:
            return palavra
        for padrao, correta in PADROES:
            if padrao.match(palavra):
                return _mesmo_formato(palavra, correta)
        return palavra
    return re.sub(r"[\w?]+", troca, nome)


def _capitalizar(palavra, primeira):
    if any(ch.isdigit() for ch in palavra):  # medida: 1L, 500ml, 2x
        return re.sub(r"^(\d+(?:[.,]\d+)?)l$", r"\1L", palavra, flags=re.IGNORECASE)
    if palavra.isupper() and len(palavra) <= 3 and palavra.lower() not in CONECTORES:
        return palavra  # sigla: LED, PVC, MDF
    minuscula = palavra.lower()
    if not primeira and minuscula in CONECTORES:
        return minuscula
    m = re.search(r"[^\W\d_]", minuscula)  # primeira letra (pula parêntese, aspas...)
    if not m:
        return minuscula
    return minuscula[:m.start()] + minuscula[m.start()].upper() + minuscula[m.start() + 1:]


def ajustar_maiusculas(nome):
    palavras = nome.split(" ")
    return " ".join(
        "-".join(_capitalizar(p, primeira=(i == 0 and j == 0)) for j, p in enumerate(palavra.split("-")))
        for i, palavra in enumerate(palavras)
    )


def padronizar(nome):
    novo = unicodedata.normalize("NFC", nome or "")
    novo = corrigir_mojibake(novo)
    novo = corrigir_interrogacoes(novo)
    novo = re.sub(r"\s+", " ", novo).strip()
    novo = re.sub(r"\s+([,.;:)])", r"\1", novo)
    novo = re.sub(r"\(\s+", "(", novo)
    return ajustar_maiusculas(novo)


def main():
    ap = argparse.ArgumentParser(description="Padroniza os nomes dos produtos")
    ap.add_argument("--executar", action="store_true", help="grava de verdade (sem isso, só mostra)")
    ap.add_argument("--desfazer", action="store_true", help="volta os nomes anteriores")
    args = ap.parse_args()

    conexao = conectar()
    try:
        with conexao.cursor() as cur:
            if args.desfazer:
                cur.execute("SELECT to_regclass('administrativo.controle_nomes_produtos') IS NOT NULL")
                if not cur.fetchone()[0]:
                    print("Nada a desfazer.")
                    return
                cur.execute("""UPDATE administrativo.dim_produtos p
                               SET nome_produto = c.nome_anterior, update_at = NOW()
                               FROM administrativo.controle_nomes_produtos c
                               WHERE c.id_produto = p.id_produto""")
                print(f"{cur.rowcount} nome(s) voltaram ao anterior.")
                cur.execute("DELETE FROM administrativo.controle_nomes_produtos")
                conexao.commit()
                return

            cur.execute("SELECT id_produto, nome_produto FROM administrativo.dim_produtos ORDER BY id_produto")
            produtos = cur.fetchall()
            usados = {sem_acento(n).lower(): i for i, n in produtos}
            mudancas, revisar, conflitos = [], [], []
            for id_, nome in produtos:
                novo = padronizar(nome)
                if "?" in novo:
                    revisar.append((id_, nome))
                if novo == nome:
                    continue
                dono = usados.get(sem_acento(novo).lower())
                if dono is not None and dono != id_:
                    conflitos.append((id_, nome, novo))
                    continue
                mudancas.append((id_, nome, novo))

            print(f"{len(produtos)} produtos lidos · {len(mudancas)} nomes a padronizar\n")
            for id_, nome, novo in mudancas:
                print(f"  #{id_:<5} {nome!r:<55} -> {novo!r}")
            if conflitos:
                print(f"\n{len(conflitos)} não alterado(s): o nome novo já existe em outro produto")
                for id_, nome, novo in conflitos:
                    print(f"  #{id_:<5} {nome!r} -> {novo!r}")
            if revisar:
                print(f"\n{len(revisar)} ainda com '?' (palavra fora do vocabulário): revisar à mão no Administrativo")
                for id_, nome in revisar:
                    print(f"  #{id_:<5} {nome!r}")

            if not args.executar:
                print("\nSimulação: nada foi gravado. Para gravar, rode de novo com --executar.")
                return

            cur.execute(DDL)
            for id_, nome, novo in mudancas:
                cur.execute("""INSERT INTO administrativo.controle_nomes_produtos (id_produto, nome_anterior)
                               VALUES (%s, %s) ON CONFLICT (id_produto) DO NOTHING""", (id_, nome))
                cur.execute("""UPDATE administrativo.dim_produtos SET nome_produto = %s, update_at = NOW()
                               WHERE id_produto = %s""", (novo, id_))
            conexao.commit()
            print(f"\n{len(mudancas)} nome(s) gravado(s). Rode o pipeline para atualizar a Gold e o Power BI.")
    except Exception:
        conexao.rollback()
        raise
    finally:
        conexao.close()


if __name__ == "__main__":
    main()

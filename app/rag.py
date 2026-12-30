# Manuais com Busca e IA: índice e assistente de IA (RAG)
# Dostoiewsky Carvalho | DostoLab Tecnologia LTDA | https://dostolab.com.br
# Licença: veja o arquivo LICENSE
import json
import os
import re
from pathlib import Path

import numpy as np
from openai import AsyncOpenAI

RAIZ = Path(__file__).resolve().parent.parent
MANUAL_PATH = Path(os.getenv("MANUAIS_DIR", RAIZ / "manuais"))
DATA_PATH = Path(os.getenv("DADOS_DIR", RAIZ / "dados"))
INDEX_FILE = DATA_PATH / "index.json"
EMBED_MODEL = os.getenv("OPENAI_EMBED_MODEL", "text-embedding-3-small")
CHAT_MODEL = os.getenv("OPENAI_MODEL", "gpt-6-luna")
API_KEY = os.getenv("OPENAI_API_KEY", "")

# Sem chave, os manuais, a busca e o editor funcionam. Só o assistente fica desligado.
client = AsyncOpenAI(api_key=API_KEY) if API_KEY else None


def chat_options(model: str) -> dict:
    """Modelos de raciocínio (série o e GPT-5 em diante) podem recusar temperature."""
    if re.match(r"(o\d|gpt-([5-9]|\d\d))", model):
        effort = os.getenv("OPENAI_REASONING_EFFORT", "none")
        return {"reasoning_effort": effort} if effort else {}
    return {"temperature": 0.3}


def chunk_text(text: str, size: int = 500, overlap: int = 80) -> list[str]:
    words = text.split()
    chunks, start = [], 0
    while start < len(words):
        end = min(start + size, len(words))
        chunks.append(" ".join(words[start:end]))
        start += size - overlap
    return chunks


def cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-8))


class RAGEngine:
    enabled = client is not None

    def __init__(self):
        self.chunks: list[dict] = []
        self.embeddings: np.ndarray | None = None
        DATA_PATH.mkdir(parents=True, exist_ok=True)
        self._load()

    def _load(self):
        if INDEX_FILE.exists():
            try:
                d = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
                self.chunks = d["chunks"]
                self.embeddings = np.array(d["embeddings"])
                print(f"[RAG] Índice carregado: {len(self.chunks)} chunks")
            except Exception as e:
                print(f"[RAG] Erro ao carregar índice: {e}")

    def _save(self):
        DATA_PATH.mkdir(parents=True, exist_ok=True)
        INDEX_FILE.write_text(json.dumps({
            "chunks": self.chunks,
            "embeddings": self.embeddings.tolist() if self.embeddings is not None else []
        }), encoding="utf-8")

    async def build_index(self) -> tuple[int, int]:
        md_files = list(MANUAL_PATH.rglob("*.md"))
        all_chunks, all_texts = [], []
        for f in md_files:
            try:
                text = f.read_text(encoding="utf-8", errors="ignore")
                rel = f.relative_to(MANUAL_PATH).as_posix()
                for i, chunk in enumerate(chunk_text(text)):
                    all_chunks.append({"text": chunk, "file": rel, "idx": i})
                    all_texts.append(chunk)
            except Exception:
                pass

        all_embeddings = []
        for i in range(0, len(all_texts), 100):
            batch = all_texts[i:i + 100]
            resp = await client.embeddings.create(model=EMBED_MODEL, input=batch)
            all_embeddings.extend([item.embedding for item in resp.data])

        self.chunks = all_chunks
        self.embeddings = np.array(all_embeddings)
        self._save()
        return len(md_files), len(all_chunks)

    def remove_file(self, rel_path: str) -> int:
        """Remove os chunks de um arquivo do índice sem reindexar tudo.
        Operação local — sem custo de API. Retorna quantos chunks foram removidos."""
        if not self.chunks:
            return 0
        keep = [i for i, c in enumerate(self.chunks) if c["file"] != rel_path]
        removed = len(self.chunks) - len(keep)
        if removed == 0:
            return 0
        self.chunks = [self.chunks[i] for i in keep]
        if self.embeddings is not None and len(self.embeddings) > 0:
            self.embeddings = self.embeddings[keep]
        self._save()
        print(f"[RAG] Removidos {removed} chunks de '{rel_path}'. Total: {len(self.chunks)}")
        return removed

    async def search(self, query: str, top_k: int = 4) -> list[dict]:
        if self.embeddings is None or not self.chunks:
            return []
        resp = await client.embeddings.create(model=EMBED_MODEL, input=[query])
        q = np.array(resp.data[0].embedding)
        sims = [cosine_sim(q, self.embeddings[i]) for i in range(len(self.chunks))]
        top = np.argsort(sims)[::-1][:top_k]
        return [{**self.chunks[i], "score": round(sims[i], 3)} for i in top]

    async def chat(self, question: str, history: list = None) -> dict:
        ctx_chunks = await self.search(question, top_k=4)
        context, sources = "", []
        for c in ctx_chunks:
            if c["score"] > 0.25:
                context += f"\n---\n[{c['file']}]\n{c['text']}\n"
                if c["file"] not in sources:
                    sources.append(c["file"])

        msgs = [{"role": "system", "content": (
            "Você é um assistente de documentação, especialista nos manuais fornecidos. "
            "Responda em português brasileiro, de forma técnica e clara. "
            "Use os trechos dos manuais fornecidos para embasar suas respostas. "
            "Se a resposta não estiver nos trechos, diga isso com clareza. "
            "Sempre cite o arquivo usado como referência ao final da resposta."
        )}]
        if context:
            msgs.append({"role": "system", "content": f"Contexto dos manuais:\n{context}"})
        for h in (history or [])[-6:]:
            if h.get("role") in ("user", "assistant"):
                msgs.append({"role": h["role"], "content": str(h.get("content", ""))})
        msgs.append({"role": "user", "content": question})

        resp = await client.chat.completions.create(
            model=CHAT_MODEL, messages=msgs, max_completion_tokens=1500, **chat_options(CHAT_MODEL)
        )
        return {"answer": resp.choices[0].message.content, "sources": sources}


rag_engine = RAGEngine()

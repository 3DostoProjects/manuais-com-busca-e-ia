# Manuais com Busca e IA: servidor e API
# Dostoiewsky Carvalho | DostoLab Tecnologia LTDA | https://dostolab.com.br
# Licença: veja o arquivo LICENSE
import base64
import os
from pathlib import Path
from urllib.parse import quote, urlsplit

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel
import aiofiles
import httpx

from rag import CHAT_MODEL, MANUAL_PATH, rag_engine

# Gitea é opcional: sem token, o botão de commit fica escondido
GITEA_URL   = os.getenv("GITEA_URL", "").rstrip("/")
GITEA_TOKEN = os.getenv("GITEA_TOKEN", "")
GITEA_USER  = os.getenv("GITEA_USER", "")
GITEA_REPO  = os.getenv("GITEA_REPO", "")
GITEA_BRANCH = os.getenv("GITEA_BRANCH", "main")

GITEA_READY = all((GITEA_URL, GITEA_TOKEN, GITEA_USER, GITEA_REPO))

app = FastAPI(title="Manuais com Busca e IA", version="1.0.0")


@app.middleware("http")
async def only_same_origin(request, call_next):
    """Não há login: recusa alterações pedidas por outros sites abertos no navegador."""
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD") and origin:
        if urlsplit(origin).netloc != request.headers.get("host"):
            return JSONResponse({"detail": "Origem não permitida"}, status_code=403)
    return await call_next(request)


# ── Modelos ────────────────────────────────────────────────────────────────────
class SaveReq(BaseModel):
    path: str
    content: str

class CreateReq(BaseModel):
    path: str
    content: str = ""

class ChatReq(BaseModel):
    question: str
    history: list = []

class CommitReq(BaseModel):
    path: str
    message: str = "docs: atualização pela central de manuais"


# ── Helpers ────────────────────────────────────────────────────────────────────
def safe(rel: str) -> Path:
    p = (MANUAL_PATH / rel.lstrip("/")).resolve()
    if not p.is_relative_to(MANUAL_PATH.resolve()) or p.suffix.lower() != ".md":
        raise HTTPException(403, "Caminho não permitido")
    return p

def tree(path: Path, base: Path) -> dict:
    node = {"name": path.name, "path": str(path.relative_to(base)),
            "type": "dir" if path.is_dir() else "file"}
    if path.is_dir():
        children = []
        try:
            for c in sorted(path.iterdir(), key=lambda x: (x.is_file(), x.name.lower())):
                if not c.name.startswith("."):
                    children.append(tree(c, base))
        except PermissionError:
            pass
        node["children"] = children
    return node


def need_ai():
    if not rag_engine.enabled:
        raise HTTPException(400, "OPENAI_API_KEY não configurada")


# ── Rotas API ──────────────────────────────────────────────────────────────────
@app.get("/api/tree")
async def get_tree():
    return tree(MANUAL_PATH, MANUAL_PATH)

@app.get("/api/file")
async def get_file(path: str = Query(...)):
    p = safe(path)
    if not p.is_file():
        raise HTTPException(404, "Arquivo não encontrado")
    async with aiofiles.open(p, "r", encoding="utf-8", errors="ignore") as f:
        content = await f.read()
    return {"path": path, "content": content, "name": p.name}

@app.put("/api/file")
async def save_file(req: SaveReq):
    p = safe(req.path)
    p.parent.mkdir(parents=True, exist_ok=True)
    async with aiofiles.open(p, "w", encoding="utf-8") as f:
        await f.write(req.content)
    return {"ok": True}

@app.post("/api/file")
async def create_file(req: CreateReq):
    p = safe(req.path)
    if p.exists():
        raise HTTPException(409, "Arquivo já existe")
    p.parent.mkdir(parents=True, exist_ok=True)
    async with aiofiles.open(p, "w", encoding="utf-8") as f:
        await f.write(req.content)
    return {"ok": True, "path": req.path}

@app.delete("/api/file")
async def delete_file(path: str = Query(...)):
    p = safe(path)
    if not p.is_file():
        raise HTTPException(404, "Arquivo não encontrado")
    p.unlink()
    # Desindexar automaticamente — sem custo de API
    removed = rag_engine.remove_file(path.lstrip("/"))
    return {"ok": True, "chunks_removed": removed}

@app.get("/api/search")
async def search(q: str = Query(...)):
    results = []
    ql = q.lower()
    for f in MANUAL_PATH.rglob("*.md"):
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
            if ql in content.lower():
                idx = content.lower().find(ql)
                snippet = content[max(0, idx-80):idx+200].strip()
                results.append({"path": str(f.relative_to(MANUAL_PATH)),
                                "name": f.name, "snippet": snippet})
        except Exception:
            pass
    return {"results": results, "total": len(results)}

@app.post("/api/chat")
async def chat(req: ChatReq):
    need_ai()
    return await rag_engine.chat(req.question, req.history)

@app.post("/api/index")
async def build_index():
    need_ai()
    files, chunks = await rag_engine.build_index()
    return {"ok": True, "files": files, "chunks": chunks}

@app.get("/api/status")
async def status():
    return {
        "indexed": len(rag_engine.chunks) > 0,
        "chunks": len(rag_engine.chunks),
        "files": len(list(MANUAL_PATH.rglob("*.md"))),
        "ai": rag_engine.enabled,
        "model": CHAT_MODEL,
        "gitea": GITEA_READY,
    }

@app.post("/api/gitea/commit")
async def gitea_commit(req: CommitReq):
    if not GITEA_READY:
        raise HTTPException(400, "Gitea não configurado")
    p = safe(req.path)
    if not p.is_file():
        raise HTTPException(404, "Arquivo não encontrado")
    content_b64 = base64.b64encode(p.read_bytes()).decode()
    headers = {"Authorization": f"token {GITEA_TOKEN}", "Content-Type": "application/json"}
    api_path = f"/api/v1/repos/{GITEA_USER}/{GITEA_REPO}/contents/{quote(p.relative_to(MANUAL_PATH.resolve()).as_posix())}"
    async with httpx.AsyncClient(timeout=15) as hc:
        get_r = await hc.get(f"{GITEA_URL}{api_path}", headers=headers)
        payload = {"message": req.message, "content": content_b64, "branch": GITEA_BRANCH}
        if get_r.status_code == 200:
            payload["sha"] = get_r.json()["sha"]
            r = await hc.put(f"{GITEA_URL}{api_path}", headers=headers, json=payload)
        else:
            r = await hc.post(f"{GITEA_URL}{api_path}", headers=headers, json=payload)
    if r.status_code not in (200, 201):
        raise HTTPException(r.status_code, r.text)
    return {"ok": True, "sha": r.json().get("commit", {}).get("sha", "")}


STATIC = Path(__file__).parent / "static"

# ── Static / SPA ───────────────────────────────────────────────────────────────
app.mount("/static", StaticFiles(directory=STATIC), name="static")

@app.get("/")
async def index():
    return FileResponse(STATIC / "index.html")

@app.get("/{full_path:path}")
async def spa(full_path: str):
    return FileResponse(STATIC / "index.html")

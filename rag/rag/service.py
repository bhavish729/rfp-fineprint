"""RAG sidecar: LlamaParse (pdf/pptx) + LlamaIndex hybrid retrieval (vector + BM25 + exact-ID) + cross-encoder rerank.
Only refs and scores leave this process; the TS pipeline keeps the raw chunk text and verifies quotes against it."""
import hashlib, json, os, re, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
CACHE = ROOT / "data" / "parse-cache"  # data/ is git-ignored, like the database
CACHE.mkdir(parents=True, exist_ok=True)

from llama_index.core import Settings, VectorStoreIndex
from llama_index.core.llms import MockLLM
from llama_index.core.retrievers import QueryFusionRetriever
from llama_index.core.schema import TextNode
from llama_index.embeddings.fastembed import FastEmbedEmbedding
from llama_index.retrievers.bm25 import BM25Retriever
from fastembed.rerank.cross_encoder import TextCrossEncoder

Settings.llm = MockLLM()  # fusion with num_queries=1 never calls it; this stops a silent OpenAI default
Settings.embed_model = FastEmbedEmbedding(model_name="BAAI/bge-small-en-v1.5", embed_batch_size=64)
RERANK = TextCrossEncoder(model_name="Xenova/ms-marco-MiniLM-L-6-v2")

ID_RE = re.compile(r"\b[A-Z]{1,5}(?:-[A-Z0-9]{1,5})*-\d{1,4}[A-Z]?\b")  # TS-3, BR-BC-1, AI-4
SEC_RE = re.compile(r"§\s?(\d+(?:\.\d+)*)")

# ---------------- parse (LlamaParse v2) ----------------
def clean_page(t: str) -> str:
    lines = [l.rstrip() for l in t.splitlines() if not l.lstrip().startswith("<table")]
    out = [re.sub(r"\s{2,}", " | ", l.strip()) for l in lines]  # column padding -> "a | b", like the local parser
    return "\n".join(l for l in out if l).strip()

def parse_file(name: str, raw: bytes) -> list[dict]:
    tier = os.environ.get("LLAMA_TIER", "cost_effective")
    key = hashlib.sha256(raw + tier.encode()).hexdigest()
    cf = CACHE / f"{key}.json"
    if cf.exists():
        return json.loads(cf.read_text())
    from llama_cloud import LlamaCloud
    c = LlamaCloud(api_key=os.environ["LLAMA_CLOUD_API_KEY"])
    r = c.parsing.parse(tier=tier, version="latest", upload_file=(name, raw), expand=["text"])
    pages = [{"page": p.page_number, "text": clean_page(p.text)} for p in r.text.pages]
    cf.write_text(json.dumps(pages))
    return pages

# ---------------- index ----------------
class Corpus:
    def __init__(self, chunks: list[dict]):
        t = time.time()
        self.chunks = {c["ref"]: c for c in chunks}
        nodes = [TextNode(id_=c["ref"], text=f'{c["label"]} {c["loc"]}\n{c["text"]}', metadata={"ref": c["ref"]}) for c in chunks]
        self.ids: dict[str, set] = {}
        self.secs: dict[str, set] = {}
        for n in nodes:
            for m in set(ID_RE.findall(n.text)):
                self.ids.setdefault(m, set()).add(n.id_)
            for m in set(SEC_RE.findall(self.chunks[n.id_]["loc"])):
                self.secs.setdefault(m, set()).add(n.id_)
        self.nodes = {n.id_: n for n in nodes}
        index = VectorStoreIndex(nodes, show_progress=False)
        self.index = index
        self.build_s = time.time() - t
        self.fusion_cache = {}

    def retrievers(self, pool: int):
        if pool not in self.fusion_cache:
            vec = self.index.as_retriever(similarity_top_k=pool)
            bm = BM25Retriever.from_defaults(nodes=list(self.nodes.values()), similarity_top_k=pool)
            self.fusion_cache[pool] = QueryFusionRetriever([vec, bm], similarity_top_k=pool, num_queries=1,
                                                           mode="reciprocal_rerank", use_async=False, llm=MockLLM())
        return self.fusion_cache[pool]

    def search(self, q: str, k: int, pool: int):
        fused = [n.node.node_id for n in self.retrievers(pool).retrieve(q)]
        exact = []
        for m in ID_RE.findall(q):
            exact += sorted(self.ids.get(m, ()))
        for m in SEC_RE.findall(q):
            exact += sorted(self.secs.get(m, ()))
        exact = list(dict.fromkeys(exact))[:6]
        cand = list(dict.fromkeys(exact + fused))
        docs = [self.nodes[i].text[:1800] for i in cand]
        scores = list(RERANK.rerank(q, docs))
        ranked = sorted(zip(cand, scores), key=lambda x: -x[1])
        top = [r for r, _ in ranked[:k]]
        for e in exact:  # an exact ID/section hit is never dropped by the reranker
            if e not in top:
                top.append(e)
        sc = dict(ranked)
        return [{"ref": r, "score": float(sc[r]), "exact": r in exact, "in_fused": r in fused} for r in top]

CORPORA: dict[str, Corpus] = {}
STATUS: dict[str, dict] = {}

def handle(path: str, body: dict):
    if path == "/health":
        return {"ok": True}
    if path == "/parse":
        import base64
        return {"pages": parse_file(body["name"], base64.b64decode(body["b64"]))}
    if path == "/index":
        # async: building a 20k-chunk index takes minutes, longer than an HTTP client waits for headers
        import threading
        name = body["proposal"]
        STATUS[name] = {"state": "building"}
        def work():
            try:
                c = Corpus(body["chunks"]); CORPORA[name] = c
                STATUS[name] = {"state": "ready", "chunks": len(c.nodes), "build_s": c.build_s}
            except Exception as e:  # noqa: BLE001
                STATUS[name] = {"state": "error", "error": str(e)}
        threading.Thread(target=work, daemon=True).start()
        return {"started": True}
    if path == "/index_status":
        return STATUS.get(body["proposal"], {"state": "unknown"})
    if path == "/retrieve":
        c = CORPORA[body["proposal"]]
        t = time.time()
        out = [{"q": q, "hits": c.search(q, body.get("k", 8), body.get("pool", 40))} for q in body["queries"]]
        return {"results": out, "ms": (time.time() - t) * 1000}
    raise KeyError(path)

class H(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
            res, code = handle(self.path, body), 200
        except Exception as e:  # noqa: BLE001
            res, code = {"error": f"{type(e).__name__}: {e}"}, 500
        data = json.dumps(res).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    do_GET = do_POST
    def log_message(self, *a): pass

if __name__ == "__main__":
    port = int(os.environ.get("RAG_PORT", "8765"))
    print(f"rag service on 127.0.0.1:{port}", flush=True)  # loopback only: it holds package text
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()

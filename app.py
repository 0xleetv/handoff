"""Handoff launcher for Hugging Face Spaces (gradio SDK, ZeroGPU-compatible).

Starts the PowerContext Server (basic-memory mode) on 127.0.0.1:18080,
creates the demo Scope once, then serves the Handoff frontend on $PORT
through FastAPI. A tiny Gradio app calls launch() in a background thread so
the ZeroGPU runtime starts (Hugging Face's documented pattern for custom
servers), and a small Gradio app is also mounted at /gradio.
"""
import asyncio, json, os, pathlib, re, subprocess, sys, threading, time, urllib.request

import httpx
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

try:
    import spaces  # ZeroGPU runtime on Hugging Face Spaces
    _GPU = spaces.GPU
except Exception:  # not on ZeroGPU: no-op
    _GPU = None

if _GPU is not None:
    @_GPU(duration=10)
    def _zerogpu_stub():
        """Satisfies the ZeroGPU startup check; never called."""
        return None

try:
    import gradio as gr
except Exception:  # gradio is always present on the Spaces runtime
    gr = None

HERE = pathlib.Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT", "7860"))
PC_URL = "http://127.0.0.1:18080"

app = FastAPI()

@app.middleware("http")
async def _no_store(request, call_next):
    resp = await call_next(request)
    if request.url.path in ("/", "/index.html", "/app.js", "/styles.css"):
        resp.headers["Cache-Control"] = "no-store"
    return resp

_pc = httpx.AsyncClient(base_url=PC_URL, timeout=30.0)

@app.post("/pc/{rest:path}")
@app.get("/pc/{rest:path}")
async def pc_proxy(rest: str, request: Request):
    body = await request.body()
    headers = {}
    ct = request.headers.get("content-type")
    if ct:
        headers["content-type"] = ct
    try:
        resp = await _pc.request(request.method, "/" + rest, content=body, headers=headers)
        return Response(content=resp.content, status_code=resp.status_code,
                        media_type=resp.headers.get("content-type", "application/json"))
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=502)

@app.get("/scope.json")
async def scope_json():
    scopefile = HERE / "scope.json"
    for _ in range(240):
        if scopefile.exists():
            return FileResponse(str(scopefile), media_type="application/json",
                                headers={"Cache-Control": "no-store"})
        await asyncio.sleep(0.5)
    return JSONResponse({"error": "scope not ready"}, status_code=503)

# Gradio app mounted BEFORE the catch-all static mount, so /gradio stays reachable.
demo = None
if gr is not None:
    try:
        demo = gr.Blocks()
        with demo:
            gr.Markdown("Handoff API is running.")
    except Exception as e:
        print("gradio demo setup failed:", e, file=sys.stderr)
        demo = None
    if demo is not None:
        app = gr.mount_gradio_app(app, demo, path="/gradio", ssr_mode=False)

app.mount("/", StaticFiles(directory=str(HERE), html=True), name="static")


def _boot_gradio():
    """launch() is what the ZeroGPU runtime hooks to start itself."""
    if demo is None:
        return
    for kwargs in (
        dict(server_name="127.0.0.1", server_port=7861, prevent_thread_lock=True,
             quiet=True, ssr_mode=False, show_error=False),
        dict(server_name="127.0.0.1", server_port=7861, prevent_thread_lock=True, quiet=True),
    ):
        try:
            demo.launch(**kwargs)
            return
        except TypeError:
            continue
        except Exception as e:
            print("gradio launch failed:", e, file=sys.stderr)
            return


def _boot_pc_and_scope():
    pcdir = HERE / ".pc"
    pcdir.mkdir(exist_ok=True)
    envfile = pcdir / "manual.env"
    envfile.write_text(
        "POWERCONTEXT_SERVER_HTTP_HOST=127.0.0.1\n"
        "POWERCONTEXT_SERVER_HTTP_PORT=18080\n"
        "POWERCONTEXT_SERVER_DASHBOARD_ENABLED=true\n"
        "POWERCONTEXT_SERVER_ACCESS_MODE=disabled\n"
    )
    child_env = {**os.environ, "HOME": os.environ.get("HOME", "/tmp"), "LANG": "C.UTF-8"}
    subprocess.Popen(
        ["powercontext", "server", "run", "--env-file", str(envfile)],
        cwd=str(HERE), env=child_env,
        stdout=open(pcdir / "server.log", "w"), stderr=subprocess.STDOUT,
    )
    up = False
    for _ in range(90):
        try:
            urllib.request.urlopen(PC_URL + "/health/live", timeout=2)
            up = True
            break
        except Exception:
            time.sleep(1)
    if not up:
        print("PowerContext server did not come up; see .pc/server.log", file=sys.stderr)
        return
    scopefile = HERE / "scope.json"
    have = None
    if scopefile.exists():
        try:
            have = (json.loads(scopefile.read_text()) or {}).get("scope_id")
        except Exception:
            have = None
    known = False
    if have:
        try:
            with urllib.request.urlopen(PC_URL + "/v1/scopes", timeout=10) as r:
                known = have in r.read().decode()
        except Exception:
            known = False
    if have and known:
        return
    try:
        out = subprocess.run(
            ["powercontext", "scope", "create", "--title", "handoff-demo",
             "--summary", "Handoff app demo scope"],
            cwd=str(HERE),
            env={**child_env, "POWERCONTEXT_CLIENT_SERVER_URL": PC_URL},
            capture_output=True, text=True, timeout=120,
        ).stdout
        m = re.search(r"scp_[A-Za-z0-9]+", out)
        if m:
            scopefile.write_text(json.dumps({"scope_id": m.group(0)}))
    except Exception as e:
        print("scope create failed:", e, file=sys.stderr)


def main():
    threading.Thread(target=_boot_gradio, daemon=True).start()
    threading.Thread(target=_boot_pc_and_scope, daemon=True).start()
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning")


main()

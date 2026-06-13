from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse

app = FastAPI(title="Project Management API")

# Health check endpoint
@app.get("/api/health")
async def health():
    return JSONResponse({"status": "ok"})

# Echo endpoint for testing
@app.post("/api/echo")
async def echo(data: dict):
    return JSONResponse(data)

# Serve static files from frontend build
static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    if (static_dir / "_next").exists():
        app.mount("/_next", StaticFiles(directory=static_dir / "_next"), name="next")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not Found"}, status_code=404)

        index_path = static_dir / "index.html"
        if full_path:
            requested_path = (static_dir / full_path).resolve()
            static_root = static_dir.resolve()
            if static_root in requested_path.parents and requested_path.is_file():
                return FileResponse(requested_path)

        if index_path.exists():
            return FileResponse(index_path)
        return JSONResponse({"detail": "Not Found"}, status_code=404)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)

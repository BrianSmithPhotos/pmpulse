import json
from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse

app = FastAPI(title="Project Management API")

# Health check endpoint
@app.get("/api/health")
async def health():
    return JSONResponse({"status": "ok"})

# Echo endpoint for testing
@app.post("/api/echo")
async def echo(data: dict):
    return JSONResponse(data)

# Serve frontend static files
static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)

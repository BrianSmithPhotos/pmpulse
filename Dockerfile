FROM python:3.12-slim

WORKDIR /app

RUN pip install --no-cache-dir uv

# Copy backend code
COPY backend/requirements.txt .
RUN uv pip install --system --no-cache -r requirements.txt

# Copy frontend static files (will be built in docker-compose or pre-built)
COPY backend/static ./static

# Copy backend code
COPY backend/*.py .

# Create database directory
RUN mkdir -p /app/db

# Expose port
EXPOSE 8000

# Run the app
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

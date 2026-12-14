"""FastAPI application entrypoint.

- Enables CORS using environment configuration
- Registers routers (business logic lives in `backend.routers` and `backend.services`)
- Loads environment variables via python-dotenv
- Adds global error handlers for validation and unexpected errors

Note: Keep business logic out of this module. Implement features in `backend.services`.
"""
import os
import logging
import sys
from typing import List
from urllib.parse import urlsplit, urlunsplit

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from dotenv import load_dotenv

# Load .env into environment early
_backend_dir = os.path.dirname(os.path.abspath(__file__))
_project_root = os.path.dirname(_backend_dir)
if _project_root not in sys.path:
    sys.path.insert(0, _project_root)
load_dotenv(dotenv_path=os.path.join(_backend_dir, '.env'))
load_dotenv(dotenv_path=os.path.join(_project_root, '.env'))

def _configured_log_level() -> int:
    configured = os.getenv('LOG_LEVEL', 'INFO').upper()
    level = getattr(logging, configured, None)
    return level if isinstance(level, int) else logging.INFO


def _configured_port() -> int:
    configured = os.getenv('PORT', '8000')
    try:
        port = int(configured)
    except (TypeError, ValueError) as exc:
        raise ValueError('PORT must be an integer between 1 and 65535.') from exc
    if not 1 <= port <= 65535:
        raise ValueError('PORT must be an integer between 1 and 65535.')
    return port


_raw_log_level = os.getenv('LOG_LEVEL', 'INFO')
LOG_LEVEL = _configured_log_level()
logging.basicConfig(level=LOG_LEVEL)
logger = logging.getLogger('aiqr.backend')
if not isinstance(getattr(logging, _raw_log_level.upper(), None), int):
    logger.warning('Invalid LOG_LEVEL; using INFO.')


def create_app() -> FastAPI:
    app = FastAPI(title='AI Smart QR — API', version='0.1')
    @app.get("/")
    async def home():
        return {
            "message": "AI Smart QR Studio Backend Running"
        }

    @app.get("/health")
    async def health():
        return {"status": "healthy"}
    # Configure CORS
    origins_env = os.getenv('BACKEND_ALLOWED_ORIGINS', '')
    if origins_env:
        origins = [o.strip() for o in origins_env.split(',') if o.strip()]
        origins.extend([
            'http://127.0.0.1:5500',
            'http://localhost:5500',
        ])
        for origin in origins.copy():
            parsed = urlsplit(origin)
            if parsed.hostname == 'localhost':
                loopback_host = f'127.0.0.1:{parsed.port}' if parsed.port else '127.0.0.1'
                origins.append(urlunsplit((parsed.scheme, loopback_host, '', '', '')))
    else:
        # Local frontend development origins documented by the project.
        origins = [
            'https://ai-smart-qr-studio-frontend.vercel.app',
            'http://localhost:3000',
            'http://127.0.0.1:3000',
            'http://localhost:8001',
            'http://127.0.0.1:8001',
            'http://localhost:5500',
            'http://127.0.0.1:5500',
        ]

    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=['GET', 'POST', 'OPTIONS'],
        allow_headers=['Content-Type'],
    )

    # Register routers
    # Routers are thin and delegate to services in backend.services
    from backend.routers import ai, validator, analysis, download

    app.include_router(ai.router)
    app.include_router(validator.router, prefix='/validator', tags=['validator'])
    app.include_router(analysis.router, prefix='/analysis', tags=['analysis'])
    app.include_router(download.router, prefix='/download', tags=['download'])

    # Exception handlers
    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        # Do not log or return the submitted body: it can contain personal data
        # or credentials. Keep only the safe field path and validation code.
        errors = [
            {
                'loc': error.get('loc', ()),
                'type': error.get('type', 'value_error'),
            }
            for error in exc.errors()
        ]
        logger.warning('Request validation failed: %s %s (%d issue(s))', request.method, request.url.path, len(errors))
        return JSONResponse(status_code=422, content={
            'success': False,
            'data': None,
            'error': 'Invalid request',
            'metadata': {'detail': errors},
        })

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException):
        logger.warning('HTTP error: %s %s status=%d', request.method, request.url.path, exc.status_code)
        message = exc.detail if isinstance(exc.detail, str) else 'Request failed'
        return JSONResponse(status_code=exc.status_code, content={
            'success': False,
            'data': None,
            'error': message,
            'metadata': None,
        })

    @app.exception_handler(Exception)
    async def generic_exception_handler(request: Request, exc: Exception):
        logger.exception('Unhandled exception while processing request: %s %s', request.method, request.url)
        return JSONResponse(status_code=500, content={
            'success': False,
            'data': None,
            'error': 'Internal server error',
            'metadata': None,
        })

    return app


app = create_app()

if __name__ == '__main__':
    # Allow running with `python backend/main.py` for quick development
    import uvicorn
    uvicorn.run('backend.main:app', host='0.0.0.0', port=_configured_port(), reload=True)

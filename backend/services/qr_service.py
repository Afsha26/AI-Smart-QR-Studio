"""QR rendering utilities.

Provides async functions to render QR codes to SVG or PNG bytes. Uses
`segno` when available for high-quality QR generation. PNG rendering uses
Pillow if present; otherwise PNG rendering via segno (which may also use
Pillow under the hood).

All heavy CPU or IO-bound operations are executed in a threadpool to avoid
blocking the event loop.
"""
from __future__ import annotations
from typing import Tuple, Optional
import asyncio
from io import BytesIO
import logging
from backend.utils.constants import DEFAULT_ERROR_CORRECTION

logger = logging.getLogger(__name__)

_SUPPORTED_FORMATS = {'png', 'svg'}
_SUPPORTED_OPTIONS = {'border', 'margin', 'scale', 'ecc', 'error'}
_SUPPORTED_ERROR_LEVELS = {'L', 'M', 'Q', 'H'}

try:
    import segno
    _HAS_SEGNO = True
except Exception:
    segno = None
    _HAS_SEGNO = False


async def _run_blocking(func, *args, **kwargs):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, lambda: func(*args, **kwargs))


def _normalize_error_level(error: Optional[str]) -> str:
    """Return a supported ECC level, defaulting to the studio's M setting."""
    if error is None:
        return DEFAULT_ERROR_CORRECTION
    if not isinstance(error, str) or error.strip().upper() not in _SUPPORTED_ERROR_LEVELS:
        raise ValueError('ECC must be one of L, M, Q, or H.')
    return error.strip().upper()


def _integer_option(name: str, value: object, default: int, minimum: int) -> int:
    """Parse an integer rendering option and reject invalid or out-of-range values."""
    if value is None:
        return default
    if isinstance(value, bool):
        raise ValueError(f'{name} must be an integer of at least {minimum}.')
    if isinstance(value, int):
        parsed = value
    elif isinstance(value, str):
        try:
            parsed = int(value.strip())
        except ValueError as exc:
            raise ValueError(f'{name} must be an integer of at least {minimum}.') from exc
    else:
        raise ValueError(f'{name} must be an integer of at least {minimum}.')
    if parsed < minimum:
        raise ValueError(f'{name} must be an integer of at least {minimum}.')
    return parsed


async def generate_svg(payload: str, border: int = 4, scale: int = 1, error: Optional[str] = None) -> bytes:
    """Generate SVG bytes for the given payload.

    Returns raw bytes of the SVG document (UTF-8 encoded).
    """
    if not _HAS_SEGNO:
        raise RuntimeError('segno is required for SVG generation. Install segno in the backend environment.')

    def _make():
        err = _normalize_error_level(error)
        qr = segno.make(payload, error=err, boost_error=False)
        out = BytesIO()
        qr.save(out, kind='svg', xmldecl=True, scale=scale, border=border)
        return out.getvalue()

    return await _run_blocking(_make)


async def generate_png(payload: str, scale: int = 4, border: int = 4, error: Optional[str] = None) -> bytes:
    """Generate PNG bytes for the given payload.

    This uses segno's PNG output which will use Pillow if available. If
    Pillow is not installed, segno still writes PNG via its own routine.
    """
    if not _HAS_SEGNO:
        raise RuntimeError('segno is required for PNG generation. Install segno in the backend environment.')

    def _make():
        err = _normalize_error_level(error)
        qr = segno.make(payload, error=err, boost_error=False)
        out = BytesIO()
        qr.save(out, kind='png', scale=scale, border=border)
        return out.getvalue()

    return await _run_blocking(_make)


async def render(payload: str, fmt: str = 'png', options: Optional[dict] = None) -> Tuple[bytes, str]:
    """Render payload into (bytes, mime_type) depending on `fmt`.

    Supported formats: 'png', 'svg'.
    """
    if not isinstance(fmt, str) or not fmt.strip():
        raise ValueError('Format must be png or svg.')
    fmt = fmt.strip().lower()
    if fmt not in _SUPPORTED_FORMATS:
        raise ValueError('Unsupported format. Choose png or svg.')
    if payload is None or payload == '':
        raise ValueError('Payload must not be empty.')
    if options is None:
        options = {}
    if not isinstance(options, dict):
        raise ValueError('Options must be an object.')
    unsupported_options = set(options) - _SUPPORTED_OPTIONS
    if unsupported_options:
        unsupported = ', '.join(sorted(unsupported_options))
        raise ValueError(f'Unsupported rendering option(s): {unsupported}.')

    border_value = options.get('border')
    if border_value is None:
        border_value = options.get('margin')
    border = _integer_option('Border/margin', border_value, default=4, minimum=0)
    scale = _integer_option('Scale', options.get('scale'), default=(1 if fmt == 'svg' else 4), minimum=1)
    error = options.get('ecc')
    if error is None:
        error = options.get('error')
    error = _normalize_error_level(error)
    if fmt == 'svg':
        data = await generate_svg(payload, border=border, scale=scale, error=error)
        return data, 'image/svg+xml'
    if fmt == 'png':
        data = await generate_png(payload, scale=scale, border=border, error=error)
        return data, 'image/png'
    raise ValueError(f'Unsupported format: {fmt}')

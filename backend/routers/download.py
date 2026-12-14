import logging

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from backend.models.requests import QRDownloadRequest
from backend.services.download_service import render_download as svc_render_download

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post('/')
async def download(req: QRDownloadRequest):
    """Render a QR in the requested format and stream it back as a file.

    The heavy lifting is performed by `backend.services.download_service`.
    """
    fmt = req.format.strip().lower()
    try:
        content, mime = await svc_render_download(req.payload, fmt, req.options or {})
        # content should be bytes-like
        return StreamingResponse(iter([content]), media_type=mime, headers={
            'Content-Disposition': f'attachment; filename="qr.{fmt}"'
        })
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected failure while rendering QR download")
        raise HTTPException(status_code=500, detail='QR rendering failed.') from exc

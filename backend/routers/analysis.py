import logging

from fastapi import APIRouter, HTTPException

from backend.models.requests import QualityAnalysisRequest
from backend.models.responses import QualityResponse
from backend.services.analysis_service import analyze_quality as svc_analyze_quality

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post('/quality', response_model=QualityResponse)
async def quality(payload: QualityAnalysisRequest):
    """Analyze QR payload and design options for scan quality.

    The router remains lightweight and delegates all analysis work to the
    service layer.
    """
    try:
        return await svc_analyze_quality(payload.payload, payload.options or {})
    except (TypeError, ValueError) as exc:
        # The options object is intentionally extensible; translate invalid
        # option values into a client error without returning parser details.
        logger.info("Invalid QR quality analysis option: %s", type(exc).__name__)
        raise HTTPException(status_code=422, detail="Invalid quality analysis options.") from exc
    except Exception as exc:
        logger.exception("Unexpected failure while analyzing QR quality")
        raise HTTPException(status_code=500, detail="QR quality analysis failed. Please try again.") from exc

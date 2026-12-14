import logging
from typing import Any

from fastapi import APIRouter, HTTPException
from backend.models.requests import (
    AIContentRequest,
    AIExplainRequest,
    AIGenerateRequest,
    AIImproveRequest,
    AIThemeRequest,
)
from backend.models.responses import AIContentResponse, AIResponse
from backend.services.ai_service import generate_content as generate_content_service
from backend.services.gemini_service import (
    GeminiAPIError,
    GeminiAuthenticationError,
    GeminiConfigurationError,
    GeminiModelError,
    GeminiQuotaError,
    GeminiResponseError,
    GeminiService,
    GeminiServiceError,
    GeminiTimeoutError,
    GeminiUnavailableError,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ai", tags=["AI"])


def _build_success_response(data: dict[str, Any] | None = None) -> AIResponse:
    return AIResponse(success=True, data=data, error=None)


def _build_error_response(message: str) -> AIResponse:
    return AIResponse(success=False, data=None, error=message)


def _safe_gemini_error_detail(exc: GeminiServiceError) -> str:
    if isinstance(exc, GeminiAuthenticationError):
        return "Gemini authentication failed. Verify GEMINI_API_KEY."
    if isinstance(exc, GeminiQuotaError):
        return "Gemini quota exceeded. Check your account limits or try again later."
    if isinstance(exc, GeminiTimeoutError):
        return "Gemini request timed out. Please try again."
    if isinstance(exc, GeminiModelError):
        return "The configured Gemini model is unavailable. Set GEMINI_MODEL to a supported model."
    if isinstance(exc, GeminiUnavailableError):
        return "Gemini is temporarily unavailable. Please try again later."
    if isinstance(exc, GeminiResponseError):
        return "Gemini returned an invalid response. Please try again."
    if isinstance(exc, GeminiAPIError):
        return "Gemini request failed. Check the backend logs for details."
    return "Gemini service failed. Check the backend logs for details."


def _gemini_error_status(exc: GeminiServiceError) -> int:
    """Translate provider failures into useful gateway/service statuses."""
    if isinstance(exc, GeminiTimeoutError):
        return 504
    if isinstance(exc, (GeminiConfigurationError, GeminiQuotaError, GeminiUnavailableError, GeminiModelError)):
        return 503
    return 502


def _get_gemini_service() -> GeminiService:
    try:
        return GeminiService()
    except GeminiConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/content", response_model=AIContentResponse)
async def content(payload: AIContentRequest) -> dict[str, Any]:
    """Generate QR copy using the existing content service."""
    try:
        return await generate_content_service(payload.prompt, payload.type)
    except Exception as exc:
        logger.exception("Unexpected error while generating QR content")
        raise HTTPException(status_code=500, detail="Unexpected server error") from exc


@router.post("/generate", response_model=AIResponse)
async def generate(payload: AIGenerateRequest) -> AIResponse:
    """Convert a natural-language request into a QR configuration."""
    logger.info("AI generate endpoint called")
    try:
        service = _get_gemini_service()
        data = await service.generate_qr_configuration(payload.prompt)
        logger.info("AI generate endpoint completed")
        return _build_success_response(data)
    except HTTPException:
        raise
    except GeminiServiceError as exc:
        logger.error("Gemini generation failed exception_class=%s", type(exc).__name__)
        raise HTTPException(status_code=_gemini_error_status(exc), detail=_safe_gemini_error_detail(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected error while generating QR configuration")
        raise HTTPException(status_code=500, detail="Unexpected server error") from exc


@router.post("/theme", response_model=AIResponse)
async def theme(payload: AIThemeRequest) -> AIResponse:
    """Suggest a visual theme for a QR code."""
    logger.info("AI theme endpoint called")
    try:
        service = _get_gemini_service()
        data = await service.suggest_theme(payload.prompt)
        logger.info("AI theme endpoint completed")
        return _build_success_response(data)
    except HTTPException:
        raise
    except GeminiServiceError as exc:
        logger.error("Gemini theme generation failed exception_class=%s", type(exc).__name__)
        raise HTTPException(status_code=_gemini_error_status(exc), detail=_safe_gemini_error_detail(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected error while generating theme")
        raise HTTPException(status_code=500, detail="Unexpected server error") from exc


@router.post("/improve", response_model=AIResponse)
async def improve(payload: AIImproveRequest) -> AIResponse:
    """Recommend QR improvements based on an existing configuration."""
    logger.info("AI improve endpoint called")
    try:
        service = _get_gemini_service()
        data = await service.improve_qr({"payload": payload.payload, "style": payload.style})
        logger.info("AI improve endpoint completed")
        return _build_success_response(data)
    except HTTPException:
        raise
    except GeminiServiceError as exc:
        logger.error("Gemini improvement generation failed exception_class=%s", type(exc).__name__)
        raise HTTPException(status_code=_gemini_error_status(exc), detail=_safe_gemini_error_detail(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected error while improving QR")
        raise HTTPException(status_code=500, detail="Unexpected server error") from exc


@router.post("/explain", response_model=AIResponse)
async def explain(payload: AIExplainRequest) -> AIResponse:
    """Explain what a QR code does in simple language."""
    logger.info("AI explain endpoint called")
    try:
        service = _get_gemini_service()
        data = await service.explain_qr(payload.payload)
        logger.info("AI explain endpoint completed")
        return _build_success_response(data)
    except HTTPException:
        raise
    except GeminiServiceError as exc:
        logger.error("Gemini explanation failed exception_class=%s", type(exc).__name__)
        raise HTTPException(status_code=_gemini_error_status(exc), detail=_safe_gemini_error_detail(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected error while explaining QR")
        raise HTTPException(status_code=500, detail="Unexpected server error") from exc

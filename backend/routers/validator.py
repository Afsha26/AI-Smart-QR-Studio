import logging

from fastapi import APIRouter, HTTPException

from backend.models.requests import ValidationRequest
from backend.models.responses import ValidationResponse
from backend.services.validator_service import validate_input

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/", response_model=ValidationResponse)
async def validator(payload: ValidationRequest):
    """
    Validate user input based on the selected QR type.

    All validation logic is handled by
    backend.services.validator_service.
    """
    try:
        result = await validate_input(
            payload.type,
            payload.value
        )
        return result

    except Exception as exc:
        logger.exception("Unexpected failure while validating QR input")
        raise HTTPException(
            status_code=500,
            detail="Input validation failed. Please try again."
        ) from exc

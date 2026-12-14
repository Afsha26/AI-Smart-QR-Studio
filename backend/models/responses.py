"""Pydantic success response contracts used by the API routers."""

from typing import Any

from pydantic import BaseModel


class AIResponse(BaseModel):
    success: bool
    data: dict[str, Any] | None = None
    error: str | None = None
    metadata: dict[str, Any] | None = None


class AIContentResponse(BaseModel):
    title: str
    tagline: str
    cta: str
    content: str


class ValidationResponse(BaseModel):
    valid: bool
    normalized: str | None
    issues: list[str]


class ContrastResponse(BaseModel):
    status: str
    ratio: str


class ModuleSizeResponse(BaseModel):
    status: str
    module_px: float
    recommended_minimum: int


class LogoImpactResponse(BaseModel):
    status: str
    recommended_logo_pct: int


class QualityResponse(BaseModel):
    score: int
    contrast: ContrastResponse
    module: ModuleSizeResponse
    logo: LogoImpactResponse
    recommendations: list[str]

"""Pydantic request contracts used by the API routers."""

from typing import Any

from pydantic import BaseModel, Field


class ValidationRequest(BaseModel):
    type: str
    value: str


class QualityAnalysisRequest(BaseModel):
    payload: str
    options: dict[str, Any] | None = None


class QRDownloadRequest(BaseModel):
    payload: str
    format: str = "png"
    options: dict[str, Any] | None = None


class AIThemeRequest(BaseModel):
    prompt: str = Field(min_length=1)


class AIContentRequest(BaseModel):
    prompt: str = Field(min_length=1)
    type: str = "default"


class AIGenerateRequest(BaseModel):
    prompt: str = Field(min_length=1)


class AIImproveRequest(BaseModel):
    payload: str = Field(min_length=1)
    style: dict[str, Any] = Field(default_factory=dict)


class AIExplainRequest(BaseModel):
    payload: str = Field(min_length=1)

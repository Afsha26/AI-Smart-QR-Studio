from fastapi.testclient import TestClient
import pytest

from backend.main import create_app


def test_request_validation_error_has_safe_consistent_envelope():
    secret = "private-submitted-value"
    response = TestClient(create_app()).post("/validator/", json={"value": secret})

    assert response.status_code == 422
    assert response.json()["success"] is False
    assert response.json()["data"] is None
    assert response.json()["error"] == "Invalid request"
    assert response.json()["metadata"]["detail"][0]["loc"] == ["body", "type"]
    assert secret not in response.text


def test_malformed_json_uses_the_validation_error_envelope():
    response = TestClient(create_app()).post(
        "/analysis/quality",
        content='{"payload":',
        headers={"content-type": "application/json"},
    )

    assert response.status_code == 422
    assert response.json()["success"] is False
    assert response.json()["error"] == "Invalid request"


def test_not_found_uses_the_same_error_envelope():
    response = TestClient(create_app()).get("/not-a-real-endpoint")

    assert response.status_code == 404
    assert response.json() == {
        "success": False,
        "data": None,
        "error": "Not Found",
        "metadata": None,
    }


def test_global_unexpected_exception_handler_returns_safe_error(caplog):
    app = create_app()
    secret = "private-global-error-detail"

    async def fail():
        raise RuntimeError(secret)

    app.add_api_route("/_test/unexpected", fail, methods=["GET"])
    response = TestClient(app, raise_server_exceptions=False).get("/_test/unexpected")

    assert response.status_code == 500
    assert response.json() == {
        "success": False,
        "data": None,
        "error": "Internal server error",
        "metadata": None,
    }
    assert secret not in response.text
    assert secret in caplog.text


def test_validator_success_keeps_its_existing_response_contract():
    response = TestClient(create_app()).post(
        "/validator/",
        json={"type": "url", "value": "https://example.com"},
    )

    assert response.status_code == 200
    assert response.json() == {
        "valid": True,
        "normalized": "https://example.com",
        "issues": [],
    }


def test_quality_success_keeps_its_existing_response_contract():
    response = TestClient(create_app()).post(
        "/analysis/quality",
        json={"payload": "https://example.com", "options": {}},
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"score", "contrast", "module", "logo", "recommendations"}
    assert isinstance(body["score"], int)
    assert set(body["contrast"]) == {"status", "ratio"}
    assert set(body["module"]) == {"status", "module_px", "recommended_minimum"}
    assert set(body["logo"]) == {"status", "recommended_logo_pct"}
    assert isinstance(body["recommendations"], list)


def test_unexpected_validator_failure_is_logged_and_sanitized(monkeypatch, caplog):
    secret = "private-validation-internals"

    async def fail_validation(*_args):
        raise RuntimeError(secret)

    monkeypatch.setattr("backend.routers.validator.validate_input", fail_validation)
    response = TestClient(create_app()).post(
        "/validator/",
        json={"type": "text", "value": "hello"},
    )

    assert response.status_code == 500
    assert response.json() == {
        "success": False,
        "data": None,
        "error": "Input validation failed. Please try again.",
        "metadata": None,
    }
    assert secret not in response.text
    assert secret in caplog.text


@pytest.mark.parametrize("bad_size", ["not-an-integer", []])
def test_invalid_quality_option_returns_client_error_without_parser_details(bad_size):
    response = TestClient(create_app()).post(
        "/analysis/quality",
        json={"payload": "example", "options": {"size": bad_size}},
    )

    assert response.status_code == 422
    assert response.json()["error"] == "Invalid quality analysis options."
    assert "not-an-integer" not in response.text


def test_unexpected_quality_failure_is_logged_and_sanitized(monkeypatch, caplog):
    secret = "private-quality-internals"

    async def fail_analysis(*_args):
        raise RuntimeError(secret)

    monkeypatch.setattr("backend.routers.analysis.svc_analyze_quality", fail_analysis)
    response = TestClient(create_app()).post(
        "/analysis/quality",
        json={"payload": "example", "options": {}},
    )

    assert response.status_code == 500
    assert response.json()["error"] == "QR quality analysis failed. Please try again."
    assert secret not in response.text
    assert secret in caplog.text


def test_unexpected_download_failure_is_logged_and_sanitized(monkeypatch, caplog):
    secret = "private-renderer-internals"

    async def fail_render(*_args):
        raise RuntimeError(secret)

    monkeypatch.setattr("backend.routers.download.svc_render_download", fail_render)
    response = TestClient(create_app()).post(
        "/download/",
        json={"payload": "example", "format": "png"},
    )

    assert response.status_code == 500
    assert response.json()["error"] == "QR rendering failed."
    assert secret not in response.text
    assert secret in caplog.text


def test_quality_options_with_wrong_container_type_return_422():
    response = TestClient(create_app()).post(
        "/analysis/quality",
        json={"payload": "example", "options": []},
    )

    assert response.status_code == 422
    assert response.json()["success"] is False
    assert response.json()["error"] == "Invalid request"


def test_missing_gemini_configuration_returns_safe_service_unavailable(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    response = TestClient(create_app()).post(
        "/ai/theme",
        json={"prompt": "Suggest an ocean theme"},
    )

    assert response.status_code == 503
    assert response.json()["success"] is False
    assert response.json()["data"] is None
    assert "GEMINI_API_KEY" in response.json()["error"]
    assert "private" not in response.text.lower()


def test_invalid_gemini_configuration_returns_service_unavailable(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_TEMPERATURE", "not-a-number")
    response = TestClient(create_app()).post(
        "/ai/theme",
        json={"prompt": "Suggest an ocean theme"},
    )

    assert response.status_code == 503
    assert response.json()["success"] is False
    assert response.json()["error"] == "GEMINI_TEMPERATURE must be a valid number."
    assert "not-a-number" not in response.text


@pytest.mark.parametrize(
    ("provider_error", "expected_status"),
    [
        ("GeminiAuthenticationError", 503),
        ("GeminiTimeoutError", 504),
        ("GeminiQuotaError", 503),
        ("GeminiUnavailableError", 503),
        ("GeminiResponseError", 502),
    ],
)
def test_gemini_provider_failures_use_gateway_statuses(monkeypatch, provider_error, expected_status):
    from backend.services import gemini_service

    error_class = getattr(gemini_service, provider_error)
    secret = "private-provider-detail"

    class FailingGeminiService:
        async def suggest_theme(self, _prompt):
            raise error_class(secret)

    monkeypatch.setattr("backend.routers.ai.GeminiService", FailingGeminiService)
    response = TestClient(create_app()).post(
        "/ai/theme",
        json={"prompt": "Suggest an ocean theme"},
    )

    assert response.status_code == expected_status
    assert response.json()["success"] is False
    assert secret not in response.text


def test_existing_core_api_routes_remain_registered():
    schema = TestClient(create_app()).get("/openapi.json").json()
    paths = schema["paths"]

    assert {
        "/validator/",
        "/analysis/quality",
        "/download/",
        "/ai/content",
        "/ai/generate",
        "/ai/theme",
        "/ai/improve",
        "/ai/explain",
    }.issubset(paths)

    components = schema["components"]["schemas"]
    assert set(components["ValidationRequest"]["properties"]) == {"type", "value"}
    assert set(components["QualityAnalysisRequest"]["properties"]) == {"payload", "options"}
    assert set(components["QRDownloadRequest"]["properties"]) == {"payload", "format", "options"}
    assert set(components["ValidationResponse"]["properties"]) == {"valid", "normalized", "issues"}
    assert set(components["QualityResponse"]["properties"]) == {
        "score", "contrast", "module", "logo", "recommendations"
    }
    assert set(components["AIContentResponse"]["properties"]) == {
        "title", "tagline", "cta", "content"
    }

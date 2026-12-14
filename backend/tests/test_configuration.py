import logging

import pytest

from backend.main import _configured_log_level, _configured_port


@pytest.mark.parametrize(
    ("configured", "expected"),
    [("DEBUG", logging.DEBUG), ("warning", logging.WARNING), ("not-a-level", logging.INFO)],
)
def test_log_level_configuration_uses_safe_fallback(monkeypatch, configured, expected):
    monkeypatch.setenv("LOG_LEVEL", configured)

    assert _configured_log_level() == expected


@pytest.mark.parametrize(("configured", "expected"), [("8000", 8000), ("65535", 65535)])
def test_port_configuration_accepts_valid_port(monkeypatch, configured, expected):
    monkeypatch.setenv("PORT", configured)

    assert _configured_port() == expected


@pytest.mark.parametrize("configured", ["not-a-port", "0", "65536", "-1"])
def test_port_configuration_rejects_invalid_port_clearly(monkeypatch, configured):
    monkeypatch.setenv("PORT", configured)

    with pytest.raises(ValueError, match="PORT must be an integer between 1 and 65535"):
        _configured_port()

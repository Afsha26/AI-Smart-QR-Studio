"""Optional live Gemini smoke test.

Set RUN_GEMINI_INTEGRATION=1 to make an actual provider request. The default
backend test suite must remain offline and must not require a configured key.
"""

import os

import pytest
from dotenv import load_dotenv


@pytest.mark.skipif(
    os.getenv("RUN_GEMINI_INTEGRATION") != "1",
    reason="Set RUN_GEMINI_INTEGRATION=1 to call the live Gemini API.",
)
def test_gemini_provider_smoke():
    load_dotenv()
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        pytest.skip("GEMINI_API_KEY is not configured.")

    from google import genai

    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model=os.getenv("GEMINI_MODEL", "gemini-3.8-flash"),
        contents="Say Hello in one sentence.",
    )

    assert isinstance(response.text, str)
    assert response.text.strip()

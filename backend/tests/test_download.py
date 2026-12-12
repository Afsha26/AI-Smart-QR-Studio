import asyncio
from io import BytesIO
import xml.etree.ElementTree as ET

from fastapi.testclient import TestClient
from PIL import Image
import segno

from backend.main import create_app
from backend.services import qr_service


client = TestClient(create_app())


def _qr_matrix(payload: str, ecc: str):
    return segno.make(payload, error=ecc, boost_error=False).matrix


def test_download_png_is_valid_and_encodes_payload_matrix():
    payload = "https://example.com/qr-download-test"
    border = 2
    scale = 3
    response = client.post(
        "/download/",
        json={
            "payload": payload,
            "format": "png",
            "options": {"border": border, "scale": scale, "ecc": "M"},
        },
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("image/png")
    assert 'filename="qr.png"' in response.headers["content-disposition"]

    image = Image.open(BytesIO(response.content)).convert("RGB")
    matrix = _qr_matrix(payload, "M")
    assert image.size == ((len(matrix[0]) + border * 2) * scale, (len(matrix) + border * 2) * scale)

    # Check each QR module's center pixel against Segno's expected matrix.
    for y, row in enumerate(matrix):
        for x, dark in enumerate(row):
            px = (x + border) * scale + scale // 2
            py = (y + border) * scale + scale // 2
            pixel_is_dark = max(image.getpixel((px, py))) < 128
            assert pixel_is_dark == dark


def test_download_svg_is_valid_and_encodes_payload_matrix():
    payload = "https://example.com/svg-download-test"
    response = client.post(
        "/download/",
        json={
            "payload": payload,
            "format": " SVG ",
            "options": {"margin": 0, "scale": 2, "error": "q"},
        },
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("image/svg+xml")
    assert 'filename="qr.svg"' in response.headers["content-disposition"]

    root = ET.fromstring(response.content)
    assert root.tag.endswith("svg")
    namespace = {"svg": "http://www.w3.org/2000/svg"}
    path = root.find(".//svg:path", namespace)
    assert path is not None
    assert path.attrib.get("d")

    # Segno's SVG path encodes every dark module. Compare against the QR matrix
    # for the same payload and requested ECC; zero margin is preserved here.
    expected = segno.make(payload, error="Q", boost_error=False)
    expected_svg = BytesIO()
    expected.save(expected_svg, kind="svg", xmldecl=True, scale=2, border=0)
    expected_root = ET.fromstring(expected_svg.getvalue())
    expected_path = expected_root.find(".//svg:path", namespace)
    assert path.attrib["d"] == expected_path.attrib["d"]


def test_render_passes_zero_margin_scale_and_ecc_to_renderer(monkeypatch):
    calls = {}

    async def fake_generate_png(payload, scale, border, error):
        calls.update(payload=payload, scale=scale, border=border, error=error)
        return b"png-bytes"

    monkeypatch.setattr(qr_service, "generate_png", fake_generate_png)
    result = asyncio.run(qr_service.render("sample", "PNG", {"margin": 0, "scale": 3, "error": "h"}))

    assert result == (b"png-bytes", "image/png")
    assert calls == {"payload": "sample", "scale": 3, "border": 0, "error": "H"}


def test_invalid_download_options_return_422():
    invalid_requests = [
        {"payload": "data", "format": "gif"},
        {"payload": "", "format": "png"},
        {"payload": "data", "format": "png", "options": {"scale": 0}},
        {"payload": "data", "format": "png", "options": {"margin": -1}},
        {"payload": "data", "format": "png", "options": {"ecc": "Z"}},
        {"payload": "data", "format": "png", "options": {"logo": "data:image/png;base64,..."}},
    ]

    for body in invalid_requests:
        response = client.post("/download/", json=body)
        assert response.status_code == 422, body
        assert response.json()["error"]


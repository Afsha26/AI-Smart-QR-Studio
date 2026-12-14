import asyncio

from backend.services.validator_service import validate_input


def test_vcard_rejects_invalid_optional_email():
    result = asyncio.run(validate_input(
        "vcard",
        "BEGIN:VCARD\nVERSION:3.0\nFN:Asha Rao\nEMAIL:not-an-email\nEND:VCARD",
    ))

    assert result["valid"] is False
    assert "invalid_email" in result["issues"]


def test_vcard_rejects_invalid_optional_phone_and_website():
    result = asyncio.run(validate_input(
        "vcard",
        "BEGIN:VCARD\nVERSION:3.0\nFN:Asha Rao\nTEL:123\nURL:http://localhost\nEND:VCARD",
    ))

    assert result["valid"] is False
    assert "invalid_phone" in result["issues"]
    assert "local_host" in result["issues"]


def test_vcard_accepts_valid_optional_contact_fields_and_unicode_name():
    result = asyncio.run(validate_input(
        "vcard",
        "BEGIN:VCARD\nVERSION:3.0\nFN:आशा Rao\nTEL:+1 (415) 555-0123\nEMAIL:Asha@Example.com\nURL:example.com\nEND:VCARD",
    ))

    assert result["valid"] is True
    assert result["normalized"] == (
        "BEGIN:VCARD\nVERSION:3.0\nFN:आशा Rao\nTEL:+14155550123\n"
        "EMAIL:asha@example.com\nURL:http://example.com\nEND:VCARD"
    )
    assert result["issues"] == []

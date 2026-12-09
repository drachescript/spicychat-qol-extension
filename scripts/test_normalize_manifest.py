import codecs
import json
import tempfile
import unittest
from pathlib import Path
from normalize_manifest import canonical_bytes, normalize


class ManifestFormatTests(unittest.TestCase):
    def test_encodings_and_whitespace(self):
        text = '{ "version" : "0.1.23",\r\n "name": "Café", "permissions": ["storage", "alarms"], "nested": {"flag": true} }'
        expected = (json.dumps(json.loads(text), indent=2, ensure_ascii=False) + "\n").encode()
        for raw in (text.encode(), codecs.BOM_UTF8 + text.encode(),
                    codecs.BOM_UTF16_LE + text.encode("utf-16-le"),
                    codecs.BOM_UTF16_BE + text.encode("utf-16-be")):
            with self.subTest(raw=raw[:12]):
                self.assertEqual(canonical_bytes(raw), expected)
                self.assertEqual(canonical_bytes(expected), expected)
        self.assertEqual(list(json.loads(expected)), ["version", "name", "permissions", "nested"])
        self.assertEqual(json.loads(expected)["permissions"], ["storage", "alarms"])

    def test_refuses_invalid_or_ambiguous_json(self):
        for raw in (b'{"a":1,"a":2}', b'{"nested":{"a":1,"a":2}}',
                    b'{"a":NaN}', b'{"a":1e999}', b'{"a":1,}', b'[]',
                    b'{"a":/* comment */1}', b'{"a":', b'\xff'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                canonical_bytes(raw)

    def test_does_not_fix_semantic_fields(self):
        value = {"version": "0.01.023", "version_name": "legacy", "permissions": ["storage"],
                 "background": {"service_worker": "not-reviewed.js"}}
        self.assertEqual(json.loads(canonical_bytes(json.dumps(value).encode())), value)

    def test_check_and_idempotence(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "manifest.json"
            original = b'{"version":"0.1.23"}'
            p.write_bytes(original)
            with self.assertRaisesRegex(ValueError, "not canonical"):
                normalize(p, check=True)
            self.assertEqual(p.read_bytes(), original)
            self.assertTrue(normalize(p))
            self.assertFalse(normalize(p))
            self.assertFalse(normalize(p, check=True))
            invalid = b'{"version":'
            p.write_bytes(invalid)
            with self.assertRaises(ValueError):
                normalize(p)
            self.assertEqual(p.read_bytes(), invalid)


if __name__ == "__main__":
    unittest.main()

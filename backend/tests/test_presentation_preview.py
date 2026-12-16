"""Presentation previews accept only stored PowerPoint upload identifiers."""
import unittest

from fastapi import HTTPException

from app import main


class PresentationPreviewTests(unittest.TestCase):
    def test_rejects_unsafe_and_missing_presentation_paths(self):
        for filename in ("../secret.pptx", "deck.pptx", "a" * 32 + ".pdf", "a" * 32 + ".PPTX"):
            with self.subTest(filename=filename), self.assertRaises(HTTPException) as response:
                main.get_presentation_preview(filename)
            self.assertEqual(response.exception.status_code, 404)
        with self.assertRaises(HTTPException) as missing:
            main.get_presentation_preview("f" * 32 + ".pptx")
        self.assertEqual(missing.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()

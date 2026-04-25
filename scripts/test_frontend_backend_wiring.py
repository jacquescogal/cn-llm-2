from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]


class FrontendBackendWiringTest(unittest.TestCase):
    def test_backend_accepts_loopback_frontend_origins(self) -> None:
        backend = (ROOT / "backend" / "main.py").read_text()

        self.assertIn("allow_origin_regex", backend)
        self.assertRegex(backend, re.compile(r"localhost\|127\\\.0\\\.0\\\.1"))

    def test_vite_proxies_backend_routes_in_dev(self) -> None:
        config = (ROOT / "frontend" / "vite.config.ts").read_text()

        self.assertIn("proxy:", config)
        self.assertIn('target: "http://localhost:8000"', config)
        self.assertRegex(config, re.compile(r"words\|settings\|stats\|sessions\|review"))

    def test_frontend_uses_relative_api_base_by_default(self) -> None:
        api = (ROOT / "frontend" / "src" / "api.ts").read_text()

        self.assertIn('import.meta.env.VITE_API_BASE || ""', api)
        self.assertNotIn('|| "http://localhost:8000"', api)

    def test_pages_share_api_base_helper_for_direct_fetches(self) -> None:
        for path in [
            ROOT / "frontend" / "src" / "pages" / "CardPage.tsx",
            ROOT / "frontend" / "src" / "pages" / "ReviewPage.tsx",
        ]:
            with self.subTest(path=path.name):
                page = path.read_text()
                self.assertNotIn('http://localhost:8000"', page)
                self.assertIn("API_BASE", page)


if __name__ == "__main__":
    unittest.main()

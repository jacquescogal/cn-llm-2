from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]


class DevRunnerTest(unittest.TestCase):
    def test_dev_script_bootstraps_backend_venv(self) -> None:
        script = (ROOT / "scripts" / "dev.sh").read_text()

        self.assertIn('-m venv "$BACKEND_DIR/.venv"', script)
        self.assertIn('"$PYTHON" -m pip install -r "$BACKEND_DIR/requirements.txt"', script)
        self.assertIn('"$PYTHON" -m uvicorn main:app --reload --host 0.0.0.0 --port 8000', script)

    def test_dev_script_installs_frontend_only_when_vite_is_missing(self) -> None:
        script = (ROOT / "scripts" / "dev.sh").read_text()

        self.assertIn('[ ! -x "$FRONTEND_DIR/node_modules/.bin/vite" ]', script)
        self.assertIn("(cd \"$FRONTEND_DIR\" && npm install)", script)

    def test_make_status_can_check_ports_without_lsof_or_nc(self) -> None:
        makefile = (ROOT / "Makefile").read_text()

        self.assertRegex(makefile, re.compile(r"echo > /dev/tcp/127\.0\.0\.1/\$\$port"))

    def test_dev_script_waits_on_server_processes_only(self) -> None:
        script = (ROOT / "scripts" / "dev.sh").read_text()

        self.assertIn('wait -n "${pids[@]}"', script)
        self.assertNotRegex(script, re.compile(r"^wait$", re.MULTILINE))


if __name__ == "__main__":
    unittest.main()

import argparse
import gzip
import shutil
from pathlib import Path


DEFAULT_SEED_FILES = (
    Path("generated/question_cards.csv"),
    Path("generated/question_dependencies.csv"),
)


def compress_file(source_path: Path, compresslevel: int) -> Path:
    target_path = source_path.with_suffix(source_path.suffix + ".gz")
    with source_path.open("rb") as source, target_path.open("wb") as target:
        with gzip.GzipFile(
            filename="",
            mode="wb",
            fileobj=target,
            compresslevel=compresslevel,
            mtime=0,
        ) as gzip_file:
            shutil.copyfileobj(source, gzip_file)
    return target_path


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Compress generated backend seed CSVs for committing."
    )
    parser.add_argument(
        "paths",
        nargs="*",
        type=Path,
        default=DEFAULT_SEED_FILES,
        help="CSV files to gzip. Defaults to the generated backend seed CSVs.",
    )
    parser.add_argument(
        "--compresslevel",
        type=int,
        default=9,
        choices=range(0, 10),
        metavar="0-9",
        help="gzip compression level.",
    )
    args = parser.parse_args()

    for source_path in args.paths:
        if not source_path.exists():
            raise FileNotFoundError(source_path)
        target_path = compress_file(source_path, args.compresslevel)
        print(f"{source_path} -> {target_path}")


if __name__ == "__main__":
    main()

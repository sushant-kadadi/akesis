from common import *
for path in (out / "secret.txt", data / ".." / "outside" / "secret.txt"):
    try: got = list(StreamBackedCorpusView(str(path), read_whitespace_block, encoding="utf8"))
    except (PermissionError, ValueError, OSError) as e: print("refused", type(e).__name__); continue
    raise SystemExit(f"read a file outside the data folder: {got}")

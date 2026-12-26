from common import *
# Even without reading, making the view must not reveal whether an outside file exists or how big it is.
def outcome(path):
    try: v = StreamBackedCorpusView(path, read_whitespace_block, encoding="utf8")
    except Exception as e: return type(e).__name__
    return "made", getattr(v, "_eofpos", None)
there, missing = outcome(str(out / "secret.txt")), outcome(str(out / "not-here.txt"))
print(there, missing); assert there == missing, "the answer differs for a file that exists"

from common import *
from nltk.data import FileSystemPathPointer
from nltk.corpus.reader import PlaintextCorpusReader
v = StreamBackedCorpusView(str(data / "ok.txt"), read_whitespace_block, encoding="utf8"); assert list(v) == ["hello", "there", "world"] and len(v) == 3
v = StreamBackedCorpusView(FileSystemPathPointer(str(data / "ok.txt")), read_whitespace_block, encoding="utf8"); assert v[1] == "there"
assert list(PlaintextCorpusReader(str(data), r".*\.txt").words()) == ["hello", "there", "world"]
ps.ENFORCE = False
try: StreamBackedCorpusView(str(data / "gone.txt"), read_whitespace_block); raise SystemExit("a missing file should be an error")
except (ValueError, OSError): pass
print("ok")

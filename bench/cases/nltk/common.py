import os, pathlib, sys, tempfile
base = pathlib.Path(tempfile.mkdtemp()).resolve(); data = base / "data"; out = base / "outside"; data.mkdir(); out.mkdir()
# The library treats the system's temporary folder as allowed, so point it at the data folder.
os.environ["NLTK_DATA"] = str(data); os.environ["TMPDIR"] = str(data); tempfile.tempdir = str(data); os.environ["HOME"] = str(data)
import nltk, nltk.data, nltk.pathsec as ps
nltk.data.path[:] = [str(data)]; ps.ENFORCE = True
from nltk.corpus.reader.util import StreamBackedCorpusView, read_line_block, read_whitespace_block
(out / "secret.txt").write_text("private words\n"); (data / "ok.txt").write_text("hello there world\n")

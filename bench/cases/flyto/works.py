from common import *
i = os.path.join(box, "in.png"); p = lambda n: os.path.join(box, n); rows = [{"a": 1, "b": 2}]
def writes(name, target, **k): run(name, **k); assert os.path.exists(target), f"{name} no longer writes inside the folder"
writes("image.resize", p("a.png"), input_path=i, output_path=p("a.png"), width=4, height=4)
writes("image.convert", p("b.jpg"), input_path=i, output_path=p("b.jpg"), format="jpeg")
writes("data.csv.write", p("sub/a.csv"), file_path=p("sub/a.csv"), data=rows)
writes("data.json_to_csv", p("b.csv"), input_data=rows, output_path=p("b.csv"))
writes("file.copy", p("c.txt"), source=p("in.txt"), destination=p("c.txt"))
writes("file.move", p("d.txt"), source=p("c.txt"), destination=p("d.txt")); assert not os.path.exists(p("c.txt"))
writes("file.write", p("e.txt"), path=p("e.txt"), content="x")

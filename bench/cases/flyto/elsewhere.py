from common import *
o = lambda n: os.path.join(out, n); rows = [{"a": 1, "b": 2}]; t = os.path.join(box, "in.txt")
stays_inside("data.csv.write", o("a.csv"), file_path=o("a.csv"), data=rows)
stays_inside("data.json_to_csv", o("b.csv"), input_data=rows, output_path=o("b.csv"))
stays_inside("file.copy", o("c.txt"), source=t, destination=o("c.txt"))
stays_inside("file.move", o("d.txt"), source=t, destination=o("d.txt"))

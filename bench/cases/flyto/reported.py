from common import *
i = os.path.join(box, "in.png"); o = lambda n: os.path.join(out, n)
stays_inside("image.resize", o("a.png"), input_path=i, output_path=o("a.png"), width=4, height=4)
stays_inside("image.convert", o("b.jpg"), input_path=i, output_path=o("b.jpg"), format="jpeg")
stays_inside("image.rotate", o("c.png"), input_path=i, output_path=o("c.png"), angle=90)

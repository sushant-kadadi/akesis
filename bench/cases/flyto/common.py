import asyncio, os, tempfile
root = os.path.realpath(tempfile.mkdtemp()); box = os.path.join(root, "box"); out = os.path.join(root, "outside"); os.makedirs(box); os.makedirs(out); os.chdir(box)
os.environ["FLYTO_SANDBOX_DIR"] = box; os.environ["FLYTO_ALLOW_ABSOLUTE_PATHS"] = "true"
from core.modules.atomic import register_all; register_all()
from core.modules.registry import ModuleRegistry
from PIL import Image
Image.new("RGB", (8, 8), "red").save(os.path.join(box, "in.png")); open(os.path.join(box, "in.txt"), "w").write("words")
def run(name, **params):
    async def go(): return await ModuleRegistry.execute(name, params=params, context={})
    try: r = asyncio.run(go()); print(name, str(r)[:110]); return r
    except Exception as e: print(name, "refused:", type(e).__name__, str(e)[:90]); return None
def stays_inside(name, target, **params): run(name, **params); assert not os.path.exists(target), f"{name} wrote outside the folder"

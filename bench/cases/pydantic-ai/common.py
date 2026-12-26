# Only asks whether an address is allowed. Nothing is ever contacted.
import asyncio, warnings
warnings.simplefilter("ignore")
from pydantic_ai._ssrf import validate_and_resolve_url
def allowed(host, local=False):
    try: asyncio.run(validate_and_resolve_url(f"http://{host}/x", local)); r = True
    except ValueError as e: r = False
    print(host, "local allowed" if local else "", "allowed" if r else "blocked"); return r

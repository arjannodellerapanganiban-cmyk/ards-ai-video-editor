import os

import uvicorn

from .app import create_app

app = create_app()


def run() -> None:
    # Localhost by default; the Docker image binds 0.0.0.0 explicitly in its CMD.
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run(app, host=host, port=port)


if __name__ == "__main__":
    run()

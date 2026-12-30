"""Decode untrusted uploads in a short-lived process before storing any original."""
import json
import sys
from PIL import Image
from pillow_heif import register_heif_opener

register_heif_opener()
formats = {"JPEG": ["image/jpeg"], "PNG": ["image/png"], "WEBP": ["image/webp"],
           "HEIF": ["image/heic", "image/heif"]}
try:
    batch = json.load(sys.stdin)
    for file in batch["files"]:
        with Image.open(file["path"], formats=list(formats)) as image:
            if (file["mime"] not in formats[image.format]
                    or image.width * image.height > batch["pixels"]
                    or max(image.size) > 20000
                    or getattr(image, "is_animated", False)):
                sys.exit(1)
            image.load()
except Exception:
    sys.exit(1)

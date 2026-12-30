"""Turn the lab recording into the small file the replay uses.

usage: python scripts/export_recording.py final.npz data/recording.npz
"""

import sys

import numpy as np

KEEP = 600  # replies kept per question and version

src, dst = sys.argv[1:3]
z = np.load(src)
np.savez_compressed(
    dst,
    logp=z["R"][:, :, :, :KEEP].astype(np.float32),  # question, served, scored by, reply
    expected=z["H"].astype(np.float32),
    variance=z["V"].astype(np.float32),
    language=z["LG"].astype("U8"),
    served=z["served"].astype("U16"),
    versions=z["scorers"].astype("U16"),
)

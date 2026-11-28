"""Compatibility launcher: all entry points now start the authoritative duel server."""
import os,sys
from pathlib import Path
server=Path(__file__).with_suffix('.mjs')
os.execvp('node',['node',str(server),*sys.argv[1:]])

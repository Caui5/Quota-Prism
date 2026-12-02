#!/usr/bin/env python3
from pathlib import Path
import shutil,struct,subprocess,tempfile
root=Path(__file__).resolve().parents[1];assets=root/'assets'
subprocess.run(['xcrun','swift',str(root/'native/Icon.swift'),str(assets/'icon.png')],check=True)
with tempfile.TemporaryDirectory(prefix='quota-prism-icon-') as directory:
 iconset=Path(directory)/'Prism.iconset';iconset.mkdir()
 for logical in [16,32,128,256,512]:
  for scale in [1,2]:
   pixels=logical*scale;name=f'icon_{logical}x{logical}'+('@2x' if scale==2 else '')+'.png'
   subprocess.run(['sips','-z',str(pixels),str(pixels),str(assets/'icon.png'),'--out',str(iconset/name)],check=True,stdout=subprocess.DEVNULL)
 subprocess.run(['iconutil','-c','icns',str(iconset),'-o',str(assets/'icon.icns')],check=True)
 small=Path(directory)/'icon.png'
 subprocess.run(['sips','-z','256','256',str(assets/'icon.png'),'--out',str(small)],check=True,stdout=subprocess.DEVNULL)
 png=small.read_bytes();(assets/'icon.ico').write_bytes(struct.pack('<HHH',0,1,1)+struct.pack('<BBBBHHII',0,0,0,0,1,32,len(png),22)+png)
print('Generated Quota Prism PNG / ICNS / ICO')

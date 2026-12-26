"""Cut Noto Sans TC down to the characters the program uses plus the 5401 common ones (Big5 level 1).
Needs fonttools and brotli: python scripts/subset-font.py NotoSansTC[wght].ttf apps/web/assets/noto-sans-tc.woff2"""
import pathlib,sys
from fontTools import subset,ttLib
from fontTools.varLib import instancer
root=pathlib.Path(__file__).resolve().parent.parent
used={c for d in ('apps','packages') for f in (root/d).rglob('*.ts') for c in f.read_text('utf-8')}
common={bytes((a,b)).decode('big5') for a in range(0xA4,0xC7) for b in (*range(0x40,0x7F),*range(0xA1,0xFF)) if a<0xC6 or b<0x7F}
marks=set('，。、；：？！「」『』（）《》〈〉…—～・％　')
take={ord(c) for c in (used|marks|common) if ord(c)>0x2FFF or c in '…—'}
if '--used' in sys.argv: take={ord(c) for c in used|marks if ord(c)>0x2FFF or c in '…—'}
font=ttLib.TTFont(sys.argv[1])
o=subset.Options(flavor='woff2',layout_features=[],hinting=False,name_IDs=[0,1,2,13,14],notdef_outline=True)
s=subset.Subsetter(o);s.populate(unicodes=take);s.subset(font)
font=instancer.instantiateVariableFont(font,{'wght':(400,700)});subset.save_font(font,sys.argv[2],o)
print(len(take),'characters',pathlib.Path(sys.argv[2]).stat().st_size,'bytes')

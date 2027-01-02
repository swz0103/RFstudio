"""Independent normalized ABCD model used only for real measured comparisons."""
import numpy as np
def model(q,f):
 o=q['offset'];p=q['parametersSI'];z=q['referenceZ0'];t=o['delayPs']*1e-12;w=2*np.pi*f
 if t:
  R=o['lossGohmPerS']*1e9*t*np.sqrt(f/1e9);series=R+1j*w*(t*o['offsetZ0']+R/w);shunt=1j*w*t/o['offsetZ0']
  g=np.sqrt(series*shunt);zc=np.sqrt(series/shunt);A=np.cosh(g);B=zc/z*np.sinh(g);C=z/zc*np.sinh(g)
 else:
  A=np.ones(len(f),complex);B=np.zeros(len(f),complex);C=B.copy()
 if q['kind']=='thru':
  den=2*A+B+C;s=np.empty((len(f),2,2),complex);s[:,0,0]=s[:,1,1]=(B-C)/den;s[:,0,1]=s[:,1,0]=2/den;return s
 if q['kind']=='load':
  v=p['loadRealOhm']+1j*(p['loadImagOhm']+w*p.get('loadHenries',0));r=(v-z)/(v+z)
 else:
  prefix='C' if q['kind']=='open' else 'L';v=np.polynomial.polynomial.polyval(f,[p[prefix+str(i)] for i in range(4)])
  u=1j*w*v*(z if prefix=='C' else 1/z);r=(1-u)/(1+u) if prefix=='C' else (u-1)/(1+u)
 vi=A*(1+r)+B*(1-r);ii=C*(1+r)+A*(1-r)
 return ((vi-ii)/(vi+ii))[:,None,None]

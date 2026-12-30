import json,math
try: import numpy as np
except ImportError: raise SystemExit("no numpy")
t=1
def bulk(k,m,t2):
    a1,a2=np.array([1,0]),np.array([.5,3**.5/2])
    x,y=k@a1,k@a2
    f=1+np.exp(-1j*x)+np.exp(-1j*y)
    h=-2*t2*(np.sin(x)-np.sin(y)+np.sin(y-x))
    return -t*f, m+h
def E(k,m,t2):
    f,d=bulk(k,m,t2); return math.sqrt(abs(f)**2+d**2)
a1,a2=np.array([1,0]),np.array([.5,3**.5/2]); B=2*np.pi*np.linalg.inv(np.array([a1,a2])).T
def gap(m,t2,n=120):  # n multiple of 3 contains K
    return 2*min(E(i/n*B[0]+j/n*B[1],m,t2) for i in range(n) for j in range(n))
def chern(m,t2,n=30):
    u=np.empty((n,n,2),complex)
    for i in range(n):
        for j in range(n):
            f,d=bulk((i+.5)/n*B[0]+(j+.5)/n*B[1],m,t2)
            u[i,j]=np.linalg.eigh(np.array([[d,f],[np.conj(f),-d]]))[1][:,0]
    s=0
    for i in range(n):
        for j in range(n):
            p=[u[i,j],u[(i+1)%n,j],u[(i+1)%n,(j+1)%n],u[i,(j+1)%n]]
            z=1
            for q in range(4): z*=np.vdot(p[q],p[(q+1)%4])
            s+=np.angle(z)
    return s/2/np.pi
def ribbon(k,m,t2,N):
    H=np.zeros((2*N,2*N),complex)
    # sites A(n)=2n,B(n)=2n+1 ; c_A(R)^† c_B(R-..)
    for n in range(N):
        A,b=2*n,2*n+1
        H[A,b]+=-t*(1+np.exp(-1j*k)); 
        if n: H[A,b-2]+=-t
        for s,o in((1,A),(-1,b)):
            H[o,o]+=s*(m-2*t2*np.sin(k))/2
            if n+1<N:
                # hops +a2 (sign -), a2-a1 (sign +): i t2 s e^{ik.b} c†(R)c(R+b)
                H[o,o+2]+=s*1j*t2*(-1+np.exp(-1j*k))
    return np.linalg.eigvalsh(H+H.conj().T-0) if True else 0
# diagonal was halved and off-diagonals added once, so H+H† is right
N=16
print('gap 0,0',gap(0,0),'m',[(m,round(gap(m,0),4)) for m in(.05,.1,.15,.2)],'t2',[(x,round(gap(0,x),4),round(6*3**.5*x,4)) for x in(.02,.05)])
print('chern',chern(0,.05),chern(.1,0),chern(.2,.05),chern(.3,.05), 3*3**.5*.05)
print('both',[(round(m,3),round(gap(m,.05),4)) for m in np.linspace(0,.5,11)])
ks=np.linspace(0,2*np.pi,61)
e=np.array([ribbon(k,0,.05,N) for k in ks])
print('mid bands at pi',e[30,14:18],'width max',e.max(), 'gap at k where edge', (e[:,16]-e[:,15]).min())
json.dump([[round(float(v),3) for v in e[:,b]] for b in range(2*N)],open('ribbon.json','w'),separators=(',',':'))
for n in (10,20,30,31,40): print(n, round(gap(0.05,0,n),4))

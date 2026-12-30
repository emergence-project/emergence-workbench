import cmath,math
t1=1.2;m=.05
def g(a,b): return 2*math.sqrt(abs(t1+cmath.exp(-2j*math.pi*a)+cmath.exp(-2j*math.pi*b))**2+m*m)
def grid(n,s=0): return min(g((i+s)/n,(j+s)/n) for i in range(n) for j in range(n))
def zoom(n,L,r=2):
    ca=cb=.5;w=1.0;pts=0
    for l in range(L):
        best=None
        for i in range(n):
            for j in range(n):
                a=ca-w/2+w*(i+.5)/n;b=cb-w/2+w*(j+.5)/n;v=g(a,b);pts+=1
                if best is None or v<best[0]:best=(v,a,b)
        _,ca,cb=best;w=w*r/n
    return best[0],pts
for n in(20,30,31,60,120):print('grid',n,n*n,round(grid(n)-.1,5),round(grid(n,.5)-.1,5))
for n,L in((21,2),(17,3),(15,4),(10,4),(12,3),(8,4),(8,5)):v,p=zoom(n,L);print('zoom',n,L,p,round(v-.1,6))
for t in(1.0,1.1,1.3,1.4):
    t1=t;print(t,round(grid(30)-.1,5),[ (n,L,round(zoom(n,L)[0]-.1,6)) for n,L in((15,4),(10,4),(8,5))])
P=lambda n:n>1 and all(n%d for d in range(2,int(n**.5)+1))
r=sorted(((sum(P(n*n+n+c) for n in range(1000)),c) for c in range(1,301,2)),reverse=True);print(r[:8],r[len(r)//2])
def run(c):
    n=0
    while P(n*n+n+c):n+=1
    return n
print([(c,run(c)) for c in range(2,2000) if run(c)>=c-1],sorted(((run(c),c) for c in range(2,2000)),reverse=True)[:8], [ (c,sum(P(n*n+n+c) for n in range(1000))) for c in(41,17,11,5,3)])

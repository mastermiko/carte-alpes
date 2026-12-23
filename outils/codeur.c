// Codeur Golomb-Rice adaptatif des dalles de relief (259 x 259 altitudes, plus un masque d'eau 257 x 257).
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <math.h>
#define NX 32769
#define NY 20481
#define T 259
static int nx[16],ny[16];
static uint8_t buf[1<<20];static size_t bp;static uint32_t acc;static int nb;
static inline void put(uint32_t v,int n){while(n>0){int t=n>8?8:n;uint32_t p=(v>>(n-t))&((1u<<t)-1);acc=(acc<<t)|p;nb+=t;n-=t;while(nb>=8){buf[bp++]=acc>>(nb-8);nb-=8;acc&=(1u<<nb)-1;}}}
static void flush_(){if(nb){put(0,8-nb);} }
static inline int ctxq(int g){return g<1?0:g<3?1:g<5?2:g<8?3:g<12?4:g<18?5:g<28?6:g<44?7:8;}
static void gamma_(uint32_t v){int n=31-__builtin_clz(v);put(0,n);put(v,n+1);}
static int V[T][T];static float TH[T*T];static uint8_t TW[257*257];
static size_t encode(int l,int tx,int ty,float q){
 bp=0;acc=0;nb=0;int w=nx[l],h=ny[l];
 int wat=0;
 for(int j=0;j<T;j++)for(int i=0;i<T;i++){int X=tx*256+i-1,Y=ty*256+j-1;X=X<0?0:X>=w?w-1:X;Y=Y<0?0:Y>=h?h-1:Y;V[j][i]=lrintf(TH[j*T+i]/q);if(i&&j&&i<T-1&&j<T-1)wat|=TW[(j-1)*257+i-1];}
 buf[bp++]=(uint8_t)lrintf(q*10);buf[bp++]=wat;
 int A[9],N[9];for(int k=0;k<9;k++){A[k]=4;N[k]=1;}
 for(int j=0;j<T;j++)for(int i=0;i<T;i++){
  int a=i?V[j][i-1]:j?V[j-1][i]:0,b=j?V[j-1][i]:a,c=(i&&j)?V[j-1][i-1]:b,d=(j&&i<T-1)?V[j-1][i+1]:b;
  int mx=a>b?a:b,mn=a<b?a:b,p=c>=mx?mn:c<=mn?mx:a+b-c;
  // mélange avec prédicteur plan lissé
  int p2=a+b-c, p3=(3*(a+b)-2*c+2)>>2; (void)p2; p=(p+p3)>>1;
  int e=V[j][i]-p;uint32_t u=e>=0?2*e:-2*e-1;int cx=ctxq(abs(d-b)+abs(b-c)+abs(c-a));
  int k=0;while((N[cx]<<k)<A[cx])k++;
  uint32_t z=u>>k;if(z<20){put(1,z+1);if(k)put(u&((1u<<k)-1),k);}else{put(0,20);put(u,16);}
  A[cx]+=u>>1;N[cx]++;if(N[cx]>=64){A[cx]>>=1;N[cx]>>=1;}
 }
 if(wat){int cur=0;uint32_t run=0;for(int j=0;j<257;j++)for(int i=0;i<257;i++){int X=tx*256+i,Y=ty*256+j;X=X>=w?w-1:X;Y=Y>=h?h-1:Y;int v=TW[j*257+i];if(v==cur)run++;else{gamma_(run+1);cur=v;run=1;}}gamma_(run+1);}
 flush_();return bp;}
int main(int n,char**a){ /* fichiers : donnees liste index dossier */
  if(n<5)return 2;int z,x,y;float q;char id[64],p[512];FILE*in=fopen(a[1],"rb"),*ls=fopen(a[2],"r"),*ix=fopen(a[3],"w");if(!in||!ls||!ix)return 2;
  while(fscanf(ls,"%d %d %d %f %40[a-z0-9_]",&z,&x,&y,&q,id)==5){
    if(z<0||z>15||fread(TH,4,T*T,in)!=T*T||fread(TW,1,257*257,in)!=257*257)return 1;
    nx[z]=1<<20;ny[z]=1<<20;size_t k=encode(z,x,y,q);snprintf(p,sizeof p,"%s/%s.bin",a[4],id);FILE*o=fopen(p,"ab");if(!o)return 2;fseek(o,0,2);long off=ftell(o);fwrite(buf,1,k,o);fclose(o);
    fprintf(ix,"%s %d %d %d %ld %zu\n",id,z,x,y,off,k);}
  fclose(ix);return 0;}

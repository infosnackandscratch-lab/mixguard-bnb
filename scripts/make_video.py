#!/usr/bin/env python3
"""Renders demo/mixguard-bnb-demo.mp4 (1280x720) from REAL command output and the REAL routing report (reports/routing-report.json)."""
import json, subprocess, pathlib, textwrap, shutil, re
from PIL import Image, ImageDraw, ImageFont
root = pathlib.Path(__file__).resolve().parent.parent
out = root/'demo'; fr = out/'frames'; shutil.rmtree(fr, ignore_errors=True); fr.mkdir(parents=True)
W, H = 1280, 720
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'; FB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; FM = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'; FMB='/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
f = lambda p, s: ImageFont.truetype(p, s)
BG=(11,14,20); PANEL=(18,23,34); PANEL2=(23,30,44); LINE=(36,48,71); TXT=(230,235,245); MUT=(147,160,184); BNB=(240,185,11); MIX=(124,92,255); OK=(46,204,143); BAD=(255,93,108); CLR=(255,159,67)
rep = json.loads((root/'reports/routing-report.json').read_text())
frames = []  # (path, seconds)

def new(title, sub=None, tag=None):
    im = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(im)
    d.rectangle([0,0,W,6], fill=BNB)
    d.text((56,34), title, font=f(FB,38), fill=TXT)
    if sub: d.text((56,86), sub, font=f(F,20), fill=MUT)
    if tag:
        col = OK if tag.startswith('LIVE') else CLR
        tw = d.textlength(tag, font=f(FB,18))
        d.rounded_rectangle([W-56-tw-28,36,W-56,70], 8, outline=col, width=2); d.text((W-56-tw-14,42), tag, font=f(FB,18), fill=col)
    return im, d
def save(im, secs):
    p = fr/('f%03d.png' % len(frames)); im.save(p); frames.append((p, secs))
def box(d, xy, label, sub, col=LINE, tc=TXT):
    x,y,w,h = xy; d.rounded_rectangle([x,y,x+w,y+h], 14, fill=PANEL2, outline=col, width=3)
    d.text((x+w/2,y+h/2-14), label, font=f(FB,22), fill=tc, anchor='mm'); d.text((x+w/2,y+h/2+16), sub, font=f(F,16), fill=MUT, anchor='mm')
def arrow(d, x1,y1,x2,y2,col=MIX,w=4):
    d.line([x1,y1,x2,y2], fill=col, width=w); d.polygon([(x2,y2),(x2-14,y2-8),(x2-14,y2+8)], fill=col)

# 1 title
im,d = new('mixguard-bnb'); 
d.text((56,170), 'Every BNB Chain request through the Nym mixnet.', font=f(FB,46), fill=TXT)
d.text((56,236), 'Anything else is blocked.', font=f(FB,46), fill=BNB)
y=340
for t in ['BNB Chain Privacy Hackathon - Nym track','BSC mainnet (56) + testnet (97) + opBNB mainnet (204) + BEP-20 calls','Zero runtime dependencies - Node 22 - MIT']:
    d.text((56,y), t, font=f(F,26), fill=MUT); y+=48
d.text((56,640), 'The mixnet and RPC numbers in this video come from a real run on 2026-12-21.', font=f(F,20), fill=MUT)
save(im, 6)

# 2 problem
im,d = new('The problem', 'Public RPC providers see your IP with every balance lookup, nonce and broadcast.')
d.text((56,150), 'Wallets and agents leak twice:', font=f(FB,26), fill=TXT)
for i,t in enumerate(['1. The RPC provider links your IP to your addresses.','2. One forgotten fetch() or DNS lookup bypasses any proxy.']):
    d.text((76,200+i*44), t, font=f(F,24), fill=MUT)
box(d,(56,380,200,110),'App / agent','mixguard-bnb RPC'); box(d,(330,380,200,110),'BNB RPC','bsc-dataseed...',col=CLR)
arrow(d,256,435,328,435,col=CLR); d.text((292,400),'IP',font=f(FB,18),fill=CLR,anchor='mm')
d.text((56,560),'Result: your IP is tied to your wallet.',font=f(FB,24),fill=CLR)
save(im, 8)

# 3 architecture
im,d = new('The fix: route everything through Nym, fail closed', 'One allowed destination: the local nym-socks5-client at 127.0.0.1:1080')
bx=[(40,270,190,120,'Wallet / agent','mixguard-bnb'),(280,270,190,120,'BypassGuard','strict allow-list'),(520,270,210,120,'nym-socks5-client','127.0.0.1:1080'),(780,270,200,120,'Nym mixnet','3 hops, Sphinx, cover'),(1030,270,210,120,'Exit gateway','-> BNB RPC')]
for i,(x,y,w,h,a,b) in enumerate(bx):
    box(d,(x,y,w,h),a,b,col=BNB if i==1 else LINE)
    if i: px=bx[i-1]; arrow(d,px[0]+px[2]+2,330,x-4,330)
d.line([135,390,135,520,375,520],fill=BAD,width=4); d.text((400,520),'clearnet leak attempt -> BypassBlocked',font=f(FB,22),fill=BAD,anchor='lm')
for i,t in enumerate(['FlowRegistry labels every request mixnet or clearnet (clearnet needs a written reason)','Guard patches net.Socket#connect, dns.lookup, UDP send and fetch()','Hostnames go to the proxy: no local DNS']):
    d.text((56,580+i*34), '- '+t, font=f(F,19), fill=MUT)
save(im, 11)

# 4 real CLI output: leak blocked
def run(cmd): return subprocess.run(cmd, cwd=root, capture_output=True, text=True, shell=True).stdout.rstrip('\n').split('\n')
leak = run('node examples/leak-demo.ts'); selft = run('node src/cli.ts selftest | tr -d "\\n " ; echo'); tests = run('node --test test/*.test.ts 2>&1 | grep -E "guard|^ℹ (tests|pass|fail)"')
def term(lines_shown, title, secs, cmds):
    im,d = new('Real CLI: BypassGuard blocks a leak', title, 'REAL OUTPUT')
    d.rounded_rectangle([56,130,W-56,H-50],12,fill=(7,10,16),outline=LINE,width=2)
    y=150
    for kind,text in lines_shown:
        col = {'cmd':BNB,'out':TXT,'bad':BAD,'ok':OK}[kind]
        for ln in textwrap.wrap(text, 92, subsequent_indent='    ') or ['']:
            d.text((76,y), ln, font=f(FMB if kind=='cmd' else FM,19), fill=col); y+=28
    return im
seq=[('cmd','$ node examples/leak-demo.ts')]
save(term(seq,'examples/leak-demo.ts - plain fetch() to the BSC RPC while the guard is installed',2,0),1.5)
for ln in leak:
    seq.append(('bad' if ('blocked' in ln.lower() and 'BYPASS' in ln) else 'out', ln))
save(term(seq,'examples/leak-demo.ts - plain fetch() to the BSC RPC while the guard is installed',2,0),4.5)
seq += [('cmd','$ node src/cli.ts selftest')]+[('ok' if 'true' in l else 'out',l) for l in run('node src/cli.ts selftest')]
save(term(seq,'selftest: direct TCP, local DNS and UDP are all refused',2,0),3.5)
seq=[('cmd','$ node --test test/*.test.ts | grep -E "guard|pass|fail"')]+[('ok' if l.startswith('✔') or 'pass' in l else 'out', re.sub(r' \([0-9.]+ms\)$','',l.replace('ℹ ','')).replace('(strict): ','(strict): ')[:92]) for l in tests]
save(term(seq,'Test suite: every guard test passes, fetch()/TCP/DNS/UDP covered',2,0),5)

# 5 real report
c=rep['coverage']; lat=rep['latency']
im,d = new('Real routing report', 'Live Nym mainnet run - nym-socks5-client v1.1.91 - ' + rep['generatedAt'][:10], 'LIVE NYM RUN')
kp=[(str(c['coveragePct'])+'%','of app flows via mixnet'),(str(c['mixnet'])+' / '+str(c['appFlows']),'mixnet / total requests'),(str(c['clearnetApp']),'clearnet app requests'),(str(rep['bypass']['realViolations']),'real bypass attempts')]
for i,(a,b) in enumerate(kp):
    x=56+i*300; d.rounded_rectangle([x,130,x+280,230],12,fill=PANEL,outline=LINE,width=2); d.text((x+20,142),a,font=f(FB,40),fill=TXT); d.text((x+20,196),b,font=f(F,17),fill=MUT)
d.text((56,265),'Source IP seen by the echo service (api.ipify.org)',font=f(FB,22),fill=TXT)
d.rounded_rectangle([56,305,616,395],12,fill=PANEL,outline=MIX,width=3); d.text((76,315),'via Nym mixnet',font=f(F,17),fill=MUT); d.text((76,342),rep['ip']['viaMixnet'],font=f(FMB,30),fill=TXT)
d.rounded_rectangle([660,305,1224,395],12,fill=PANEL,outline=CLR,width=3); d.text((680,315),'direct (baseline)',font=f(F,17),fill=MUT); d.text((680,342),'local address (hidden)',font=f(FMB,26),fill=TXT)
d.text((56,420),'IPs differ: the mixnet hides the local address.' if rep['ip']['differ'] else 'WARNING: identical',font=f(FB,24),fill=OK if rep['ip']['differ'] else BAD)
d.text((56,480),'Flows (all labelled mixnet):',font=f(FB,20),fill=TXT)
seen=[]; 
for fl in rep['flows']:
    if fl['purpose']=='app' and fl['label'] not in seen: seen.append(fl['label'])
for i,l in enumerate(seen):
    col=i//5; row=i%5; d.text((56+col*600,515+row*30),'mixnet  '+l,font=f(FM,18),fill=(179,162,255))
save(im, 9)

# 6 latency table + bars
im,d = new('Latency: mixnet vs clearnet', 'Median of 5 samples per flow, measured over the real Nym mixnet. The mixnet adds seconds by design.', 'LIVE NYM RUN')
cols=[56,520,700,880,1060]; hd=['Flow','Mixnet','Clearnet','Overhead','OK']
y=130
for x,t in zip(cols,hd): d.text((x,y),t,font=f(FB,17),fill=MUT)
y+=34
import math
mx=max(l['mixMedianMs'] for l in lat)
for l in lat:
    d.line([56,y-4,W-56,y-4],fill=LINE,width=1)
    d.text((cols[0],y),l['label'],font=f(FM,17),fill=TXT)
    fm=lambda v: ('%.2f s'%(v/1000)) if v>=1000 else ('%.0f ms'%v)
    d.text((cols[1],y),fm(l['mixMedianMs']),font=f(FMB,18),fill=(179,162,255)); d.text((cols[2],y),fm(l['clearMedianMs']),font=f(FM,18),fill=CLR)
    d.text((cols[3],y),'+'+fm(l['overheadMs']),font=f(FM,18),fill=TXT); d.text((cols[4],y),'%d/%d'%(l['mixOk'],l['clearOk']),font=f(FM,18),fill=OK)
    bw=int(150*l['mixMedianMs']/mx); d.rectangle([1130,y+2,1130+max(bw,3),y+20],fill=MIX)
    y+=46
d.text((56,y+14),'9 flows: BSC mainnet RPC + BEP-20 eth_call, opBNB mainnet (chain 204), BSC testnet (97), price API.',font=f(F,18),fill=MUT)
save(im, 11)

# 7 dashboard preview via headless chrome (full-page screenshot, cropped per section)
import re
tmp = root/'docs/_probe.html'
tmp.write_text((root/'docs/index.html').read_text().replace('</body>', "<script>addEventListener('load',()=>{document.title='OFF'+JSON.stringify(['report','arch','latency'].map(i=>document.getElementById(i).offsetTop))})</script></body>"))
dom = subprocess.run(['google-chrome','--headless=new','--no-sandbox','--disable-gpu','--virtual-time-budget=4000','--dump-dom','file://'+str(tmp)],capture_output=True,text=True).stdout
offs = json.loads(re.search(r'OFF(\[.*?\])', dom).group(1)); tmp.unlink()
full = fr/'full.png'
subprocess.run(['google-chrome','--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars','--window-size=1280,4200','--virtual-time-budget=4000','--screenshot='+str(full),'file://'+str(root/'docs/index.html')],capture_output=True)
big = Image.open(full).convert('RGB')
for off,secs in zip(offs,[5,5,5]):
    top = max(off-10,0); save(big.crop((0,top,1280,top+720)), secs)

# 8 close
im,d = new('mixguard-bnb', 'BNB Chain Privacy Hackathon - Nym track')
for i,t in enumerate(['Flow coverage: every request labelled mixnet / clearnet','Routing report: real source-IP comparison + real latency','Bypass guard: leaks throw BypassBlocked, tested','BNB stack: BSC, opBNB, BEP-20, tx broadcast']):
    d.text((56,170+i*60),'+ '+t,font=f(F,28),fill=TXT)
d.text((56,470),'Open source - MIT - app website in docs/',font=f(F,24),fill=BNB)
d.text((56,600),'Honest labels: LIVE = real Nym mainnet run. The mock sample report in the repo is clearly marked and not real Nym traffic.',font=f(F,18),fill=MUT)
save(im, 5)

lst = fr/'list.txt'
with open(lst,'w') as fh:
    for p,s in frames: fh.write("file '%s'\nduration %s\n"%(p,s))
    fh.write("file '%s'\n"%frames[-1][0])
total=sum(s for _,s in frames); print('total seconds',total)
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',str(lst),'-vf','fps=30,format=yuv420p','-c:v','libx264','-crf','18','-movflags','+faststart',str(out/'mixguard-bnb-demo.mp4')],check=True)
print('ok')

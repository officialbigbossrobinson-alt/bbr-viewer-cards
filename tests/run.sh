#!/bin/bash
# run.sh [fresh]  -> test copy of the app on port $PORT (default 3111)
D=/home/claude/w/run; P=${PORT:-3111}
[ -f $D/pid ] && kill $(cat $D/pid) 2>/dev/null; sleep .6
[ "$1" = fresh ] && rm -rf $D; mkdir -p $D
rsync -a --delete --exclude pid --exclude config.json --exclude data --exclude .git --exclude node_modules --exclude server.log /home/claude/bbr-viewer-cards/ $D/ 2>/dev/null || cp -r /home/claude/bbr-viewer-cards/{lib,public,server.js,package.json,textures} $D/ 2>/dev/null
python3 - "$D/server.js" <<'P'
import sys
p=sys.argv[1]; s=open(p).read()
a="    if (p === '/api/test/emit'"
assert a in s
s=s.replace(a,"    if (p === '/api/test/eval' && req.method === 'POST' && process.env.BBR_TEST === '1') { const b = await readBody(req); try { return send(res, 200, { r: await eval(b.code) }); } catch (e) { return send(res, 200, { err: e.stack }); } }\n"+a,1)
open(p,'w').write(s)
P
cd $D; [ -f config.json ] || echo "{\"port\":$P}" > config.json
ls /home/claude/bbr-viewer-cards/node_modules >/dev/null 2>&1 && ln -sfn /home/claude/bbr-viewer-cards/node_modules node_modules
BBR_HOME=$D BBR_TEST=1 NO_BROWSER=1 BBR_TTS_FAKE=1 PORT=$P setsid nohup node server.js > server.log 2>&1 & echo $! > $D/pid
sleep 2.5; tail -5 $D/server.log

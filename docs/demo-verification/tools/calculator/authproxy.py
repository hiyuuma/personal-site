import asyncio, os, base64, urllib.parse as up
u=up.urlparse(os.environ["HTTPS_PROXY"]); H,P=u.hostname,u.port
AUTH=b"Proxy-Authorization: Basic "+base64.b64encode(f"{up.unquote(u.username)}:{up.unquote(u.password)}".encode())+b"\r\n"
async def pipe(r,w):
    try:
        while (d:=await r.read(65536)): w.write(d); await w.drain()
    except Exception: pass
    finally: w.close()
async def handle(cr,cw):
    head=await cr.readuntil(b"\r\n\r\n")
    ur,uw=await asyncio.open_connection(H,P)
    i=head.index(b"\r\n")+2
    uw.write(head[:i]+AUTH+head[i:]); await uw.drain()
    await asyncio.gather(pipe(cr,uw),pipe(ur,cw))
async def main():
    s=await asyncio.start_server(handle,"127.0.0.1",8899)
    async with s: await s.serve_forever()
asyncio.run(main())

"""Extract only permitted proxy records from a local user-selected YAML."""
import json,sys,yaml
data=yaml.safe_load(sys.stdin.read())
nodes=data['proxies']
private=sys.argv[1]=='private'
if not isinstance(nodes,list) or not 0<len(nodes)<=150:
    raise ValueError('Unexpected node count')
if private and len(nodes)!=1:
    raise ValueError("Provide exactly one private proxy")
for i,p in enumerate(nodes):
    if p.get('type') not in ('ss','trojan','vless','vmess','hysteria2','tuic'):
        raise ValueError('Unsupported protocol')
    if not isinstance(p.get('server'),str) or not p['server'].strip() or not isinstance(p.get('port'),int) or not 1<=p['port']<=65535:
        raise ValueError('Invalid endpoint')
    if private and (p.get('skip-cert-verify') or not p.get('uuid' if p['type'] in ('vless','vmess','tuic') else 'password')):
        raise ValueError('Missing client credentials or certificate verification disabled')
    if any(k in p for k in ['dialer-proxy','interface-name','routing-mark','ip-version-override','private-key-path','certificate','private-key']):
        raise ValueError('Remove local dependencies')
    if p.get('plugin') not in (None,'obfs','v2ray-plugin','shadow-tls'):
        raise ValueError('Unexpected plugin')
    p['name']='node-'+str(i+1)
# Top-level rules, DNS, scripts, providers, controllers and listeners are discarded.
print(json.dumps(nodes))
